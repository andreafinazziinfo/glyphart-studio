// @vitest-environment jsdom
// TD-061 / TD-063: the standalone player renders the natural scenes (u_scene 9..11) and the text reveal
// presets of the Studio (ADR-020, ADR-023), against the recording FakeGL / Fake2D.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_GLYPH_PLAYER_OPTIONS,
  mountGlyphPlayer,
  parsePreset,
  parseVars,
  registerGlyphPlayerElement,
  varsToOptionsPatch,
} from '../../packages/player/index';
import { NATURAL_SCENE_HELPERS } from '../../packages/player/naturalScenes';
import * as studioReveal from '../animation/textReveal';
import * as playerReveal from '../../packages/player/textReveal/index';
import { TEXT_REVEAL_PRESET_IDS, evaluateTextReveal } from '../animation/textReveal';
import { NATURAL_SCENE_HELPERS as STUDIO_NATURAL } from '../engine/shaders/naturalScenes';
import { glyphPlayerAttributes as reactAttrs } from '../../packages/player/react';
import { glyphPlayerAttributes as svelteAttrs } from '../../packages/player/svelte';
import { Fake2D, FakeGL, summarizePasses } from './helpers/fakeWebGL';

let gl: FakeGL;
let rafQueue: Array<((t: number) => void) | null>;
let sources: string[];
let ctxs: Fake2D[];
let now = 0;

const makeCanvas = (): HTMLCanvasElement => {
  const canvas = document.createElement('canvas');
  vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({ width: 300, height: 150 } as DOMRect);
  return canvas;
};

function frame(step = 16): void {
  const pending = rafQueue;
  rafQueue = [];
  now += step;
  for (const cb of pending) cb?.(now);
}

/** Text drawn by the most recent 2D canvas that drew a reveal (glyphs with alpha). */
const lastRevealGlyphs = (): string => {
  const last = [...ctxs].reverse().find((c) => c.placed.length > 0 && c.placed.every((p) => p.ch.length === 1));
  return last ? last.placed.map((p) => p.ch).join('') : '';
};
const uploads = () => gl.calls.filter(([m]) => m === 'texImage2D').length;

beforeEach(() => {
  gl = new FakeGL({ floatFbo: true });
  rafQueue = [];
  ctxs = [];
  sources = [];
  const origShaderSource = gl.shaderSource.bind(gl);
  gl.shaderSource = (sh, src) => {
    sources.push(src);
    origShaderSource(sh, src);
  };
  now = 1000;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, kind: string) {
    if (kind === 'webgl') return gl as never;
    if (kind === '2d') {
      const c = new Fake2D(this);
      ctxs.push(c);
      return c as never;
    }
    return null;
  } as never);
  vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => rafQueue.push(cb));
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    if (id >= 1 && id <= rafQueue.length) rafQueue[id - 1] = null;
  });
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('TD-061: natural scenes in the player', () => {
  it.each([
    ['fire_embers', 9],
    ['water_caustics', 10],
    ['wind_flow', 11],
  ] as const)('%s selects u_scene %i (no fallback to the humanoid)', (scene, idx) => {
    const h = mountGlyphPlayer(makeCanvas(), { scene });
    frame();
    const scenePass = summarizePasses(gl).find((p) => p.uniforms.u_scene !== undefined);
    expect(scenePass?.uniforms.u_scene).toBe(String(idx));
    h.destroy();
  });

  it('every other scene keeps its previous u_scene index', () => {
    const expected = { humanoid_3d: 0, ribbons: 1, model_3d: 0, sdf_torus: 3, fluid_swirl: 4, curl_aurora: 5, topo_waves: 6, kinetic_text: 7, media_upload: 1 } as const;
    for (const [scene, idx] of Object.entries(expected)) {
      gl = new FakeGL({ floatFbo: true });
      const h = mountGlyphPlayer(makeCanvas(), { scene: scene as keyof typeof expected });
      frame();
      expect(summarizePasses(gl).find((p) => p.uniforms.u_scene !== undefined)?.uniforms.u_scene, scene).toBe(String(idx));
      h.destroy();
    }
  });

  it('compiles the Studio GLSL verbatim (shared module, no copy)', () => {
    const h = mountGlyphPlayer(makeCanvas(), { scene: 'wind_flow' });
    const frag = sources.find((s) => s.includes('renderWindFlow')) ?? '';
    expect(frag).toContain(NATURAL_SCENE_HELPERS);
    expect(STUDIO_NATURAL).toBe(NATURAL_SCENE_HELPERS);
    h.destroy();
  });

  it('presets and attributes accept the natural scene ids', () => {
    expect(parsePreset({ scene: 'fire_embers' }).scene).toBe('fire_embers');
    expect(parsePreset({ scene: 'water_caustics' }).scene).toBe('water_caustics');
    expect(parsePreset({ scene: 'wind_flow' }).scene).toBe('wind_flow');
    expect(parsePreset({ scene: 'wind_flows' })).toEqual({});
    registerGlyphPlayerElement('glyph-player-td061');
    const el = document.createElement('glyph-player-td061');
    el.setAttribute('scene', 'water_caustics');
    document.body.append(el);
    frame();
    expect(summarizePasses(gl).find((p) => p.uniforms.u_scene !== undefined)?.uniforms.u_scene).toBe('10');
    el.remove();
  });
});

