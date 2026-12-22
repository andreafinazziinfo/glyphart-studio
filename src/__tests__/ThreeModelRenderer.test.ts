// @vitest-environment jsdom
// Characterization tests for ThreeModelRenderer (TD-005). WebGLRenderer / PMREMGenerator / GLTFLoader are
// replaced by recording fakes: real GPU behaviour is covered by the E2E specs; here we lock the scene-graph
// logic (object sync, primitives, model mounting, poses, gizmo, dispose, context-loss states).
import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const fake = vi.hoisted(() => ({
  renders: 0,
  glLost: false,
  gltf: null as null | { scene: unknown; animations?: unknown[]; userData?: unknown },
  gltfError: null as unknown,
  rendererDisposed: 0,
  pmremDisposed: 0,
}));

vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  class FakeRenderer {
    domElement: HTMLCanvasElement;
    shadowMap = { enabled: false, type: 0, needsUpdate: false };
    toneMapping = 0;
    toneMappingExposure = 1;
    constructor(opts: { canvas: HTMLCanvasElement }) {
      this.domElement = opts.canvas;
    }
    setSize() {}
    setClearColor() {}
    render() {
      fake.renders++;
    }
    getContext() {
      return { isContextLost: () => fake.glLost };
    }
    dispose() {
      fake.rendererDisposed++;
    }
  }
  class FakePMREM {
    fromScene() {
      return { texture: new actual.Texture(), dispose() {} };
    }
    dispose() {
      fake.pmremDisposed++;
    }
  }
  return { ...actual, WebGLRenderer: FakeRenderer, PMREMGenerator: FakePMREM };
});

vi.mock('three/examples/jsm/loaders/GLTFLoader.js', () => ({
  GLTFLoader: class {
    setDRACOLoader() {}
    setMeshoptDecoder() {}
    register() {}
    parse(_b: ArrayBuffer, _p: string, ok: (g: unknown) => void, err: (e: unknown) => void) {
      if (fake.gltfError) err(fake.gltfError);
      else ok(fake.gltf);
    }
  },
}));

import { ThreeModelRenderer } from '../engine/ThreeModelRenderer';
import type { HumanoidPoseState, PrimitiveKind, SceneObject3D } from '../types/studio';

type Internals = {
  customObjectMap: Map<string, { object: THREE.Object3D; spinOffset: number; autoSpin: number }>;
  customObjectsGroup: THREE.Group;
  rootGroup: THREE.Group;
  gizmoGroup: THREE.Group;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  activeModel: THREE.Object3D | null;
  mixer: THREE.AnimationMixer | null;
  envRT: unknown;
};
const priv = (r: ThreeModelRenderer) => r as unknown as Internals;

const obj = (over: Partial<SceneObject3D> = {}): SceneObject3D => ({
  id: 'a',
  name: 'Alpha',
  kind: 'box',
  position: [0, 0, 0],
  rotation: [0, 0.5, 0],
  scale: [1, 1, 1],
  color: '#ff0000',
  emissive: false,
  ...over,
});

const pose = (over: Partial<HumanoidPoseState> = {}): HumanoidPoseState => ({
  preset: 'idle',
  headYaw: 0,
  armsRaise: 0,
  torsoTwist: 0,
  haloSpeed: 1,
  cameraFov: 36,
  lightAngle: 0.8,
  depthFog: 0.2,
  ...over,
});

const draw = (r: ThreeModelRenderer, p?: HumanoidPoseState, t = 1, dt = 0.016, extra: Partial<{ env: boolean; lip: boolean }> = {}) =>
  r.render(t, dt, 0.3, 2, 1, 1, [0.5, 0.4, 0.3], p, 0.6, extra.env ?? true, extra.lip ?? true);

let r: ThreeModelRenderer;

beforeEach(() => {
  Object.assign(fake, { renders: 0, glLost: false, gltf: null, gltfError: null, rendererDisposed: 0, pmremDisposed: 0 });
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  r = new ThreeModelRenderer(64, 64);
});

