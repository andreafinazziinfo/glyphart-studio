/** TD-071: rewinding a loaded model for an export and bringing the live one back (real three.js and three-vrm). */
import * as THREE from 'three';
import { VRMSpringBoneJoint, VRMSpringBoneManager, type VRM } from '@pixiv/three-vrm';
import { describe, expect, it, vi } from 'vitest';
import { beginModelExport } from '../engine/three/modelExportState';

const STEP = 1 / 12;

/** A root > model > bone with a one second position clip on the bone. */
function clipRig() {
  const root = new THREE.Group();
  const model = new THREE.Group();
  const bone = new THREE.Object3D();
  bone.name = 'bone';
  model.add(bone);
  root.add(model);
  const clip = (name: string, to: number) =>
    new THREE.AnimationClip(name, 1, [new THREE.VectorKeyframeTrack('bone.position', [0, 1], [0, 0, 0, to, 0, 0])]);
  const mixer = new THREE.AnimationMixer(model);
  const walk = mixer.clipAction(clip('walk', 1));
  const run = mixer.clipAction(clip('run', 5));
  return { root, model, bone, mixer, walk, run };
}

/** A swinging spring bone hanging from a root that turns with the clock, as `render` does. */
function springRig() {
  const root = new THREE.Group();
  const model = new THREE.Group();
  const bone = new THREE.Object3D();
  const tip = new THREE.Object3D();
  model.position.set(0.5, 1, 0);
  bone.position.set(0.3, 0, 0);
  tip.position.set(0, -0.4, 0);
  root.add(model);
  model.add(bone);
  bone.add(tip);
  root.updateMatrixWorld(true);
  const joint = new VRMSpringBoneJoint(bone, tip, { stiffness: 0.4, gravityPower: 0.3, dragForce: 0.1 });
  const springs = new VRMSpringBoneManager();
  springs.addJoint(joint);
  springs.setInitState();
  const uv = { value: 0 };
  const vrm = {
    springBoneManager: springs,
    humanoid: { resetNormalizedPose: vi.fn(), update: vi.fn() },
    materials: [{ uniforms: { uvAnimationScrollXOffset: uv } }, {}],
  } as unknown as VRM;
  let t = 0;
  const step = () => {
    t += STEP;
    uv.value += STEP;
    springs.update(STEP);
    root.rotation.y = Math.sin(t * 9) * 1.4;
    root.updateMatrixWorld(); // the renderer does this at the end of every frame
    return [...bone.quaternion.toArray(), uv.value];
  };
  return { root, model, vrm, bone, step, rewindClock: (to = 0) => void (t = to), clock: () => t };
}

describe('beginModelExport', () => {
  it('clip: the export starts at 0 at full weight, the preview resumes at its own time', () => {
    const { root, model, bone, mixer, walk } = clipRig();
    walk.play();
    mixer.update(0.7);
    const play = () => {
      const restore = beginModelExport({ root, model, vrm: null, mixer, action: walk });
      const xs = [0, 1, 2].map(() => (mixer.update(0.1), bone.position.x));
      restore();
      return xs;
    };
    const first = play();
    expect(first[0]).toBeCloseTo(0.1);
    expect(walk.time).toBeCloseTo(0.7);
    expect(bone.position.x).toBeCloseTo(0.7);
    mixer.update(0.13);
    expect(bone.position.x).toBeCloseTo(0.83);
    expect(play()).toEqual(first);
  });

  it('clip: a cross-fade still running in the preview does not leak into the export', () => {
    const { root, model, bone, mixer, walk, run } = clipRig();
    walk.play();
    mixer.update(0.5);
    run.reset().play();
    walk.crossFadeTo(run, 0.25, false);
    mixer.update(0.05);
    const restore = beginModelExport({ root, model, vrm: null, mixer, action: run });
    mixer.update(0.1);
    expect(bone.position.x).toBeCloseTo(0.5); // run only: 5 * 0.1
    restore();
    expect(run.time).toBeCloseTo(0.05);
  });

  it('VRM: springs and UV animation repeat exactly, and the preview continues as if never exported', () => {
    const run = (live: number, exportInBetween: boolean) => {
      const rig = springRig();
      for (let i = 0; i < live; i++) rig.step();
      let exported: number[][] = [];
      if (exportInBetween) {
        const at = rig.clock();
        rig.rewindClock();
        const restore = beginModelExport({ root: rig.root, model: rig.model, vrm: rig.vrm, mixer: null, action: null });
        exported = [0, 1, 2, 3].map(() => rig.step());
        restore();
        rig.rewindClock(at);
      }
      return { exported, after: [0, 1, 2].map(() => rig.step()) };
    };
    const short = run(3, true);
    const long = run(17, true);
    expect(long.exported).toEqual(short.exported);
    expect(new Set(short.exported.map(String)).size).toBe(4); // the spring really moves
    const undisturbed = run(17, false).after.flat();
    long.after.flat().forEach((v, i) => expect(v).toBeCloseTo(undisturbed[i], 12));
  });

  it('VRM: a failed rewind reports its own error and puts pose, springs and UV back', () => {
    const rig = springRig();
    for (let i = 0; i < 5; i++) rig.step();
    const state = () => [...rig.bone.quaternion.toArray(), rig.root.rotation.y];
    const before = state();
    const { mixer, walk } = clipRig();
    vi.spyOn(walk, 'reset').mockImplementation(() => {
      throw new Error('mixer broken'); // fails the rewind and the first restore step
    });
    expect(() => beginModelExport({ root: rig.root, model: rig.model, vrm: rig.vrm, mixer, action: walk })).toThrow('mixer broken');
    state().forEach((v, i) => expect(v).toBeCloseTo(before[i], 12));
    const next = rig.step();
    const untouched = springRig();
    for (let i = 0; i < 5; i++) untouched.step();
    untouched.step().forEach((v, i) => expect(next[i]).toBeCloseTo(v, 12));
  });

  it('does nothing for models posed from the clock alone', () => {
    const root = new THREE.Group();
    root.rotation.y = 1;
    beginModelExport({ root, model: null, vrm: null, mixer: null, action: null })();
    beginModelExport({ root, model: new THREE.Group(), vrm: null, mixer: null, action: null })();
    expect(root.rotation.y).toBe(1);
  });
});
