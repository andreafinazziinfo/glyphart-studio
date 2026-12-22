import type { SceneObject3D, StudioConfig, TimelineKeyframe } from '../types/studio';

/**
 * Everything that must trigger a crash-recovery autosave when it changes.
 * Paint and Node Graph keep their data inside their own (persistently mounted) components,
 * so they signal edits through monotonically increasing revision counters.
 */
export interface AutosaveChangeKey {
  config: StudioConfig;
  keyframes: TimelineKeyframe[];
  timelineDuration: number;
  sceneObjects: SceneObject3D[];
  paintRevision: number;
  nodeGraphRevision: number;
  /** Multi-scene slice (scene list, names, transitions, variables; Piano v10 F4). */
  projectScenes?: unknown;
}

export function buildAutosaveChangeKey(parts: AutosaveChangeKey): AutosaveChangeKey {
  return { ...parts };
}

/** Reducer for the revision counters bumped by the Paint / Node Graph change callbacks. */
export function bumpRevision(revision: number): number {
  return revision + 1;
}