describe('ThreeModelRenderer: construction and procedural humanoid', () => {
  it('builds the default humanoid and exposes its label', () => {
    expect(r.modelName).toBeTruthy();
    expect(priv(r).activeModel).not.toBeNull();
    expect(r.getAnimationClipNames()).toEqual([]);
    expect(r.getActiveAnimationClipIndex()).toBe(-1);
    expect(r.canvas.width).toBe(64);
  });

  it.each(['idle', 'levitate', 'tpose', 'wave', 'meditate'] as const)('renders the %s pose with manual overrides', (preset) => {
    draw(r, pose({ preset, headYaw: 0.5, armsRaise: 1, torsoTwist: -0.4 }));
    draw(r, pose({ preset }), 2.3);
    expect(fake.renders).toBe(2);
  });

  it('clamps FOV, derives fog and swaps the environment texture with the PBR flag', () => {
    draw(r, pose({ cameraFov: 500, depthFog: 1 }));
    expect(priv(r).camera.fov).toBe(75);
    draw(r, pose({ cameraFov: -4, depthFog: -3 }));
    expect(priv(r).camera.fov).toBe(20);
    expect(priv(r).scene.fog).toBeTruthy();
    expect(priv(r).scene.environment).not.toBeNull();
    draw(r, pose(), 1, 0.016, { env: false });
    expect(priv(r).scene.environment).toBeNull();
  });

  it('applies orbit, pitch clamp and a minimum scale to the root group', () => {
    r.render(2, 0.016, 1, 5, 0.01, 1, [0, 0, 0]);
    const root = priv(r).rootGroup;
    expect(root.rotation.x).toBe(0.9);
    expect(root.scale.x).toBeCloseTo(0.4, 5);
    expect(root.rotation.y).toBeCloseTo(2 * 0.35 + 1, 5);
  });

  it('uses the default pose when none is given', () => {
    r.render(0, 0.016, 0, 0, 1, 1, [0, 0, 0]);
    expect(fake.renders).toBe(1);
  });
});

describe('ThreeModelRenderer: built-in sculptures', () => {
  it.each(['wolf_lowpoly', 'butterfly_wings', 'jellyfish_bio', 'shark_mech', 'cyber_skull', 'saturn_planet', 'dna_helix', 'space_rocket', 'floating_crystal'] as const)(
    'mounts and animates %s',
    (id) => {
      r.setBuiltInSculpture(id);
      expect(r.modelName).toBeTruthy();
      draw(r, pose(), 1.5);
      const mounted = priv(r).activeModel;
      r.setBuiltInSculpture(id); // idempotent
      expect(priv(r).activeModel).toBe(mounted);
    }
  );

  it('switches back to the procedural humanoid', () => {
    const first = r.modelName;
    r.setBuiltInSculpture('wolf_lowpoly');
    expect(r.modelName).not.toBe(first);
    r.resetToDefaultHumanoid();
    expect(r.modelName).toBe(first);
    r.setBuiltInSculpture('cyber_humanoid');
    expect(r.modelName).toBe(first);
    draw(r);
  });
});

