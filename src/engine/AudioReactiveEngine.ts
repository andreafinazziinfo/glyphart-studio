/**
 * Web Audio API Real-Time FFT Analyzer & Pro Audio Engine for GlyphArt Studio.
 * Features:
 * - 2048-point FFT (1024 frequency bins) with sample-rate-calibrated logarithmic bands
 *   (Bass: 20–250 Hz, Mid: 250–2,000 Hz, Treble: 2,000–16,000 Hz)
 * - Framerate-independent exponential dt smoothing (identical response at 60/120/144 Hz)
 * - Spectral-flux onset beat detector with 240ms refractory window, live Auto-BPM (60–190),
 *   manual tap-tempo sync, and decaying beat pulse
 * - Audio file transport (play/pause, seek, monitoring gain) & 16-bar logarithmic spectrum telemetry
 * - MediaStreamAudioDestinationNode muxing stream for live WebM audio recording
 * - Deterministic offline 2048-point FFT band extractor for frame-accurate MP4/GIF exports
 */

import { classifyAudioError, type AudioFailureKind } from '../utils/audioFeedback';
import type { AudioTelemetry } from '../types/studio';
import { logger } from '../utils/logger';
import { t } from '../i18n/i18n';

const log = logger.scope('audio');

const FFT_SIZE = 2048;
const BIN_COUNT = FFT_SIZE / 2; // 1024
const SPECTRUM_BARS = 16;

// Sample-rate-calibrated frequency band boundaries (Hz):
// Bass: 20–250 Hz, Mid: 250–2,000 Hz, Treble: 2,000–16,000 Hz
const BASS_MIN_HZ = 20;
const BASS_MAX_HZ = 250;
const MID_MAX_HZ = 2000;
const TREBLE_MAX_HZ = 16000;
const ONSET_MAX_HZ = 500;

// Onset beat detector & Auto-BPM constants
const FLUX_HISTORY_SIZE = 43; // ~0.7s at 60Hz
const BEAT_FLUX_MULTIPLIER = 1.38;
const BEAT_REFRACTORY_MS = 240;
const MIN_FLUX_THRESHOLD = 0.04;
const MAX_IBI_MS = 2000;
const MAX_IBI_HISTORY = 12;
const MIN_BPM = 60;
const MAX_BPM = 190;
const TAP_RESET_MS = 2500;
const TAP_LOCK_MS = 6000;

// Framerate-independent smoothing rates (1/sec)
const BASS_SMOOTH_RATE = 25;
const MID_SMOOTH_RATE = 21;
const TREBLE_SMOOTH_RATE = 21;
const SPECTRUM_SMOOTH_RATE = 24;
const OFF_DECAY_RATE = 10;
const BEAT_PULSE_DECAY_RATE = 7.5;

// Web Audio AnalyserNode default dB range
const ANALYSER_MIN_DB = -100;
const ANALYSER_MAX_DB = -30;

interface BandBinRanges {
  bassStart: number;
  bassEnd: number;
  midStart: number;
  midEnd: number;
  trebleStart: number;
  trebleEnd: number;
  onsetEnd: number;
  spectrumEdges: Array<[number, number]>;
}

export interface OfflineAudioBandFrame {
  bass: number;
  mid: number;
  treble: number;
  level: number;
  beat: number;
}

function createLogBinWeights(binCount: number): Float32Array {
  const weights = new Float32Array(binCount);
  for (let i = 0; i < binCount; i++) {
    weights[i] = Math.log((i + 1.5) / (i + 0.5));
  }
  return weights;
}

const LOG_BIN_WEIGHTS = createLogBinWeights(BIN_COUNT);

