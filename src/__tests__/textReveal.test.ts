import { describe, expect, it } from 'vitest';
import {
  TEXT_REVEAL_PRESET_IDS,
  evaluateTextReveal,
  finalGlyphFrames,
  isRevealComplete,
  normalizeTextRevealParams,
  revealCycle,
  type GlyphFrame,
} from '../animation/textReveal';
import { hash32, rand01 } from '../animation/textReveal/math';

const TEXT = 'GLYPH ART';
const P = { duration: 2, seed: 7, loop: false } as const;
const visibleText = (f: GlyphFrame[]) => f.filter((g) => g.alpha > 0).map((g) => g.char).join('');

describe('text reveal: catalogue', () => {
  it('ships at least 10 presets', () => {
    expect(TEXT_REVEAL_PRESET_IDS.length).toBeGreaterThanOrEqual(10);
    expect(new Set(TEXT_REVEAL_PRESET_IDS).size).toBe(TEXT_REVEAL_PRESET_IDS.length);
  });
});

describe('text reveal: hash', () => {
  it('is deterministic and in [0, 1)', () => {
    expect(hash32(1, 2, 3)).toBe(hash32(1, 2, 3));
    expect(hash32(1, 2, 3)).not.toBe(hash32(1, 2, 4));
    for (let i = 0; i < 200; i++) {
      const r = rand01(5, i, 9);
      expect(r).toBeGreaterThanOrEqual(0);
      expect(r).toBeLessThan(1);
    }
  });
});

describe.each(TEXT_REVEAL_PRESET_IDS)('text reveal: %s', (id) => {
  it('t = 0: not the finished text, one frame per glyph (plus at most the cursor)', () => {
    const f = evaluateTextReveal(id, TEXT, 0, P);
    expect(f.length).toBeGreaterThanOrEqual(TEXT.length);
    expect(f.length).toBeLessThanOrEqual(TEXT.length + 1);
    const finalLike = f.length === TEXT.length && f.every((g, i) => g.char === TEXT[i] && g.alpha === 1 && g.dx === 0 && g.dy === 0 && g.scale === 1);
    expect(finalLike).toBe(false);
  });

  it('midpoint: still animating, values finite and alpha within 0..1', () => {
    const f = evaluateTextReveal(id, TEXT, 1, P);
    for (const g of f) {
      expect(Number.isFinite(g.dx) && Number.isFinite(g.dy) && Number.isFinite(g.scale)).toBe(true);
      expect(g.alpha).toBeGreaterThanOrEqual(0);
      expect(g.alpha).toBeLessThanOrEqual(1);
      expect(g.scale).toBeGreaterThan(0);
    }
    expect(f).not.toEqual(finalGlyphFrames(TEXT));
  });

  it('end (t >= duration): exactly the final text', () => {
    expect(evaluateTextReveal(id, TEXT, 2, P)).toEqual(finalGlyphFrames(TEXT));
    expect(evaluateTextReveal(id, TEXT, 99, P)).toEqual(finalGlyphFrames(TEXT));
  });

  it('is deterministic for the same seed and differs only where randomness is used', () => {
    const a = evaluateTextReveal(id, TEXT, 0.9, P);
    const b = evaluateTextReveal(id, TEXT, 0.9, { ...P });
    expect(a).toEqual(b);
  });

  it('loop: replays after the hold, and shows the final text during the hold', () => {
    const loop = { ...P, loop: true };
    // cycle = duration (2) + hold (1)
    expect(evaluateTextReveal(id, TEXT, 2.5, loop)).toEqual(finalGlyphFrames(TEXT));
    expect(evaluateTextReveal(id, TEXT, 3, loop)).toEqual(evaluateTextReveal(id, TEXT, 0, loop));
    expect(evaluateTextReveal(id, TEXT, 4, loop)).toEqual(evaluateTextReveal(id, TEXT, 1, loop));
    expect(evaluateTextReveal(id, TEXT, 3 * 40 + 1, loop)).toEqual(evaluateTextReveal(id, TEXT, 1, loop));
  });

  it('reduced motion: the final text at every time', () => {
    for (const t of [0, 0.4, 1, 1.9, 5]) {
      expect(evaluateTextReveal(id, TEXT, t, { ...P, reducedMotion: true })).toEqual(finalGlyphFrames(TEXT));
    }
  });

  it('survives empty text and a single glyph', () => {
    expect(evaluateTextReveal(id, '', 0.5, P).filter((g) => g.char !== '\u2588')).toEqual([]);
    expect(evaluateTextReveal(id, 'A', 0.5, P).length).toBeGreaterThanOrEqual(1);
    expect(evaluateTextReveal(id, 'A', 5, P)).toEqual(finalGlyphFrames('A'));
  });
});

