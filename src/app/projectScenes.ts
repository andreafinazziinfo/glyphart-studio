import {
  GLYPH_MULTI_FORMAT,
  GLYPH_MULTI_VERSION,
  type GlyphMultiSceneProjectFile,
  type ProjectScene,
  type ProjectVariable,
  type RemixAttribution,
} from '../types/project';
import type { StudioConfig } from '../types/studio';
import { createSceneId, defaultSceneName, effectiveSceneConfig } from '../utils/multiSceneCodec';
import type { StudioRuntime } from './useStudioRuntime';

/**
 * Glue between the multi-scene slice and the slices of the scene being edited (ADR-027, Piano v10
 * F4). Plain functions over the runtime, called at event time, so they always read fresh state.
 */

/** Snapshot of the scene being edited: the live config, timeline and 3D objects in its record. */
export function captureLiveScene(runtime: StudioRuntime, record?: ProjectScene): ProjectScene {
  const { stores, latestConfig } = runtime;
  const { duration, keyframes } = stores.timeline.store.getState();
  return {
    id: record?.id ?? createSceneId(),
    name: record?.name ?? defaultSceneName(0),
    config: latestConfig(),
    timeline: { duration, keyframes },
    sceneObjects: stores.scene.store.getState().sceneObjects,
    bindings: record?.bindings ?? {},
    transition: record?.transition ?? { kind: 'cut', duration: 0 },
  };
}

/** Scenes with the active one refreshed from the live slices; a single-scene project gives one scene. */
export function currentScenes(runtime: StudioRuntime): { scenes: ProjectScene[]; activeIndex: number } {
  const { scenes, activeIndex } = runtime.stores.projectScenes.store.getState();
  if (scenes.length === 0) return { scenes: [captureLiveScene(runtime)], activeIndex: 0 };
  return { scenes: scenes.map((sc, i) => (i === activeIndex ? captureLiveScene(runtime, sc) : sc)), activeIndex };
}

/** Writes the live state of the active scene back into the slice (before a switch or a save). */
export function commitLiveScene(runtime: StudioRuntime): ProjectScene[] {
  const { stores } = runtime;
  const { scenes, activeIndex } = currentScenes(runtime);
  const { variables } = stores.projectScenes.store.getState();
  stores.projectScenes.actions.load(scenes, activeIndex, variables);
  return scenes;
}

export function buildMultiSceneProject(
  runtime: StudioRuntime,
  extras: {
    name: string;
    paint: GlyphMultiSceneProjectFile['paint'];
    nodeGraph: GlyphMultiSceneProjectFile['nodeGraph'];
    remixOf: RemixAttribution | null;
  }
): GlyphMultiSceneProjectFile {
  const { scenes, activeIndex } = currentScenes(runtime);
  const project: GlyphMultiSceneProjectFile = {
    format: GLYPH_MULTI_FORMAT,
    version: GLYPH_MULTI_VERSION,
    name: extras.name,
    savedAt: Date.now(),
    activeScene: activeIndex,
    scenes,
    variables: runtime.stores.projectScenes.store.getState().variables,
    paint: extras.paint,
    nodeGraph: extras.nodeGraph,
  };
  if (extras.remixOf) project.remixOf = extras.remixOf;
  return project;
}

/**
 * Loads one scene into the live slices in the same order as a `.glyph` import (playback stop,
 * config, timeline, 3D objects, shader compile). The config gets the variables applied.
 */
export function applySceneToStudio(
  runtime: StudioRuntime,
  scene: ProjectScene,
  variables: readonly ProjectVariable[],
  compileShader: (shader: StudioConfig['customShader']) => void
): StudioConfig {
  const { stores, updateConfig } = runtime;
  const config = effectiveSceneConfig(scene, variables);
  stores.timeline.actions.setPlaying(false);
  updateConfig(config);
  stores.timeline.actions.setDuration(scene.timeline.duration);
  stores.timeline.actions.setKeyframes(scene.timeline.keyframes);
  stores.scene.actions.setSceneObjects(scene.sceneObjects);
  compileShader(config.customShader);
  return config;
}