function computeBandRanges(sampleRate: number, fftSize: number): BandBinRanges {
  const binCount = fftSize / 2;
  const binHz = sampleRate / fftSize;

  const bassStart = Math.max(1, Math.min(binCount - 1, Math.floor(BASS_MIN_HZ / binHz)));
  const bassEnd = Math.min(binCount, Math.max(bassStart + 1, Math.round(BASS_MAX_HZ / binHz)));

  const midStart = bassEnd;
  const midEnd = Math.min(binCount, Math.max(midStart + 1, Math.round(MID_MAX_HZ / binHz)));

  const trebleStart = midEnd;
  const trebleEnd = Math.min(binCount, Math.max(trebleStart + 1, Math.round(TREBLE_MAX_HZ / binHz)));

  const onsetEnd = Math.min(binCount, Math.max(bassEnd + 1, Math.round(ONSET_MAX_HZ / binHz)));

  const fMin = BASS_MIN_HZ;
  const fMax = Math.max(fMin * 2, Math.min(TREBLE_MAX_HZ, sampleRate * 0.5));
  const ratio = fMax / fMin;
  const spectrumEdges: Array<[number, number]> = [];

  for (let b = 0; b < SPECTRUM_BARS; b++) {
    const f0 = fMin * Math.pow(ratio, b / SPECTRUM_BARS);
    const f1 = fMin * Math.pow(ratio, (b + 1) / SPECTRUM_BARS);
    const lo = Math.max(1, Math.min(binCount - 1, Math.floor(f0 / binHz)));
    const hi = Math.max(lo + 1, Math.min(binCount, Math.ceil(f1 / binHz)));
    spectrumEdges.push([lo, hi]);
  }

  return {
    bassStart,
    bassEnd,
    midStart,
    midEnd,
    trebleStart,
    trebleEnd,
    onsetEnd,
    spectrumEdges,
  };
}

function integrateLogBandByte(data: Uint8Array, start: number, end: number): number {
  let weightedSum = 0;
  let weightTotal = 0;
  for (let i = start; i < end; i++) {
    const w = LOG_BIN_WEIGHTS[i];
    weightedSum += data[i] * w;
    weightTotal += w;
  }
  return weightTotal > 0 ? weightedSum / (weightTotal * 255) : 0;
}

function integrateLogBandNormalized(data: Float32Array, start: number, end: number): number {
  let weightedSum = 0;
  let weightTotal = 0;
  for (let i = start; i < end; i++) {
    const w = LOG_BIN_WEIGHTS[i];
    weightedSum += data[i] * w;
    weightTotal += w;
  }
  return weightTotal > 0 ? weightedSum / weightTotal : 0;
}

function foldAndClampBpm(rawBpm: number): number {
  let bpm = rawBpm;
  if (!Number.isFinite(bpm) || bpm <= 0) return 0;
  while (bpm < MIN_BPM) bpm *= 2;
  while (bpm > MAX_BPM) bpm /= 2;
  return Math.max(MIN_BPM, Math.min(MAX_BPM, bpm));
}

function computeMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) * 0.5;
}

function computeRollingAverage(values: readonly number[]): number {
  if (values.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
  }
  return sum / values.length;
}

function computeLiveSpectralFlux(
  data: Uint8Array,
  prevBins: Float32Array,
  start: number,
  end: number
): number {
  let posFluxSum = 0;
  let fluxWeightSum = 0;
  for (let i = start; i < end; i++) {
    const cur = data[i] / 255;
    const diff = cur - prevBins[i];
    prevBins[i] = cur;
    const w = LOG_BIN_WEIGHTS[i];
    if (diff > 0) {
      posFluxSum += diff * w;
    }
    fluxWeightSum += w;
  }
  return fluxWeightSum > 0 ? posFluxSum / fluxWeightSum : 0;
}

function computeNormalizedSpectralFlux(
  magNorm: Float32Array,
  prevBins: Float32Array,
  start: number,
  end: number
): number {
  let posFluxSum = 0;
  let fluxWeightSum = 0;
  for (let i = start; i < end; i++) {
    const cur = magNorm[i];
    const diff = cur - prevBins[i];
    prevBins[i] = cur;
    const w = LOG_BIN_WEIGHTS[i];
    if (diff > 0) {
      posFluxSum += diff * w;
    }
    fluxWeightSum += w;
  }
  return fluxWeightSum > 0 ? posFluxSum / fluxWeightSum : 0;
}

function isFluxOnsetBeat(
  instantFlux: number,
  fluxHistory: readonly number[],
  clockMs: number,
  lastBeatMs: number
): boolean {
  const rollingAvg = computeRollingAverage(fluxHistory);
  const refractoryElapsed = clockMs - lastBeatMs >= BEAT_REFRACTORY_MS;
  return (
    fluxHistory.length >= 6 &&
    refractoryElapsed &&
    instantFlux > MIN_FLUX_THRESHOLD &&
    rollingAvg > 0 &&
    instantFlux > BEAT_FLUX_MULTIPLIER * rollingAvg
  );
}

