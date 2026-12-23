// @vitest-environment jsdom
/**
 * TD-068: `beginSceneSequence` gives back what loading other scenes would replace (trail history,
 * custom shader program and sliders, 3D objects). Real engine and 3D renderer methods, fake GL.
 */
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { DEFAULT_CONFIG } from '../data/presets';
import { AsciiWebGLEngine } from '../engine/AsciiWebGLEngine';
import { ThreeModelRenderer } from '../engine/ThreeModelRenderer';
import { threeModelModule } from '../engine/threeModelLoader';
import type { SceneObject3D, StudioConfig } from '../types/studio';
import { installFakeCanvasEnv, type FakeEnv } from './helpers/fakeWebGL';

interface Internals {
  trailFBOs: unknown[];
  trailPing: number;
  customShaderProg: unknown;
  compiledCustomCode: string;
  customUniformValues: Record<string, number>;
  threeRenderer: unknown;
  createFBO: (w: number, h: number) => unknown;
}
const shader = (body: string) => ({ enabled: true, code: `void mainImage(out vec4 c, in vec2 p){ ${body} }` }) as StudioConfig['customShader'];
const LIVE = shader('c = vec4(1.0);').code;
const LIVE_SLIDER = `#define AMOUNT 0.5 // @slider 0.0 1.0\n${LIVE}`;
const cfg = (over: Partial<StudioConfig> = {}): StudioConfig => ({ ...structuredClone(DEFAULT_CONFIG), scene: 'ribbons', trails: 0.8, ...over });

let env: FakeEnv;
let engine: AsciiWebGLEngine;
const priv = () => engine as unknown as Internals;
function make(over: Partial<StudioConfig> = {}) {
  env = installFakeCanvasEnv();
  engine = new AsciiWebGLEngine(env.canvas, cfg(over));
}

beforeAll(async () => {
  await threeModelModule.load();
});
afterEach(() => {
  engine?.dispose();
  env?.restore();
  vi.restoreAllMocks();
});