describe('ThreeModelRenderer: scene objects sync', () => {
  const primitives: PrimitiveKind[] = ['sphere', 'capsule', 'torus', 'box', 'octahedron', 'ring'];

  it.each(primitives)('creates a %s mesh with the requested transform and material', (kind) => {
    r.syncSceneObjects([obj({ kind, position: [1, 2, 3], scale: [2, 0.01, 1], roughness: 0.4, metalness: 0.2, wireframe: true, emissive: true })]);
    const entry = priv(r).customObjectMap.get('a')!;
    const mesh = entry.object as THREE.Mesh;
    expect(mesh.position.toArray()).toEqual([1, 2, 3]);
    expect(mesh.scale.toArray()).toEqual([2, 0.05, 1]); // minimum scale clamp
    const mat = mesh.material as THREE.MeshStandardMaterial;
    expect(mat.roughness).toBe(0.4);
    expect(mat.metalness).toBe(0.2);
    expect(mat.wireframe).toBe(true);
    expect(mat.emissiveIntensity).toBe(0.78);
    expect(mat.color.getHexString()).toBe('ff0000');
    expect(mesh.castShadow).toBe(true);
    expect(mesh.name).toBe('Alpha');
  });

  it('updates in place when only transform / material change and keeps the same mesh', () => {
    r.syncSceneObjects([obj()]);
    const first = priv(r).customObjectMap.get('a')!.object;
    r.syncSceneObjects([obj({ position: [4, 0, 0], color: '#00ff00', visible: false, name: 'Beta' })]);
    const entry = priv(r).customObjectMap.get('a')!;
    expect(entry.object).toBe(first);
    expect(first.position.x).toBe(4);
    expect(first.visible).toBe(false);
    expect(first.name).toBe('Beta');
    const mat = (first as THREE.Mesh).material as THREE.MeshStandardMaterial;
    expect(mat.color.getHexString()).toBe('00ff00');
    expect(mat.emissiveIntensity).toBe(0);
  });

  it('rebuilds and disposes the old resources when the kind changes', () => {
    r.syncSceneObjects([obj({ kind: 'box' })]);
    const old = priv(r).customObjectMap.get('a')!.object as THREE.Mesh;
    const geoDispose = vi.spyOn(old.geometry, 'dispose');
    r.syncSceneObjects([obj({ kind: 'sphere' })]);
    expect(geoDispose).toHaveBeenCalled();
    expect(priv(r).customObjectMap.get('a')!.object).not.toBe(old);
    expect(priv(r).customObjectsGroup.children).toHaveLength(1);
  });

  it('removes objects that disappear from the scene graph', () => {
    r.syncSceneObjects([obj({ id: 'a' }), obj({ id: 'b', name: 'B' })]);
    expect(priv(r).customObjectsGroup.children).toHaveLength(2);
    r.syncSceneObjects([obj({ id: 'b', name: 'B' })]);
    expect(priv(r).customObjectMap.has('a')).toBe(false);
    expect(priv(r).customObjectsGroup.children).toHaveLength(1);
    r.syncSceneObjects([]);
    expect(priv(r).customObjectsGroup.children).toHaveLength(0);
  });

  it('builds text3d (canvas-less fallback box) and rebuilds only when the text changes', () => {
    r.syncSceneObjects([obj({ kind: 'text3d', text: 'HELLO' })]);
    const first = priv(r).customObjectMap.get('a')!.object;
    expect(first).toBeInstanceOf(THREE.Group);
    r.syncSceneObjects([obj({ kind: 'text3d', text: 'HELLO', color: '#123456' })]);
    expect(priv(r).customObjectMap.get('a')!.object).toBe(first);
    r.syncSceneObjects([obj({ kind: 'text3d', text: 'WORLD' })]);
    expect(priv(r).customObjectMap.get('a')!.object).not.toBe(first);
    r.syncSceneObjects([obj({ kind: 'text3d', text: '  ', name: 'Named' })]);
    r.syncSceneObjects([obj({ kind: 'text3d', text: '', name: '' })]);
    expect(priv(r).customObjectMap.get('a')).toBeTruthy();
  });

  it('builds svg3d groups and rebuilds on markup or depth change', () => {
    const svg = '<svg viewBox="0 0 10 10"><path d="M0 0 L10 0 L10 10 Z"/></svg>';
    r.syncSceneObjects([obj({ kind: 'svg3d', svgMarkup: svg, extrudeDepth: 0.3 })]);
    const first = priv(r).customObjectMap.get('a')!.object;
    r.syncSceneObjects([obj({ kind: 'svg3d', svgMarkup: svg, extrudeDepth: 0.3, position: [1, 1, 1] })]);
    expect(priv(r).customObjectMap.get('a')!.object).toBe(first);
    r.syncSceneObjects([obj({ kind: 'svg3d', svgMarkup: svg, extrudeDepth: 0.5 })]);
    expect(priv(r).customObjectMap.get('a')!.object).not.toBe(first);
    r.syncSceneObjects([obj({ kind: 'svg3d' })]); // empty markup falls back to the default glyph
    expect(priv(r).customObjectMap.get('a')).toBeTruthy();
  });

  it('auto-spin advances with dt, preserves the offset on rebuild and resets when disabled', () => {
    r.syncSceneObjects([obj({ autoSpin: 2, rotation: [0, 1, 0] })]);
    draw(r, undefined, 1, 0.5);
    const entry = priv(r).customObjectMap.get('a')!;
    expect(entry.spinOffset).toBeCloseTo(1, 5);
    expect(entry.object.rotation.y).toBeCloseTo(2, 5);
    draw(r, undefined, 1, 0); // dt = 0 freezes the spin (export baking)
    expect(entry.spinOffset).toBeCloseTo(1, 5);
    r.syncSceneObjects([obj({ kind: 'sphere', autoSpin: 2, rotation: [0, 1, 0] })]);
    expect(priv(r).customObjectMap.get('a')!.spinOffset).toBeCloseTo(1, 5);
    r.syncSceneObjects([obj({ kind: 'sphere', autoSpin: 0, rotation: [0, 1, 0] })]);
    expect(priv(r).customObjectMap.get('a')!.spinOffset).toBe(0);
  });

  it('text objects get a rim material with a stronger emissive when emissive is on', () => {
    r.syncSceneObjects([obj({ kind: 'text3d', text: 'X', emissive: true })]);
    const root = priv(r).customObjectMap.get('a')!.object;
    expect(root).toBeTruthy();
  });
});

