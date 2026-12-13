// @glyphart/player parsePreset (Piano v9 N1): the Studio `#preset=` link / config / .glyph project -> player options.
// The input is untrusted, so the tests focus on what is kept, what is dropped and that nothing throws.
import { describe, expect, it } from 'vitest';
import { parsePreset } from '../index';
import { DEFAULT_CONFIG, encodeConfigToHash } from '../../../src/data/presets';

const b64 = (o: unknown) => btoa(JSON.stringify(o));

describe('parsePreset', () => {
  it('reads the exact link the Studio Export Center produces (full config, round trip)', () => {
    const hash = encodeConfigToHash({ ...DEFAULT_CONFIG, scene: 'topo_waves', renderStyle: 'braille_dots', cellSize: 11, kineticText: 'Héllo ✓' });
    const link = `https://example.github.io/glyphart-studio/#preset=${hash}`;
    for (const input of [link, `#preset=${hash}`, `preset=${hash}`, hash]) {
      expect(parsePreset(input)).toMatchObject({ scene: 'topo_waves', renderStyle: 'braille_dots', cellSize: 11, kineticText: 'Héllo ✓' });
    }
    // Studio-only knobs never leak into the player options
    const out = parsePreset(link) as Record<string, unknown>;
    expect(out).not.toHaveProperty('customShader');
    expect(out).not.toHaveProperty('layers');
    expect(out).not.toHaveProperty('waveWarp');
  });

  it('maps the Studio embed* triggers and accepts .glyph projects, JSON strings, objects and URL-safe base64', () => {
    const cfg = { scene: 'ribbons', embedAutoPause: false, embedScrollReactive: false, embedHoverBoost: true, seamlessLoop: true, loopDuration: 8 };
    expect(parsePreset({ config: cfg })).toEqual({ scene: 'ribbons', autoPause: false, scrollReactive: false, hoverBoost: true, seamlessLoop: true, loopDuration: 8 });
    expect(parsePreset(JSON.stringify(cfg))).toMatchObject({ scene: 'ribbons', autoPause: false });
    const urlSafe = b64({ scene: 'ribbons', kineticText: '???>>>' }).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
    expect(parsePreset(urlSafe)).toMatchObject({ scene: 'ribbons', kineticText: '???>>>' });
    expect(parsePreset(encodeURIComponent(b64({ cellSize: 9 })))).toEqual({ cellSize: 9 });
    // an explicit player option wins over the Studio alias
    expect(parsePreset({ autoPause: true, embedAutoPause: false })).toEqual({ autoPause: true });
  });

  it('keeps scale / interactive / edgeDetection (no attribute exists for them)', () => {
    expect(parsePreset({ scale: 1.4, interactive: false, edgeDetection: false })).toEqual({ scale: 1.4, interactive: false, edgeDetection: false });
  });

  it('drops unknown or badly typed values instead of passing them on', () => {
    expect(
      parsePreset({
        scene: 'toString',
        renderStyle: 'evil',
        colors: ['#fff', 'red', '#000', '#123456'],
        cellSize: 'big',
        speed: Number.NaN,
        bloom: Infinity,
        autoPause: 'yes',
        kineticText: 42,
      })
    ).toEqual({});
    expect(parsePreset({ colors: ['#fff', ' #AABBCC ', '#000', '#123456'] }).colors).toEqual(['#fff', '#AABBCC', '#000', '#123456']);
    expect(parsePreset({ scene: '__proto__' })).toEqual({});
    expect(parsePreset({ kineticText: 'x'.repeat(500) }).kineticText).toHaveLength(200);
  });

  it('never throws on garbage and refuses oversized input', () => {
    for (const bad of ['', '   ', 'not base64!!', '#preset=', '{broken', b64([1, 2]), b64('str'), null, undefined, 7, [], 'A'.repeat(70_000)]) {
      expect(parsePreset(bad)).toEqual({});
    }
  });
});