function formatAudioError(err: unknown, fallback: string): string {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError') return 'Audio permission denied by browser or user.';
    if (err.name === 'NotFoundError') return 'No audio input device found.';
    if (err.name === 'NotReadableError') return 'Audio device is busy or unreadable.';
    if (err.name === 'NotSupportedError') return 'Audio format or source is not supported.';
    return err.message ? `${err.name}: ${err.message}` : err.name;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  if (typeof err === 'string' && err.trim().length > 0) {
    return err;
  }
  return fallback;
}

function getAudioContextCtor(): typeof AudioContext {
  const ctor =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!ctor) {
    throw new Error('Web Audio API is not available in this browser.');
  }
  return ctor;
}

export class AudioReactiveEngine {
  private ctx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private monitorGain: GainNode | null = null;
  private muxDestination: MediaStreamAudioDestinationNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | MediaElementAudioSourceNode | null = null;
  private micStream: MediaStream | null = null;
  private audioEl: HTMLAudioElement | null = null;

  private dataArray: Uint8Array<ArrayBuffer> | null = null;
  private prevBins: Float32Array = new Float32Array(BIN_COUNT);
  private bandRanges: BandBinRanges = computeBandRanges(48000, FFT_SIZE);

  private smoothBass = 0;
  private smoothMid = 0;
  private smoothTreble = 0;
  private smoothSpectrum: number[] = new Array<number>(SPECTRUM_BARS).fill(0);
  private volume = 1.0;
  private lastError: string | null = null;
  private lastErrorKind: AudioFailureKind | null = null;

  // Beat detection & Auto-BPM state
  private fluxHistory: number[] = [];
  private beatIntervals: number[] = [];
  private tapTimestamps: number[] = [];
  private clockMs = 0;
  private lastBeatMs = -BEAT_REFRACTORY_MS;
  private manualTapLockUntil = 0;
  private smoothBpm = 0;
  private bpm = 0;
  private beat = false;
  private beatPulse = 0;

  public mode: 'off' | 'mic' | 'file' = 'off';
  public label: string | null = null;

  private ensureContext(): void {
    if (!this.ctx) {
      const AudioCtx = getAudioContextCtor();
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch((err: unknown) => {
        log.warn('AudioContext resume failed', err);
        this.lastError = formatAudioError(err, 'Failed to resume AudioContext.');
      });
    }
    if (!this.analyser) {
      this.analyser = this.ctx.createAnalyser();
      this.analyser.fftSize = FFT_SIZE;
      this.analyser.smoothingTimeConstant = 0.72;
      this.analyser.minDecibels = ANALYSER_MIN_DB;
      this.analyser.maxDecibels = ANALYSER_MAX_DB;
      this.dataArray = new Uint8Array(new ArrayBuffer(this.analyser.frequencyBinCount));
      this.prevBins = new Float32Array(this.analyser.frequencyBinCount);
    }
    if (!this.monitorGain) {
      this.monitorGain = this.ctx.createGain();
      this.monitorGain.gain.value = this.volume;
      this.monitorGain.connect(this.ctx.destination);
    }
    if (!this.muxDestination && typeof this.ctx.createMediaStreamDestination === 'function') {
      this.muxDestination = this.ctx.createMediaStreamDestination();
    }
    this.bandRanges = computeBandRanges(this.ctx.sampleRate || 48000, this.analyser.fftSize);
  }

  private resetBeatState(): void {
    this.fluxHistory = [];
    this.beatIntervals = [];
    this.tapTimestamps = [];
    this.prevBins.fill(0);
    this.clockMs = 0;
    this.lastBeatMs = -BEAT_REFRACTORY_MS;
    this.manualTapLockUntil = 0;
    this.smoothBpm = 0;
    this.bpm = 0;
    this.beat = false;
    this.beatPulse = 0;
  }

  public getLastError(): string | null {
    return this.lastError;
  }

  /** Classified reason of the last failed startMic()/startAudioFile() call (null when the last call succeeded). */
  public getLastErrorKind(): AudioFailureKind | null {
    return this.lastErrorKind;
  }