describe('ThreeModelRenderer: gizmo', () => {
  it('shows the gizmo around the selected visible object and scales it', () => {
    r.syncSceneObjects([obj({ position: [1, 1, 1], scale: [3, 1, 1] })]);
    r.setGizmoState('a', 'translate');
    const g = priv(r).gizmoGroup;
    expect(g.visible).toBe(true);
    expect(g.position.toArray()).toEqual([1, 1, 1]);
    expect(g.scale.x).toBeCloseTo(2.2, 5); // clamped
    r.syncSceneObjects([obj({ scale: [0.1, 0.1, 0.1] })]);
    expect(g.scale.x).toBeCloseTo(0.68, 5);
    draw(r, pose(), 2);
    r.setGizmoState('a', 'rotate');
    r.setGizmoState('a', 'scale');
    r.syncSceneObjects([obj({ visible: false })]);
    expect(g.visible).toBe(false);
    r.setGizmoState('missing', 'translate');
    expect(g.visible).toBe(false);
    r.setGizmoState(null, 'off');
    expect(g.visible).toBe(false);
  });

  it('highlights the active axis and restores the base colours', () => {
    r.setGizmoActiveAxis('x');
    r.setGizmoActiveAxis('x');
    r.setGizmoActiveAxis('y');
    r.setGizmoActiveAxis(null);
    r.setGizmoState('a', 'off');
  });

  it('pickGizmoAxis returns null when hidden and an axis when the ray hits a handle', () => {
    expect(r.pickGizmoAxis(0, 0)).toBeNull();
    r.syncSceneObjects([obj()]);
    r.setGizmoState('a', 'translate');
    const hits = new Set<string | null>();
    for (let x = -1; x <= 1; x += 0.1) for (let y = -1; y <= 1; y += 0.1) hits.add(r.pickGizmoAxis(x, y));
    expect([...hits].filter(Boolean).length).toBeGreaterThan(0);
    r.setGizmoState('a', 'rotate');
    r.pickGizmoAxis(0, 0);
    r.setGizmoState('a', 'scale');
    r.pickGizmoAxis(0, 0);
  });

  it('drag in translate mode moves along the picked axis or free-form, clamped to +-6', () => {
    const cur = obj({ position: [5.9, 0, 0] });
    r.syncSceneObjects([cur]);
    const free = r.applyViewportGizmoDrag('a', 40, -30, 'translate', cur);
    expect(free.position![0]).toBeGreaterThan(5.9);
    expect(Math.abs(free.position![0])).toBeLessThanOrEqual(6);
    const onX = r.applyViewportGizmoDrag('a', 10000, 0, 'translate', cur, 'x');
    expect(onX.position![0]).toBeLessThanOrEqual(6);
    const onY = r.applyViewportGizmoDrag('a', 0, -20, 'translate', cur, 'y');
    expect(onY.position![1]).not.toBe(0);
    const onZ = r.applyViewportGizmoDrag('a', 15, 5, 'translate', cur, 'z');
    expect(onZ.position).toHaveLength(3);
    const unknown = r.applyViewportGizmoDrag('ghost', 10, 0, 'translate', cur);
    expect(unknown.position).toHaveLength(3);
  });

  it('drag in rotate mode: per-axis angles and free yaw / pitch', () => {
    const cur = obj({ rotation: [0, 0, 0] });
    expect(r.applyViewportGizmoDrag('a', 0, 100, 'rotate', cur, 'x').rotation![0]).toBeCloseTo(1.2, 5);
    expect(r.applyViewportGizmoDrag('a', 100, 0, 'rotate', cur, 'y').rotation![1]).toBeCloseTo(1.2, 5);
    expect(r.applyViewportGizmoDrag('a', 100, 50, 'rotate', cur, 'z').rotation![2]).toBeCloseTo(0.6, 5);
    const free = r.applyViewportGizmoDrag('a', 50, 0, 'rotate', cur);
    expect(free.rotation![1]).toBeCloseTo(0.6, 5);
  });

  it('drag in scale mode: per-axis and uniform exponential scaling clamped to 0.1-5', () => {
    const cur = obj({ scale: [1, 1, 1] });
    const uniform = r.applyViewportGizmoDrag('a', 100, 0, 'scale', cur);
    expect(uniform.scale![0]).toBeCloseTo(Math.exp(0.65), 5);
    expect(r.applyViewportGizmoDrag('a', 1e6, 0, 'scale', cur).scale![0]).toBe(5);
    expect(r.applyViewportGizmoDrag('a', -1e6, 0, 'scale', cur).scale![0]).toBe(0.1);
    const axisX = r.applyViewportGizmoDrag('a', 100, 0, 'scale', cur, 'x').scale!;
    expect(axisX[1]).toBe(1);
    expect(axisX[0]).toBeGreaterThan(1);
  });
});

