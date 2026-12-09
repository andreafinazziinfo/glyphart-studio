import type { AudioBufferSource } from 'mediabunny';
import { loadGifenc, loadMediabunny, type MediabunnyModule } from './exportCodecs';
import { logger } from './logger';
import { applyGifTransparency, type WebmAlphaCodec } from './transparentExport';
import { t } from '../i18n/i18n';

const log = logger.scope('export');

/** `canEncode*` probes reject on unsupported configs: that is a normal 'no' answer, not an error. */
const probeFailed = (err: unknown): false => {
  log.debug('encoder capability probe rejected', err);
  return false;
};

/** Cancelling a half-written output during cleanup may fail if it already ended: safe to ignore. */
const cancelFailed = (err: unknown): void => {
  log.debug('output.cancel() during cleanup failed', err);
};

export interface OfflineMp4ExportOptions {
  canvas: HTMLCanvasElement;
  stepFrame: (dt: number) => void;
  durationSec: number;
  fps: number;
  audioFile?: File | null;
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
}

export interface AnimatedGifExportOptions {
  canvas: HTMLCanvasElement;
  stepFrame: (dt: number) => void;
  durationSec: number;
  fps: number;
  width?: number;
  /**
   * 1-bit transparency (ADR-011): `canvas` must carry straight alpha (the engine's transparent
   * export canvas). Pixels with alpha < 50% use a reserved transparent palette index.
   */
  transparent?: boolean;
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
}

export interface OfflineWebmAlphaExportOptions {
  /** Straight-alpha source: the engine's transparent export canvas. */
  canvas: HTMLCanvasElement;
  stepFrame: (dt: number) => void;
  durationSec: number;
  fps: number;
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
}

/** User-facing (UI language) message when the browser cannot encode WebM with alpha. */
export const webmAlphaUnavailableMessage = (): string => t('exporter.webmAlphaUnavailable');

const mp4UnavailableMessage = (): string => t('exporter.mp4Unavailable');

function createAbortError(): DOMException {
  return new DOMException('Export cancelled by the user.', 'AbortError');
}

function isAbortError(err: unknown): boolean {
  return (
    (err instanceof DOMException && err.name === 'AbortError') ||
    (err instanceof Error && err.name === 'AbortError')
  );
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw createAbortError();
  }
}

function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

function clampProgress(pct: number): number {
  return Math.max(0, Math.min(100, Math.round(pct)));
}

interface PreparedAudioTrack {
  buffer: AudioBuffer;
  codec: 'aac' | 'opus';
  resampleRate?: number;
}

