// @vitest-environment jsdom
/**
 * TD-071: an offline export starts from a fixed state and leaves the live preview as it was.
 * Engine state against the recording fake GL; the pixels are compared in e2e/export-reproducible.spec.ts.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTimelineBakedStep } from '../app/useExportActions';
import { DEFAULT_CONFIG } from '../data/presets';
import { AsciiWebGLEngine } from '../engine/AsciiWebGLEngine';
import { threeModelModule } from '../engine/threeModelLoader';
import type { StudioConfig } from '../types/studio';
import { installFakeCanvasEnv, summarizePasses, type FakeEnv, type FakeGlOptions } from './helpers/fakeWebGL';

const three = vi.hoisted(() => ({ begin: vi.fn(), end: vi.fn() }));
const depth = vi.hoisted(() => ({ fail: false }));
vi.mock('../depth/presenter', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../depth/presenter')>();
  return {
    ...actual,
    createDepthExportDriver: (...args: Parameters<typeof actual.createDepthExportDriver>) => {
      if (depth.fail) throw new Error('depth failed');
      return actual.createDepthExportDriver(...args);
    },
  };
});
vi.mock('../engine/ThreeModelRenderer', () => ({
  ThreeModelRenderer: class {
    canvas = { width: 768, height: 768 };
    render = vi.fn();
    dispose = vi.fn();
    syncSceneObjects = vi.fn();
    setBuiltInSculpture = vi.fn();
    beginExportSession = () => {
      three.begin();
      return three.end;
    };
  },
}));

interface Fbo {
  width: number;
  height: number;
}
interface Internals {
  simTime: number;
  frameIndex: number;
  mouse: Record<'x' | 'y' | 'sx' | 'sy' | 'vx' | 'vy', number>;
  orbit: Record<'yaw' | 'pitch' | 'syaw' | 'spitch', number>;
  trailFBOs: Fbo[];
  trailPing: number;
  fluidFBOs: Fbo[];
  fluidPing: number;
  offlineAudioOverride: unknown;
  liveInput: unknown;
  createFBO: (w: number, h: number) => unknown;
}

let env: FakeEnv;
let engine: AsciiWebGLEngine;
const priv = () => engine as unknown as Internals;
const cfg = (over: Partial<StudioConfig> = {}): StudioConfig => ({
  ...structuredClone(DEFAULT_CONFIG),
  scene: 'fluid_swirl',
  playing: true,
  interactive: true,
  trails: 0.8,
  ...over,
});

function make(over: Partial<StudioConfig> = {}, gl: FakeGlOptions = {}) {
  env = installFakeCanvasEnv(gl);
  engine = new AsciiWebGLEngine(env.canvas, cfg(over));
}

/** Live preview activity: a pointer path, an orbit drag and a few frames of uneven length. */
function playLive(frames: number) {
  engine.setPointer(0.9, 0.2);
  engine.addOrbitDelta(0.4, 0.1);
  for (let i = 0; i < frames; i++) engine.renderDeterministicFrame(0.01 + i * 0.003);
  engine.setPointer(0.1, 0.7);
  engine.renderDeterministicFrame(0.02);
}

const snapshot = () => {
  const p = priv();
  return {
    simTime: p.simTime,
    frameIndex: p.frameIndex,
    mouse: { ...p.mouse },
    orbit: { ...p.orbit },
    trailPing: p.trailPing,
    fluidPing: p.fluidPing,
  };
};

/** Uniforms of every pass of a baked export (targets excluded: buffer ids differ by design). */
function bake(frames = 4, body?: (i: number) => void) {
  const { stepFrame, restore } = createTimelineBakedStep(engine, cfg(), { keyframes: [], duration: 2 });
  const from = env.gl.calls.length;
  for (let i = 0; i < frames; i++) {
    body?.(i);
    stepFrame(1 / 12);
  }
  const passes = summarizePasses(env.gl, env.gl.calls.slice(from)).map((p) => ({ program: p.program, uniforms: p.uniforms }));
  restore();
  return JSON.stringify(passes);
}

beforeAll(async () => {
  await threeModelModule.load();
});
beforeEach(() => {
  three.begin.mockReset();
  three.end.mockReset();
});
afterEach(() => {
  engine.dispose();
  env.restore();
  vi.restoreAllMocks();
});

