import type { AudioBufferSource } from 'mediabunny';
import { loadGifenc, loadMediabunny, type MediabunnyModule } from './exportCodecs';
import { logger } from './logger';
import { applyGifTransparency, type WebmAlphaCodec } from './transparentExport';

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
   * 1-bit transparency (ADR-010): `canvas` must carry straight alpha (the engine's transparent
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

export const WEBM_ALPHA_UNAVAILABLE_ERROR_IT =
  'Esportazione WebM con alpha non disponibile in questo browser (WebCodecs non supporta la codifica VP9/VP8). Usa PNG Seq .ZIP oppure GIF con trasparenza.';

const MP4_UNAVAILABLE_ERROR_IT =
  'Esportazione MP4 offline non disponibile in questo browser (WebCodecs VideoEncoder H.264/AVC non supportato). Usa il registratore WebM live oppure l’esportazione GIF animata.';

function createAbortError(): DOMException {
  return new DOMException('Esportazione annullata dall’utente.', 'AbortError');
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

/**
 * Deterministically steps the WebGL canvas frame-by-frame and encodes an offline
 * H.264/AVC MP4 video (with optional AAC/Opus audio muxing) using `mediabunny` + WebCodecs.
 */
export async function exportOfflineMp4(options: OfflineMp4ExportOptions): Promise<Blob> {
  const { canvas, stepFrame, durationSec, fps, audioFile, onProgress, signal } = options;

  throwIfAborted(signal);

  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    throw new Error(MP4_UNAVAILABLE_ERROR_IT);
  }

  if (!canvas || canvas.width <= 0 || canvas.height <= 0) {
    throw new Error(
      'Canvas non pronto per l’esportazione MP4 (dimensioni non valide). Assicurati che il viewport sia visibile e riprova.'
    );
  }

  const safeFps = Number.isFinite(fps) && fps > 0 ? fps : 30;
  const safeDuration = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 1;
  const dt = 1 / safeFps;
  const totalFrames = Math.max(1, Math.round(safeDuration * safeFps));

  // H.264 (AVC) requires even width and height (YUV 4:2:0).
  const evenWidth = Math.max(2, canvas.width - (canvas.width % 2));
  const evenHeight = Math.max(2, canvas.height - (canvas.height % 2));
  const needsEvenStaging = evenWidth !== canvas.width || evenHeight !== canvas.height;

  // Load the on-demand encoder chunk (ADR-009): nothing below may run without it.
  const mb = await loadMediabunny();
  throwIfAborted(signal);

  let avcSupported: boolean;
  try {
    avcSupported = await mb.canEncodeVideo('avc', {
      width: evenWidth,
      height: evenHeight,
      quality: mb.QUALITY_HIGH,
      frameRate: safeFps,
    });
  } catch (err) {
    // Feature probe only: treat as unsupported and let the user-facing MP4_UNAVAILABLE error below explain it.
    log.debug('canEncodeVideo probe threw, treating AVC as unsupported', err);
    avcSupported = false;
  }

  if (!avcSupported) {
    throw new Error(MP4_UNAVAILABLE_ERROR_IT);
  }

  let sourceCanvas: HTMLCanvasElement = canvas;
  let stagingCtx: CanvasRenderingContext2D | null = null;

  if (needsEvenStaging) {
    const stagingCanvas = document.createElement('canvas');
    stagingCanvas.width = evenWidth;
    stagingCanvas.height = evenHeight;
    stagingCtx = stagingCanvas.getContext('2d');
    if (!stagingCtx) {
      throw new Error(
        'Impossibile inizializzare il canvas 2D di appoggio per l’esportazione MP4. Usa il registratore WebM live o l’esportazione GIF.'
      );
    }
    sourceCanvas = stagingCanvas;
  }

  let preparedAudio: PreparedAudioTrack | null = null;
  if (audioFile) {
    try {
      preparedAudio = await prepareMuxAudioTrack(mb, audioFile, safeDuration);
    } catch (audioErr) {
      log.warn('Audio decode/probe failed, continuing video-only', audioErr);
      preparedAudio = null;
    }
    throwIfAborted(signal);
  }

  let target = new mb.BufferTarget();
  let output = new mb.Output({
    format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }),
    target,
  });

  let videoSource = new mb.CanvasSource(sourceCanvas, {
    codec: 'avc',
    quality: mb.QUALITY_HIGH,
  });

  output.addVideoTrack(videoSource, { frameRate: safeFps });

  let audioSource: AudioBufferSource | null = null;
  if (preparedAudio) {
    try {
      audioSource = new mb.AudioBufferSource({
        codec: preparedAudio.codec,
        quality: mb.QUALITY_HIGH,
        ...(preparedAudio.resampleRate
          ? { transform: { sampleRate: preparedAudio.resampleRate } }
          : {}),
      });
      output.addAudioTrack(audioSource);
    } catch (audioErr) {
      log.warn('Failed to attach audio track, continuing video-only', audioErr);
      audioSource = null;
    }
  }

  onProgress?.(0);

  try {
    await output.start();

    // Feed trimmed AudioBuffer before stepping video frames so any runtime WebCodecs
    // AudioEncoder failure can safely fall back to video-only without advancing simulation.
    if (audioSource && preparedAudio) {
      try {
        await audioSource.add(preparedAudio.buffer);
        audioSource.close();
      } catch (audioErr) {
        if (signal?.aborted || isAbortError(audioErr)) {
          throw createAbortError();
        }
        log.warn('Audio encoding failed at runtime, falling back to video-only MP4', audioErr);
        if (output.state !== 'finalized' && output.state !== 'canceled') {
          await output.cancel().catch(cancelFailed);
        }
        target = new mb.BufferTarget();
        output = new mb.Output({
          format: new mb.Mp4OutputFormat({ fastStart: 'in-memory' }),
          target,
        });
        videoSource = new mb.CanvasSource(sourceCanvas, {
          codec: 'avc',
          quality: mb.QUALITY_HIGH,
        });
        output.addVideoTrack(videoSource, { frameRate: safeFps });
        audioSource = null;
        await output.start();
      }
    }

    for (let i = 0; i < totalFrames; i++) {
      throwIfAborted(signal);

      // Step simulation and render immediately before capturing the WebGL buffer.
      stepFrame(dt);

      if (stagingCtx) {
        stagingCtx.drawImage(canvas, 0, 0, evenWidth, evenHeight);
      }

      const timestampSec = i * dt;
      await videoSource.add(timestampSec, dt);

      onProgress?.(clampProgress(((i + 1) / totalFrames) * 95));

      // Keep UI responsive during long offline renders.
      if ((i + 1) % 2 === 0) {
        await yieldToEventLoop();
      }
    }

    throwIfAborted(signal);

    videoSource.close();
    await output.finalize();

    if (!target.buffer) {
      throw new Error(
        'Codifica MP4 terminata senza dati video validi. Prova a usare il registratore WebM live oppure l’esportazione GIF animata.'
      );
    }

    onProgress?.(100);
    return new Blob([target.buffer], { type: 'video/mp4' });
  } catch (err) {
    if (output.state !== 'finalized' && output.state !== 'canceled') {
      await output.cancel().catch(cancelFailed);
    }

    if (signal?.aborted || isAbortError(err)) {
      throw createAbortError();
    }

    const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
    throw new Error(
      `Errore durante la codifica MP4 offline con WebCodecs H.264/AVC${detail}. Usa il registratore WebM live oppure l’esportazione GIF animata.`,
      { cause: err }
    );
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
      'Canvas non pronto per l’esportazione GIF (dimensioni non valide). Assicurati che il viewport sia visibile e riprova.'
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
    throw new Error('Impossibile creare il contesto 2D per la generazione della GIF animata.');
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

/**
 * Deterministically steps the transparent export canvas frame-by-frame and encodes a WebM with an
 * alpha channel (VP9, falling back to VP8) through `mediabunny` `alpha: 'keep'` (ADR-010): mediabunny encodes the alpha plane with a second
 * encoder and muxes it as WebM BlockAdditions, so native WebCodecs alpha support is not required.
 * Video only: the alpha WebM is meant for compositing, audio stays in the MP4 path.
 */
export async function exportOfflineWebmAlpha(options: OfflineWebmAlphaExportOptions): Promise<Blob> {
  const { canvas, stepFrame, durationSec, fps, onProgress, signal } = options;

  throwIfAborted(signal);

  if (typeof VideoEncoder === 'undefined' || typeof VideoFrame === 'undefined') {
    throw new Error(WEBM_ALPHA_UNAVAILABLE_ERROR_IT);
  }
  if (!canvas || canvas.width <= 0 || canvas.height <= 0) {
    throw new Error(
      'Canvas non pronto per l’esportazione WebM (dimensioni non valide). Assicurati che il viewport sia visibile e riprova.'
    );
  }

  const safeFps = Number.isFinite(fps) && fps > 0 ? fps : 30;
  const safeDuration = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 1;
  const dt = 1 / safeFps;
  const totalFrames = Math.max(1, Math.round(safeDuration * safeFps));

  // VP8/VP9 use 4:2:0 chroma: even dimensions avoid encoder rejections, as for MP4.
  const evenWidth = Math.max(2, canvas.width - (canvas.width % 2));
  const evenHeight = Math.max(2, canvas.height - (canvas.height % 2));
  const needsEvenStaging = evenWidth !== canvas.width || evenHeight !== canvas.height;

  const mb = await loadMediabunny();
  throwIfAborted(signal);

  let codec: WebmAlphaCodec | null = null;
  for (const candidate of ['vp9', 'vp8'] as const) {
    const ok = await mb
      .canEncodeVideo(candidate, {
        width: evenWidth,
        height: evenHeight,
        quality: mb.QUALITY_HIGH,
        frameRate: safeFps,
        alpha: 'keep',
      })
      .catch(probeFailed);
    if (ok) {
      codec = candidate;
      break;
    }
  }
  if (!codec) {
    throw new Error(WEBM_ALPHA_UNAVAILABLE_ERROR_IT);
  }

  let sourceCanvas: HTMLCanvasElement = canvas;
  let stagingCtx: CanvasRenderingContext2D | null = null;
  if (needsEvenStaging) {
    const stagingCanvas = document.createElement('canvas');
    stagingCanvas.width = evenWidth;
    stagingCanvas.height = evenHeight;
    stagingCtx = stagingCanvas.getContext('2d');
    if (!stagingCtx) {
      throw new Error('Impossibile inizializzare il canvas 2D di appoggio per l’esportazione WebM.');
    }
    sourceCanvas = stagingCanvas;
  }

  const target = new mb.BufferTarget();
  const output = new mb.Output({ format: new mb.WebMOutputFormat(), target });
  const videoSource = new mb.CanvasSource(sourceCanvas, {
    codec,
    quality: mb.QUALITY_HIGH,
    alpha: 'keep',
  });
  output.addVideoTrack(videoSource, { frameRate: safeFps });

  onProgress?.(0);

  try {
    await output.start();

    for (let i = 0; i < totalFrames; i++) {
      throwIfAborted(signal);
      stepFrame(dt);
      if (stagingCtx) {
        stagingCtx.clearRect(0, 0, evenWidth, evenHeight);
        stagingCtx.drawImage(canvas, 0, 0, evenWidth, evenHeight);
      }
      await videoSource.add(i * dt, dt);
      onProgress?.(clampProgress(((i + 1) / totalFrames) * 95));
      if ((i + 1) % 2 === 0) {
        await yieldToEventLoop();
      }
    }

    throwIfAborted(signal);
    videoSource.close();
    await output.finalize();

    if (!target.buffer) {
      throw new Error('Codifica WebM terminata senza dati video validi.');
    }
    onProgress?.(100);
    return new Blob([target.buffer], { type: 'video/webm' });
  } catch (err) {
    if (output.state !== 'finalized' && output.state !== 'canceled') {
      await output.cancel().catch(cancelFailed);
    }
    if (signal?.aborted || isAbortError(err)) {
      throw createAbortError();
    }
    const detail = err instanceof Error && err.message ? ` (${err.message})` : '';
    throw new Error(`Errore durante la codifica WebM con alpha${detail}. Usa PNG Seq .ZIP oppure GIF con trasparenza.`, {
      cause: err,
    });
  }
}