  public async startMic(): Promise<boolean> {
    this.stop();
    this.lastError = null;
    this.lastErrorKind = null;
    try {
      if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
        throw new Error('Microphone capture is not supported in this browser.');
      }
      this.ensureContext();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
      this.micStream = stream;
      this.sourceNode = this.ctx!.createMediaStreamSource(stream);
      this.sourceNode.connect(this.analyser!);
      if (this.muxDestination) {
        this.sourceNode.connect(this.muxDestination);
      }
      this.mode = 'mic';
      this.label = t('audio.micLive');
      return true;
    } catch (err) {
      log.warn('Microphone start failed', err);
      this.stop();
      this.lastError = formatAudioError(err, 'Failed to start microphone input.');
      this.lastErrorKind = classifyAudioError(err, 'mic');
      return false;
    }
  }

  public async startAudioFile(file: File): Promise<boolean> {
    this.stop();
    this.lastError = null;
    this.lastErrorKind = null;
    try {
      this.ensureContext();
      const url = URL.createObjectURL(file);
      const audio = new Audio(url);
      audio.loop = true;
      audio.crossOrigin = 'anonymous';
      this.audioEl = audio;

      this.sourceNode = this.ctx!.createMediaElementSource(audio);
      this.sourceNode.connect(this.analyser!);
      if (this.monitorGain) {
        this.monitorGain.gain.value = this.volume;
        this.sourceNode.connect(this.monitorGain);
      } else {
        this.sourceNode.connect(this.ctx!.destination);
      }
      if (this.muxDestination) {
        this.sourceNode.connect(this.muxDestination);
      }
      await audio.play();
      this.mode = 'file';
      this.label = file.name;
      return true;
    } catch (err) {
      log.warn('Audio file load/play failed', err);
      this.stop();
      this.lastError = formatAudioError(err, `Failed to load or play audio file "${file.name}".`);
      this.lastErrorKind = classifyAudioError(err, 'file');
      return false;
    }
  }

  public togglePlay(): boolean {
    if (this.mode !== 'file' || !this.audioEl) {
      return false;
    }
    if (this.audioEl.paused) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch((err: unknown) => {
          log.warn('AudioContext resume failed', err);
          this.lastError = formatAudioError(err, 'Failed to resume AudioContext.');
        });
      }
      this.audioEl.play().catch((err: unknown) => {
        log.warn('Audio playback resume failed', err);
        this.lastError = formatAudioError(err, 'Failed to resume audio playback.');
      });
      return true;
    }
    this.audioEl.pause();
    return false;
  }

  public seek(sec: number): void {
    if (this.mode !== 'file' || !this.audioEl || !Number.isFinite(sec)) {
      return;
    }
    const duration = Number.isFinite(this.audioEl.duration) ? this.audioEl.duration : Math.max(0, sec);
    const clamped = Math.max(0, Math.min(duration, sec));
    this.audioEl.currentTime = clamped;
  }

  public setVolume(vol: number): void {
    const clamped = Number.isFinite(vol) ? Math.max(0, Math.min(1, vol)) : 1;
    this.volume = clamped;
    if (this.monitorGain) {
      this.monitorGain.gain.value = clamped;
    }
  }

  public getAudioStream(): MediaStream | null {
    if (this.mode === 'off' || !this.muxDestination) {
      return null;
    }
    return this.muxDestination.stream;
  }

  public tapTempo(): number {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (
      this.tapTimestamps.length > 0 &&
      now - this.tapTimestamps[this.tapTimestamps.length - 1] > TAP_RESET_MS
    ) {
      this.tapTimestamps = [];
    }
    this.tapTimestamps.push(now);
    if (this.tapTimestamps.length > 8) {
      this.tapTimestamps.shift();
    }

    this.beat = true;
    this.beatPulse = 1;
    this.lastBeatMs = this.clockMs;

    if (this.tapTimestamps.length >= 2) {
      const intervals: number[] = [];
      for (let i = 1; i < this.tapTimestamps.length; i++) {
        const dtMs = this.tapTimestamps[i] - this.tapTimestamps[i - 1];
        if (dtMs > 0) intervals.push(dtMs);
      }
      if (intervals.length > 0) {
        const medianMs = computeMedian(intervals);
        const estBpm = foldAndClampBpm(60000 / medianMs);
        if (estBpm > 0) {
          this.smoothBpm = estBpm;
          this.bpm = Math.round(estBpm);
          this.manualTapLockUntil = now + TAP_LOCK_MS;
        }
      }
    }

    return this.bpm;
  }

  public getTelemetry(): AudioTelemetry {
    const level = Math.min(
      1,
      this.smoothBass * 0.55 + this.smoothMid * 0.3 + this.smoothTreble * 0.15
    );
    const currentTime = this.audioEl ? this.audioEl.currentTime : 0;
    const duration =
      this.audioEl && Number.isFinite(this.audioEl.duration) ? this.audioEl.duration : 0;
    const paused =
      this.mode === 'file' && this.audioEl ? this.audioEl.paused : this.mode === 'off';

    return {
      bass: this.smoothBass,
      mid: this.smoothMid,
      treble: this.smoothTreble,
      level,
      bpm: this.bpm,
      beat: this.beat,
      beatPulse: this.beatPulse,
      spectrum: [...this.smoothSpectrum],
      currentTime,
      duration,
      paused,
      volume: this.volume,
    };
  }

  public stop(): void {
    if (this.sourceNode) {
      try {
        this.sourceNode.disconnect();
      } catch (err) {
        // Node already disconnected (InvalidAccessError): nothing left to release.
        log.debug('sourceNode.disconnect failed', err);
      }
      this.sourceNode = null;
    }
    if (this.micStream) {
      this.micStream.getTracks().forEach((t) => t.stop());
      this.micStream = null;
    }
    if (this.audioEl) {
      this.audioEl.pause();
      if (this.audioEl.src.startsWith('blob:')) {
        URL.revokeObjectURL(this.audioEl.src);
      }
      this.audioEl.src = '';
      this.audioEl = null;
    }
    this.smoothBass = 0;
    this.smoothMid = 0;
    this.smoothTreble = 0;
    this.smoothSpectrum.fill(0);
    this.resetBeatState();
    this.mode = 'off';
    this.label = null;
  }

  private decayWhenOff(safeDt: number): [number, number, number] {
    const decay = Math.exp(-safeDt * OFF_DECAY_RATE);
    this.smoothBass *= decay;
    this.smoothMid *= decay;
    this.smoothTreble *= decay;
    for (let i = 0; i < SPECTRUM_BARS; i++) {
      this.smoothSpectrum[i] *= decay;
    }
    this.beat = false;
    this.beatPulse *= Math.exp(-safeDt * BEAT_PULSE_DECAY_RATE);
    if (this.beatPulse < 0.001) this.beatPulse = 0;
    return [this.smoothBass, this.smoothMid, this.smoothTreble];
  }

  private updateSpectrumBars(data: Uint8Array, safeGain: number, specAlpha: number): void {
    const { spectrumEdges } = this.bandRanges;
    for (let b = 0; b < SPECTRUM_BARS; b++) {
      const [lo, hi] = spectrumEdges[b];
      let sum = 0;
      let peak = 0;
      for (let i = lo; i < hi; i++) {
        const v = data[i] / 255;
        sum += v;
        if (v > peak) peak = v;
      }
      const mean = sum / Math.max(1, hi - lo);
      const bar = Math.min(1, (mean * 0.65 + peak * 0.35) * safeGain);
      this.smoothSpectrum[b] += (bar - this.smoothSpectrum[b]) * specAlpha;
    }
  }

  private recordBeatInterval(): void {
    const ibi = this.clockMs - this.lastBeatMs;
    if (this.lastBeatMs < 0 || ibi < BEAT_REFRACTORY_MS || ibi > MAX_IBI_MS) {
      return;
    }
    this.beatIntervals.push(ibi);
    if (this.beatIntervals.length > MAX_IBI_HISTORY) {
      this.beatIntervals.shift();
    }
    const nowPerf = typeof performance !== 'undefined' ? performance.now() : Date.now();
    if (this.beatIntervals.length < 3 || nowPerf < this.manualTapLockUntil) {
      return;
    }
    const medianIbi = computeMedian(this.beatIntervals);
    const estBpm = foldAndClampBpm(60000 / medianIbi);
    if (estBpm > 0) {
      this.smoothBpm = this.smoothBpm === 0 ? estBpm : this.smoothBpm * 0.75 + estBpm * 0.25;
      this.bpm = Math.round(this.smoothBpm);
    }
  }

  private updateBeatAndBpm(data: Uint8Array, rawBass: number, safeDt: number): void {
    const { bassStart, onsetEnd } = this.bandRanges;
    const spectralFlux = computeLiveSpectralFlux(data, this.prevBins, bassStart, onsetEnd);
    const instantFlux = spectralFlux * 1.6 + rawBass * 0.45;
    const isBeat = isFluxOnsetBeat(instantFlux, this.fluxHistory, this.clockMs, this.lastBeatMs);

    this.fluxHistory.push(instantFlux);
    if (this.fluxHistory.length > FLUX_HISTORY_SIZE) {
      this.fluxHistory.shift();
    }

    if (isBeat) {
      this.recordBeatInterval();
      this.lastBeatMs = this.clockMs;
      this.beat = true;
      this.beatPulse = 1;
    } else {
      this.beat = false;
      this.beatPulse *= Math.exp(-safeDt * BEAT_PULSE_DECAY_RATE);
      if (this.beatPulse < 0.001) this.beatPulse = 0;
    }
  }

  public sample(gain = 1.0, dt = 1 / 60): [number, number, number] {
    const safeDt = Number.isFinite(dt) && dt > 0 ? Math.min(dt, 0.25) : 1 / 60;
    this.clockMs += safeDt * 1000;

    if (this.mode === 'off' || !this.analyser || !this.dataArray) {
      return this.decayWhenOff(safeDt);
    }

    this.analyser.getByteFrequencyData(this.dataArray);
    const { bassStart, bassEnd, midStart, midEnd, trebleStart, trebleEnd } = this.bandRanges;

    // Sample-rate-calibrated logarithmic bands (20–250 Hz, 250–2,000 Hz, 2,000–16,000 Hz)
    const rawBass = integrateLogBandByte(this.dataArray, bassStart, bassEnd);
    const rawMid = integrateLogBandByte(this.dataArray, midStart, midEnd);
    const rawTreble = integrateLogBandByte(this.dataArray, trebleStart, trebleEnd);

    const safeGain = Number.isFinite(gain) && gain >= 0 ? gain : 1.0;
    const bass = Math.min(1.5, rawBass * safeGain);
    const mid = Math.min(1.5, rawMid * safeGain);
    const treble = Math.min(1.5, rawTreble * safeGain);

    // Framerate-independent exponential smoothing
    const bassAlpha = 1 - Math.exp(-safeDt * BASS_SMOOTH_RATE);
    const midAlpha = 1 - Math.exp(-safeDt * MID_SMOOTH_RATE);
    const trebleAlpha = 1 - Math.exp(-safeDt * TREBLE_SMOOTH_RATE);
    const specAlpha = 1 - Math.exp(-safeDt * SPECTRUM_SMOOTH_RATE);

    this.smoothBass += (bass - this.smoothBass) * bassAlpha;
    this.smoothMid += (mid - this.smoothMid) * midAlpha;
    this.smoothTreble += (treble - this.smoothTreble) * trebleAlpha;

    // 16-bar logarithmic spectrum for UI visualization
    this.updateSpectrumBars(this.dataArray, safeGain, specAlpha);

    // Spectral-flux onset beat detector & live Auto-BPM
    this.updateBeatAndBpm(this.dataArray, rawBass, safeDt);

    return [this.smoothBass, this.smoothMid, this.smoothTreble];
  }

  public dispose(): void {
    this.stop();
    if (this.monitorGain) {
      try {
        this.monitorGain.disconnect();
      } catch (err) {
        // Already disconnected during teardown: safe to ignore.
        log.debug('monitorGain.disconnect failed', err);
      }
      this.monitorGain = null;
    }
    if (this.analyser) {
      try {
        this.analyser.disconnect();
      } catch (err) {
        // Already disconnected during teardown: safe to ignore.
        log.debug('analyser.disconnect failed', err);
      }
      this.analyser = null;
    }
    this.muxDestination = null;
    this.dataArray = null;
    if (this.ctx) {
      this.ctx.close().catch((err: unknown) => {
        // Context may already be closed; teardown continues regardless.
        log.debug('AudioContext.close failed', err);
      });
      this.ctx = null;
    }
  }
}

