// @vitest-environment jsdom
/**
 * Unit tests for ADR-017: the 6 GPU styles beyond ASCII (uRenderStyle 5..10),
 * dynamic full-resolution scene FBO allocation for `native`, `withExportSize` 4K
 * (sync, async, throw/reject restore, MAX_TEXTURE_SIZE clamping, proportional DPR),
 * and transparent alpha rendering across all 6 new styles.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG } from '../data/presets';
import type { RenderStyleId, StudioConfig } from '../types/studio';
import { AsciiWebGLEngine } from '../engine/AsciiWebGLEngine';
import {
  GL,
  installFakeCanvasEnv,
  summarizePasses,
  type FakeEnv,
  type FakeGlOptions,
} from './helpers/fakeWebGL';

let env: FakeEnv;
let engine: AsciiWebGLEngine | null = null;

function cfg(over: Partial<StudioConfig> = {}): StudioConfig {
  return { ...structuredClone(DEFAULT_CONFIG), playing: true, interactive: false, ...over };
}

function make(
  over: Partial<StudioConfig> = {},
  glOpts: FakeGlOptions & { webgl1?: boolean; maxTextureSize?: number } = {}
) {
  env = installFakeCanvasEnv(glOpts);
  if (glOpts.maxTextureSize !== undefined) {
    const glRec = env.gl as unknown as Record<string, unknown>;
    glRec.MAX_TEXTURE_SIZE = 0x0d33;
    glRec.getParameter = (pname: number) => (pname === 0x0d33 ? glOpts.maxTextureSize : 0);
  }
  engine = new AsciiWebGLEngine(env.canvas, cfg(over));
  return { engine, gl: env.gl, canvas: env.canvas };
}

function frame(e: AsciiWebGLEngine, dt = 1 / 60, transparent = false) {
  const before = env.gl.calls.length;
  e.renderDeterministicFrame(dt, transparent ? { transparent: true } : undefined);
  return env.gl.calls.slice(before);
}

const priv = (e: AsciiWebGLEngine) => e as unknown as Record<string, unknown>;

const NEW_STYLES: ReadonlyArray<readonly [RenderStyleId, number]> = [
  ['native', 5],
  ['crt_vhs', 6],
  ['liquid_glass', 7],
  ['contour_ink', 8],
  ['risograph', 9],
  ['stipple_dither', 10],
  ['edge', 11],
];

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

afterEach(() => {
  engine?.dispose();
  engine = null;
  env?.restore();
  vi.restoreAllMocks();
});

describe('ADR-017: 6 GPU render styles (uRenderStyle 5..10)', () => {
  it.each(NEW_STYLES)('binds %s to uRenderStyle=%i in the master pass', (style, expectedIdx) => {
    const { engine: e, gl } = make({ renderStyle: style });
    const passes = summarizePasses(gl, frame(e));
    const master = passes[passes.length - 1];
    expect(master.program).toBe('ascii');
    expect(master.target).toBe('screen');
    expect(master.uniforms.uRenderStyle).toBe(String(expectedIdx));
  });

  it.each(NEW_STYLES)('renders %s through the transparent master pass cleanly', (style, expectedIdx) => {
    const { engine: e, gl } = make({ renderStyle: style });
    const passes = summarizePasses(gl, frame(e, 1 / 60, true));
    const master = passes[passes.length - 1];
    expect(master.program).toBe('ascii_alpha');
    expect(master.uniforms.uRenderStyle).toBe(String(expectedIdx));
    expect(master.viewport).toBe('800x450');
  });
});

describe('ADR-017: native full-resolution FBO scaling', () => {
  it('allocates full-resolution scene FBOs (800x450) when initialized in native style', () => {
    const { engine: e } = make({ renderStyle: 'native' });
    const sceneFBO = priv(e).sceneFBO as { width: number; height: number };
    expect([sceneFBO.width, sceneFBO.height]).toEqual([800, 450]);
  });

  it('upscales scene FBOs on switch ascii -> native and downscales back to 600x337 on native -> ascii', () => {
    const { engine: e } = make({ renderStyle: 'ascii' });
    const fboDims = () => {
      const f = priv(e).sceneFBO as { width: number; height: number };
      return [f.width, f.height];
    };

    expect(fboDims()).toEqual([600, 337]);

    e.updateConfig(cfg({ renderStyle: 'native' }));
    expect(fboDims()).toEqual([800, 450]);

    // Switching to another non-native style (e.g. crt_vhs or ascii) restores 0.75x FBOs
    e.updateConfig(cfg({ renderStyle: 'ascii' }));
    expect(fboDims()).toEqual([600, 337]);

    // Switching between two non-native styles does not reallocate FBOs unnecessarily
    const fboBefore = priv(e).sceneFBO;
    e.updateConfig(cfg({ renderStyle: 'crt_vhs' }));
    expect(priv(e).sceneFBO).toBe(fboBefore);
    expect(fboDims()).toEqual([600, 337]);
  });
});

describe('ADR-017: withExportSize (4K on-demand FBOs & safe restore)', () => {
  it('resizes canvas & scene FBOs to 4K, scales DPR proportionally for sync fn, and restores afterwards', () => {
    const { engine: e, gl, canvas } = make({ renderStyle: 'ascii', cellSize: 8 });
    const fboDims = () => {
      const f = priv(e).sceneFBO as { width: number; height: number };
      return [f.width, f.height];
    };

    expect([canvas.width, canvas.height]).toEqual([800, 450]);
    expect(fboDims()).toEqual([600, 337]);
    expect(priv(e).dpr).toBe(1);

    const ret = e.withExportSize(3840, 2160, () => {
      expect([canvas.width, canvas.height]).toEqual([3840, 2160]);
      expect(fboDims()).toEqual([3840, 2160]);
      expect(priv(e).dpr).toBeCloseTo(3840 / 800, 5);

      const passes = summarizePasses(gl, frame(e));
      const scenePass = passes.find((p) => p.program === 'scene')!;
      const masterPass = passes[passes.length - 1];
      expect(scenePass.viewport).toBe('3840x2160');
      expect(masterPass.viewport).toBe('3840x2160');
      // Cell width scaled proportionally: 8 * (3840/800) = 38.4
      expect(masterPass.uniforms.u_cell.startsWith('38.4,')).toBe(true);
      return 'ok-4k';
    });

    expect(ret).toBe('ok-4k');
    expect([canvas.width, canvas.height]).toEqual([800, 450]);
    expect(fboDims()).toEqual([600, 337]);
    expect(priv(e).dpr).toBe(1);
    expect(priv(e).exportSizeActive).toBe(false);
  });

  it('keeps 4K active across async callbacks and restores once resolved', async () => {
    const { engine: e, canvas } = make({ renderStyle: 'ascii' });
    const fboDims = () => {
      const f = priv(e).sceneFBO as { width: number; height: number };
      return [f.width, f.height];
    };

    const result = await e.withExportSize(3840, 2160, async () => {
      expect([canvas.width, canvas.height]).toEqual([3840, 2160]);
      expect(fboDims()).toEqual([3840, 2160]);
      // updateConfig while exportSizeActive must not shrink the 4K FBOs
      e.updateConfig(cfg({ renderStyle: 'native' }));
      e.updateConfig(cfg({ renderStyle: 'ascii' }));
      await Promise.resolve();
      expect([canvas.width, canvas.height]).toEqual([3840, 2160]);
      expect(fboDims()).toEqual([3840, 2160]);
      return 42;
    });

    expect(result).toBe(42);
    expect([canvas.width, canvas.height]).toEqual([800, 450]);
    expect(fboDims()).toEqual([600, 337]);
    expect(priv(e).dpr).toBe(1);
    expect(priv(e).exportSizeActive).toBe(false);
  });

  it('always restores canvas, DPR, FBOs, and flag when sync fn throws', () => {
    const { engine: e, canvas } = make({ renderStyle: 'native' });
    const fboDims = () => {
      const f = priv(e).sceneFBO as { width: number; height: number };
      return [f.width, f.height];
    };

    expect(() =>
      e.withExportSize(3840, 2160, () => {
        expect([canvas.width, canvas.height]).toEqual([3840, 2160]);
        throw new Error('boom-sync');
      })
    ).toThrow('boom-sync');

    expect([canvas.width, canvas.height]).toEqual([800, 450]);
    // Restores to full-res 800x450 because renderStyle is `native`
    expect(fboDims()).toEqual([800, 450]);
    expect(priv(e).dpr).toBe(1);
    expect(priv(e).exportSizeActive).toBe(false);
  });

  it('always restores canvas, DPR, FBOs, and flag when async fn rejects', async () => {
    const { engine: e, canvas } = make({ renderStyle: 'ascii' });
    const fboDims = () => {
      const f = priv(e).sceneFBO as { width: number; height: number };
      return [f.width, f.height];
    };

    await expect(
      e.withExportSize(2560, 1440, async () => {
        expect([canvas.width, canvas.height]).toEqual([2560, 1440]);
        await Promise.resolve();
        throw new Error('boom-async');
      })
    ).rejects.toThrow('boom-async');

    expect([canvas.width, canvas.height]).toEqual([800, 450]);
    expect(fboDims()).toEqual([600, 337]);
    expect(priv(e).dpr).toBe(1);
    expect(priv(e).exportSizeActive).toBe(false);
  });

  it('clamps export dimensions to [64, MAX_TEXTURE_SIZE] and respects hardware caps', () => {
    const { engine: e, canvas } = make({ renderStyle: 'ascii' }, { maxTextureSize: 2048 });
    const fboDims = () => {
      const f = priv(e).sceneFBO as { width: number; height: number };
      return [f.width, f.height];
    };

    e.withExportSize(3840, 2160, () => {
      expect([canvas.width, canvas.height]).toEqual([2048, 2048]);
      expect(fboDims()).toEqual([2048, 2048]);
    });

    e.withExportSize(10, 20, () => {
      expect([canvas.width, canvas.height]).toEqual([64, 64]);
      expect(fboDims()).toEqual([64, 64]);
    });

    e.withExportSize(Number.NaN, Number.POSITIVE_INFINITY, () => {
      expect([canvas.width, canvas.height]).toEqual([800, 450]);
      expect(fboDims()).toEqual([800, 450]);
    });

    expect([canvas.width, canvas.height]).toEqual([800, 450]);
    expect(fboDims()).toEqual([600, 337]);
  });

  it('caps MAX_TEXTURE_SIZE at 4096 even on GPUs advertising 16384', () => {
    const { engine: e, canvas } = make({ renderStyle: 'ascii' }, { maxTextureSize: 16384 });
    e.withExportSize(7680, 4320, () => {
      expect([canvas.width, canvas.height]).toEqual([4096, 4096]);
    });
  });

  it('executes fn directly when WebGL context is unavailable', () => {
    env = installFakeCanvasEnv({ noGl: true });
    engine = new AsciiWebGLEngine(env.canvas, cfg());
    expect(engine.withExportSize(3840, 2160, () => 'no-gl-ok')).toBe('no-gl-ok');
    expect(GL.FRAMEBUFFER).toBe(0x8d40);
  });
});
