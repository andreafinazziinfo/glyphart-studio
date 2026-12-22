import { useCallback, useMemo, useRef } from 'react';
import { hasKineticReveal, kineticRevealFrames, usesKineticText } from '../animation/textReveal/kineticReveal';
import { createDepthExportDriver, hasDepthParallax } from '../depth/presenter';
import type { DepthSession } from '../depth/depthSession';
import type { AsciiWebGLEngine } from '../engine/AsciiWebGLEngine';
import { extractOfflineAudioBands, type OfflineAudioBandFrame } from '../engine/AudioReactiveEngine';
import { sampleTimelineAt } from '../hooks/useTimeline';
import { t } from '../i18n/i18n';
import type { StudioConfig, TimelineKeyframe } from '../types/studio';
import type { AsciiGridFrame } from '../utils/ansiAndZipExporter';
import { EncoderLoadError } from '../utils/exportCodecs';
import { logger } from '../utils/logger';
import { runAll } from '../utils/runAll';
import type { SequenceExportKind } from '../utils/sceneSequence';
import type { ExportFrameOptions } from '../utils/transparentExport';
import { getWallpaperPreset, type WallpaperPresetId } from '../utils/wallpaperPresets';
import type { StudioRuntime } from './useStudioRuntime';

const log = logger.scope('app');

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function decodeDataUrlToBytes(dataUrl: string): Uint8Array<ArrayBuffer> {
  const comma = dataUrl.indexOf(',');
  if (comma < 0) return new Uint8Array(new ArrayBuffer(0));
  const binary = atob(dataUrl.slice(comma + 1));
  const buffer = new ArrayBuffer(binary.length);
  const out = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) out[i] = binary.charCodeAt(i);
  return out;
}

async function captureCanvasPngBytes(
  canvas: HTMLCanvasElement,
  engine: AsciiWebGLEngine
): Promise<Uint8Array<ArrayBuffer>> {
  const dataUrl = engine.capturePNG();
  if (dataUrl) return decodeDataUrlToBytes(dataUrl);
  if (typeof canvas.toBlob === 'function') {
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
    if (blob && blob.size > 0) return new Uint8Array(await blob.arrayBuffer());
  }
  return new Uint8Array(new ArrayBuffer(0));
}

/** The engine methods the timeline baking needs (a real engine or a test double). */
export type BakeableEngine = Pick<
  AsciiWebGLEngine,
  | 'beginExportSession'
  | 'setExportOrbit'
  | 'updateConfig'
  | 'setOfflineAudioOverride'
  | 'renderDeterministicFrame'
> &
  /** Optional so older test doubles stay valid; only used when the config has a text reveal. */
  Partial<Pick<AsciiWebGLEngine, 'setKineticRevealFrame' | 'setMediaElement'>>;

/**
 * Deterministic `stepFrame` that bakes the multi-track timeline AND offline audio FFT bands into
 * offline exports. It opens an export session on the engine (TD-071), so the frames never depend on
 * what the live preview drew before; `restore` puts config and preview state back afterwards.
 */