// Precomputed Radix-2 FFT tables for deterministic offline 2048-point analysis
const FFT_BITS = Math.round(Math.log2(FFT_SIZE));
const HANN_WINDOW = new Float32Array(FFT_SIZE);
const BIT_REVERSAL = new Uint16Array(FFT_SIZE);
const FFT_COS = new Float32Array(FFT_SIZE / 2);
const FFT_SIN = new Float32Array(FFT_SIZE / 2);

for (let i = 0; i < FFT_SIZE; i++) {
  HANN_WINDOW[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (FFT_SIZE - 1)));
  let x = i;
  let rev = 0;
  for (let b = 0; b < FFT_BITS; b++) {
    rev = (rev << 1) | (x & 1);
    x >>= 1;
  }
  BIT_REVERSAL[i] = rev;
}
for (let k = 0; k < FFT_SIZE / 2; k++) {
  const angle = (2 * Math.PI * k) / FFT_SIZE;
  FFT_COS[k] = Math.cos(angle);
  FFT_SIN[k] = -Math.sin(angle);
}

function runRadix2FFT(re: Float32Array, im: Float32Array): void {
  for (let size = 2; size <= FFT_SIZE; size <<= 1) {
    const half = size >> 1;
    const step = FFT_SIZE / size;
    for (let i = 0; i < FFT_SIZE; i += size) {
      for (let j = 0; j < half; j++) {
        const k = j * step;
        const wr = FFT_COS[k];
        const wi = FFT_SIN[k];
        const evenIdx = i + j;
        const oddIdx = evenIdx + half;
        const or = re[oddIdx];
        const oi = im[oddIdx];
        const tr = wr * or - wi * oi;
        const ti = wr * oi + wi * or;
        re[oddIdx] = re[evenIdx] - tr;
        im[oddIdx] = im[evenIdx] - ti;
        re[evenIdx] += tr;
        im[evenIdx] += ti;
      }
    }
  }
}

