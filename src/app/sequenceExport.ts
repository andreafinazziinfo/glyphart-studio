import { hasDepthParallax } from '../depth/presenter';
import type { AsciiWebGLEngine } from '../engine/AsciiWebGLEngine';
import type { OfflineAudioBandFrame } from '../engine/AudioReactiveEngine';
import { t } from '../i18n/i18n';
import { logger } from '../utils/logger';
import { effectiveSceneConfig } from '../utils/multiSceneCodec';
import {
  buildSequence,
  sequenceDuration,
  sequenceFrame,
  sequenceLimitExceeded,
  sequenceStartFrame,
  type SequenceExportKind,
  type SequenceSegment,
} from '../utils/sceneSequence';
import type { ExportFrameOptions } from '../utils/transparentExport';
import { currentScenes } from './projectScenes';
import { composeSequenceFrame, createSequenceStage, type StageScene } from './sequenceStage';
import type { RenderedExport, RunExclusive } from './useExportActions';
import type { StudioRuntime } from './useStudioRuntime';

const log = logger.scope('app');

/** Every scene of the project with its variables applied, and where it sits in the sequence. */
export function readSequence(runtime: StudioRuntime): {
  scenes: StageScene[];
  segments: SequenceSegment[];
  openIndex: number;
} {
  const { scenes, activeIndex } = currentScenes(runtime);
  const { variables } = runtime.stores.projectScenes.store.getState();
  return {
    scenes: scenes.map((sc) => ({
      config: effectiveSceneConfig(sc, variables),
      timeline: sc.timeline,
      sceneObjects: sc.sceneObjects,
    })),
    segments: buildSequence(scenes),
    openIndex: activeIndex,
  };
}

/** On-demand chunks any scene needs, before frame 0 (ADR-007): 3D engine, depth pixel math. */
export async function prepareSequence(
  runtime: StudioRuntime,
  engine: Pick<AsciiWebGLEngine, 'whenAssetsReady'>,
  scenes: readonly StageScene[]
): Promise<void> {
  for (const scene of scenes) await engine.whenAssetsReady(scene.config);
  if (scenes.some((s) => hasDepthParallax(s.config))) {
    await runtime.stores.depth.session.ensureCompute().catch((err: unknown) => log.warn('Depth chunk unavailable', err));
  }
}

export const livePreviewState = (runtime: StudioRuntime) => () => ({
  config: runtime.latestConfig(),
  sceneObjects: runtime.stores.scene.store.getState().sceneObjects,
});

export interface SequenceExportRequest {
  kind: SequenceExportKind;
  fps: number;
  onProgress: (p: number) => void;
  signal: AbortSignal;
  options?: ExportFrameOptions;
}

export interface SequenceExportDeps {
  runExclusive: RunExclusive;
  extractAudio: (durationSec: number, fps: number, reactive: boolean) => Promise<OfflineAudioBandFrame[] | null>;
}

type FrameJob = Pick<SequenceExportRequest, 'fps' | 'onProgress' | 'signal'> & {
  canvas: HTMLCanvasElement;
  stepFrame: (dt: number) => void;
  durationSec: number;
};

/** Same encoders as the single-scene exports, fed with the composed canvas. */
async function encode(kind: SequenceExportKind, job: FrameJob, transparent: boolean, audioFile: File | null): Promise<Blob> {
  if (kind === 'zip') {
    const { exportPngSequenceZip } = await import('../utils/ansiAndZipExporter');
    return exportPngSequenceZip(job);
  }
  const { exportAnimatedGif, exportOfflineMp4, exportOfflineWebmAlpha } = await import('../utils/broadcastExporter');
  if (kind === 'mp4') return exportOfflineMp4({ ...job, audioFile });
  if (kind === 'webm') return exportOfflineWebmAlpha(job);
  return exportAnimatedGif({ ...job, width: 640, transparent });
}

const EXTENSION: Record<SequenceExportKind, string> = { mp4: '.mp4', gif: '.gif', webm: '.webm', zip: '_frames.zip' };

/**
 * Renders the whole project, scene after scene with its dissolves, into one file (TD-068, ADR-031).
 * Null when no canvas or engine is mounted. Whatever happens, the preview gets its scene back and the
 * export lock is released (`runExclusive`).
 */
export async function renderSequence(
  runtime: StudioRuntime,
  { kind, fps, onProgress, signal, options }: SequenceExportRequest,
  { runExclusive, extractAudio }: SequenceExportDeps
): Promise<RenderedExport | null> {
  const canvas = runtime.canvasRef.current;
  const engine = runtime.engineRef.current;
  if (!canvas || !engine) return null;
  const { scenes, segments, openIndex } = readSequence(runtime);
  const durationSec = sequenceDuration(segments);
  const over = sequenceLimitExceeded(kind, durationSec, fps);
  if (over) {
    throw new Error(
      t('sequence.tooLong', { ...over, seconds: Math.round(durationSec), minutes: Math.round(over.maxSeconds / 60) })
    );
  }
  const transparent = kind !== 'mp4' && (kind === 'webm' || options?.transparent === true);
  const frameOptions: ExportFrameOptions | undefined = transparent ? { transparent: true } : undefined;

  let blob: Blob | null = null;
  await runExclusive(engine, kind !== 'zip', () => prepareSequence(runtime, engine, scenes), async () => {
    const bands = await extractAudio(durationSec, fps, scenes.some((s) => s.config.audioReactive));
    const source = () => (transparent ? engine.prepareTransparentExport() : canvas);
    // One size for the whole file, whatever the window does meanwhile.
    const target = document.createElement('canvas');
    ({ width: target.width, height: target.height } = source());
    const stage = createSequenceStage({
      engine,
      scenes,
      segments,
      openIndex,
      stillDt: 1 / fps,
      source,
      frameOptions,
      audioBands: (i) =>
        bands && scenes[i].config.audioReactive ? bands.slice(sequenceStartFrame(segments[i], fps)) : null,
      depthSession: runtime.stores.depth.session,
      live: livePreviewState(runtime),
    });
    let frame = 0;
    const stepFrame = (dt: number) => {
      const sample = sequenceFrame(segments, frame++, fps);
      if (!sample) return;
      const fade = stage.show(sample, dt);
      composeSequenceFrame(target, source(), fade, transparent);
    };
    try {
      blob = await encode(kind, { canvas: target, stepFrame, durationSec, fps, onProgress, signal }, transparent, runtime.audioFileRef.current);
    } finally {
      stage.restore();
    }
  });
  if (!blob) return null;
  return { blob, fileName: `glyphart_sequence_${scenes.length}scenes_${fps}fps${transparent ? '_alpha' : ''}${EXTENSION[kind]}` };
}