async function prepareMuxAudioTrack(
  mb: MediabunnyModule,
  audioFile: File,
  durationSec: number
): Promise<PreparedAudioTrack | null> {
  if (typeof AudioEncoder === 'undefined') {
    return null;
  }

  const AudioCtx =
    typeof AudioContext !== 'undefined'
      ? AudioContext
      : (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;

  if (!AudioCtx) {
    return null;
  }

  const audioCtx = new AudioCtx();
  try {
    const arrayBuffer = await audioFile.arrayBuffer();
    const decoded = await audioCtx.decodeAudioData(arrayBuffer.slice(0));
    if (!decoded || decoded.length <= 0 || decoded.numberOfChannels <= 0) {
      return null;
    }

    const targetFrames = Math.min(
      decoded.length,
      Math.max(1, Math.round(durationSec * decoded.sampleRate))
    );

    let trimmed: AudioBuffer;
    if (decoded.length > targetFrames) {
      trimmed = audioCtx.createBuffer(
        decoded.numberOfChannels,
        targetFrames,
        decoded.sampleRate
      );
      for (let ch = 0; ch < decoded.numberOfChannels; ch++) {
        const channelData = decoded.getChannelData(ch);
        trimmed.getChannelData(ch).set(channelData.subarray(0, targetFrames));
      }
    } else {
      trimmed = decoded;
    }

    const numberOfChannels = Math.max(1, Math.min(2, trimmed.numberOfChannels));
    const sampleRate = Math.round(trimmed.sampleRate);

    if (
      await mb.canEncodeAudio('aac', {
        numberOfChannels,
        sampleRate,
        quality: mb.QUALITY_HIGH,
      }).catch(probeFailed)
    ) {
      return { buffer: trimmed, codec: 'aac' };
    }

    if (
      await mb.canEncodeAudio('opus', {
        numberOfChannels,
        sampleRate,
        quality: mb.QUALITY_HIGH,
      }).catch(probeFailed)
    ) {
      return { buffer: trimmed, codec: 'opus' };
    }

    if (
      sampleRate !== 48000 &&
      (await mb.canEncodeAudio('opus', {
        numberOfChannels,
        sampleRate: 48000,
        quality: mb.QUALITY_HIGH,
      }).catch(probeFailed))
    ) {
      return { buffer: trimmed, codec: 'opus', resampleRate: 48000 };
    }

    return null;
  } catch (err) {
    log.warn('Audio muxing skipped (decode/probe fallback)', err);
    return null;
  } finally {
    await audioCtx.close().catch((closeErr: unknown) => {
      // Decode context already closed: nothing left to release.
      log.debug('audio decode context close failed', closeErr);
    });
  }
}

interface FrameTiming {
  safeFps: number;
  safeDuration: number;
  dt: number;
  totalFrames: number;
}

function resolveTiming(fps: number, durationSec: number): FrameTiming {
  const safeFps = Number.isFinite(fps) && fps > 0 ? fps : 30;
  const safeDuration = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 1;
  return {
    safeFps,
    safeDuration,
    dt: 1 / safeFps,
    totalFrames: Math.max(1, Math.round(safeDuration * safeFps)),
  };
}

function isCanvasReady(canvas: HTMLCanvasElement | null | undefined): canvas is HTMLCanvasElement {
  return Boolean(canvas) && canvas!.width > 0 && canvas!.height > 0;
}

interface StagingSurface {
  sourceCanvas: HTMLCanvasElement;
  stagingCtx: CanvasRenderingContext2D | null;
  evenWidth: number;
  evenHeight: number;
}

/**
 * H.264 and VP8/VP9 use 4:2:0 chroma, so the encoder needs even dimensions: odd canvases are copied
 * through an even-sized 2D staging canvas.
 */
function evenDimensions(canvas: HTMLCanvasElement): { evenWidth: number; evenHeight: number } {
  return {
    evenWidth: Math.max(2, canvas.width - (canvas.width % 2)),
    evenHeight: Math.max(2, canvas.height - (canvas.height % 2)),
  };
}

function createStagingSurface(
  canvas: HTMLCanvasElement,
  dims: { evenWidth: number; evenHeight: number },
  stagingErrorKey: 'exporter.mp4Staging' | 'exporter.webmStaging'
): StagingSurface {
  const { evenWidth, evenHeight } = dims;
  if (evenWidth === canvas.width && evenHeight === canvas.height) {
    return { sourceCanvas: canvas, stagingCtx: null, evenWidth, evenHeight };
  }
  const stagingCanvas = document.createElement('canvas');
  stagingCanvas.width = evenWidth;
  stagingCanvas.height = evenHeight;
  const stagingCtx = stagingCanvas.getContext('2d');
  if (!stagingCtx) {
    throw new Error(t(stagingErrorKey));
  }
  return { sourceCanvas: stagingCanvas, stagingCtx, evenWidth, evenHeight };
}

interface VideoFrameLoopOptions {
  canvas: HTMLCanvasElement;
  staging: StagingSurface;
  videoSource: { add(timestampSec: number, durationSec: number): Promise<void> };
  stepFrame: (dt: number) => void;
  timing: FrameTiming;
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
  /** WebM: clear the staging canvas first so transparent pixels do not keep earlier frames. */
  clearStaging: boolean;
}

/** Steps the simulation and feeds one video sample per frame (progress tops out at 95%, finalize adds the rest). */
async function encodeVideoFrames(opts: VideoFrameLoopOptions): Promise<void> {
  const { canvas, staging, videoSource, stepFrame, timing, onProgress, signal, clearStaging } = opts;
  const { dt, totalFrames } = timing;
  const { stagingCtx, evenWidth, evenHeight } = staging;

  for (let i = 0; i < totalFrames; i++) {
    throwIfAborted(signal);

    // Step simulation and render immediately before capturing the WebGL buffer.
    stepFrame(dt);

    if (stagingCtx) {
      if (clearStaging) stagingCtx.clearRect(0, 0, evenWidth, evenHeight);
      stagingCtx.drawImage(canvas, 0, 0, evenWidth, evenHeight);
    }

    await videoSource.add(i * dt, dt);

    onProgress?.(clampProgress(((i + 1) / totalFrames) * 95));

    // Keep UI responsive during long offline renders.
    if ((i + 1) % 2 === 0) {
      await yieldToEventLoop();
    }
  }
}

/** Cancels a half-written output, then rethrows as AbortError or as the localized failure message. */
async function failExport(
  err: unknown,
  output: { state: string; cancel(): Promise<void> },
  signal: AbortSignal | undefined,
  failedKey: 'exporter.mp4Failed' | 'exporter.webmFailed'
): Promise<never> {
  if (output.state !== 'finalized' && output.state !== 'canceled') {
    await output.cancel().catch(cancelFailed);
  }
  if (signal?.aborted || isAbortError(err)) {
    throw createAbortError();
  }
  const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
  throw new Error(t(failedKey, { detail }), { cause: err });
}

async function probeAvcSupport(
  mb: MediabunnyModule,
  dims: { evenWidth: number; evenHeight: number },
  frameRate: number
): Promise<boolean> {
  try {
    return await mb.canEncodeVideo('avc', {
      width: dims.evenWidth,
      height: dims.evenHeight,
      quality: mb.QUALITY_HIGH,
      frameRate,
    });
  } catch (err) {
    // Feature probe only: treat as unsupported and let the user-facing MP4_UNAVAILABLE error explain it.
    log.debug('canEncodeVideo probe threw, treating AVC as unsupported', err);
    return false;
  }
}

async function prepareAudioOrSkip(
  mb: MediabunnyModule,
  audioFile: File | null | undefined,
  durationSec: number,
  signal?: AbortSignal
): Promise<PreparedAudioTrack | null> {
  if (!audioFile) return null;
  let prepared: PreparedAudioTrack | null = null;
  try {
    prepared = await prepareMuxAudioTrack(mb, audioFile, durationSec);
  } catch (audioErr) {
    log.warn('Audio decode/probe failed, continuing video-only', audioErr);
  }
  throwIfAborted(signal);
  return prepared;
}

interface Mp4Pipeline {
  target: InstanceType<MediabunnyModule['BufferTarget']>;
  output: InstanceType<MediabunnyModule['Output']>;
  videoSource: InstanceType<MediabunnyModule['CanvasSource']>;
}

function createMp4Pipeline(mb: MediabunnyModule, sourceCanvas: HTMLCanvasElement, frameRate: number): Mp4Pipeline {
  const target = new mb.BufferTarget();
  const output = new mb.Output({
    format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }),
    target,
  });
  const videoSource = new mb.CanvasSource(sourceCanvas, {
    codec: 'avc',
    quality: mb.QUALITY_HIGH,
  });
  output.addVideoTrack(videoSource, { frameRate });
  return { target, output, videoSource };
}