describe('AsciiWebGLEngine.beginSceneSequence', () => {
  it('returns the same trail buffers even when a scene changed their size (native style)', () => {
    make();
    for (let i = 0; i < 3; i++) engine.renderDeterministicFrame(0.02);
    const { trailFBOs, trailPing } = priv();
    const seq = engine.beginSceneSequence();
    seq.load(cfg({ renderStyle: 'native' }), []);
    engine.renderDeterministicFrame(0.02);
    expect(priv().trailFBOs).not.toBe(trailFBOs);
    seq.end(cfg(), []);
    seq.end(cfg({ scene: 'topo_waves' }), []); // idempotent
    expect(priv().trailFBOs).toBe(trailFBOs);
    expect(priv().trailPing).toBe(trailPing);
  });

  it('returns the live shader program with the slider values the user moved, without recompiling', () => {
    make({ customShader: { ...shader(''), code: LIVE_SLIDER } });
    engine.setCustomShaderUniforms({ AMOUNT: 0.9 });
    const { customShaderProg } = priv();
    expect(customShaderProg).toBeTruthy();
    const seq = engine.beginSceneSequence();
    seq.load(cfg({ customShader: shader('c = vec4(0.2);') }), []);
    expect(priv().customShaderProg).not.toBe(customShaderProg);
    const compile = vi.spyOn(engine, 'compileCustomShader');
    seq.end(cfg({ customShader: { ...shader(''), code: LIVE_SLIDER } }), []);
    expect(compile).not.toHaveBeenCalled();
    expect(priv().customShaderProg).toBe(customShaderProg);
    expect(priv().customUniformValues.AMOUNT).toBe(0.9);
  });

  it('draws the open scene with the slider values the user moved, the others with the ones in their code', () => {
    const slider = { ...shader(''), code: LIVE_SLIDER };
    make({ customShader: slider });
    engine.setCustomShaderUniforms({ AMOUNT: 0.9 });
    const seq = engine.beginSceneSequence();
    const amount = () => priv().customUniformValues.AMOUNT;
    seq.load(cfg({ customShader: slider }), [], true);
    expect(amount()).toBe(0.9);
    engine.updateConfig(cfg({ customShader: slider })); // stated again on every frame
    expect(amount()).toBe(0.9);
    seq.load(cfg({ customShader: slider }), []); // a copy of the open scene: same code, own values
    expect(amount()).toBe(0.5);
    seq.load(cfg({ customShader: { ...slider, code: LIVE_SLIDER.replace('0.5', '0.2') } }), []);
    expect(amount()).toBe(0.2);
    seq.load(cfg({ customShader: slider }), [], true);
    expect(amount()).toBe(0.9);
    // Code edited since the values were moved: they belong to the old code.
    seq.load(cfg({ customShader: { ...slider, code: LIVE_SLIDER.replace('0.5', '0.3') } }), [], true);
    expect(amount()).toBe(0.3);
    seq.end(cfg({ customShader: slider }), []);
    expect(amount()).toBe(0.9);
  });

  it.each([[true], [false]])('never mounts a sculpture over a model the user loaded (loaded before the start: %s)', (before) => {
    make({ builtInSculpture: 'wolf_lowpoly' });
    let external = before;
    const mount = vi.fn();
    priv().threeRenderer = { hasExternalModel: () => external, setBuiltInSculpture: mount, syncSceneObjects: vi.fn(), dispose: vi.fn() };
    engine.updateConfig(cfg({ builtInSculpture: 'wolf_lowpoly' }));
    const seq = engine.beginSceneSequence();
    mount.mockClear();
    seq.load(cfg({ builtInSculpture: 'dna_helix' }), []);
    expect(mount).toHaveBeenCalledTimes(before ? 0 : 1);
    external = true; // the file finished loading while that scene was on screen
    mount.mockClear();
    seq.load(cfg({ builtInSculpture: 'cyber_skull' }), []);
    engine.updateConfig(cfg({ builtInSculpture: 'cyber_skull' }));
    seq.end(cfg({ builtInSculpture: 'wolf_lowpoly' }), []);
    engine.updateConfig(cfg({ builtInSculpture: 'wolf_lowpoly' }));
    expect(mount).not.toHaveBeenCalled();
    engine.updateConfig(cfg({ builtInSculpture: 'dna_helix' })); // the user picks another one: applied
    expect(mount).toHaveBeenCalledWith('dna_helix');
  });

  it('mounts a sculpture changed from config during the sequence (undo, API) instead of marking it as shown (TD-068 7a)', () => {
    make({ builtInSculpture: 'wolf_lowpoly' });
    const mount = vi.fn();
    priv().threeRenderer = { hasExternalModel: () => true, setBuiltInSculpture: mount, syncSceneObjects: vi.fn(), dispose: vi.fn() };
    engine.updateConfig(cfg({ builtInSculpture: 'wolf_lowpoly' }));
    const seq = engine.beginSceneSequence();
    seq.load(cfg({ builtInSculpture: 'dna_helix' }), []); // recorded as shown, never mounted over the model
    mount.mockClear();
    seq.end(cfg({ builtInSculpture: 'dna_helix' }), []); // the live config now asks for the sculpture the last scene had
    expect(mount).toHaveBeenCalledWith('dna_helix');
  });

  it('the open scene whose shader is refused keeps drawing with the last good program (TD-068 7b)', () => {
    make({ customShader: shader('c = vec4(1.0);') });
    const refused = { ...shader(''), code: 'void mainImage(out vec4 c, in vec2 p){ while(true){} }' };
    const seq = engine.beginSceneSequence();
    seq.load(cfg({ customShader: refused }), [], true);
    expect(priv().customShaderProg).toBeTruthy();
    expect(priv().compiledCustomCode).toBe(LIVE);
    engine.updateConfig(cfg({ customShader: refused })); // every frame states the scene again
    expect(priv().customShaderProg).toBeTruthy();
    seq.load(cfg({ customShader: refused }), [], false); // another scene with refused code still gets none
    expect(priv().customShaderProg).toBeNull();
    seq.end(cfg({ customShader: refused }), []);
    expect(priv().compiledCustomCode).toBe(LIVE);
  });

  it('a scene whose shader is refused does not inherit the one of the scene before it', () => {
    make();
    const seq = engine.beginSceneSequence();
    seq.load(cfg({ customShader: shader('c = vec4(0.2);') }), []);
    expect(priv().customShaderProg).toBeTruthy();
    seq.load(cfg({ customShader: { ...shader(''), code: 'void mainImage(out vec4 c, in vec2 p){ while(true){} }' } }), []);
    expect(priv().customShaderProg).toBeNull();
    seq.end(cfg(), []);
    expect(priv().compiledCustomCode).toBe('');
  });

  it('throws with the live state untouched when the GPU has no memory for the buffers', () => {
    make({ customShader: shader('c = vec4(1.0);') });
    const { trailFBOs, customShaderProg } = priv();
    vi.spyOn(priv(), 'createFBO').mockReturnValue(null);
    expect(() => engine.beginSceneSequence()).toThrow(/allocate/);
    expect(priv().trailFBOs).toBe(trailFBOs);
    expect(priv().customShaderProg).toBe(customShaderProg);
  });

  it('after a context loss the dead program is dropped and the live shader compiled again', () => {
    make({ customShader: shader('c = vec4(1.0);') });
    const { customShaderProg } = priv();
    const seq = engine.beginSceneSequence();
    seq.load(cfg(), []);
    env.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    env.canvas.dispatchEvent(new Event('webglcontextrestored'));
    seq.end(cfg({ customShader: shader('c = vec4(1.0);') }), []);
    expect(priv().customShaderProg).toBeTruthy();
    expect(priv().customShaderProg).not.toBe(customShaderProg);
  });

  it('a disposed engine gets nothing applied and never restarts its loop', () => {
    make();
    const seq = engine.beginSceneSequence();
    engine.dispose();
    const apply = vi.spyOn(engine, 'updateConfig');
    seq.end(cfg(), []);
    expect(apply).not.toHaveBeenCalled();
    const raf = vi.spyOn(window, 'requestAnimationFrame');
    engine.start();
    expect(raf).not.toHaveBeenCalled();
  });

  it('sets the 3D objects of the preview aside and gives them back before the live ones are applied', () => {
    make();
    const calls: string[] = [];
    priv().threeRenderer = {
      holdSceneObjects: () => (calls.push('hold'), () => calls.push('release')),
      hasExternalModel: () => false,
      syncSceneObjects: (o: SceneObject3D[]) => calls.push(`sync:${o.map((x) => x.id)}`),
      setBuiltInSculpture: vi.fn(),
      dispose: vi.fn(),
    };
    const seq = engine.beginSceneSequence();
    seq.load(cfg(), [{ id: 'b' } as SceneObject3D]);
    seq.end(cfg(), [{ id: 'a' } as SceneObject3D]);
    expect(calls).toEqual(['hold', 'sync:b', 'release', 'sync:a']);
  });

  it('whenAssetsReady checks the config it is given, not the open scene', async () => {
    make();
    const request = vi.spyOn(engine as unknown as { requestThreeRenderer: () => Promise<unknown> }, 'requestThreeRenderer').mockResolvedValue({});
    await engine.whenAssetsReady();
    expect(request).not.toHaveBeenCalled();
    await engine.whenAssetsReady(cfg({ scene: 'model_3d' }));
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe('ThreeModelRenderer.holdSceneObjects', () => {
  const object = (id: string, over: Partial<SceneObject3D> = {}): SceneObject3D =>
    ({ id, name: id, kind: 'box', position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], color: '#ffffff', autoSpin: 1, visible: true, ...over }) as SceneObject3D;

  /** The object bookkeeping without a WebGLRenderer (no real GL here). */
  function renderer() {
    const three = Object.create(ThreeModelRenderer.prototype) as ThreeModelRenderer;
    const map = new Map<string, { object: THREE.Object3D; spinOffset: number }>();
    const group = new THREE.Group();
    Object.assign(three, { customObjectMap: map, customObjectsGroup: group, updateGizmoTransform: vi.fn(), isExternalModel: false });
    return { three, map, group };
  }

  it('gives back the same objects with their spin, also when a scene reused an id', () => {
    const { three, map, group } = renderer();
    three.syncSceneObjects([object('x'), object('y')]);
    const live = map.get('x')!;
    live.spinOffset = 1.25;
    const release = three.holdSceneObjects();
    expect(group.children).toHaveLength(0);
    three.syncSceneObjects([object('x', { kind: 'sphere' as never })]);
    expect(map.get('x')).not.toBe(live);
    release();
    expect(map.get('x')).toBe(live);
    expect([...map.keys()]).toEqual(['x', 'y']);
    expect(group.children).toEqual([live.object, map.get('y')!.object]);
    three.syncSceneObjects([object('x'), object('y')]);
    expect(map.get('x')!.spinOffset).toBe(1.25);
    expect(map.get('x')!.object.rotation.y).toBeCloseTo(1.25);
    expect(three.hasExternalModel()).toBe(false);
  });
});