function mixAudioBufferToMono(audioBuffer: AudioBuffer): Float32Array {
  const totalSamples = audioBuffer.length;
  const numChannels = audioBuffer.numberOfChannels;
  const mono = new Float32Array(totalSamples);
  const invCh = 1 / Math.max(1, numChannels);
  for (let ch = 0; ch < numChannels; ch++) {
    const chData = audioBuffer.getChannelData(ch);
    for (let i = 0; i < totalSamples; i++) {
      mono[i] += chData[i] * invCh;
    }
  }
  return mono;
}

function computeFrameSpectrumNormalized(
  mono: Float32Array,
  startSample: number,
  re: Float32Array,
  im: Float32Array,
  magNorm: Float32Array
): void {
  const totalSamples = mono.length;
  const dbSpan = ANALYSER_MAX_DB - ANALYSER_MIN_DB;
  const invCoherentScale = 4 / FFT_SIZE; // Hann-windowed full-scale sine peak = FFT_SIZE / 4

  // Load bit-reversed Hann-windowed frame directly into FFT buffers
  for (let i = 0; i < FFT_SIZE; i++) {
    let idx = (startSample + i) % totalSamples;
    if (idx < 0) idx += totalSamples;
    const dst = BIT_REVERSAL[i];
    re[dst] = mono[idx] * HANN_WINDOW[i];
    im[dst] = 0;
  }

  runRadix2FFT(re, im);

  for (let k = 0; k < BIN_COUNT; k++) {
    const mag = Math.hypot(re[k], im[k]) * invCoherentScale;
    const db = 20 * Math.log10(Math.max(1e-7, mag));
    magNorm[k] = Math.max(0, Math.min(1, (db - ANALYSER_MIN_DB) / dbSpan));
  }
}

