import { describe, expect, it } from 'vitest';
import { activeSceneObject, createSceneSlice, DEFAULT_MODEL_LABEL } from '../state/sceneStore';
import type { SceneObject3D } from '../types/studio';

const obj = (id: string): SceneObject3D => ({
  id,
  name: id,
  kind: 'torus',
  position: [0, 0, 0],
  rotation: [0, 0, 0],
  scale: [1, 1, 1],
  color: '#ffffff',
  emissive: true,
  visible: true,
});

describe('scene slice (TD-001 step 3)', () => {
  it('starts like the former useState defaults', () => {
    expect(createSceneSlice().store.getState()).toEqual({
      sceneObjects: [],
      modelLabel: DEFAULT_MODEL_LABEL,
      animationClips: [],
      activeClipIndex: -1,
    });
  });

  it('add, patch and the gizmo target (last object)', () => {
    const s = createSceneSlice();
    expect(activeSceneObject(s.store.getState().sceneObjects)).toBeNull();
    s.actions.addSceneObject(obj('a'));
    s.actions.addSceneObject(obj('b'));
    s.actions.patchSceneObject('a', { position: [1, 2, 3] });
    const [a, b] = s.store.getState().sceneObjects;
    expect(a.position).toEqual([1, 2, 3]);
    expect(activeSceneObject(s.store.getState().sceneObjects)).toBe(b);
  });

  it('setModel picks the first clip by default, or the given index', () => {
    const s = createSceneSlice();
    s.actions.setModel('Robot', ['idle', 'walk']);
    expect(s.store.getState()).toMatchObject({ modelLabel: 'Robot', animationClips: ['idle', 'walk'], activeClipIndex: 0 });
    s.actions.setModel('Statue', []);
    expect(s.store.getState().activeClipIndex).toBe(-1);
    s.actions.setModel('Robot', ['idle'], -1);
    expect(s.store.getState().activeClipIndex).toBe(-1);
  });
});
