import type { SceneObject3D } from '../types/studio';
import { createStore, fieldSetter, type Store } from './createStore';

/**
 * 3D scene builder state (TD-001 step 3, ADR-008): custom objects (primitives, 3D text, extruded
 * SVG) and the loaded model with its animation clips. Formerly four `useState` in `App`.
 *
 * The gizmo target is the last object (`activeSceneObject`); the gizmo mode is UI state (`uiStore`).
 */
export interface SceneState {
  sceneObjects: SceneObject3D[];
  modelLabel: string;
  animationClips: string[];
  /** -1: no clip playing. */
  activeClipIndex: number;
}

export const DEFAULT_MODEL_LABEL = 'Cyber Humanoid (Built-in 3D)';

export function initialSceneState(): SceneState {
  return { sceneObjects: [], modelLabel: DEFAULT_MODEL_LABEL, animationClips: [], activeClipIndex: -1 };
}

/** Object moved by the viewport gizmo: the most recently added one. */
export function activeSceneObject(objects: readonly SceneObject3D[]): SceneObject3D | null {
  return objects.length > 0 ? objects[objects.length - 1] : null;
}

export function createSceneActions(store: Store<SceneState>) {
  return {
    setSceneObjects: fieldSetter(store, 'sceneObjects'),
    addSceneObject(obj: SceneObject3D) {
      store.setState((s) => ({ sceneObjects: [...s.sceneObjects, obj] }));
    },
    /** Shallow-merges `patch` into the object with `id` (gizmo drag). */
    patchSceneObject(id: string, patch: Partial<SceneObject3D>) {
      store.setState((s) => ({ sceneObjects: s.sceneObjects.map((o) => (o.id === id ? { ...o, ...patch } : o)) }));
    },
    /**
     * A model was loaded (or reset): label, clips and the clip to play. `activeClipIndex` defaults
     * to the first clip when there is one, else -1.
     */
    setModel(label: string, clips: string[], activeClipIndex: number = clips.length > 0 ? 0 : -1) {
      store.setState({ modelLabel: label, animationClips: clips, activeClipIndex });
    },
    setModelLabel: fieldSetter(store, 'modelLabel'),
    setActiveClipIndex: fieldSetter(store, 'activeClipIndex'),
  };
}

export type SceneActions = ReturnType<typeof createSceneActions>;

export interface SceneSlice {
  store: Store<SceneState>;
  actions: SceneActions;
}

export function createSceneSlice(initial: SceneState = initialSceneState()): SceneSlice {
  const store = createStore(initial);
  return { store, actions: createSceneActions(store) };
}