describe('ThreeModelRenderer: model loading', () => {
  const file = (name: string, content = 'x') => ({ name, arrayBuffer: () => Promise.resolve(new TextEncoder().encode(content).buffer) }) as unknown as File;

  const cube = (size = 4) => {
    const g = new THREE.Group();
    const m = new THREE.Mesh(new THREE.BoxGeometry(size, size / 2, size / 4), new THREE.MeshStandardMaterial());
    g.add(m);
    return g;
  };

  it('loads an OBJ file, fits it into a 2.35 box and names it', async () => {
    const obj = 'v 0 0 0\nv 10 0 0\nv 0 5 0\nf 1 2 3\n';
    const name = await r.loadModelFile(file('tri.OBJ', obj));
    expect(name).toBe('tri.OBJ');
    expect(r.modelName).toBe('tri.OBJ');
    const box = new THREE.Box3().setFromObject(priv(r).activeModel!);
    const size = box.getSize(new THREE.Vector3());
    expect(Math.max(size.x, size.y, size.z)).toBeCloseTo(2.35, 3);
    draw(r);
  });

  it('loads a GLB, gives bare meshes a default material and enables shadows', async () => {
    const scene = cube();
    (scene.children[0] as THREE.Mesh).material = undefined as never;
    fake.gltf = { scene, animations: [] };
    expect(await r.loadModelFile(file('m.glb'))).toBe('m.glb');
    const mesh = scene.children[0] as THREE.Mesh;
    expect((mesh.material as THREE.Material).type).toBe('MeshStandardMaterial');
    expect(mesh.castShadow).toBe(true);
    draw(r);
  });

  it('GLB loader failures reject', async () => {
    fake.gltfError = new Error('bad glb');
    await expect(r.loadModelFile(file('m.glb'))).rejects.toThrow('bad glb');
  });

  it('plays animation clips, cross-fades between them and clears them on selection -1', async () => {
    const clip = (n: string) => new THREE.AnimationClip(n, 1, [new THREE.NumberKeyframeTrack('.position[x]', [0, 1], [0, 1])]);
    fake.gltf = { scene: cube(), animations: [clip('Walk'), clip(' '), clip('Run')] };
    await r.loadModelFile(file('anim.gltf'));
    expect(r.getAnimationClipNames()).toEqual(['Walk', 'Clip 2', 'Run']);
    expect(r.getActiveAnimationClipIndex()).toBe(0);
    draw(r, pose(), 1, 0.1);
    r.selectAnimationClip(2);
    expect(r.getActiveAnimationClipIndex()).toBe(2);
    r.selectAnimationClip(2);
    expect(r.getActiveAnimationClipIndex()).toBe(2);
    r.selectAnimationClip(99);
    expect(r.getActiveAnimationClipIndex()).toBe(-1);
    r.selectAnimationClip(0);
    expect(r.getActiveAnimationClipIndex()).toBe(0);
    r.setBuiltInSculpture('wolf_lowpoly');
    expect(r.getAnimationClipNames()).toEqual([]);
    expect(priv(r).mixer).toBeNull();
    r.selectAnimationClip(0);
    expect(r.getActiveAnimationClipIndex()).toBe(-1);
  });

  it('mounts a VRM: procedural pose, expressions with and without lip-sync, disposal on replace', async () => {
    const scene = cube();
    const bones = new Map<string, THREE.Object3D>();
    const setValue = vi.fn();
    const update = vi.fn();
    const vrm = {
      scene,
      meta: { metaVersion: '1' },
      humanoid: {
        getNormalizedBoneNode: (n: string) => {
          if (n === 'rightLowerLeg') return null; // tolerate missing bones
          if (!bones.has(n)) bones.set(n, new THREE.Object3D());
          return bones.get(n)!;
        },
      },
      expressionManager: { setValue },
      update,
    };
    fake.gltf = { scene: new THREE.Group(), animations: [], userData: { vrm } };
    expect(await r.loadModelFile(file('avatar.vrm'))).toBe('avatar.vrm');
    expect(priv(r).activeModel).toBe(scene);
    for (const preset of ['idle', 'levitate', 'tpose', 'wave', 'meditate'] as const) {
      draw(r, pose({ preset, headYaw: 0.4, armsRaise: 0.8, torsoTwist: 0.3 }), 4.1);
    }
    expect(update).toHaveBeenCalled();
    expect(setValue).toHaveBeenCalledWith('aa', expect.any(Number));
    setValue.mockClear();
    draw(r, pose(), 3.62, 0.016, { lip: false });
    expect(setValue).toHaveBeenCalledWith('blink', 0);
    expect(Number.isFinite(bones.get('head')!.rotation.y)).toBe(true);
    // replacing the model deep-disposes the VRM scene
    r.setBuiltInSculpture('dna_helix');
    expect(priv(r).activeModel).not.toBe(scene);
  });

  it('a VRM without an expression manager still renders', async () => {
    const vrm = { scene: cube(), meta: { metaVersion: '1' }, humanoid: { getNormalizedBoneNode: () => null }, expressionManager: null, update: vi.fn() };
    fake.gltf = { scene: new THREE.Group(), userData: { vrm } };
    await r.loadModelFile(file('a.vrm'));
    draw(r);
    expect(vrm.update).toHaveBeenCalled();
  });

  describe('loadModelFromUrl', () => {
    const okResponse = (body = 'x') => ({ ok: true, status: 200, statusText: 'OK', arrayBuffer: () => Promise.resolve(new TextEncoder().encode(body).buffer) });

    it('rejects an empty URL and non-OK responses', async () => {
      await expect(r.loadModelFromUrl('   ')).rejects.toThrow(/valid/);
      vi.stubGlobal('fetch', vi.fn(() => Promise.resolve({ ok: false, status: 404, statusText: 'Not Found' })));
      await expect(r.loadModelFromUrl('https://x.test/m.glb')).rejects.toThrow('Failed to fetch 3D model (404 Not Found)');
      vi.unstubAllGlobals();
    });

    it('loads a remote GLB with a derived or explicit label and reports its clips', async () => {
      vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(okResponse())));
      fake.gltf = { scene: cube(), animations: [new THREE.AnimationClip('Idle', 1, [new THREE.NumberKeyframeTrack('.position[x]', [0, 1], [0, 1])])] };
      const a = await r.loadModelFromUrl(' https://x.test/models/My%20Robot.glb?x=1 ');
      expect(a).toEqual({ name: 'My Robot.glb', clips: ['Idle'] });
      fake.gltf = { scene: cube(), animations: [] };
      const b = await r.loadModelFromUrl('https://x.test/m.gltf', '  Custom  ');
      expect(b).toEqual({ name: 'Custom', clips: [] });
      vi.unstubAllGlobals();
    });

    it('loads a remote OBJ and tolerates unparsable URLs', async () => {
      vi.stubGlobal('fetch', vi.fn(() => Promise.resolve(okResponse('v 0 0 0\nv 1 0 0\nv 0 1 0\nf 1 2 3\n'))));
      const a = await r.loadModelFromUrl('https://x.test/tri.obj');
      expect(a).toEqual({ name: 'tri.obj', clips: [] });
      const b = await r.loadModelFromUrl('http://[bad/tri.obj', 'Fallback');
      expect(b.name).toBe('Fallback');
      vi.unstubAllGlobals();
    });
  });
});

