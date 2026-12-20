// @vitest-environment jsdom
/**
 * Piano v10 F5: the text reveal wired to the config, the engine's text texture and the baked export step.
 * Everything here is deterministic: the same config at the same export times gives the same frames.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG } from '../data/presets';
import { AsciiWebGLEngine } from '../engine/AsciiWebGLEngine';
import { createTimelineBakedStep } from '../app/useExportActions';
import {
  hasKineticReveal,
  kineticRevealFrames,
  kineticRevealSettled,
  resolveKineticLabel,
  usesKineticText,
} from '../animation/textReveal/kineticReveal';
import { TEXT_REVEAL_PRESET_IDS, finalGlyphFrames } from '../animation/textReveal';
import type { StudioConfig } from '../types/studio';
import { mergeStudioConfig } from '../utils/projectCodec';
import { sanitizeStudioConfigPatch } from '../utils/configValidation';
import { hash, installFakeCanvasEnv, type FakeEnv } from './helpers/fakeWebGL';

let env: FakeEnv;
let engine: AsciiWebGLEngine | null = null;

function cfg(over: Partial<StudioConfig> = {}): StudioConfig {
  return {
    ...structuredClone(DEFAULT_CONFIG),
    playing: true,
    interactive: false,
    scene: 'kinetic_text',
    kineticText: 'REVEAL',
    ...over,
  };
}

beforeEach(() => {
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  engine?.dispose();
  engine = null;
  env?.restore();
  vi.restoreAllMocks();
});

describe('config field: optional, validated, absent by default', () => {
  it('is not in DEFAULT_CONFIG nor added by mergeStudioConfig (files and templates stay byte-identical)', () => {
    const keys = Object.keys(mergeStudioConfig({}));
    expect(keys.filter((k) => k.startsWith('kineticReveal'))).toEqual([]);
    expect(Object.keys(DEFAULT_CONFIG).filter((k) => k.startsWith('kineticReveal'))).toEqual([]);
    expect(JSON.stringify(mergeStudioConfig({ scene: 'kinetic_text', kineticText: 'A' }))).not.toContain('kineticReveal');
  });

  it('accepts every preset and clamps the numbers', () => {
    for (const id of TEXT_REVEAL_PRESET_IDS) {
      expect(sanitizeStudioConfigPatch({ kineticReveal: id }).kineticReveal).toBe(id);
    }
    const out = sanitizeStudioConfigPatch({
      kineticReveal: 'decode',
      kineticRevealDuration: 9999,
      kineticRevealSeed: -4,
      kineticRevealLoop: true,
    });
    expect(out).toMatchObject({ kineticRevealDuration: 20, kineticRevealSeed: 0, kineticRevealLoop: true });
  });

  it('drops unknown presets, wrong types and prototype keys', () => {
    const out = sanitizeStudioConfigPatch({
      kineticReveal: 'rm -rf',
      kineticRevealDuration: 'fast',
      kineticRevealLoop: 'yes',
    } as never);
    expect(Object.keys(out).filter((k) => k.startsWith('kineticReveal'))).toEqual([]);
    expect(mergeStudioConfig({ kineticReveal: '__proto__' } as never).kineticReveal).toBeUndefined();
  });

  it('round-trips through mergeStudioConfig', () => {
    const merged = mergeStudioConfig({ kineticReveal: 'wave', kineticRevealDuration: 3, kineticRevealSeed: 5 });
    expect(merged).toMatchObject({ kineticReveal: 'wave', kineticRevealDuration: 3, kineticRevealSeed: 5 });
  });
});

describe('kineticReveal helpers', () => {
  it('no reveal configured: null frames', () => {
    expect(hasKineticReveal(cfg())).toBe(false);
    expect(kineticRevealFrames(cfg(), 0.5)).toBeNull();
  });

  it('frames are computed on the trimmed 24-glyph label the scene draws', () => {
    const c = cfg({ kineticText: '  hello  ', kineticReveal: 'typewriter' });
    expect(kineticRevealFrames(c, 99)).toEqual(finalGlyphFrames('hello'));
    expect(kineticRevealFrames(cfg({ kineticText: '', kineticReveal: 'typewriter' }), 99)).toEqual(
      finalGlyphFrames('GLYPHART')
    );
    expect(resolveKineticLabel('x'.repeat(40))).toHaveLength(24);
  });

  it('reduced motion gives the final text; settled only when not looping', () => {
    const c = cfg({ kineticReveal: 'scramble', kineticRevealDuration: 2 });
    expect(kineticRevealFrames(c, 0.1, true)).toEqual(finalGlyphFrames('REVEAL'));
    expect(kineticRevealSettled(c, 1)).toBe(false);
    expect(kineticRevealSettled(c, 2)).toBe(true);
    expect(kineticRevealSettled({ ...c, kineticRevealLoop: true }, 50)).toBe(false);
    expect(kineticRevealSettled({ ...c, kineticRevealLoop: true }, 0.1, true)).toBe(true);
  });

  it('usesKineticText sees the base scene, enabled layers and the overlay', () => {
    expect(usesKineticText(cfg())).toBe(true);
    expect(usesKineticText(cfg({ scene: 'ribbons' }))).toBe(false);
    expect(
      usesKineticText(
        cfg({ scene: 'ribbons', layers: [{ ...DEFAULT_CONFIG.overlay, id: 'l', enabled: true, scene: 'kinetic_text' } as never] })
      )
    ).toBe(true);
    expect(
      usesKineticText(
        cfg({ scene: 'ribbons', layers: [{ ...DEFAULT_CONFIG.overlay, id: 'l', enabled: false, scene: 'kinetic_text' } as never] })
      )
    ).toBe(false);
  });
});

/** Fixed export clock: 12 frames at 12 fps. */
const FPS = 12;
const FRAMES = 12;

