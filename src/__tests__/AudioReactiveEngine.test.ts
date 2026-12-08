// @vitest-environment jsdom
// Characterization tests for AudioReactiveEngine (TD-005) with a fake AudioContext / AnalyserNode that serves
// deterministic spectra. They lock band mapping, smoothing, beat detection, tap tempo and offline extraction.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AudioReactiveEngine, extractOfflineAudioBands } from '../engine/AudioReactiveEngine';

interface FakeAnalyser {
  fftSize: number;
  smoothingTimeConstant: number;
  minDecibels: number;
  maxDecibels: number;
  frequencyBinCount: number;
  getByteFrequencyData: (a: Uint8Array) => void;
  disconnect: ReturnType<typeof vi.fn>;
}

let spectrum: (bin: number) => number = () => 0;
const created: FakeAudioContext[] = [];
const lastContext = (): FakeAudioContext => created[created.length - 1];
let ctxState: 'running' | 'suspended' = 'running';
let resumeFails = false;
let sampleRate = 48000;
let decodeBuffer: unknown = null;
let withMuxDestination = true;

class FakeNode {
  connect = vi.fn();
  disconnect = vi.fn();
}

class FakeAudioContext {
  state = ctxState;
  sampleRate = sampleRate;
  destination = {};
  analyser: FakeAnalyser | null = null;
  gain = { gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() };
  source = new FakeNode();
  resume = vi.fn(() => (resumeFails ? Promise.reject(new Error('no resume')) : Promise.resolve()));
  close = vi.fn(() => Promise.resolve());
  createMediaStreamDestination?: () => { stream: MediaStream };
  constructor() {
    created.push(this);
    if (withMuxDestination) this.createMediaStreamDestination = () => ({ stream: { id: 'mux' } as unknown as MediaStream });
  }
  createAnalyser() {
    this.analyser = {
      fftSize: 0,
      smoothingTimeConstant: 0,
      minDecibels: 0,
      maxDecibels: 0,
      get frequencyBinCount() {
        return this.fftSize / 2;
      },
      getByteFrequencyData: (a: Uint8Array) => {
        for (let i = 0; i < a.length; i++) a[i] = spectrum(i);
      },
      disconnect: vi.fn(),
    } as FakeAnalyser;
    return this.analyser;
  }
  createGain() {
    return this.gain;
  }
  createMediaStreamSource() {
    return this.source;
  }
  createMediaElementSource() {
    return this.source;
  }
  decodeAudioData() {
    return Promise.resolve(decodeBuffer);
  }
}

class FakeAudio {
  loop = false;
  crossOrigin = '';
  paused = true;
  currentTime = 0;
  duration = 120;
  src: string;
  constructor(url: string) {
    this.src = url;
  }
  play = vi.fn(() => {
    this.paused = false;
    return Promise.resolve();
  });
  pause = vi.fn(() => {
    this.paused = true;
  });
}

const track = { stop: vi.fn() };
const stream = { getTracks: () => [track] } as unknown as MediaStream;

beforeEach(() => {
  spectrum = () => 0;
  created.length = 0;
  ctxState = 'running';
  resumeFails = false;
  sampleRate = 48000;
  withMuxDestination = true;
  track.stop.mockClear();
  (window as unknown as { AudioContext: unknown }).AudioContext = FakeAudioContext;
  vi.stubGlobal('Audio', FakeAudio);
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: vi.fn(() => Promise.resolve(stream)) },
  });
  URL.createObjectURL = vi.fn(() => 'blob:fake');
  URL.revokeObjectURL = vi.fn();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (window as unknown as { AudioContext?: unknown }).AudioContext;
});

const audioFile = (name = 'song.mp3') => new File([new Uint8Array(4)], name, { type: 'audio/mpeg' });

async function micEngine() {
  const e = new AudioReactiveEngine();
  expect(await e.startMic()).toBe(true);
  return e;
}