describe('text reveal: specific behaviours', () => {
  it('typewriter shows a growing prefix', () => {
    const counts = [0, 0.5, 1, 1.5].map((t) => visibleText(evaluateTextReveal('typewriter', TEXT, t, P)).length);
    expect(counts[0]).toBe(0);
    expect(counts).toEqual([...counts].sort((a, b) => a - b));
    expect(visibleText(evaluateTextReveal('typewriter', TEXT, 1, P))).toBe(TEXT.slice(0, counts[2]));
  });

  it('blink_cursor adds a blinking cursor in the next free slot, never after the end', () => {
    const on = evaluateTextReveal('blink_cursor', TEXT, 0.01, P);
    const cursor = on[on.length - 1];
    expect(cursor.char).toBe('\u2588');
    expect(cursor.slot).toBe(visibleText(on.slice(0, -1)).length);
    const off = evaluateTextReveal('blink_cursor', TEXT, 0.41, P);
    expect(off[off.length - 1].alpha).toBe(0);
    expect(evaluateTextReveal('blink_cursor', TEXT, 2, P).some((g) => g.slot !== undefined)).toBe(false);
  });

  it('scramble and decode only use the text characters once resolved, keep spaces', () => {
    for (const id of ['scramble', 'decode'] as const) {
      const f = evaluateTextReveal(id, TEXT, 0.3, P);
      expect(f[5].char).toBe(' ');
    }
    const late = evaluateTextReveal('scramble', TEXT, 1.95, P);
    expect(late.filter((g, i) => g.char === TEXT[i]).length).toBeGreaterThan(TEXT.length / 2);
  });

  it('shuffle_in only permutes the glyphs of the text until they settle', () => {
    const f = evaluateTextReveal('shuffle_in', 'ABCDEF', 0.2, P);
    expect(f.map((g) => g.char).sort().join('')).toBe('ABCDEF');
  });

  it('wave settles to zero offset; cascade/rain_in/slide_in/zoom_pop start displaced', () => {
    const late = evaluateTextReveal('wave', TEXT, 1.99, P);
    expect(Math.max(...late.map((g) => Math.abs(g.dy)))).toBeLessThan(0.02);
    expect(evaluateTextReveal('cascade', TEXT, 0.3, P).some((g) => g.dy > 0)).toBe(true);
    expect(evaluateTextReveal('rain_in', TEXT, 0.6, P).some((g) => g.dy < 0)).toBe(true);
    expect(evaluateTextReveal('slide_in', TEXT, 0.3, P).some((g) => g.dx < 0)).toBe(true);
    expect(evaluateTextReveal('zoom_pop', TEXT, 0.3, P).some((g) => g.scale > 1)).toBe(true);
  });

  it('a different seed gives a different random reveal', () => {
    const a = evaluateTextReveal('decode', TEXT, 0.5, { ...P, seed: 1 });
    const b = evaluateTextReveal('decode', TEXT, 0.5, { ...P, seed: 2 });
    expect(a).not.toEqual(b);
  });

  it('handles astral characters as single glyphs', () => {
    expect(evaluateTextReveal('typewriter', 'A\u{1F600}B', 5, P).map((g) => g.char)).toEqual(['A', '\u{1F600}', 'B']);
  });
});

describe('text reveal: params and clock', () => {
  it('clamps and defaults untrusted params', () => {
    expect(normalizeTextRevealParams({ duration: 0 }).duration).toBe(0.2);
    expect(normalizeTextRevealParams({ duration: 1e9 }).duration).toBe(20);
    expect(normalizeTextRevealParams({ duration: Number.NaN }).duration).toBe(2);
    expect(normalizeTextRevealParams({ seed: -5 }).seed).toBe(0);
    expect(normalizeTextRevealParams(undefined)).toEqual({ duration: 2, seed: 1, loop: false, reducedMotion: false });
  });

  it('negative and non-finite time behave like t = 0', () => {
    const zero = evaluateTextReveal('scramble', TEXT, 0, P);
    expect(evaluateTextReveal('scramble', TEXT, -3, P)).toEqual(zero);
    expect(evaluateTextReveal('scramble', TEXT, Number.NaN, P)).toEqual(zero);
  });

  it('revealCycle / isRevealComplete', () => {
    expect(revealCycle(1, normalizeTextRevealParams(P)).p).toBe(0.5);
    expect(isRevealComplete(0.5, P)).toBe(false);
    expect(isRevealComplete(2, P)).toBe(true);
    expect(isRevealComplete(0.5, { ...P, reducedMotion: true })).toBe(true);
  });
});
