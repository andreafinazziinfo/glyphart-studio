import { useCallback, useMemo } from 'react';
import type { AsciiWebGLEngine } from '../engine/AsciiWebGLEngine';
import { extractOfflineAudioBands, type OfflineAudioBandFrame } from '../engine/AudioReactiveEngine';
import { sampleTimelineAt } from '../hooks/useTimeline';
import { t } from '../i18n/i18n';
import type { StudioConfig, TimelineKeyframe } from '../types/studio';
import {
  type AsciiGridFrame,
  buildTerminalShellScript,
  exportPngSequenceZip,
  frameToAnsi24Bit,
} from '../utils/ansiAndZipExporter';
import { exportAnimatedGif, exportOfflineMp4, exportOfflineWebmAlpha } from '../utils/broadcastExporter';
import { EncoderLoadError } from '../utils/exportCodecs';
import { logger } from '../utils/logger';
import type { ExportFrameOptions } from '../utils/transparentExport';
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

/** The engine methods the timeline baking needs (a real engine or a test double). */
export type BakeableEngine = Pick<
  AsciiWebGLEngine,
  | 'getOrbit'
  | 'setOrbit'
  | 'getSimTime'
  | 'setSimTime'
  | 'updateConfig'
  | 'setOfflineAudioOverride'
  | 'renderDeterministicFrame'
>;

/**
 * Deterministic `stepFrame` that bakes the multi-track timeline AND offline audio FFT bands into
 * offline exports; `restore` puts orbit, simulation time and config back afterwards.
 */
export function createTimelineBakedStep(
  engine: BakeableEngine,
  baseCfg: StudioConfig,
  timeline: { keyframes: TimelineKeyframe[]; duration: number },
  offlineAudioFrames?: OfflineAudioBandFrame[] | null,
  frameOptions?: ExportFrameOptions
) {
  const baseOrbit = engine.getOrbit();
  const baseSimTime = engine.getSimTime();
  const kfs = timeline.keyframes;
  const dur = Math.max(0.5, timeline.duration);
  let elapsed = 0;
  let frameIdx = 0;

  const stepFrame = (dt: number) => {
    if (kfs.length >= 2) {
      const sample = sampleTimelineAt(kfs, elapsed % dur);
      if (sample) {
        if (sample.orbitYaw !== undefined && sample.orbitPitch !== undefined) {
          engine.setOrbit(sample.orbitYaw, sample.orbitPitch);
        }
        if (Object.keys(sample.patch).length > 0) {
          engine.updateConfig({ ...baseCfg, ...sample.patch });
        }
      }
    }
    if (offlineAudioFrames && offlineAudioFrames.length > 0) {
      engine.setOfflineAudioOverride(offlineAudioFrames[Math.min(frameIdx, offlineAudioFrames.length - 1)]);
    }
    engine.renderDeterministicFrame(dt, frameOptions);
    elapsed += dt;
    frameIdx += 1;
  };

  const restore = () => {
    engine.setOfflineAudioOverride(null);
    engine.setOrbit(baseOrbit.yaw, baseOrbit.pitch);
    engine.setSimTime(baseSimTime);
    engine.updateConfig(baseCfg);
  };

  return { stepFrame, restore };
}

type Progress = (p: number) => void;

export interface ExportActions {
  toggleRecord: () => void;
  exportMp4: (durationSec: number, fps: number, onProgress: Progress, signal: AbortSignal) => Promise<void>;
  exportGif: (
    durationSec: number,
    fps: number,
    onProgress: Progress,
    signal: AbortSignal,
    options?: ExportFrameOptions
  ) => Promise<void>;
  exportPngZip: (
    durationSec: number,
    fps: number,
    onProgress: Progress,
    signal: AbortSignal,
    options?: ExportFrameOptions
  ) => Promise<void>;
  exportWebmAlpha: (durationSec: number, fps: number, onProgress: Progress, signal: AbortSignal) => Promise<void>;
  downloadAnsiFrame: (cols: number, rows: number, includeBg: boolean) => void;
  downloadAnsiScript: (
    durationSec: number,
    fps: number,
    cols: number,
    rows: number,
    includeBg: boolean,
    onProgress?: Progress,
    signal?: AbortSignal
  ) => Promise<void>;
  downloadPng: (options?: ExportFrameOptions) => void;
  downloadSvg: (options?: ExportFrameOptions) => void;
  downloadTxt: () => void;
}