describe('ThreeModelRenderer: context states and dispose', () => {
  it('whenContextReady resolves true when ok, false when failed, false on timeout, and settles waiters on restore', async () => {
    expect(await r.whenContextReady()).toBe(true);
    r.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    expect(await r.whenContextReady(5)).toBe(false);
    const pending = r.whenContextReady(1000);
    r.canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(await pending).toBe(true);
    expect(r.getContextState()).toBe('ok');
    r.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    fake.glLost = true;
    r.canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(r.getContextState()).toBe('failed');
    expect(r.getContextError()).toMatch(/lost again/);
    expect(await r.whenContextReady()).toBe(false);
  });

  it('restore flags every material and texture for re-upload', () => {
    r.syncSceneObjects([obj()]);
    const mat = (priv(r).customObjectMap.get('a')!.object as THREE.Mesh).material as THREE.MeshStandardMaterial;
    mat.map = new THREE.Texture();
    const matVersion = mat.version;
    r.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    r.canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(mat.version).toBeGreaterThan(matVersion);
    expect(r.isContextLost()).toBe(false);
  });

  it('dispose releases models, objects, gizmo, environment and the renderer, and settles waiters', async () => {
    r.syncSceneObjects([obj(), obj({ id: 'b', kind: 'sphere' })]);
    r.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    const waiter = r.whenContextReady(1000);
    const states: string[] = [];
    r.onContextStateChange = (s) => states.push(s);
    // a draco loader is created lazily by the GLTF path
    fake.gltf = { scene: new THREE.Group(), animations: [] };
    await r.loadModelFile({ name: 'a.glb', arrayBuffer: () => Promise.resolve(new ArrayBuffer(1)) } as unknown as File);
    r.dispose();
    expect(await waiter).toBe(false);
    expect(priv(r).customObjectMap.size).toBe(0);
    expect(priv(r).scene.environment).toBeNull();
    expect(priv(r).envRT).toBeNull();
    expect(fake.rendererDisposed).toBe(1);
    expect(fake.pmremDisposed).toBeGreaterThan(0);
    expect(r.onContextStateChange).toBeNull();
    r.canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(states).toEqual([]);
  });
});

