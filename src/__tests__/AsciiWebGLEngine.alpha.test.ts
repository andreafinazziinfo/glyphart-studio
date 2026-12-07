// @vitest-environment jsdom
/**
 * Transparent-background export pass (ADR-010) on the recording fake WebGL2.
 * NEW snapshots for the alpha variant live in their own file: the opaque characterization
 * snapshots (AsciiWebGLEngine.characterization.test.ts.snap) must stay byte-identical.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG } from '../data/presets';
import type { RenderStyleId, StudioConfig } from '../types/studio';
import { AsciiWebGLEngine } from '../engine/AsciiWebGLEngine';
import { threeModelModule } from '../engine/threeModelLoader';
import { ASCII_POST_ALPHA_FRAG } from '../engine/shaders';
import { formatPasses, installFakeCanvasEnv, summarizePasses, type FakeEnv } from './helpers/fakeWebGL';

vi.mock('../engine/ThreeModelRenderer', () => ({
  ThreeModelRenderer: class {
    canvas = { width: 768, height: 768 };
    modelName = 'mock';
    render = vi.fn();
    dispose = vi.fn();
    syncSceneObjects = vi.fn();
    setBuiltInSculpture = vi.fn();
  },
}));

let env: FakeEnv;
let engine: AsciiWebGLEngine | null = null;

function cfg(over: Partial<StudioConfig> = {}): StudioConfig {
  return { ...structuredClone(DEFAULT_CONFIG), playing: true, interactive: false, ...over };
}

function make(over: Partial<StudioConfig> = {}, glOpts: { webgl1?: boolean } = {}) {
  env = installFakeCanvasEnv(glOpts);
  engine = new AsciiWebGLEngine(env.canvas, cfg(over));
  return { engine, gl: env.gl };
}

const alphaProgramCompiles = () =>
  env.gl.programs.filter((p) => p.shaders.some((s) => s.source === ASCII_POST_ALPHA_FRAG)).length;

beforeAll(async () => {
  await threeModelModule.load();
});
beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  engine?.dispose();
  engine = null;
  env?.restore();
  vi.restoreAllMocks();
});

describe('transparent export pass (ADR-010)', () => {
  it('is opt-in: construction and opaque frames never compile the alpha program', () => {
    const { engine: e } = make();
    e.renderDeterministicFrame(1 / 30);
    expect(alphaProgramCompiles()).toBe(0);
  });

  it('an opaque frame after a transparent one is identical to an opaque frame without it', () => {
    const opaqueOnly = () => {
      const { engine: e, gl } = make({ playing: false });
      e.renderDeterministicFrame(0);
      gl.clearCalls();
      e.renderDeterministicFrame(0);
      const out = formatPasses(summarizePasses(gl));
      e.dispose();
      env.restore();
      return out;
    };
    const afterTransparent = () => {
      const { engine: e, gl } = make({ playing: false });
      e.renderDeterministicFrame(0, { transparent: true });
      gl.clearCalls();
      e.renderDeterministicFrame(0);
      const out = formatPasses(summarizePasses(gl));
      e.dispose();
      env.restore();
      return out;
    };
    const a = opaqueOnly();
    const b = afterTransparent();
    expect(b).toBe(a);
    expect(b).toContain('ascii -> screen');
    engine = null;
  });

  it('master pass goes to an RGBA8 target with the alpha program, then reads back bytes into the 2D canvas', () => {
    const { engine: e, gl } = make({ playing: false });
    const target = e.prepareTransparentExport();
    expect(target.width).toBe(env.canvas.width);
    expect(target.height).toBe(env.canvas.height);
    gl.clearCalls();
    e.renderDeterministicFrame(1 / 30, { transparent: true });
    const passes = summarizePasses(gl);
    const master = passes[passes.length - 1];
    expect(master.program).toBe('ascii_alpha');
    expect(master.target).toMatch(/^fbo\[\d+\]$/);
    expect(passes.some((p) => p.target === 'screen')).toBe(false);
    const reads = gl.calls.filter((c) => c[0] === 'readPixels');
    expect(reads).toEqual([['readPixels', 0, 0, 800, 450, 'UNSIGNED_BYTE']]);
    const ctx = env.ctx2d.find((c) => c.canvas === target)!;
    expect(ctx.lastPut).toMatchObject({ width: 800, height: 450 });
  });

  it('uses exactly the same master uniforms as the opaque pass', () => {
    const opaque = (() => {
      const { engine: e, gl } = make({ playing: false, renderStyle: 'halftone', ansiBg: true });
      gl.clearCalls();
      e.renderDeterministicFrame(1 / 30);
      const m = summarizePasses(gl).pop()!;
      e.dispose();
      env.restore();
      return m.uniforms;
    })();
    const { engine: e, gl } = make({ playing: false, renderStyle: 'halftone', ansiBg: true });
    gl.clearCalls();
    e.renderDeterministicFrame(1 / 30, { transparent: true });
    expect(summarizePasses(gl).pop()!.uniforms).toEqual(opaque);
  });

  it('compiles the alpha program once and reuses the target across frames', () => {
    const { engine: e, gl } = make({ playing: false });
    for (let i = 0; i < 3; i++) e.renderDeterministicFrame(1 / 30, { transparent: true });
    expect(alphaProgramCompiles()).toBe(1);
    expect(gl.count('readPixels')).toBe(3);
  });

  it('resizes the alpha target when the canvas size changes', () => {
    const { engine: e } = make({ playing: false });
    e.prepareTransparentExport();
    env.canvas.width = 640;
    env.canvas.height = 360;
    const c = e.prepareTransparentExport();
    expect([c.width, c.height]).toEqual([640, 360]);
  });

  it('works on the WebGL1 fallback (RGBA8 target, GLSL ES 1.00 shader)', () => {
    const { engine: e, gl } = make({ playing: false }, { webgl1: true });
    gl.clearCalls();
    e.renderDeterministicFrame(1 / 30, { transparent: true });
    expect(summarizePasses(gl).pop()!.program).toBe('ascii_alpha');
  });

  it('capturePNG({ transparent: true }) encodes the alpha canvas, not the WebGL canvas', () => {
    const { engine: e } = make({ playing: false });
    const glCanvasUrl = vi.fn(() => 'data:image/png;base64,OPAQUE');
    env.canvas.toDataURL = glCanvasUrl as never;
    const proto = vi
      .spyOn(HTMLCanvasElement.prototype, 'toDataURL')
      .mockImplementation(() => 'data:image/png;base64,ALPHA');
    expect(e.capturePNG({ transparent: true })).toBe('data:image/png;base64,ALPHA');
    expect(glCanvasUrl).not.toHaveBeenCalled();
    expect(e.capturePNG()).toBe('data:image/png;base64,OPAQUE');
    proto.mockRestore();
  });

  it('throws a clear error when there is no WebGL context', () => {
    env = installFakeCanvasEnv({ noGl: true });
    engine = new AsciiWebGLEngine(env.canvas, cfg());
    expect(() => engine!.prepareTransparentExport()).toThrow(/no WebGL context/);
  });

  it('throws when the RGBA8 target is incomplete', () => {
    const { engine: e, gl } = make({ playing: false });
    gl.checkFramebufferStatus = (() => 0) as never;
    expect(() => e.prepareTransparentExport()).toThrow(/RGBA8 render target/);
  });

  it('context restore drops the alpha program and target; they are rebuilt on the next request', () => {
    const { engine: e } = make({ playing: false });
    e.prepareTransparentExport();
    env.canvas.dispatchEvent(new Event('webglcontextlost'));
    env.canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect((e as unknown as { alphaFBO: unknown }).alphaFBO).toBeNull();
    e.prepareTransparentExport();
    expect(alphaProgramCompiles()).toBe(2);
  });

  it('dispose deletes the alpha program and target', () => {
    const { engine: e, gl } = make({ playing: false });
    e.prepareTransparentExport();
    e.dispose();
    expect(gl.count('deleteProgram')).toBe(7);
    expect(gl.count('deleteFramebuffer')).toBe(11);
    engine = null;
  });
});

describe('transparent pass snapshots (new, alpha variant only)', () => {
  const styles: RenderStyleId[] = ['ascii', 'halftone', 'pixel', 'atkinson', 'braille_dots'];
  for (const renderStyle of styles) {
    it(`${renderStyle}: pass sequence of one transparent frame`, () => {
      const { engine: e, gl } = make({ playing: false, renderStyle, scene: 'ribbons' });
      e.prepareTransparentExport();
      gl.clearCalls();
      e.renderDeterministicFrame(1 / 30, { transparent: true });
      expect(formatPasses(summarizePasses(gl))).toMatchSnapshot();
    });
  }
});

describe('transparent SVG capture', () => {
  it('drops the page background but keeps the same glyph content', () => {
    for (const renderStyle of ['ascii', 'halftone', 'pixel', 'atkinson', 'braille_dots'] as RenderStyleId[]) {
      const { engine: e } = make({ renderStyle, ansiBg: true, colorMode: 'palette' });
      e.renderDeterministicFrame(1 / 30);
      const opaque = e.captureAsciiFrame('svg');
      const clear = e.captureAsciiFrame('svg', { transparent: true });
      expect(opaque).toMatch(/<svg [^>]*style="background:/);
      expect(clear).not.toMatch(/<svg [^>]*style="background:/);
      expect(clear).toBe(opaque.replace(/ style="background:[^"]*"/, ''));
      e.dispose();
      env.restore();
    }
    engine = null;
  });

  it('TXT ignores the option', () => {
    const { engine: e } = make();
    e.renderDeterministicFrame(1 / 30);
    expect(e.captureAsciiFrame('txt', { transparent: true })).toBe(e.captureAsciiFrame('txt'));
  });
});