describe('AudioReactiveEngine: sources and transport', () => {
  it('starts idle and returns a zero telemetry', () => {
    const e = new AudioReactiveEngine();
    const t = e.getTelemetry();
    expect(e.mode).toBe('off');
    expect(t).toMatchObject({ bass: 0, mid: 0, treble: 0, level: 0, bpm: 0, beat: false, paused: true, volume: 1 });
    expect(t.spectrum).toHaveLength(16);
    expect(e.getAudioStream()).toBeNull();
  });

  it('startMic wires stream -> analyser and the mux destination', async () => {
    const e = await micEngine();
    expect(e.mode).toBe('mic');
    expect(e.label).toBeTruthy();
    expect(lastContext().source.connect).toHaveBeenCalledTimes(2);
    expect(lastContext().analyser!.fftSize).toBe(2048);
    expect(lastContext().analyser!.smoothingTimeConstant).toBe(0.72);
    expect(e.getAudioStream()).toEqual({ id: 'mux' });
    expect(e.getLastError()).toBeNull();
    expect(e.getLastErrorKind()).toBeNull();
  });

  it('startMic works without createMediaStreamDestination (no stream)', async () => {
    withMuxDestination = false;
    const e = await micEngine();
    expect(e.getAudioStream()).toBeNull();
  });

  it('resumes a suspended context and records a resume failure', async () => {
    ctxState = 'suspended';
    resumeFails = true;
    const e = await micEngine();
    await Promise.resolve();
    await Promise.resolve();
    expect(lastContext().resume).toHaveBeenCalled();
    expect(e.getLastError()).toBe('no resume');
  });

  it('reports unsupported getUserMedia', async () => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined });
    const e = new AudioReactiveEngine();
    expect(await e.startMic()).toBe(false);
    expect(e.getLastError()).toMatch(/not supported/);
    expect(e.getLastErrorKind()).not.toBeNull();
    expect(e.mode).toBe('off');
  });

  it.each([
    ['NotAllowedError', /permission denied/],
    ['NotFoundError', /No audio input/],
    ['NotReadableError', /busy/],
    ['NotSupportedError', /not supported/],
    ['AbortError', /AbortError/],
  ])('maps DOMException %s to a readable message', async (name, re) => {
    (navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new DOMException('', name));
    const e = new AudioReactiveEngine();
    expect(await e.startMic()).toBe(false);
    expect(e.getLastError()).toMatch(re);
    expect(e.mode).toBe('off');
  });

  it('falls back to string / default messages for non-Error rejections', async () => {
    const gum = navigator.mediaDevices.getUserMedia as ReturnType<typeof vi.fn>;
    const e = new AudioReactiveEngine();
    gum.mockRejectedValueOnce('boom');
    await e.startMic();
    expect(e.getLastError()).toBe('boom');
    gum.mockRejectedValueOnce(42);
    await e.startMic();
    expect(e.getLastError()).toBe('Failed to start microphone input.');
    gum.mockRejectedValueOnce(new DOMException('detail', 'AbortError'));
    await e.startMic();
    expect(e.getLastError()).toBe('AbortError: detail');
  });

  it('throws a clear error when Web Audio is missing', async () => {
    delete (window as unknown as { AudioContext?: unknown }).AudioContext;
    const e = new AudioReactiveEngine();
    expect(await e.startMic()).toBe(false);
    expect(e.getLastError()).toMatch(/Web Audio API is not available/);
  });

  it('uses the webkit prefixed constructor when needed', async () => {
    delete (window as unknown as { AudioContext?: unknown }).AudioContext;
    (window as unknown as { webkitAudioContext: unknown }).webkitAudioContext = FakeAudioContext;
    const e = await micEngine();
    expect(e.mode).toBe('mic');
    delete (window as unknown as { webkitAudioContext?: unknown }).webkitAudioContext;
  });

  it('startAudioFile plays, loops and exposes transport state', async () => {
    const e = new AudioReactiveEngine();
    expect(await e.startAudioFile(audioFile())).toBe(true);
    expect(e.mode).toBe('file');
    expect(e.label).toBe('song.mp3');
    let t = e.getTelemetry();
    expect(t.paused).toBe(false);
    expect(t.duration).toBe(120);
    e.seek(30);
    expect(e.getTelemetry().currentTime).toBe(30);
    e.seek(999);
    expect(e.getTelemetry().currentTime).toBe(120);
    e.seek(-5);
    expect(e.getTelemetry().currentTime).toBe(0);
    e.seek(Number.NaN);
    expect(e.getTelemetry().currentTime).toBe(0);
    expect(e.togglePlay()).toBe(false); // was playing -> pause
    t = e.getTelemetry();
    expect(t.paused).toBe(true);
    ctxState = 'suspended';
    lastContext().state = 'suspended';
    expect(e.togglePlay()).toBe(true);
    expect(lastContext().resume).toHaveBeenCalled();
  });

  it('seek with a non-finite duration clamps to >= 0 only', async () => {
    const e = new AudioReactiveEngine();
    await e.startAudioFile(audioFile());
    (e as unknown as { audioEl: { duration: number } }).audioEl.duration = Number.POSITIVE_INFINITY;
    e.seek(12);
    expect(e.getTelemetry().currentTime).toBe(12);
  });

  it('togglePlay and seek are inert outside file mode', async () => {
    const e = await micEngine();
    expect(e.togglePlay()).toBe(false);
    e.seek(5);
    expect(e.getTelemetry().currentTime).toBe(0);
  });

  it('records playback resume failures from togglePlay', async () => {
    const e = new AudioReactiveEngine();
    await e.startAudioFile(audioFile());
    const audio = (e as unknown as { audioEl: FakeAudio }).audioEl;
    audio.paused = true;
    audio.play.mockRejectedValueOnce(new Error('blocked'));
    lastContext().state = 'suspended';
    resumeFails = true;
    e.togglePlay();
    await new Promise((r) => setTimeout(r, 0));
    expect(e.getLastError()).toBe('blocked');
  });

  it('startAudioFile failure resets state and classifies the error', async () => {
    const e = new AudioReactiveEngine();
    URL.createObjectURL = vi.fn(() => {
      throw new DOMException('', 'NotSupportedError');
    });
    expect(await e.startAudioFile(audioFile('bad.xyz'))).toBe(false);
    expect(e.getLastError()).toMatch(/not supported/);
    expect(e.mode).toBe('off');
    URL.createObjectURL = vi.fn(() => {
      // eslint-disable-next-line @typescript-eslint/only-throw-error -- non-Error rejections are what this case exercises
      throw undefined;
    });
    await e.startAudioFile(audioFile('bad.xyz'));
    expect(e.getLastError()).toBe('Failed to load or play audio file "bad.xyz".');
  });

  it('file mode without a monitor gain connects straight to the destination', async () => {
    const e = new AudioReactiveEngine();
    await e.startAudioFile(audioFile());
    (e as unknown as { monitorGain: null }).monitorGain = null;
    await e.startAudioFile(audioFile());
    expect(e.mode).toBe('file');
  });

  it('setVolume clamps and applies to the monitor gain', async () => {
    const e = new AudioReactiveEngine();
    e.setVolume(0.4);
    expect(e.getTelemetry().volume).toBe(0.4);
    await e.startAudioFile(audioFile());
    e.setVolume(7);
    expect(lastContext().gain.gain.value).toBe(1);
    e.setVolume(-1);
    expect(lastContext().gain.gain.value).toBe(0);
    e.setVolume(Number.NaN);
    expect(e.getTelemetry().volume).toBe(1);
  });

  it('stop releases the mic tracks, revokes blob URLs and tolerates disconnect errors', async () => {
    const e = await micEngine();
    lastContext().source.disconnect.mockImplementation(() => {
      throw new Error('already');
    });
    e.stop();
    expect(track.stop).toHaveBeenCalled();
    expect(e.mode).toBe('off');
    expect(e.label).toBeNull();
    const f = new AudioReactiveEngine();
    await f.startAudioFile(audioFile());
    f.stop();
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:fake');
  });

  it('dispose closes the context and swallows teardown errors', async () => {
    const e = await micEngine();
    const ctx = lastContext();
    ctx.gain.disconnect.mockImplementation(() => {
      throw new Error('x');
    });
    ctx.analyser!.disconnect.mockImplementation(() => {
      throw new Error('y');
    });
    ctx.close.mockRejectedValueOnce(new Error('closed'));
    e.dispose();
    await Promise.resolve();
    expect(ctx.close).toHaveBeenCalled();
    expect(e.getAudioStream()).toBeNull();
    e.dispose();
  });
});