describe('TD-063: text reveal in the player', () => {
  it('shares the Studio modules (same functions, same 13 presets)', () => {
    expect(playerReveal.evaluateTextReveal).toBe(studioReveal.evaluateTextReveal);
    expect(playerReveal.TEXT_REVEAL_PRESETS).toBe(studioReveal.TEXT_REVEAL_PRESETS);
    expect(TEXT_REVEAL_PRESET_IDS).toHaveLength(13);
  });

  it('defaults to no reveal: the static text is uploaded once and never re-uploaded', () => {
    expect(DEFAULT_GLYPH_PLAYER_OPTIONS.kineticReveal).toBe('none');
    const h = mountGlyphPlayer(makeCanvas(), { scene: 'kinetic_text', kineticText: 'HELLO' });
    const base = uploads();
    for (let i = 0; i < 5; i++) frame();
    expect(uploads()).toBe(base);
    h.destroy();
  });

  it('typewriter: glyphs appear over the duration, then the static text returns', () => {
    const h = mountGlyphPlayer(makeCanvas(), {
      scene: 'kinetic_text',
      kineticText: 'HELLO',
      kineticReveal: 'typewriter',
      kineticRevealDuration: 1,
    });
    const base = uploads();
    frame(16);
    expect(uploads()).toBe(base + 1);
    const early = lastRevealGlyphs();
    expect(early.length).toBeLessThan(5);
    // advance the reveal clock past 1 s (dt is capped at 50 ms per frame)
    for (let i = 0; i < 30; i++) frame(50);
    const settled = uploads();
    expect(lastRevealGlyphs()).toBe('HELLO'); // the last reveal frame before settling shows every glyph
    for (let i = 0; i < 5; i++) frame(50);
    expect(uploads()).toBe(settled); // nothing is uploaded once settled
    h.destroy();
  });

  it('a mid-reveal frame is exactly what the shared preset computes (deterministic, seeded)', () => {
    const h = mountGlyphPlayer(makeCanvas(), {
      scene: 'kinetic_text',
      kineticText: 'GLYPH',
      kineticReveal: 'scramble',
      kineticRevealDuration: 2,
      kineticRevealSeed: 7,
    });
    frame(50);
    frame(50); // reveal clock = 0.1 s (the first frame advances by 0.05 s; the clock restarts at mount)
    const expected = evaluateTextReveal('scramble', 'GLYPH', 0.1, { duration: 2, seed: 7 })
      .filter((f) => f.alpha > 0 && f.char.trim() !== '')
      .map((f) => f.char)
      .join('');
    expect(lastRevealGlyphs()).toBe(expected);
    h.destroy();
  });

  it('only the kinetic_text scene reveals; other scenes ignore the field', () => {
    const h = mountGlyphPlayer(makeCanvas(), { scene: 'ribbons', kineticReveal: 'wave' });
    const base = uploads();
    frame();
    frame();
    expect(uploads()).toBe(base);
    h.destroy();
  });

  it('looping reveals keep running; changing the preset restarts the clock', () => {
    const h = mountGlyphPlayer(makeCanvas(), { scene: 'kinetic_text', kineticReveal: 'wave', kineticRevealDuration: 0.2, kineticRevealLoop: true });
    for (let i = 0; i < 24; i++) frame(50); // clock 1.2 s = one whole cycle (0.2 s reveal + 1 s hold)
    const a = uploads();
    frame(50);
    expect(uploads()).toBe(a + 1); // the second cycle is revealing again
    h.setOptions({ kineticReveal: 'none' });
    const afterNone = uploads();
    frame(50);
    frame(50);
    expect(uploads()).toBe(afterNone); // back to the static text, nothing more to upload
    h.setOptions({ kineticReveal: 'cascade' });
    expect(uploads()).toBe(afterNone + 1); // restart draws the first frame at once
    h.destroy();
  });

  it('every preset draws without throwing across a whole cycle', () => {
    for (const id of TEXT_REVEAL_PRESET_IDS) {
      const h = mountGlyphPlayer(makeCanvas(), { scene: 'kinetic_text', kineticText: 'GlyphArt', kineticReveal: id, kineticRevealDuration: 0.5 });
      for (let i = 0; i < 14; i++) frame(50);
      h.destroy();
    }
  });

  it('sanitises untrusted reveal options', () => {
    expect(parsePreset({ kineticReveal: 'typewriter', kineticRevealDuration: 3, kineticRevealSeed: 9, kineticRevealLoop: true })).toMatchObject({
      kineticReveal: 'typewriter',
      kineticRevealDuration: 3,
      kineticRevealSeed: 9,
      kineticRevealLoop: true,
    });
    expect(parsePreset({ kineticReveal: 'evil', kineticRevealDuration: 'x', kineticRevealSeed: NaN, kineticRevealLoop: 'yes' })).toEqual({});
    expect(parsePreset({ kineticRevealDuration: 9999 }).kineticRevealDuration).toBe(20);
    expect(parsePreset({ kineticRevealDuration: -4 }).kineticRevealDuration).toBe(0.2);
    expect(parsePreset({ kineticReveal: '__proto__' })).toEqual({});
    const h = mountGlyphPlayer(makeCanvas(), { scene: 'kinetic_text', kineticReveal: 'nope' as never, kineticRevealDuration: 1e9 });
    h.destroy();
  });

  it('the React and Svelte wrappers forward the reveal props as attributes', () => {
    const props = { kineticReveal: 'decode', kineticRevealDuration: 3, kineticRevealSeed: 5, kineticRevealLoop: true } as const;
    const expected = { 'kinetic-reveal': 'decode', 'kinetic-reveal-duration': '3', 'kinetic-reveal-seed': '5', 'kinetic-reveal-loop': 'true' };
    expect(reactAttrs(props)).toMatchObject(expected);
    expect(svelteAttrs(props)).toMatchObject(expected);
    expect(reactAttrs({})).not.toHaveProperty('kinetic-reveal');
  });

  describe('<glyph-player> element', () => {
    const setup = (attrs: Record<string, string>, reduced = false) => {
      vi.stubGlobal('matchMedia', (q: string) => ({ matches: reduced && q.includes('reduce'), addEventListener() {}, removeEventListener() {} }));
      registerGlyphPlayerElement('glyph-player-td063');
      const el = document.createElement('glyph-player-td063');
      for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
      document.body.append(el);
      return el;
    };

    it('reads kinetic-reveal* attributes and animates', () => {
      const el = setup({ scene: 'kinetic_text', 'kinetic-text': 'ABC', 'kinetic-reveal': 'fade_glyph', 'kinetic-reveal-duration': '1', 'kinetic-reveal-seed': '3' });
      const base = uploads();
      frame(30);
      expect(uploads()).toBeGreaterThan(base);
      el.remove();
    });

    it('prefers-reduced-motion shows the final text (no reveal frames)', () => {
      const el = setup({ scene: 'kinetic_text', 'kinetic-text': 'ABC', 'kinetic-reveal': 'typewriter' }, true);
      const base = uploads();
      for (let i = 0; i < 4; i++) frame(50);
      expect(uploads()).toBe(base);
      el.remove();
    });

    it('ignore-reduced-motion keeps the animation', () => {
      const el = setup({ scene: 'kinetic_text', 'kinetic-text': 'ABC', 'kinetic-reveal': 'typewriter', 'ignore-reduced-motion': '' }, true);
      const base = uploads();
      frame(30);
      expect(uploads()).toBeGreaterThan(base);
      el.remove();
    });
  });

  describe('TD-066 (1): the reveal is reachable from vars / setVars', () => {
    it('parseVars keeps a valid reveal and drops garbage', () => {
      expect(parseVars({ kineticReveal: 'wave', kineticRevealDuration: 3, kineticRevealSeed: 7, kineticRevealLoop: true })).toEqual({
        kineticReveal: 'wave',
        kineticRevealDuration: 3,
        kineticRevealSeed: 7,
        kineticRevealLoop: true,
      });
      expect(parseVars('kineticReveal=decode;kineticRevealDuration=1.5;kineticRevealLoop=true')).toEqual({
        kineticReveal: 'decode',
        kineticRevealDuration: 1.5,
        kineticRevealLoop: true,
      });
      expect(parseVars({ kineticReveal: 'none' })).toEqual({ kineticReveal: 'none' });
      expect(parseVars({ kineticReveal: 'evil', kineticRevealDuration: 'x', kineticRevealSeed: NaN, kineticRevealLoop: 'yes' })).toEqual({});
      expect(parseVars({ kineticReveal: '__proto__' })).toEqual({});
      expect(varsToOptionsPatch({ kineticReveal: 'typewriter', kineticRevealSeed: 4 }, DEFAULT_GLYPH_PLAYER_OPTIONS.colors)).toEqual({
        kineticReveal: 'typewriter',
        kineticRevealSeed: 4,
      });
    });

    it('handle.setVars starts, changes and stops the reveal', () => {
      const h = mountGlyphPlayer(makeCanvas(), { scene: 'kinetic_text', kineticText: 'HELLO' });
      for (let i = 0; i < 4; i++) frame(50);
      const still = uploads();
      frame(50);
      expect(uploads()).toBe(still); // static text, nothing to upload
      h.setVars({ kineticReveal: 'typewriter', kineticRevealDuration: 1 });
      expect(uploads()).toBe(still + 1); // restart draws the first frame at once
      frame(50);
      expect(uploads()).toBeGreaterThan(still + 1);
      h.setVars({ kineticReveal: 'none' });
      const afterNone = uploads();
      frame(50);
      frame(50);
      expect(uploads()).toBe(afterNone);
      h.destroy();
    });

    it('<glyph-player vars> and setVars drive the reveal; reduced motion still wins', () => {
      vi.stubGlobal('matchMedia', (q: string) => ({ matches: reduced && q.includes('reduce'), addEventListener() {}, removeEventListener() {} }));
      let reduced = false;
      registerGlyphPlayerElement('glyph-player-td066');
      const make = (): HTMLElement => {
        const el = document.createElement('glyph-player-td066');
        el.setAttribute('scene', 'kinetic_text');
        el.setAttribute('kinetic-text', 'ABC');
        el.setAttribute('vars', 'kineticReveal=fade_glyph;kineticRevealDuration=1');
        document.body.append(el);
        return el;
      };
      const el = make();
      const base = uploads();
      frame(30);
      expect(uploads()).toBeGreaterThan(base); // the vars attribute animates
      el.remove();

      reduced = true;
      const still = make() as HTMLElement & { setVars(v: object): void };
      const b2 = uploads();
      still.setVars({ kineticReveal: 'typewriter' });
      for (let i = 0; i < 4; i++) frame(50);
      expect(uploads()).toBe(b2); // reduced motion: the final text, even when set through vars
      still.remove();
    });
  });

  describe('TD-068 (3): multi-scene .glyph v7 in the player', () => {
    const v7 = (over: Record<string, unknown> = {}) => ({
      format: 'glyphart-multiscene',
      version: '7.0',
      activeScene: 1,
      scenes: [
        { id: 'a', name: 'A', config: { scene: 'ribbons', cellSize: 9 } },
        { id: 'b', name: 'B', config: { scene: 'topo_waves', cellSize: 12, kineticText: 'HI' } },
      ],
      ...over,
    });

    it('reads the active scene config, as a file, a string or a hash', () => {
      expect(parsePreset(v7())).toEqual({ scene: 'topo_waves', cellSize: 12, kineticText: 'HI' });
      expect(parsePreset(JSON.stringify(v7()))).toMatchObject({ scene: 'topo_waves' });
      expect(parsePreset(btoa(JSON.stringify(v7())))).toMatchObject({ scene: 'topo_waves' });
    });

    it('falls back to the first scene for a missing, fractional or out-of-range activeScene', () => {
      for (const activeScene of [undefined, 1.5, 99, -1, '1', null]) {
        expect(parsePreset(v7({ activeScene }))).toMatchObject({ scene: 'ribbons', cellSize: 9 });
      }
    });

    it('never throws on hostile v7 input', () => {
      expect(parsePreset(v7({ scenes: [] }))).toEqual({});
      expect(parsePreset(v7({ scenes: ['x', null, 5] , activeScene: 0}))).toEqual({});
      expect(parsePreset(v7({ scenes: [{ config: 'nope' }] }))).toEqual({});
      expect(parsePreset(v7({ scenes: 'nope' }))).toEqual({});
      expect(parsePreset(v7({ scenes: [{ config: { scene: 'evil', bloom: 1e9 } }] , activeScene: 0}))).toEqual({ bloom: 1e9 });
    });
  });
});