export function createTimelineBakedStep(
  engine: BakeableEngine,
  baseCfg: StudioConfig,
  timeline: { keyframes: TimelineKeyframe[]; duration: number },
  offlineAudioFrames?: OfflineAudioBandFrame[] | null,
  frameOptions?: ExportFrameOptions,
  getRestoreConfig?: () => StudioConfig,
  /** Depth pixels of the uploaded image (F7); only used when the config has `depthParallax` > 0. */
  depthSession?: DepthSession
) {
  const kfs = timeline.keyframes;
  const dur = Math.max(0.5, timeline.duration);
  let elapsed = 0;
  let frameIdx = 0;
  const revealOn = hasKineticReveal(baseCfg) && usesKineticText(baseCfg);
  // Same warp as the live preview, driven by the export clock; null (no calls at all) when the feature is off.
  let depthDriver: ReturnType<typeof createDepthExportDriver> = null;
  const endSession = engine.beginExportSession();
  try {
    if (engine.setMediaElement) {
      depthDriver = createDepthExportDriver(depthSession, { setMediaElement: engine.setMediaElement.bind(engine) }, baseCfg);
    }
  } catch (err) {
    endSession();
    throw err;
  }

  const stepFrame = (dt: number) => {
    if (kfs.length >= 2) {
      const sample = sampleTimelineAt(kfs, elapsed % dur);
      if (sample) {
        if (sample.orbitYaw !== undefined && sample.orbitPitch !== undefined) {
          engine.setExportOrbit(sample.orbitYaw, sample.orbitPitch);
        }
        if (Object.keys(sample.patch).length > 0) {
          engine.updateConfig({ ...baseCfg, ...sample.patch });
        }
      }
    }
    if (revealOn) {
      // Same function as live playback, driven by the export clock (never prefers-reduced-motion:
      // an export must not depend on the machine that renders it).
      engine.setKineticRevealFrame?.(kineticRevealFrames(baseCfg, elapsed));
    }
    depthDriver?.frame(elapsed);
    if (offlineAudioFrames && offlineAudioFrames.length > 0) {
      engine.setOfflineAudioOverride(offlineAudioFrames[Math.min(frameIdx, offlineAudioFrames.length - 1)]);
    }
    engine.renderDeterministicFrame(dt, frameOptions);
    elapsed += dt;
    frameIdx += 1;
  };

  // Every step runs even if one throws: an unclosed session would refuse all later exports.
  const restore = () =>
    runAll([
      () => engine.setOfflineAudioOverride(null),
      // TD-058: resync from the live config store when available, never a stale export-start snapshot.
      () => engine.updateConfig(getRestoreConfig ? getRestoreConfig() : baseCfg),
      () => {
        if (revealOn) engine.setKineticRevealFrame?.(null);
      },
      () => depthDriver?.restore(),
      endSession, // last: updateConfig above may resize the scene buffers back to the preview size
    ]);

  return { stepFrame, restore };
}

type Progress = (p: number) => void;

/** Holds the engine for one job: refuses a second one, stops the live loop, always restarts and unlocks. */
export type RunExclusive = (
  engine: AsciiWebGLEngine,
  toastEncoderErrors: boolean,
  /** Runs with the preview still playing: on-demand chunks. */
  prepare: () => Promise<void>,
  job: () => Promise<void>
) => Promise<void>;

/** Lets events and timers run. Unlike `setTimeout`, not throttled to 1 Hz in a background tab. */
function yieldToEventLoop(): Promise<void> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(0);
  });
}

/** Thrown when an offline export is already holding the engine (Export Center or automation API). */
export class ExportBusyError extends Error {
  constructor() {
    super(t('exporter.busy'));
    this.name = 'ExportBusyError';
  }
}

/** A rendered offline export: the file the Export Center downloads and the automation API returns. */
export interface RenderedExport {
  blob: Blob;
  fileName: string;
}

/**
 * Offline renders without the download (API 5.7.0, Piano v9 N4): the same code path as the Export
 * Center buttons, used by `window.__GLYPHART__.exportMp4` / `exportWebmAlpha` / `exportPngSequence`.
 * Null when no canvas or engine is mounted.
 */
export interface ExportRenderers {
  mp4: (durationSec: number, fps: number, onProgress: Progress, signal: AbortSignal) => Promise<RenderedExport | null>;
  webmAlpha: (durationSec: number, fps: number, onProgress: Progress, signal: AbortSignal) => Promise<RenderedExport | null>;
  pngZip: (
    durationSec: number,
    fps: number,
    onProgress: Progress,
    signal: AbortSignal,
    options?: ExportFrameOptions
  ) => Promise<RenderedExport | null>;
  /**
   * Cell-grid JSON of baked timeline frame `frame` (0-based at `fps`), the state an offline export has at that
   * frame; restores the live state. Throws an `ExportTimeoutError` past `timeoutMs`. Null without an engine.
   */
  cellGridFrame: (frame: number, fps: number, timeoutMs: number) => Promise<string | null>;
  /** True while a baked export holds the engine (the lock of `runBaked`). */
  isBusy: () => boolean;
}