function attachAudioTrack(
  mb: MediabunnyModule,
  output: Mp4Pipeline['output'],
  prepared: PreparedAudioTrack | null
): AudioBufferSource | null {
  if (!prepared) return null;
  try {
    const audioSource = new mb.AudioBufferSource({
      codec: prepared.codec,
      quality: mb.QUALITY_HIGH,
      ...(prepared.resampleRate ? { transform: { sampleRate: prepared.resampleRate } } : {}),
    });
    output.addAudioTrack(audioSource);
    return audioSource;
  } catch (audioErr) {
    log.warn('Failed to attach audio track, continuing video-only', audioErr);
    return null;
  }
}

/**
 * Feeds the trimmed AudioBuffer before any video frame so a runtime WebCodecs AudioEncoder failure can
 * fall back to a fresh video-only pipeline (swapped into `pipeline`) without advancing the simulation.
 */
async function feedAudioOrFallback(
  mb: MediabunnyModule,
  pipeline: Mp4Pipeline,
  audioSource: AudioBufferSource,
  prepared: PreparedAudioTrack,
  sourceCanvas: HTMLCanvasElement,
  frameRate: number,
  signal?: AbortSignal
): Promise<void> {
  try {
    await audioSource.add(prepared.buffer);
    audioSource.close();
  } catch (audioErr) {
    if (signal?.aborted || isAbortError(audioErr)) {
      throw createAbortError();
    }
    log.warn('Audio encoding failed at runtime, falling back to video-only MP4', audioErr);
    if (pipeline.output.state !== 'finalized' && pipeline.output.state !== 'canceled') {
      await pipeline.output.cancel().catch(cancelFailed);
    }
    // Mutate in place so the caller's error cleanup targets the replacement output.
    Object.assign(pipeline, createMp4Pipeline(mb, sourceCanvas, frameRate));
    await pipeline.output.start();
  }
}

