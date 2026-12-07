import {
  AudioBufferSource,
  BufferTarget,
  CanvasSource,
  Mp4OutputFormat,
  Output,
  QUALITY_HIGH,
  canEncodeAudio,
  canEncodeVideo,
} from 'mediabunny';
// @ts-expect-error gifenc does not ship TypeScript declaration files
import { GIFEncoder as rawGIFEncoder, applyPalette as rawApplyPalette, quantize as rawQuantize } from 'gifenc';
import { logger } from './logger';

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

type GifColor = [number, number, number] | [number, number, number, number];
type GifPalette = GifColor[];

interface GifWriteFrameOptions {
  palette?: GifPalette | null;
  first?: boolean;
  transparent?: boolean;
  transparentIndex?: number;
  delay?: number;
  repeat?: number;
  colorDepth?: number;
  dispose?: number;
}

interface GifEncoderInstance {
  writeFrame: (index: Uint8Array, width: number, height: number, opts?: GifWriteFrameOptions) => void;
  finish: () => void;
  bytes: () => Uint8Array<ArrayBuffer>;
  bytesView: () => Uint8Array<ArrayBuffer>;
  reset: () => void;
}

const GIFEncoder = rawGIFEncoder as (opts?: {
  initialCapacity?: number;
  auto?: boolean;
}) => GifEncoderInstance;

const quantize = rawQuantize as (
  rgba: Uint8Array | Uint8ClampedArray,
  maxColors: number,
  options?: { format?: 'rgb565' | 'rgb444' | 'rgba4444' }
) => GifPalette;

const applyPalette = rawApplyPalette as (
  rgba: Uint8Array | Uint8ClampedArray,
  palette: GifPalette,
  format?: 'rgb565' | 'rgb444' | 'rgba4444'
) => Uint8Array;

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
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
}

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
      await canEncodeAudio('aac', {
        numberOfChannels,
        sampleRate,
        quality: QUALITY_HIGH,
      }).catch(probeFailed)
    ) {
      return { buffer: trimmed, codec: 'aac' };
    }

    if (
      await canEncodeAudio('opus', {
        numberOfChannels,
        sampleRate,
        quality: QUALITY_HIGH,
      }).catch(probeFailed)
    ) {
      return { buffer: trimmed, codec: 'opus' };
    }

    if (
      sampleRate !== 48000 &&
      (await canEncodeAudio('opus', {
        numberOfChannels,
        sampleRate: 48000,
        quality: QUALITY_HIGH,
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

  let avcSupported: boolean;
  try {
    avcSupported = await canEncodeVideo('avc', {
      width: evenWidth,
      height: evenHeight,
      quality: QUALITY_HIGH,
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
      preparedAudio = await prepareMuxAudioTrack(audioFile, safeDuration);
    } catch (audioErr) {
      log.warn('Audio decode/probe failed, continuing video-only', audioErr);
      preparedAudio = null;
    }
    throwIfAborted(signal);
  }

  let target = new BufferTarget();
  let output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
    target,
  });

  let videoSource = new CanvasSource(sourceCanvas, {
    codec: 'avc',
    quality: QUALITY_HIGH,
  });

  output.addVideoTrack(videoSource, { frameRate: safeFps });

  let audioSource: AudioBufferSource | null = null;
  if (preparedAudio) {
    try {
      audioSource = new AudioBufferSource({
        codec: preparedAudio.codec,
        quality: QUALITY_HIGH,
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
        target = new BufferTarget();
        output = new Output({
          format: new Mp4OutputFormat({ fastStart: 'in-memory' }),
          target,
        });
        videoSource = new CanvasSource(sourceCanvas, {
          codec: 'avc',
          quality: QUALITY_HIGH,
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
  const { canvas, stepFrame, durationSec, fps, width = 640, onProgress, signal } = options;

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
    ctx.drawImage(canvas, 0, 0, targetWidth, targetHeight);

    const { data } = ctx.getImageData(0, 0, targetWidth, targetHeight);
    const palette = quantize(data, 128);
    const index = applyPalette(data, palette);

    gif.writeFrame(index, targetWidth, targetHeight, {
      palette,
      delay: delayMs,
      repeat: 0,
    });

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