/** Offline export options shared by every baked export. */
interface BakedRun {
  engine: AsciiWebGLEngine;
  durationSec: number;
  fps: number;
  frameOptions?: ExportFrameOptions;
  /** Show a missing encoder chunk (ADR-009) as a global toast too (TD-029); the error still propagates. */
  toastEncoderErrors: boolean;
  body: (stepFrame: (dt: number) => void) => Promise<void>;
}

/**
 * Export domain of `App` (TD-001, Piano v9 M2): live WebM recording, offline MP4 / GIF / PNG ZIP /
 * WebM alpha / ANSI exports with the timeline and offline audio bands baked in, and single-frame
 * captures. Every offline export keeps the former sequence: wait for on-demand assets (ADR-007),
 * stop the loop, extract audio bands, bake, export, restore, restart.
 */
export function useExportActions(runtime: StudioRuntime): ExportActions {
  const { stores, canvasRef, engineRef, audioFileRef, latestConfig, showToast } = runtime;

  /** Runs a single-frame export after the on-demand assets are ready; failures are logged and toasted. */
  const runFrameExport = useCallback(
    (job: () => Promise<void>) => {
      void job().catch((err: unknown) => {
        log.error('Frame export failed', err);
        showToast(t('app.exportNo3d'), 6000, 'error');
      });
    },
    [showToast]
  );

  const toggleRecord = useCallback(() => {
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
    async (durationSec: number, fps: number): Promise<OfflineAudioBandFrame[] | null> => {
      const file = audioFileRef.current;
      if (!file || !latestConfig().audioReactive) return null;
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

  const runBaked = useCallback(
    async ({ engine, durationSec, fps, frameOptions, toastEncoderErrors, body }: BakedRun) => {
      await engine.whenAssetsReady(); // model_3d: the on-demand 3D chunk must be in before frame 0 (ADR-007)
      engine.stop();
      const offlineAudio = await extractOfflineAudio(durationSec, fps);
      const { stepFrame, restore } = createTimelineBakedStep(
        engine,
        latestConfig(),
        stores.timeline.store.getState(),
        offlineAudio,
        frameOptions
      );
      try {
        await body(stepFrame);
      } catch (err) {
        if (toastEncoderErrors && err instanceof EncoderLoadError) showToast(err.message, 6000, 'error');
        throw err;
      } finally {
        restore();
        engine.start();
      }
    },
    [extractOfflineAudio, latestConfig, stores, showToast]
  );

  const exportMp4 = useCallback<ExportActions['exportMp4']>(
    async (durationSec, fps, onProgress, signal) => {
      const canvas = canvasRef.current;
      const engine = engineRef.current;
      if (!canvas || !engine) return;
      const scene = latestConfig().scene;
      await runBaked({
        engine,
        durationSec,
        fps,
        toastEncoderErrors: true,
        body: async (stepFrame) => {
          const blob = await exportOfflineMp4({
            canvas,
            stepFrame,
            durationSec,
            fps,
            audioFile: audioFileRef.current,
            onProgress,
            signal,
          });
          downloadBlob(blob, `glyphart_${scene}_${fps}fps.mp4`);
        },
      });
    },
    [canvasRef, engineRef, audioFileRef, latestConfig, runBaked]
  );

  const exportGif = useCallback<ExportActions['exportGif']>(
    async (durationSec, fps, onProgress, signal, options) => {
      const canvas = canvasRef.current;
      const engine = engineRef.current;
      if (!canvas || !engine) return;
      const scene = latestConfig().scene;
      const transparent = options?.transparent === true;
      await runBaked({
        engine,
        durationSec,
        fps,
        frameOptions: options,
        toastEncoderErrors: true,
        body: async (stepFrame) => {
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
        },
      });
    },
    [canvasRef, engineRef, latestConfig, runBaked]
  );

  // PNG Sequence ZIP Export (Timeline + Offline Audio FFT Baked!)
  const exportPngZip = useCallback<ExportActions['exportPngZip']>(
    async (durationSec, fps, onProgress, signal, options) => {
      const canvas = canvasRef.current;
      const engine = engineRef.current;
      if (!canvas || !engine) return;
      const scene = latestConfig().scene;
      const transparent = options?.transparent === true;
      await runBaked({
        engine,
        durationSec,
        fps,
        frameOptions: options,
        toastEncoderErrors: false,
        body: async (stepFrame) => {
          const blob = await exportPngSequenceZip({
            canvas: transparent ? engine.prepareTransparentExport() : canvas,
            stepFrame,
            durationSec,
            fps,
            onProgress,
            signal,
          });
          downloadBlob(blob, `glyphart_${scene}_${fps}fps_${transparent ? 'alpha_' : ''}frames.zip`);
        },
      });
    },
    [canvasRef, engineRef, latestConfig, runBaked]
  );

  // WebM VP9/VP8 with alpha (ADR-011): always transparent, video only.
  const exportWebmAlpha = useCallback<ExportActions['exportWebmAlpha']>(
    async (durationSec, fps, onProgress, signal) => {
      const engine = engineRef.current;
      if (!engine) return;
      const scene = latestConfig().scene;
      await runBaked({
        engine,
        durationSec,
        fps,
        frameOptions: { transparent: true },
        toastEncoderErrors: true,
        body: async (stepFrame) => {
          const blob = await exportOfflineWebmAlpha({
            canvas: engine.prepareTransparentExport(),
            stepFrame,
            durationSec,
            fps,
            onProgress,
            signal,
          });
          downloadBlob(blob, `glyphart_${scene}_${fps}fps_alpha.webm`);
        },
      });
    },
    [engineRef, latestConfig, runBaked]
  );

  // ANSI 24-Bit TrueColor (.ans) & Non-Blocking Async Executable Terminal Animation (.sh)
  const downloadAnsiScript = useCallback<ExportActions['downloadAnsiScript']>(
    async (durationSec, fps, cols, rows, includeBg, onProgress, signal) => {
      const engine = engineRef.current;
      if (!engine) return;
      const scene = latestConfig().scene;
      await runBaked({
        engine,
        durationSec,
        fps,
        toastEncoderErrors: false,
        body: async (stepFrame) => {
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
          const sh = buildTerminalShellScript(frames, fps, includeBg);
          onProgress?.(100);
          downloadBlob(
            new Blob([sh], { type: 'text/x-shellscript;charset=utf-8' }),
            `glyphart_${scene}_anim.sh`
          );
        },
      });
    },
    [engineRef, latestConfig, runBaked]
  );

  // Single-frame captures: wait for the on-demand 3D chunk (ADR-007), then download.
  const frames = useMemo(
    () => ({
      downloadAnsiFrame: (cols: number, rows: number, includeBg: boolean) =>
        runFrameExport(async () => {
          const engine = engineRef.current;
          if (!engine) return;
          await engine.whenAssetsReady();
          const grid = engine.captureAsciiGrid(cols, rows);
          const ans = frameToAnsi24Bit(grid, includeBg);
          downloadBlob(
            new Blob([ans], { type: 'text/plain;charset=utf-8' }),
            `glyphart_${latestConfig().scene}.ans`
          );
        }),
      downloadPng: (options?: ExportFrameOptions) =>
        runFrameExport(async () => {
          await engineRef.current?.whenAssetsReady();
          const dataUrl = engineRef.current?.capturePNG(options);
          if (!dataUrl) return;
          const a = document.createElement('a');
          a.href = dataUrl;
          a.download = `glyphart_${latestConfig().scene}${options?.transparent ? '_alpha' : ''}.png`;
          a.click();
        }),
      downloadSvg: (options?: ExportFrameOptions) =>
        runFrameExport(async () => {
          await engineRef.current?.whenAssetsReady();
          const svg = engineRef.current?.captureAsciiFrame('svg', options);
          if (svg) {
            downloadBlob(
              new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }),
              `glyphart_${latestConfig().scene}${options?.transparent ? '_alpha' : ''}.svg`
            );
          }
        }),
      downloadTxt: () =>
        runFrameExport(async () => {
          await engineRef.current?.whenAssetsReady();
          const txt = engineRef.current?.captureAsciiFrame('txt');
          if (txt) {
            downloadBlob(new Blob([txt], { type: 'text/plain;charset=utf-8' }), `glyphart_${latestConfig().scene}.txt`);
          }
        }),
    }),
    [engineRef, latestConfig, runFrameExport]
  );

  return {
    toggleRecord,
    exportMp4,
    exportGif,
    exportPngZip,
    exportWebmAlpha,
    downloadAnsiScript,
    ...frames,
  };
}