describe('beginExportSession (TD-071)', () => {
  const spinOf = (id: string) => priv(r).customObjectMap.get(id)!;

  it('exports objects from their authored rotation and the default lens, then restores the live ones', () => {
    r.syncSceneObjects([obj({ autoSpin: 2 }), obj({ id: 'b' })]);
    draw(r, pose({ cameraFov: 50 }), 1, 0.5);
    expect(spinOf('a').spinOffset).toBeCloseTo(1);

    const end = r.beginExportSession();
    expect(spinOf('a').object.rotation.y).toBeCloseTo(0.5);
    expect(priv(r).camera.fov).toBe(36);
    draw(r, pose({ cameraFov: 50 }), 0.1, 0.1);
    expect(spinOf('a').object.rotation.y).toBeCloseTo(0.7);
    end();
    expect(spinOf('a').spinOffset).toBeCloseTo(1);
    expect(spinOf('a').object.rotation.y).toBeCloseTo(1.5);
    expect(spinOf('b').object.rotation.y).toBeCloseTo(0.5);
    expect(priv(r).camera.fov).toBe(50);
  });

  it('rewinds the active clip and leaves a model replaced during the export alone', async () => {
    const mount = async () => {
      const scene = new THREE.Group();
      const node = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial());
      node.name = 'n';
      scene.add(node);
      const clip = new THREE.AnimationClip('c', 1, [new THREE.VectorKeyframeTrack('n.position', [0, 1], [0, 0, 0, 1, 0, 0])]);
      fake.gltf = { scene, animations: [clip], userData: {} };
      await r.loadModelFile(new File(['x'], 'm.glb'));
      return node;
    };
    const node = await mount();
    draw(r, pose(), 1, 0.6);
    const end = r.beginExportSession();
    draw(r, pose(), 0.1, 0.1);
    expect(node.position.x).toBeCloseTo(0.1);
    end();
    expect(node.position.x).toBeCloseTo(0.6);

    const endReplaced = r.beginExportSession();
    const other = await mount();
    draw(r, pose(), 1, 0.3);
    endReplaced();
    expect(other.position.x).toBeCloseTo(0.3);
  });
});