/**
 * Deterministic offline audio band extractor for frame-accurate MP4/GIF exports.
 * Decodes the audio file via AudioContext.decodeAudioData and evaluates a Hann-windowed
 * 2048-point FFT per output frame using the exact same sample-rate-calibrated bands.
 */
export async function extractOfflineAudioBands(
  file: File,
  fps: number,
  durationSec: number
): Promise<OfflineAudioBandFrame[]> {
  const safeFps = Number.isFinite(fps) && fps > 0 ? fps : 30;
  const safeDuration = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0;
  const totalFrames = Math.max(1, Math.ceil(safeDuration * safeFps));

  const AudioCtx = getAudioContextCtor();
  const decodeCtx = new AudioCtx();

  try {
    const arrayBuffer = await file.arrayBuffer();
    const audioBuffer = await decodeCtx.decodeAudioData(arrayBuffer);
    const totalSamples = audioBuffer.length;
    const sampleRate = audioBuffer.sampleRate || 48000;

    if (totalSamples === 0) {
      return Array.from({ length: totalFrames }, () => ({
        bass: 0,
        mid: 0,
        treble: 0,
        level: 0,
        beat: 0,
      }));
    }

    // Mix down all channels to mono
    const mono = mixAudioBufferToMono(audioBuffer);
    const ranges = computeBandRanges(sampleRate, FFT_SIZE);
    const re = new Float32Array(FFT_SIZE);
    const im = new Float32Array(FFT_SIZE);
    const magNorm = new Float32Array(BIN_COUNT);
    const prevBins = new Float32Array(BIN_COUNT);
    const fluxHistory: number[] = [];

    const dt = 1 / safeFps;
    const bassAlpha = 1 - Math.exp(-dt * BASS_SMOOTH_RATE);
    const midAlpha = 1 - Math.exp(-dt * MID_SMOOTH_RATE);
    const trebleAlpha = 1 - Math.exp(-dt * TREBLE_SMOOTH_RATE);
    const beatDecay = Math.exp(-dt * BEAT_PULSE_DECAY_RATE);

    let smoothBass = 0;
    let smoothMid = 0;
    let smoothTreble = 0;
    let lastBeatMs = -BEAT_REFRACTORY_MS;
    let beatPulse = 0;

    const frames: OfflineAudioBandFrame[] = new Array(totalFrames);

    for (let f = 0; f < totalFrames; f++) {
      const centerSample = Math.floor((f / safeFps) * sampleRate) % totalSamples;
      computeFrameSpectrumNormalized(mono, centerSample - FFT_SIZE / 2, re, im, magNorm);

      const rawBass = integrateLogBandNormalized(magNorm, ranges.bassStart, ranges.bassEnd);
      const rawMid = integrateLogBandNormalized(magNorm, ranges.midStart, ranges.midEnd);
      const rawTreble = integrateLogBandNormalized(magNorm, ranges.trebleStart, ranges.trebleEnd);

      smoothBass += (rawBass - smoothBass) * bassAlpha;
      smoothMid += (rawMid - smoothMid) * midAlpha;
      smoothTreble += (rawTreble - smoothTreble) * trebleAlpha;

      // Deterministic spectral-flux onset beat detector matching real-time sample()
      const clockMs = f * dt * 1000;
      const spectralFlux = computeNormalizedSpectralFlux(
        magNorm,
        prevBins,
        ranges.bassStart,
        ranges.onsetEnd
      );
      const instantFlux = spectralFlux * 1.6 + rawBass * 0.45;
      const isBeat = isFluxOnsetBeat(instantFlux, fluxHistory, clockMs, lastBeatMs);

      fluxHistory.push(instantFlux);
      if (fluxHistory.length > FLUX_HISTORY_SIZE) {
        fluxHistory.shift();
      }

      if (isBeat) {
        lastBeatMs = clockMs;
        beatPulse = 1;
      } else {
        beatPulse *= beatDecay;
        if (beatPulse < 0.001) beatPulse = 0;
      }

      const level = Math.min(1, smoothBass * 0.55 + smoothMid * 0.3 + smoothTreble * 0.15);
      frames[f] = {
        bass: smoothBass,
        mid: smoothMid,
        treble: smoothTreble,
        level,
        beat: beatPulse,
      };
    }

    return frames;
  } finally {
    await decodeCtx.close().catch((err: unknown) => {
      // Offline decode context already closed: nothing to release.
      log.debug('decode AudioContext.close failed', err);
    });
  }
}