/** Runs a baked export on a real engine (fake GL) and returns a signature per frame. */
function bakeSignatures(config: StudioConfig): { perFrame: string[]; gl: string; reveal: number } {
  env = installFakeCanvasEnv();
  engine = new AsciiWebGLEngine(env.canvas, config);
  const revealSpy = vi.spyOn(engine, 'setKineticRevealFrame');
  const { stepFrame, restore } = createTimelineBakedStep(engine, config, { keyframes: [], duration: 2 });
  const perFrame: string[] = [];
  const glStart = env.gl.calls.length;
  for (let i = 0; i < FRAMES; i++) {
    const before = env.ctx2d.reduce((n, c) => n + c.placed.length, 0);
    stepFrame(1 / FPS);
    const placed = env.ctx2d.flatMap((c) => c.placed).slice(before);
    perFrame.push(hash(JSON.stringify(placed)));
  }
  const gl = hash(JSON.stringify(env.gl.calls.slice(glStart)));
  restore();
  const reveal = revealSpy.mock.calls.length;
  engine.dispose();
  engine = null;
  env.restore();
  return { perFrame, gl, reveal };
}

describe('export determinism (same path as live: the baked step)', () => {
  const config = cfg({ kineticReveal: 'decode', kineticRevealDuration: 1, kineticRevealSeed: 42 });

  it('two exports of the same config at the same times produce identical frames and GL calls', () => {
    const a = bakeSignatures(config);
    const b = bakeSignatures(config);
    expect(a.perFrame).toEqual(b.perFrame);
    expect(a.gl).toBe(b.gl);
    expect(a.reveal).toBe(FRAMES + 1); // one per frame + the restore (back to the static text)
  });

  it('the reveal really animates: frames change over time and settle on the static text', () => {
    const a = bakeSignatures(config);
    expect(new Set(a.perFrame.slice(0, 10)).size).toBeGreaterThan(3);
    // reveal lasts 1 s = 12 frames at 12 fps: the last frames (t >= 1 s) draw the final text, all equal
    const last = bakeSignatures({ ...config, kineticRevealDuration: 0.5 });
    expect(new Set(last.perFrame.slice(8)).size).toBe(1);
  });

  it('a different seed gives different frames', () => {
    const a = bakeSignatures(config);
    const b = bakeSignatures({ ...config, kineticRevealSeed: 43 });
    expect(a.perFrame).not.toEqual(b.perFrame);
  });

  it('each preset exports deterministically', () => {
    for (const id of TEXT_REVEAL_PRESET_IDS) {
      const c = cfg({ kineticReveal: id, kineticRevealDuration: 1, kineticRevealSeed: 3 });
      expect(bakeSignatures(c).perFrame).toEqual(bakeSignatures(c).perFrame);
    }
  });

  it('without a reveal the engine text path is untouched: no reveal call at all', () => {
    const a = bakeSignatures(cfg());
    expect(a.reveal).toBe(0);
  });

  it('a reveal on a scene that does not show the text is ignored', () => {
    const a = bakeSignatures(cfg({ scene: 'ribbons', kineticReveal: 'wave' }));
    expect(a.reveal).toBe(0);
  });
});

describe('engine text texture', () => {
  it('setKineticRevealFrame uploads a new text texture; null restores the static text', () => {
    env = installFakeCanvasEnv();
    engine = new AsciiWebGLEngine(env.canvas, cfg({ kineticReveal: 'wave' }));
    const uploads = () => env.gl.calls.filter((c) => JSON.stringify(c).includes('texImage2D')).length;
    const base = uploads();
    engine.setKineticRevealFrame(kineticRevealFrames(cfg({ kineticReveal: 'wave' }), 0.3));
    expect(uploads()).toBe(base + 1);
    engine.setKineticRevealFrame(null);
    expect(uploads()).toBe(base + 2);
    engine.setKineticRevealFrame(null); // already static: nothing to do
    expect(uploads()).toBe(base + 2);
  });
});