describe('AudioReactiveEngine: band mapping and smoothing', () => {
  // 48 kHz / 2048 => 23.4375 Hz per bin: bass 20-250 Hz => bins 1..11, mid => 11..85, treble => 85..683.
  it('maps energy to the right band at 48 kHz', async () => {
    const e = await micEngine();
    spectrum = (i) => (i >= 1 && i < 11 ? 255 : 0);
    for (let k = 0; k < 60; k++) e.sample(1, 1 / 60);
    const t = e.getTelemetry();
    expect(t.bass).toBeGreaterThan(0.95);
    expect(t.mid).toBe(0);
    expect(t.treble).toBe(0);

    spectrum = (i) => (i >= 11 && i < 85 ? 255 : 0);
    for (let k = 0; k < 90; k++) e.sample(1, 1 / 60);
    expect(e.getTelemetry().mid).toBeGreaterThan(0.95);

    spectrum = (i) => (i >= 85 && i < 683 ? 128 : 0);
    for (let k = 0; k < 90; k++) e.sample(1, 1 / 60);
    const t3 = e.getTelemetry();
    expect(t3.treble).toBeGreaterThan(0.45);
    expect(t3.treble).toBeLessThan(0.55);
  });

  it('sample returns the smoothed [bass, mid, treble] and applies gain with a 1.5 cap', async () => {
    const e = await micEngine();
    spectrum = () => 255;
    let out: number[] = [];
    for (let k = 0; k < 120; k++) out = e.sample(4, 1 / 60);
    expect(out).toHaveLength(3);
    expect(out[0]).toBeLessThanOrEqual(1.5);
    expect(out[0]).toBeGreaterThan(1.4);
    const f = await micEngine();
    for (let k = 0; k < 120; k++) f.sample(Number.NaN, 1 / 60);
    expect(f.getTelemetry().bass).toBeGreaterThan(0.95);
    expect(f.getTelemetry().bass).toBeLessThanOrEqual(1.0001);
  });

  it('smoothing is frame-rate independent', async () => {
    spectrum = () => 255;
    const a = await micEngine();
    for (let k = 0; k < 6; k++) a.sample(1, 1 / 60);
    const b = await micEngine();
    for (let k = 0; k < 12; k++) b.sample(1, 1 / 120);
    expect(a.getTelemetry().bass).toBeCloseTo(b.getTelemetry().bass, 5);
  });

  it('bad dt values fall back to 1/60 and large dt is capped at 0.25 s', async () => {
    spectrum = () => 255;
    const a = await micEngine();
    a.sample(1, Number.NaN);
    const b = await micEngine();
    b.sample(1, 1 / 60);
    expect(a.getTelemetry().bass).toBeCloseTo(b.getTelemetry().bass, 8);
    const c = await micEngine();
    c.sample(1, 100);
    const d = await micEngine();
    d.sample(1, 0.25);
    expect(c.getTelemetry().bass).toBeCloseTo(d.getTelemetry().bass, 8);
  });

  it('fills the 16 bar spectrum and caps level at 1', async () => {
    const e = await micEngine();
    spectrum = () => 255;
    for (let k = 0; k < 120; k++) e.sample(3, 1 / 60);
    const t = e.getTelemetry();
    expect(t.spectrum.every((v) => v > 0.9 && v <= 1)).toBe(true);
    expect(t.level).toBe(1);
  });

  it('decays toward zero once the source is stopped', async () => {
    const e = await micEngine();
    spectrum = () => 255;
    for (let k = 0; k < 60; k++) e.sample(1, 1 / 60);
    const loud = e.getTelemetry().bass;
    e.stop();
    expect(e.getTelemetry().bass).toBe(0);
    // sample() on an idle engine keeps decaying whatever is left
    const idle = new AudioReactiveEngine();
    (idle as unknown as { smoothBass: number }).smoothBass = loud;
    (idle as unknown as { beatPulse: number }).beatPulse = 1;
    const out = idle.sample(1, 1 / 60);
    expect(out[0]).toBeLessThan(loud);
    expect(out[0]).toBeCloseTo(loud * Math.exp(-10 / 60), 6);
    for (let k = 0; k < 120; k++) idle.sample(1, 1 / 60);
    expect(idle.getTelemetry().beatPulse).toBe(0);
  });

  it('works on other sample rates (44.1 kHz, 8 kHz) and a zero rate falls back to 48 kHz', async () => {
    for (const sr of [44100, 8000, 0]) {
      sampleRate = sr;
      const e = await micEngine();
      spectrum = () => 200;
      for (let k = 0; k < 30; k++) e.sample(1, 1 / 60);
      const t = e.getTelemetry();
      expect(Number.isFinite(t.bass + t.mid + t.treble)).toBe(true);
      expect(t.bass).toBeGreaterThan(0.5);
    }
  });
});

