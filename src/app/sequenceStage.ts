import { hasKineticReveal, usesKineticText } from '../animation/textReveal/kineticReveal';
import type { DepthSession } from '../depth/depthSession';
import { hasDepthParallax, restoreOriginalMedia } from '../depth/presenter';
import type { AsciiWebGLEngine } from '../engine/AsciiWebGLEngine';
import type { OfflineAudioBandFrame } from '../engine/AudioReactiveEngine';
import type { SceneObject3D, StudioConfig, TimelineKeyframe } from '../types/studio';
import { runAll } from '../utils/runAll';
import type { SequenceSample, SequenceSegment } from '../utils/sceneSequence';
import type { ExportFrameOptions } from '../utils/transparentExport';
import { createTimelineBakedStep, type BakeableEngine } from './useExportActions';

/** A scene ready to render: variables applied, timeline and 3D objects of its own. */
export interface StageScene {
  config: StudioConfig;
  timeline: { duration: number; keyframes: TimelineKeyframe[] };
  sceneObjects: SceneObject3D[];
}

export type StageEngine = BakeableEngine & Pick<AsciiWebGLEngine, 'beginSceneSequence' | 'hasExternalModel'>;

export interface SequenceStageOptions {
  engine: StageEngine;
  scenes: readonly StageScene[];
  segments: readonly SequenceSegment[];
  /** Step of the frame used as the still of an incoming scene: the frame step of the export. */
  stillDt: number;
  /** Canvas holding the frame just drawn. */
  source: () => HTMLCanvasElement;
  frameOptions?: ExportFrameOptions;
  /** Audio bands of a scene, from its first frame on; null for a scene that does not react to audio. */
  audioBands?: (index: number) => OfflineAudioBandFrame[] | null;
  /** Playback: scenes react to the audio playing now instead of offline bands. */
  liveAudio?: boolean;
  depthSession?: DepthSession;
  /** Preview state to give back, read when the stage closes (never a stale snapshot, TD-058). */
  live: () => { config: StudioConfig; sceneObjects: SceneObject3D[] };
}

export interface SequenceStage {
  /** Draws one frame; during a fade returns the still of the incoming scene and its weight. */
  show(sample: SequenceSample, dt: number): { still: HTMLCanvasElement; mix: number } | null;
  restore(): void;
}

type OpenScene = ReturnType<typeof createTimelineBakedStep> & { config: StudioConfig };

/**
 * Draws the scenes of a project one after another on the preview engine (TD-068, ADR-031), for both
 * playback and export. Every scene runs in its own export session (ADR-029), so its frames are the
 * ones of exporting it alone. In a fade the incoming scene is held on its first frame: that still is
 * drawn in a session of its own *before* the outgoing scene starts, because interleaving two scenes
 * would mix their trails and fluid. No store is written: the open scene stays the open scene.
 */
export function createSequenceStage(options: SequenceStageOptions): SequenceStage {
  const { engine, scenes, segments, depthSession, live } = options;
  const start = live();
  // A model loaded by the user cannot be rebuilt once replaced: every scene then shows it, and the
  // preview still has it afterwards.
  const keepModel = engine.hasExternalModel();
  const configs = scenes.map((s) => (keepModel ? { ...s.config, builtInSculpture: start.config.builtInSculpture } : s.config));
  const still = document.createElement('canvas');
  let current: (OpenScene & { index: number }) | null = null;

  const sequence = engine.beginSceneSequence();
  // The live parallax loop draws on the shared media texture: keep it off for the whole sequence.
  depthSession?.lockForExport();

  const open = (index: number): OpenScene => {
    const config = configs[index];
    sequence.load(config, scenes[index].sceneObjects);
    const baked = createTimelineBakedStep(
      engine,
      config,
      scenes[index].timeline,
      options.audioBands?.(index),
      options.frameOptions,
      undefined,
      depthSession
    );
    return { ...baked, config };
  };

  const step = (scene: OpenScene, dt: number) => {
    // Something else may have pushed the live state into the engine since the last frame (a config
    // change, the live text reveal): each frame states its own.
    engine.updateConfig(scene.config);
    if (!(hasKineticReveal(scene.config) && usesKineticText(scene.config))) engine.setKineticRevealFrame?.(null);
    if (options.liveAudio) engine.setOfflineAudioOverride(null);
    scene.stepFrame(dt);
  };

  const close = () => {
    const closing = current;
    current = null;
    closing?.restore();
  };

  const drawStill = (index: number) => {
    const scene = open(index);
    try {
      step(scene, options.stillDt);
      const frame = options.source();
      still.width = frame.width; // also clears it
      still.height = frame.height;
      const ctx = still.getContext('2d');
      if (!ctx) throw new Error('Sequence unavailable: no 2D canvas context.');
      ctx.drawImage(frame, 0, 0);
    } finally {
      scene.restore();
    }
  };

  const enter = (index: number) => {
    close();
    if (segments[index].fadeOut > 0) drawStill(index + 1);
    current = { ...open(index), index };
    return current;
  };

  let restored = false;
  const restore = () => {
    if (restored) return;
    restored = true;
    const now = live();
    runAll([
      close,
      () => depthSession?.unlockForExport(),
      () => sequence.end(now.config, now.sceneObjects),
    ]);
  };

  try {
    if (depthSession?.hasSource() && hasDepthParallax(start.config) && engine.setMediaElement) {
      restoreOriginalMedia(depthSession, { setMediaElement: engine.setMediaElement.bind(engine) });
    }
  } catch (err) {
    restore();
    throw err;
  }

  return {
    show(sample, dt) {
      const scene = current?.index === sample.index ? current : enter(sample.index);
      step(scene, dt);
      return sample.next === null ? null : { still, mix: sample.mix };
    },
    restore,
  };
}

/**
 * Linear mix of the outgoing frame and the incoming still on `target`. Opaque frames blend with
 * source-over. Transparent ones add up premultiplied, so coverage fades too (source-over would keep
 * the outgoing glyphs at full strength until the cut).
 */
export function composeSequenceFrame(
  target: HTMLCanvasElement,
  frame: HTMLCanvasElement,
  fade: { still: HTMLCanvasElement; mix: number } | null,
  transparent: boolean
): void {
  const ctx = target.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Sequence unavailable: no 2D canvas context.');
  const { width, height } = target;
  ctx.globalAlpha = transparent && fade ? 1 - fade.mix : 1;
  ctx.globalCompositeOperation = 'copy';
  ctx.drawImage(frame, 0, 0, width, height);
  if (fade) {
    ctx.globalAlpha = fade.mix;
    ctx.globalCompositeOperation = transparent ? 'lighter' : 'source-over';
    ctx.drawImage(fade.still, 0, 0, width, height);
  }
  ctx.globalAlpha = 1;
  ctx.globalCompositeOperation = 'source-over';
}