/**
 * Deterministically steps the WebGL canvas frame-by-frame and encodes an offline
 * H.264/AVC MP4 video (with optional AAC/Opus audio muxing) using `mediabunny` + WebCodecs.
 */
export async function exportOfflineMp4(options: OfflineMp4ExportOptions): Promise<Blob> {
  const { canvas, stepFrame, durationSec, fps, audioFile, onProgress, signal } = options;

  throwIfAborted(signal);

  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    throw new Error(mp4UnavailableMessage());
  }
  if (!isCanvasReady(canvas)) {
    throw new Error(t('exporter.canvasNotReady', { format: 'MP4' }));
  }

  const timing = resolveTiming(fps, durationSec);
  const dims = evenDimensions(canvas);

  // Load the on-demand encoder chunk (ADR-009): nothing below may run without it.
  const mb = await loadMediabunny();
  throwIfAborted(signal);

  if (!(await probeAvcSupport(mb, dims, timing.safeFps))) {
    throw new Error(mp4UnavailableMessage());
  }

  const staging = createStagingSurface(canvas, dims, 'exporter.mp4Staging');
  const preparedAudio = await prepareAudioOrSkip(mb, audioFile, timing.safeDuration, signal);

  const pipeline = createMp4Pipeline(mb, staging.sourceCanvas, timing.safeFps);
  const audioSource = attachAudioTrack(mb, pipeline.output, preparedAudio);

  onProgress?.(0);

  try {
    await pipeline.output.start();

    if (audioSource && preparedAudio) {
      await feedAudioOrFallback(
        mb,
        pipeline,
        audioSource,
        preparedAudio,
        staging.sourceCanvas,
        timing.safeFps,
        signal
      );
    }

    await encodeVideoFrames({
      canvas,
      staging,
      videoSource: pipeline.videoSource,
      stepFrame,
      timing,
      onProgress,
      signal,
      clearStaging: false,
    });

    throwIfAborted(signal);

    pipeline.videoSource.close();
    await pipeline.output.finalize();

    if (!pipeline.target.buffer) {
      throw new Error(t('exporter.mp4Empty'));
    }

    onProgress?.(100);
    return new Blob([pipeline.target.buffer], { type: 'video/mp4' });
  } catch (err) {
    return failExport(err, pipeline.output, signal, 'exporter.mp4Failed');
  }
}

/**
 * Deterministically steps the WebGL canvas frame-by-frame, scales each frame to an
 * offscreen 2D canvas, quantizes to 128 colors with `gifenc`, and returns an animated GIF Blob.
 */
export async function exportAnimatedGif(options: AnimatedGifExportOptions): Promise<Blob> {
  const { canvas, stepFrame, durationSec, fps, width = 640, transparent = false, onProgress, signal } = options;

  throwIfAborted(signal);

  if (!canvas || canvas.width <= 0 || canvas.height <= 0) {
    throw new Error(
      t('exporter.canvasNotReady', { format: 'GIF' })
    );
  }

  const safeFps = Number.isFinite(fps) && fps > 0 ? fps : 15;
  const safeDuration = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 1;
  const dt = 1 / safeFps;
  const totalFrames = Math.max(1, Math.round(safeDuration * safeFps));
  const delayMs = Math.round(1000 / safeFps);

  const targetWidth = Math.max(16, Math.round(Number.isFinite(width) && width > 0 ? width : 640));
  const targetHeight = Math.max(16, Math.round((targetWidth * canvas.height) / canvas.width));

  // Load the on-demand GIF encoder chunk (ADR-009) before any frame is stepped.
  const { GIFEncoder, quantize, applyPalette } = await loadGifenc();
  throwIfAborted(signal);

  const offscreen = document.createElement('canvas');
  offscreen.width = targetWidth;
  offscreen.height = targetHeight;

  const ctx = offscreen.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    throw new Error(t('exporter.gifContext'));
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';

  const gif = GIFEncoder();

  onProgress?.(0);

  for (let i = 0; i < totalFrames; i++) {
    throwIfAborted(signal);

    // Step simulation and copy the rendered WebGL frame synchronously before yielding.
    stepFrame(dt);
    if (transparent) {
      // drawImage composites source-over: clear first or earlier frames would show through.
      ctx.clearRect(0, 0, targetWidth, targetHeight);
    }
    ctx.drawImage(canvas, 0, 0, targetWidth, targetHeight);

    const { data } = ctx.getImageData(0, 0, targetWidth, targetHeight);
    if (transparent) {
      // 127 colours + 1 reserved transparent entry; gifenc then disposes each frame to background.
      const palette = quantize(data, 127);
      const transparentIndex = palette.length;
      const index = applyGifTransparency(data, applyPalette(data, palette), transparentIndex);
      gif.writeFrame(index, targetWidth, targetHeight, {
        palette: [...palette, [0, 0, 0]],
        delay: delayMs,
        repeat: 0,
        transparent: true,
        transparentIndex,
      });
    } else {
      const palette = quantize(data, 128);
      const index = applyPalette(data, palette);

      gif.writeFrame(index, targetWidth, targetHeight, {
        palette,
        delay: delayMs,
        repeat: 0,
      });
    }

    onProgress?.(clampProgress(((i + 1) / totalFrames) * 98));

    // Yield to the event loop so UI progress updates remain smooth.
    await yieldToEventLoop();
  }

  throwIfAborted(signal);

  gif.finish();
  const bytes = gif.bytes();

  onProgress?.(100);
  return new Blob([bytes], { type: 'image/gif' });
}