export interface ExportActions {
  onToggleRecord: () => void;
  onExportMp4: (durationSec: number, fps: number, onProgress: Progress, signal: AbortSignal) => Promise<void>;
  onExportGif: (
    durationSec: number,
    fps: number,
    onProgress: Progress,
    signal: AbortSignal,
    options?: ExportFrameOptions
  ) => Promise<void>;
  onExportPngZip: (
    durationSec: number,
    fps: number,
    onProgress: Progress,
    signal: AbortSignal,
    options?: ExportFrameOptions
  ) => Promise<void>;
  onExportWebmAlpha: (durationSec: number, fps: number, onProgress: Progress, signal: AbortSignal) => Promise<void>;
  onDownloadAnsiFrame: (cols: number, rows: number, includeBg: boolean) => void;
  onDownloadAnsiScript: (
    durationSec: number,
    fps: number,
    cols: number,
    rows: number,
    includeBg: boolean,
    onProgress?: Progress,
    signal?: AbortSignal
  ) => Promise<void>;
  onDownloadPng: (options?: ExportFrameOptions) => void;
  onDownloadSvg: (options?: ExportFrameOptions) => void;
  onDownloadTxt: () => void;
  onDownloadCellGridJson: () => void;
  onExportWallpaperZip: (target: 'wallpaper-engine' | 'lively', title?: string) => Promise<void>;
  onExportWallpaperPng4K: (presetId: WallpaperPresetId) => Promise<void>;
  onExportMobileLoopMp4: (
    durationSec: number,
    fps: number,
    onProgress: Progress,
    signal: AbortSignal
  ) => Promise<void>;
  /** Every scene of the project in one file, dissolves included (TD-068). */
  onExportSequence: (
    kind: SequenceExportKind,
    fps: number,
    onProgress: Progress,
    signal: AbortSignal,
    options?: ExportFrameOptions
  ) => Promise<void>;
  /** The export lock, shared with the sequence playback: both draw on the preview engine. */
  runExclusive: RunExclusive;
  /** Download-free renders for the automation API. */
  render: ExportRenderers;
}


/**
 * Export domain of `App` (TD-001, Piano v9 M2): live WebM recording, offline MP4 / GIF / PNG ZIP /
 * WebM alpha / ANSI exports with the timeline and offline audio bands baked in, and single-frame
 * captures. Every offline export keeps the former sequence: wait for on-demand assets (ADR-007),
 * stop the loop, extract audio bands, bake, export, restore, restart.
 */