describe('AudioReactiveEngine: beat detection and tempo', () => {
  /** A kick every `period` frames: a bass burst that is otherwise quiet. */
  async function kickTrain(frames: number, period: number, dt = 1 / 60) {
    const e = await micEngine();
    const beats: number[] = [];
    let frame = 0;
    spectrum = (i) => (i >= 1 && i < 20 && frame % period < 2 ? 255 : 10);
    for (; frame < frames; frame++) {
      e.sample(1, dt);
      if (e.getTelemetry().beat) beats.push(frame);
    }
    return { e, beats };
  }

  it('detects regular kicks, honours the 240 ms refractory window and estimates BPM', async () => {
    const { e, beats } = await kickTrain(60 * 20, 30); // a kick every 0.5 s = 120 BPM
    expect(beats.length).toBeGreaterThan(10);
    for (let i = 1; i < beats.length; i++) expect((beats[i] - beats[i - 1]) / 60).toBeGreaterThanOrEqual(0.24);
    expect(e.getTelemetry().bpm).toBeGreaterThanOrEqual(110);
    expect(e.getTelemetry().bpm).toBeLessThanOrEqual(130);
  });

  it('flags beat true with a full pulse, then lets the pulse decay', async () => {
    const { e, beats } = await kickTrain(60 * 6, 30);
    expect(beats.length).toBeGreaterThan(0);
    spectrum = () => 10;
    e.sample(1, 1 / 60);
    const t = e.getTelemetry();
    expect(t.beat).toBe(false);
    for (let k = 0; k < 200; k++) e.sample(1, 1 / 60);
    expect(e.getTelemetry().beatPulse).toBe(0);
  });

  it('silence never triggers a beat', async () => {
    const e = await micEngine();
    spectrum = () => 0;
    for (let k = 0; k < 600; k++) {
      e.sample(1, 1 / 60);
      expect(e.getTelemetry().beat).toBe(false);
    }
    expect(e.getTelemetry().bpm).toBe(0);
  });

  it('tapTempo derives the BPM from the median interval and locks auto-BPM', async () => {
    const e = new AudioReactiveEngine();
    let now = 10_000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    expect(e.tapTempo()).toBe(0);
    expect(e.getTelemetry().beat).toBe(true);
    expect(e.getTelemetry().beatPulse).toBe(1);
    for (let i = 0; i < 4; i++) {
      now += 500;
      e.tapTempo();
    }
    expect(e.getTelemetry().bpm).toBe(120);
    // a long pause resets the tap history
    now += 5000;
    expect(e.tapTempo()).toBe(120);
    now += 1000;
    expect(e.tapTempo()).toBe(60);
  });

  it('tapTempo keeps at most 8 taps and folds slow / fast tempos into 60-190', () => {
    const e = new AudioReactiveEngine();
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    e.tapTempo();
    for (let i = 0; i < 12; i++) {
      now += 200; // 300 BPM -> folded to 150
      e.tapTempo();
    }
    expect(e.getTelemetry().bpm).toBe(150);
    const slow = new AudioReactiveEngine();
    now = 1000;
    slow.tapTempo();
    now += 2400; // 25 BPM -> folded to 100
    slow.tapTempo();
    expect(slow.getTelemetry().bpm).toBe(100);
  });

  it('tapTempo falls back to Date.now when performance is unavailable', () => {
    const e = new AudioReactiveEngine();
    vi.stubGlobal('performance', undefined);
    expect(() => e.tapTempo()).not.toThrow();
  });
});