async function pickWebmAlphaCodec(
  mb: MediabunnyModule,
  dims: { evenWidth: number; evenHeight: number },
  frameRate: number
): Promise<WebmAlphaCodec | null> {
  for (const candidate of ['vp9', 'vp8'] as const) {
    const ok = await mb
      .canEncodeVideo(candidate, {
        width: dims.evenWidth,
        height: dims.evenHeight,
        quality: mb.QUALITY_HIGH,
        frameRate,
        alpha: 'keep',
      })
      .catch(probeFailed);
    if (ok) return candidate;
  }
  return null;
}

/**
 * Deterministically steps the transparent export canvas frame-by-frame and encodes a WebM with an
 * alpha channel (VP9, falling back to VP8) through `mediabunny` `alpha: 'keep'` (ADR-011): mediabunny encodes the alpha plane with a second
 * encoder and muxes it as WebM BlockAdditions, so native WebCodecs alpha support is not required.
 * Video only: the alpha WebM is meant for compositing, audio stays in the MP4 path.
 */
export async function exportOfflineWebmAlpha(options: OfflineWebmAlphaExportOptions): Promise<Blob> {
  const { canvas, stepFrame, durationSec, fps, onProgress, signal } = options;

  throwIfAborted(signal);

  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    throw new Error(webmAlphaUnavailableMessage());
  }
  if (!isCanvasReady(canvas)) {
    throw new Error(t('exporter.canvasNotReady', { format: 'WebM' }));
  }

  const timing = resolveTiming(fps, durationSec);
  const dims = evenDimensions(canvas);

  const mb = await loadMediabunny();
  throwIfAborted(signal);

  const codec = await pickWebmAlphaCodec(mb, dims, timing.safeFps);
  if (!codec) {
    throw new Error(webmAlphaUnavailableMessage());
  }

  const staging = createStagingSurface(canvas, dims, 'exporter.webmStaging');

  const target = new mb.BufferTarget();
  const output = new mb.Output({ format: new mb.WebMOutputFormat(), target });
  const videoSource = new mb.CanvasSource(staging.sourceCanvas, {
    codec,
    quality: mb.QUALITY_HIGH,
    alpha: 'keep',
  });
  output.addVideoTrack(videoSource, { frameRate: timing.safeFps });

  onProgress?.(0);

  try {
    await output.start();

    await encodeVideoFrames({
      canvas,
      staging,
      videoSource,
      stepFrame,
      timing,
      onProgress,
      signal,
      clearStaging: true,
    });

    throwIfAborted(signal);
    videoSource.close();
    await output.finalize();

    if (!target.buffer) {
      throw new Error('Codifica WebM terminata senza dati video validi.');
    }
    onProgress?.(100);
    return new Blob([target.buffer], { type: 'video/webm' });
  } catch (err) {
    return failExport(err, output, signal, 'exporter.webmFailed');
  }
}
