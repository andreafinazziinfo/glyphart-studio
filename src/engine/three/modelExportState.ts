import * as THREE from 'three';
import type { VRM } from '@pixiv/three-vrm';

/** The parts of the 3D renderer whose state accumulates from frame to frame. */
export interface ModelExportTarget {
  /** Parent of the model; its live rotation reaches the VRM springs through their world matrices. */
  root: THREE.Object3D;
  model: THREE.Object3D | null;
  vrm: VRM | null;
  mixer: THREE.AnimationMixer | null;
  action: THREE.AnimationAction | null;
}

/** Spring joint tails are private in three-vrm: they are the simulation state, there is no public getter. */
interface SpringTails {
  _currentTail?: THREE.Vector3;
  _prevTail?: THREE.Vector3;
}

/** MToon UV animation accumulators (`material.update(delta)` adds to them). */
const UV_ANIMATION_UNIFORMS = [
  'uvAnimationScrollXOffset',
  'uvAnimationScrollYOffset',
  'uvAnimationRotationPhase',
] as const;

function holdTransforms(nodes: THREE.Object3D[]): () => void {
  const saved = nodes.map((node) => ({
    node,
    position: node.position.clone(),
    quaternion: node.quaternion.clone(),
    scale: node.scale.clone(),
  }));
  return () => {
    for (const { node, position, quaternion, scale } of saved) {
      node.position.copy(position);
      node.quaternion.copy(quaternion);
      node.scale.copy(scale);
      if (!node.matrixAutoUpdate) node.updateMatrix(); // spring bones
    }
  };
}

function holdUvAnimation(vrm: VRM): () => void {
  const saved: { uniform: THREE.IUniform<number>; value: number }[] = [];
  for (const material of vrm.materials ?? []) {
    const uniforms = (material as Partial<THREE.ShaderMaterial>).uniforms;
    for (const name of UV_ANIMATION_UNIFORMS) {
      const uniform = uniforms?.[name] as THREE.IUniform<number> | undefined;
      if (!uniform) continue;
      saved.push({ uniform, value: uniform.value });
      uniform.value = 0;
    }
  }
  return () => {
    for (const { uniform, value } of saved) uniform.value = value;
  };
}

/** Puts the springs at rest on the rest pose, so their start does not depend on the live pose. */
function resetSprings(vrm: VRM, root: THREE.Object3D): () => void {
  const joints = vrm.springBoneManager ? [...vrm.springBoneManager.joints] : [];
  const saved = joints.map((joint) => {
    const tails = joint as unknown as SpringTails;
    return { tails, current: tails._currentTail?.clone(), prev: tails._prevTail?.clone() };
  });
  root.position.set(0, 0, 0);
  root.rotation.set(0, 0, 0);
  root.scale.setScalar(1);
  vrm.humanoid.resetNormalizedPose();
  vrm.humanoid.update();
  // Twice: the first pass resets the bone rotations, the second reads world matrices built from them.
  for (let pass = 0; pass < 2; pass++) {
    root.updateMatrixWorld(true);
    vrm.springBoneManager?.reset();
  }
  return () => {
    for (const { tails, current, prev } of saved) {
      if (current) tails._currentTail?.copy(current);
      if (prev) tails._prevTail?.copy(prev);
    }
  };
}

function restartAction(mixer: THREE.AnimationMixer, action: THREE.AnimationAction, time: number): void {
  mixer.stopAllAction(); // also drops a clip still cross-fading out
  action.reset().play();
  action.time = time;
}

/**
 * Rewinds the loaded model to its start for an export and returns the function that brings back the
 * live pose, clip time and spring motion (TD-071). Models without a clip or a VRM rig are posed from
 * the clock alone and need nothing.
 */
export function beginModelExport({ root, model, vrm, mixer, action }: ModelExportTarget): () => void {
  if (!model || (!vrm && !(mixer && action))) return () => {};
  const nodes: THREE.Object3D[] = [root];
  model.traverse((node) => nodes.push(node));
  const restoreTransforms = holdTransforms(nodes);
  const clipTime = action?.time ?? 0;

  if (mixer) mixer.stopAllAction();
  const restoreSprings = vrm ? resetSprings(vrm, root) : null;
  const restoreUv = vrm ? holdUvAnimation(vrm) : null;
  if (mixer && action) restartAction(mixer, action, 0);

  return () => {
    if (mixer && action) restartAction(mixer, action, clipTime);
    restoreUv?.();
    restoreSprings?.();
    restoreTransforms();
    root.updateMatrixWorld(true); // the springs read last frame's world matrices on their next step
  };
}