describe('AsciiWebGLEngine export session (TD-071)', () => {
  it('two exports with live frames in between ask for the same frames', () => {
    make();
    const orbit = engine.getOrbit();
    const first = bake();
    playLive(5);
    engine.setOrbit(orbit.yaw, orbit.pitch); // same camera: the orbit is part of what is exported
    expect(bake()).toBe(first);
  });

  it('starts at time 0 on fresh cleared buffers and restores the very same live buffers and state', () => {
    make();
    playLive(4);
    const before = snapshot();
    const { trailFBOs, fluidFBOs } = priv();
    const end = engine.beginExportSession();

    expect(snapshot()).toMatchObject({ simTime: 0, frameIndex: 0, trailPing: 0, fluidPing: 0 });
    expect(priv().mouse).toEqual({ x: 0.5, y: 0.5, sx: 0.5, sy: 0.5, vx: 0, vy: 0 });
    expect(priv().orbit).toMatchObject({ yaw: before.orbit.yaw, syaw: before.orbit.yaw, spitch: before.orbit.pitch });
    expect(priv().trailFBOs).not.toBe(trailFBOs);
    expect(priv().trailFBOs.map((f) => [f.width, f.height])).toEqual(trailFBOs.map((f) => [f.width, f.height]));
    expect(priv().fluidFBOs).not.toBe(fluidFBOs);

    engine.setExportOrbit(1, 0.3);
    expect(priv().orbit).toMatchObject({ yaw: 1, syaw: 1, spitch: 0.3 });
    engine.renderDeterministicFrame(0.5);
    end();
    end(); // idempotent
    expect(snapshot()).toEqual(before);
    expect(priv().trailFBOs).toBe(trailFBOs);
    expect(priv().fluidFBOs).toBe(fluidFBOs);
    expect(priv().offlineAudioOverride).toBeNull();
  });

  it('pointer and orbit input during an export reaches the preview, never the exported frames', () => {
    make();
    const reference = bake();
    const disturbed = bake(4, (i) => {
      engine.setPointer(0.1 * i, 0.9);
      if (i === 1) engine.resetOrbit();
      engine.addOrbitDelta(0.2, 0);
    });
    expect(disturbed).toBe(reference);
    expect(priv().mouse.x).toBeCloseTo(0.3);
    expect(priv().orbit.yaw).toBeCloseTo(0.6);
  });

  it('reduced-motion keyboard orbit (setOrbit / getOrbit) during an export stays in the preview', () => {
    make();
    const reference = bake();
    const disturbed = bake(4, (i) => {
      if (i === 0) engine.setOrbit(0, 0); // reset key
      engine.addOrbitDelta(0.2, 0.1); // arrow key, then settled at once
      const o = engine.getOrbit();
      engine.setOrbit(o.yaw, o.pitch);
    });
    expect(disturbed).toBe(reference);
    expect(engine.getOrbit().yaw).toBeCloseTo(0.8);
    expect(priv().orbit).toMatchObject({ syaw: priv().orbit.yaw, spitch: priv().orbit.pitch });
  });

  describe('an error never locks the exports nor leaves the preview on the export state', () => {
    const cases: [string, () => void][] = [
      [
        'the 3D renderer fails to rewind',
        () => {
          three.begin.mockImplementationOnce(() => {
            throw new Error('3D begin failed');
          });
          expect(() => bake()).toThrow('3D begin failed');
        },
      ],
      [
        'the 3D renderer fails to restore',
        () => {
          three.end.mockImplementationOnce(() => {
            throw new Error('3D end failed');
          });
          expect(() => bake()).toThrow('3D end failed');
        },
      ],
      [
        'updateConfig fails while restoring',
        () => {
          vi.spyOn(engine, 'updateConfig').mockImplementationOnce(() => {
            throw new Error('no 3D context');
          });
          expect(() => bake()).toThrow('no 3D context');
          expect(three.end).toHaveBeenCalledTimes(1);
        },
      ],
      [
        'the depth driver fails to start',
        () => {
          depth.fail = true;
          expect(() => bake()).toThrow('depth failed');
          depth.fail = false;
        },
      ],
    ];
    it.each(cases)('%s', (_name, failingExport) => {
      make({ scene: 'model_3d' });
      playLive(3);
      const before = snapshot();
      const { trailFBOs, fluidFBOs } = priv();
      failingExport();
      expect(snapshot()).toEqual(before);
      expect(priv().trailFBOs).toBe(trailFBOs);
      expect(priv().fluidFBOs).toBe(fluidFBOs);
      expect(priv().offlineAudioOverride).toBeNull();
      expect(priv().liveInput).toBeNull();
      expect(() => bake()).not.toThrow(); // the next export works
      expect(snapshot()).toEqual(before);
    });
  });

  it('silences stale live audio levels, but keeps a microphone live', () => {
    make({ audioReactive: true });
    engine.beginExportSession()();
    let end = engine.beginExportSession();
    expect(priv().offlineAudioOverride).toEqual({ bass: 0, mid: 0, treble: 0, level: 0, beat: 0 });
    end();
    engine.audioEngine.mode = 'mic';
    end = engine.beginExportSession();
    expect(priv().offlineAudioOverride).toBeNull();
    end();
    engine.audioEngine.mode = 'off';
  });

  it('refuses a second session', () => {
    make();
    const end = engine.beginExportSession();
    expect(() => engine.beginExportSession()).toThrow(/already active/);
    end();
    expect(() => engine.beginExportSession()()).not.toThrow();
  });

  it.each([1, 3])('fails without touching the preview when buffer %i cannot be allocated', (failAt) => {
    make();
    playLive(2);
    const before = snapshot();
    const { trailFBOs, fluidFBOs } = priv();
    const real = priv().createFBO.bind(engine);
    let n = 0;
    priv().createFBO = (w, h) => (++n === failAt ? null : real(w, h));
    expect(() => engine.beginExportSession()).toThrow(/could not allocate/);
    expect(snapshot()).toEqual(before);
    expect(priv().trailFBOs).toBe(trailFBOs);
    expect(priv().fluidFBOs).toBe(fluidFBOs);
    expect(priv().liveInput).toBeNull();
  });

  it('a canvas resize during the export drops the old trails and clears the exported ones', () => {
    make();
    playLive(2);
    const { trailFBOs, fluidFBOs } = priv();
    const end = engine.beginExportSession();
    vi.spyOn(env.canvas, 'getBoundingClientRect').mockReturnValue({ width: 400, height: 300 } as DOMRect);
    engine.resize();
    const resized = priv().trailFBOs;
    const clears = env.gl.count('clear');
    end();
    expect(priv().trailFBOs).toBe(resized);
    expect(resized).not.toBe(trailFBOs);
    expect(env.gl.count('clear')).toBe(clears + 2);
    expect(priv().fluidFBOs).toBe(fluidFBOs); // fixed size: not affected
  });

  it('a context loss during the export never brings dead buffers back', () => {
    make();
    playLive(2);
    const { trailFBOs } = priv();
    const end = engine.beginExportSession();
    env.canvas.dispatchEvent(new Event('webglcontextlost'));
    env.canvas.dispatchEvent(new Event('webglcontextrestored'));
    const rebuilt = priv().trailFBOs;
    end();
    expect(priv().trailFBOs).toBe(rebuilt);
    expect(rebuilt).not.toBe(trailFBOs);
  });

  it('an engine disposed during the export frees the kept buffers', () => {
    make();
    const end = engine.beginExportSession();
    engine.dispose();
    const deleted = env.gl.count('deleteFramebuffer');
    end();
    expect(env.gl.count('deleteFramebuffer')).toBe(deleted + 4);
  });

  it('withExportSize (PNG 4K) gives the live trails back', () => {
    make();
    playLive(3);
    const { trailFBOs, trailPing } = priv();
    engine.withExportSize(3840, 2160, () => {
      expect(priv().trailFBOs.map((f) => f.width)).toEqual([3840, 3840]);
      engine.renderDeterministicFrame(0);
    });
    expect(priv().trailFBOs).toBe(trailFBOs);
    expect(priv().trailPing).toBe(trailPing);
  });

  it('also rewinds and restores the 3D renderer when there is one; works without WebGL', () => {
    make({ scene: 'model_3d' });
    engine.renderDeterministicFrame(0.1);
    const end = engine.beginExportSession();
    expect(three.begin).toHaveBeenCalledTimes(1);
    expect(three.end).not.toHaveBeenCalled();
    end();
    expect(three.end).toHaveBeenCalledTimes(1);
    engine.dispose();
    env.restore();

    env = installFakeCanvasEnv({ noGl: true });
    engine = new AsciiWebGLEngine(env.canvas, cfg());
    expect(() => engine.beginExportSession()()).not.toThrow();
  });
});