export function useExportActions(runtime: StudioRuntime): ExportActions {
  const { stores, canvasRef, engineRef, audioFileRef, latestConfig, showToast } = runtime;

  /**
   * Runs a single-frame export after the on-demand assets are ready; failures are logged and toasted.
   * The scene for the file name is read at click time, before any await (ADR-008 step 4).
   */
  const runFrameExport = useCallback(
    (job: (scene: string) => Promise<void>) => {
      void job(latestConfig().scene).catch((err: unknown) => {
        log.error('Frame export failed', err);
        showToast(t('app.exportNo3d'), 6000, 'error');
      });
    },
    [latestConfig, showToast]
  );

  const onToggleRecord = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const result = stores.exports.toggleRecording({
      canvas,
      audioStream: engineRef.current?.audioEngine.getAudioStream(),
      fileName: `glyphart_${latestConfig().scene}.webm`,
      download: downloadBlob,
    });
    if (result === 'failed') {
      showToast(t('app.recordFailed'), 6000);
    }
  }, [stores, canvasRef, engineRef, latestConfig, showToast]);

  const extractOfflineAudio = useCallback(
    async (
      durationSec: number,
      fps: number,
      reactive = latestConfig().audioReactive
    ): Promise<OfflineAudioBandFrame[] | null> => {
      const file = audioFileRef.current;
      if (!file || !reactive) return null;
      try {
        return await extractOfflineAudioBands(file, fps, durationSec);
      } catch (err) {
        // Export continues without audio-reactive bands; the visible export still succeeds.
        log.warn('Offline audio band extraction failed, exporting without audio reactivity', err);
        return null;
      }
    },
    [audioFileRef, latestConfig]
  );

  const bakingRef = useRef(false);

  const runExclusive = useCallback<RunExclusive>(
    async (engine, toastEncoderErrors, prepare, job) => {
      // One baked export at a time: the Export Center and the automation API share the engine, and
      // two interleaved bakes would corrupt each other's frames and restore the wrong state.
      if (bakingRef.current) throw new ExportBusyError();
      bakingRef.current = true;
      try {
        await prepare();
        engine.stop();
        try {
          await job();
        } catch (err) {
          if (toastEncoderErrors && err instanceof EncoderLoadError) showToast(err.message, 6000, 'error');
          throw err;
        } finally {
          engine.start(); // also when the export session could not start: the preview must not stay frozen
        }
      } finally {
        bakingRef.current = false;
      }
    },
    [showToast]
  );

  const runBaked = useCallback(
    /**
     * `toastEncoderErrors`: show a missing encoder chunk (ADR-009) as a global toast too (TD-029);
     * the error still propagates. Positional arguments keep the minified bundle small.
     */
    (
      engine: AsciiWebGLEngine,
      durationSec: number,
      fps: number,
      frameOptions: ExportFrameOptions | undefined,
      toastEncoderErrors: boolean,
      body: (stepFrame: (dt: number) => void) => Promise<void>,
      configOverride?: Partial<StudioConfig>
    ) => {
      const prepare = async () => {
        await engine.whenAssetsReady(); // model_3d: the on-demand 3D chunk must be in before frame 0 (ADR-007)
        // Depth parallax (F7): its pixel math is a separate chunk; it must be in before frame 0 (no-op otherwise).
        if (hasDepthParallax(configOverride ? { ...latestConfig(), ...configOverride } : latestConfig())) {
          await stores.depth.session.ensureCompute().catch((err: unknown) => log.warn('Depth chunk unavailable', err));
        }
      };
      return runExclusive(engine, toastEncoderErrors, prepare, async () => {
        const offlineAudio = await extractOfflineAudio(durationSec, fps);
        const startCfg = configOverride ? { ...latestConfig(), ...configOverride } : latestConfig();
        const { stepFrame, restore } = createTimelineBakedStep(
          engine,
          startCfg,
          stores.timeline.store.getState(),
          offlineAudio,
          frameOptions,
          latestConfig,
          stores.depth.session
        );
        try {
          if (configOverride) engine.updateConfig(startCfg);
          await body(stepFrame);
        } finally {
          restore();
        }
      });
    },
    [extractOfflineAudio, latestConfig, runExclusive, stores]
  );

  /** MP4 render shared by the Export Center button and `exportMp4` (API 5.7.0). */
  const renderMp4 = useCallback(
    async (
      durationSec: number,
      fps: number,
      onProgress: Progress,
      signal: AbortSignal,
      toastEncoderErrors = true
    ): Promise<RenderedExport | null> => {
      const canvas = canvasRef.current;
      const engine = engineRef.current;
      if (!canvas || !engine) return null;
      const scene = latestConfig().scene;
      let out: RenderedExport | null = null;
      await runBaked(engine, durationSec, fps, undefined, toastEncoderErrors, async (stepFrame) => {
        const { exportOfflineMp4 } = await import('../utils/broadcastExporter');
        const blob = await exportOfflineMp4({
          canvas,
          stepFrame,
          durationSec,
          fps,
          audioFile: audioFileRef.current,
          onProgress,
          signal,
        });
        out = { blob, fileName: `glyphart_${scene}_${fps}fps.mp4` };
      });
      return out;
    },
    [canvasRef, engineRef, audioFileRef, latestConfig, runBaked]
  );

  const onExportMp4 = useCallback<ExportActions['onExportMp4']>(
    async (durationSec, fps, onProgress, signal) => {
      const out = await renderMp4(durationSec, fps, onProgress, signal);
      if (out) downloadBlob(out.blob, out.fileName);
    },
    [renderMp4]
  );

  const onExportGif = useCallback<ExportActions['onExportGif']>(
    async (durationSec, fps, onProgress, signal, options) => {
      const canvas = canvasRef.current;
      const engine = engineRef.current;
      if (!canvas || !engine) return;
      const scene = latestConfig().scene;
      const transparent = options?.transparent === true;
      await runBaked(engine, durationSec, fps, options, true, async (stepFrame) => {
        const { exportAnimatedGif } = await import('../utils/broadcastExporter');
        const blob = await exportAnimatedGif({
          // Transparent (ADR-011): frames come from the engine's straight-alpha export canvas.
          canvas: transparent ? engine.prepareTransparentExport() : canvas,
          stepFrame,
          durationSec,
          fps,
          width: 640,
          transparent,
          onProgress,
          signal,
        });
        downloadBlob(blob, `glyphart_${scene}${transparent ? '_alpha' : ''}.gif`);
      });
    },
    [canvasRef, engineRef, latestConfig, runBaked]
  );

  // PNG Sequence ZIP Export (Timeline + Offline Audio FFT Baked!)
  const renderPngZip = useCallback<ExportRenderers['pngZip']>(
    async (durationSec, fps, onProgress, signal, options) => {
      const canvas = canvasRef.current;
      const engine = engineRef.current;
      if (!canvas || !engine) return null;
      const scene = latestConfig().scene;
      const transparent = options?.transparent === true;
      let out: RenderedExport | null = null;
      await runBaked(engine, durationSec, fps, options, false, async (stepFrame) => {
        const { exportPngSequenceZip } = await import('../utils/ansiAndZipExporter');
        const blob = await exportPngSequenceZip({
          canvas: transparent ? engine.prepareTransparentExport() : canvas,
          stepFrame,
          durationSec,
          fps,
          onProgress,
          signal,
        });
        out = { blob, fileName: `glyphart_${scene}_${fps}fps_${transparent ? 'alpha_' : ''}frames.zip` };
      });
      return out;
    },
    [canvasRef, engineRef, latestConfig, runBaked]
  );

  const onExportPngZip = useCallback<ExportActions['onExportPngZip']>(
    async (durationSec, fps, onProgress, signal, options) => {
      const out = await renderPngZip(durationSec, fps, onProgress, signal, options);
      if (out) downloadBlob(out.blob, out.fileName);
    },
    [renderPngZip]
  );

  // WebM VP9/VP8 with alpha (ADR-011): always transparent, video only.
  const renderWebmAlpha = useCallback(
    async (
      durationSec: number,
      fps: number,
      onProgress: Progress,
      signal: AbortSignal,
      toastEncoderErrors = true
    ): Promise<RenderedExport | null> => {
      const engine = engineRef.current;
      if (!engine) return null;
      const scene = latestConfig().scene;
      let out: RenderedExport | null = null;
      await runBaked(engine, durationSec, fps, { transparent: true }, toastEncoderErrors, async (stepFrame) => {
        const { exportOfflineWebmAlpha } = await import('../utils/broadcastExporter');
        const blob = await exportOfflineWebmAlpha({
          canvas: engine.prepareTransparentExport(),
          stepFrame,
          durationSec,
          fps,
          onProgress,
          signal,
        });
        out = { blob, fileName: `glyphart_${scene}_${fps}fps_alpha.webm` };
      });
      return out;
    },
    [engineRef, latestConfig, runBaked]
  );

  const onExportWebmAlpha = useCallback<ExportActions['onExportWebmAlpha']>(
    async (durationSec, fps, onProgress, signal) => {
      const out = await renderWebmAlpha(durationSec, fps, onProgress, signal);
      if (out) downloadBlob(out.blob, out.fileName);
    },
    [renderWebmAlpha]
  );

  // ANSI 24-Bit TrueColor (.ans) & Non-Blocking Async Executable Terminal Animation (.sh)
  const onDownloadAnsiScript = useCallback<ExportActions['onDownloadAnsiScript']>(
    async (durationSec, fps, cols, rows, includeBg, onProgress, signal) => {
      const engine = engineRef.current;
      if (!engine) return;
      const scene = latestConfig().scene;
      await runBaked(engine, durationSec, fps, undefined, false, async (stepFrame) => {
        const totalFrames = Math.max(1, Math.min(180, Math.round(durationSec * fps)));
        const dt = 1 / Math.max(1, fps);
        const frames: AsciiGridFrame[] = [];
        onProgress?.(0);
        for (let i = 0; i < totalFrames; i++) {
          if (signal?.aborted) {
            const abortErr = new Error('Export cancelled');
            abortErr.name = 'AbortError';
            throw abortErr;
          }
          stepFrame(dt);
          frames.push(engine.captureAsciiGrid(cols, rows));
          onProgress?.(((i + 1) / totalFrames) * 98);
          if (i % 3 === 2) {
            await new Promise<void>((resolve) => setTimeout(resolve, 0));
          }
        }
        const { buildTerminalShellScript } = await import('../utils/ansiAndZipExporter');
        const sh = buildTerminalShellScript(frames, fps, includeBg);
        onProgress?.(100);
        downloadBlob(
          new Blob([sh], { type: 'text/x-shellscript;charset=utf-8' }),
          `glyphart_${scene}_anim.sh`
        );
      });
    },
    [engineRef, latestConfig, runBaked]
  );

  // Single-frame captures: wait for the on-demand 3D chunk (ADR-007), then download.
  const frames = useMemo(
    () => ({
      onDownloadAnsiFrame: (cols: number, rows: number, includeBg: boolean) =>
        runFrameExport(async (scene) => {
          const engine = engineRef.current;
          if (!engine) return;
          await engine.whenAssetsReady();
          const grid = engine.captureAsciiGrid(cols, rows);
          const { frameToAnsi24Bit } = await import('../utils/ansiAndZipExporter');
          const ans = frameToAnsi24Bit(grid, includeBg);
          downloadBlob(
            new Blob([ans], { type: 'text/plain;charset=utf-8' }),
            `glyphart_${scene}.ans`
          );
        }),
      onDownloadPng: (options?: ExportFrameOptions) =>
        runFrameExport(async (scene) => {
          await engineRef.current?.whenAssetsReady();
          const dataUrl = engineRef.current?.capturePNG(options);
          if (!dataUrl) return;
          const a = document.createElement('a');
          a.href = dataUrl;
          a.download = `glyphart_${scene}${options?.transparent ? '_alpha' : ''}.png`;
          a.click();
        }),
      onDownloadSvg: (options?: ExportFrameOptions) =>
        runFrameExport(async (scene) => {
          await engineRef.current?.whenAssetsReady();
          const svg = engineRef.current?.captureAsciiFrame('svg', options);
          if (svg) {
            downloadBlob(
              new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }),
              `glyphart_${scene}${options?.transparent ? '_alpha' : ''}.svg`
            );
          }
        }),
      onDownloadTxt: () =>
        runFrameExport(async (scene) => {
          await engineRef.current?.whenAssetsReady();
          const txt = engineRef.current?.captureAsciiFrame('txt');
          if (txt) {
            downloadBlob(new Blob([txt], { type: 'text/plain;charset=utf-8' }), `glyphart_${scene}.txt`);
          }
        }),
      onDownloadCellGridJson: () =>
        runFrameExport(async (scene) => {
          await engineRef.current?.whenAssetsReady();
          const json = engineRef.current?.captureCellGridJson();
          if (json) {
            downloadBlob(
              new Blob([json], { type: 'application/json;charset=utf-8' }),
              `glyphart_${scene}_cells.json`
            );
          }
        }),
    }),
    [engineRef, runFrameExport]
  );

  // Wallpaper Studio exports (F10, ADR-019): 100% lazy wallpaperExporter + on-demand 4K FBOs.
  const runLockedSingleFrame = useCallback(
    async (job: (canvas: HTMLCanvasElement, engine: AsciiWebGLEngine) => Promise<void>) => {
      const canvas = canvasRef.current;
      const engine = engineRef.current;
      if (!canvas || !engine) return;
      if (bakingRef.current) throw new ExportBusyError();
      bakingRef.current = true;
      try {
        await engine.whenAssetsReady();
        engine.stop();
        try {
          await job(canvas, engine);
        } finally {
          engine.start();
        }
      } finally {
        bakingRef.current = false;
      }
    },
    [canvasRef, engineRef]
  );

  const onExportWallpaperZip = useCallback<ExportActions['onExportWallpaperZip']>(
    async (target, title) => {
      await runLockedSingleFrame(async (canvas, engine) => {
        engine.renderDeterministicFrame(0);
        const previewBytes = await captureCanvasPngBytes(canvas, engine);
        const cfg = latestConfig();
        const { buildWallpaperEngineZip, buildLivelyWallpaperZip } = await import('../utils/wallpaperExporter');
        const zipBytes =
          target === 'wallpaper-engine'
            ? buildWallpaperEngineZip(cfg, { title, previewPngBytes: previewBytes })
            : buildLivelyWallpaperZip(cfg, { title, thumbnailPngBytes: previewBytes });
        const fileName =
          target === 'wallpaper-engine' ? 'glyphart-wallpaper-engine.zip' : 'glyphart-lively-wallpaper.zip';
        downloadBlob(new Blob([zipBytes], { type: 'application/zip' }), fileName);
      });
    },
    [runLockedSingleFrame, latestConfig]
  );

  const onExportWallpaperPng4K = useCallback<ExportActions['onExportWallpaperPng4K']>(
    async (presetId) => {
      const preset = getWallpaperPreset(presetId);
      const scene = latestConfig().scene;
      await runLockedSingleFrame(async (canvas, engine) => {
        await engine.withExportSize(preset.width, preset.height, async () => {
          engine.renderDeterministicFrame(0);
          const pngBytes = await captureCanvasPngBytes(canvas, engine);
          downloadBlob(
            new Blob([pngBytes], { type: 'image/png' }),
            `glyphart_${scene}_${preset.id}_${preset.width}x${preset.height}.png`
          );
        });
      });
    },
    [runLockedSingleFrame, latestConfig]
  );

  const onExportMobileLoopMp4 = useCallback<ExportActions['onExportMobileLoopMp4']>(
    async (durationSec, fps, onProgress, signal) => {
      const canvas = canvasRef.current;
      const engine = engineRef.current;
      if (!canvas || !engine) return;
      const scene = latestConfig().scene;
      const preset = getWallpaperPreset('mobile-fhd');
      await runBaked(
        engine,
        durationSec,
        fps,
        undefined,
        true,
        async (stepFrame) => {
          const { exportOfflineMp4 } = await import('../utils/broadcastExporter');
          await engine.withExportSize(preset.width, preset.height, async () => {
            const blob = await exportOfflineMp4({
              canvas,
              stepFrame,
              durationSec,
              fps,
              audioFile: audioFileRef.current,
              onProgress,
              signal,
            });
            downloadBlob(blob, `glyphart_${scene}_mobile_loop_${preset.width}x${preset.height}_${fps}fps.mp4`);
          });
        },
        { seamlessLoop: true, loopDuration: durationSec }
      );
    },
    [canvasRef, engineRef, audioFileRef, latestConfig, runBaked]
  );

  const onExportSequence = useCallback<ExportActions['onExportSequence']>(
    async (kind, fps, onProgress, signal, options) => {
      const { renderSequence } = await import('./sequenceExport');
      const out = await renderSequence(
        runtime,
        { kind, fps, onProgress, signal, options },
        { runExclusive, extractAudio: extractOfflineAudio }
      );
      if (out) downloadBlob(out.blob, out.fileName);
    },
    [runtime, runExclusive, extractOfflineAudio]
  );

  const cellGridFrame = useCallback<ExportRenderers['cellGridFrame']>(
    async (frame, fps, timeoutMs) => {
      const engine = engineRef.current;
      if (!engine) return null;
      const deadline = performance.now() + timeoutMs;
      let json: string | null = null;
      await runBaked(engine, (frame + 1) / fps, fps, undefined, false, async (stepFrame) => {
        let lastYield = performance.now();
        for (let i = 0; i <= frame; i++) {
          const now = performance.now();
          if (now > deadline) {
            throw Object.assign(new Error(`Frame ${frame} was not reached within ${timeoutMs} ms.`), {
              name: 'ExportTimeoutError',
            });
          }
          if (now - lastYield > 50) {
            await yieldToEventLoop();
            lastYield = performance.now();
          }
          stepFrame(1 / fps);
        }
        json = engine.captureCellGridJson();
      });
      return json;
    },
    [engineRef, runBaked]
  );

  // API callers get the error in their reply: no global toast for a missing encoder chunk.
  const render = useMemo<ExportRenderers>(
    () => ({
      mp4: (d, fps, onProgress, signal) => renderMp4(d, fps, onProgress, signal, false),
      webmAlpha: (d, fps, onProgress, signal) => renderWebmAlpha(d, fps, onProgress, signal, false),
      pngZip: renderPngZip,
      cellGridFrame,
      isBusy: () => bakingRef.current,
    }),
    [renderMp4, renderWebmAlpha, renderPngZip, cellGridFrame]
  );

  return {
    render,
    onToggleRecord,
    onExportMp4,
    onExportGif,
    onExportPngZip,
    onExportWebmAlpha,
    onDownloadAnsiScript,
    onExportWallpaperZip,
    onExportWallpaperPng4K,
    onExportMobileLoopMp4,
    onExportSequence,
    runExclusive,
    ...frames,
  };
}