describe('extractOfflineAudioBands', () => {
  function sineBuffer(freq: number, seconds: number, sr = 48000, channels = 1, amp = 0.9) {
    const length = Math.floor(seconds * sr);
    const data = Array.from({ length: channels }, () => {
      const c = new Float32Array(length);
      for (let i = 0; i < length; i++) c[i] = amp * Math.sin((2 * Math.PI * freq * i) / sr);
      return c;
    });
    return { length, sampleRate: sr, numberOfChannels: channels, getChannelData: (c: number) => data[c] };
  }

  it('returns a frame per output frame with bass energy for a 100 Hz tone', async () => {
    decodeBuffer = sineBuffer(100, 1);
    const frames = await extractOfflineAudioBands(audioFile(), 30, 1);
    expect(frames).toHaveLength(30);
    const last = frames[frames.length - 1];
    expect(last.bass).toBeGreaterThan(last.mid);
    expect(last.bass).toBeGreaterThan(last.treble);
    expect(last.level).toBeLessThanOrEqual(1);
    expect(lastContext().close).toHaveBeenCalled();
  });

  it('puts a 5 kHz tone in the treble band and mixes stereo down', async () => {
    decodeBuffer = sineBuffer(5000, 1, 44100, 2);
    const frames = await extractOfflineAudioBands(audioFile(), 24, 1);
    const last = frames[frames.length - 1];
    expect(last.treble).toBeGreaterThan(last.bass);
    expect(last.treble).toBeGreaterThan(last.mid);
  });

  it('is deterministic and detects onsets as a decaying beat pulse', async () => {
    const sr = 48000;
    const length = sr * 6;
    const c = new Float32Array(length);
    for (let i = 0; i < length; i++) {
      const tBeat = (i / sr) % 0.5;
      c[i] = tBeat < 0.06 ? 0.95 * Math.sin((2 * Math.PI * 80 * i) / sr) : 0;
    }
    decodeBuffer = { length, sampleRate: sr, numberOfChannels: 1, getChannelData: () => c };
    const a = await extractOfflineAudioBands(audioFile(), 30, 6);
    const b = await extractOfflineAudioBands(audioFile(), 30, 6);
    expect(a).toEqual(b);
    expect(a.some((f) => f.beat === 1)).toBe(true);
    expect(a.every((f) => f.beat >= 0 && f.beat <= 1)).toBe(true);
    expect(a.some((f) => f.beat > 0 && f.beat < 1)).toBe(true);
  });

  it('handles empty buffers, invalid fps / duration and a missing sample rate', async () => {
    decodeBuffer = { length: 0, sampleRate: 48000, numberOfChannels: 1, getChannelData: () => new Float32Array(0) };
    const empty = await extractOfflineAudioBands(audioFile(), 30, 2);
    expect(empty).toHaveLength(60);
    expect(empty.every((f) => f.bass === 0 && f.beat === 0)).toBe(true);
    expect(await extractOfflineAudioBands(audioFile(), Number.NaN, Number.NaN)).toHaveLength(1);
    decodeBuffer = { ...sineBuffer(200, 0.2), sampleRate: 0 };
    expect(await extractOfflineAudioBands(audioFile(), 10, 1)).toHaveLength(10);
  });

  it('closes the decode context even when decoding fails and tolerates close errors', async () => {
    const orig = FakeAudioContext.prototype.decodeAudioData;
    FakeAudioContext.prototype.decodeAudioData = () => Promise.reject(new Error('bad data'));
    try {
      class RejectingClose extends FakeAudioContext {
        close = vi.fn(() => Promise.reject(new Error('close fail')));
      }
      (window as unknown as { AudioContext: unknown }).AudioContext = RejectingClose;
      await expect(extractOfflineAudioBands(audioFile(), 30, 1)).rejects.toThrow('bad data');
      expect(lastContext().close).toHaveBeenCalled();
    } finally {
      FakeAudioContext.prototype.decodeAudioData = orig;
    }
  });
});
