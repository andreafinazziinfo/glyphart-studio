// @vitest-environment jsdom
// @glyphart/player runtime preset variables: parseVars, varsToOptionsPatch, <glyph-player vars>, setVars (Piano v10 F1).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_GLYPH_PLAYER_OPTIONS,
  mountGlyphPlayer,
  parseVars,
  registerGlyphPlayerElement,
  varsToOptionsPatch,
  type GlyphPlayerHTMLElement,
} from '../index';
import { Fake2D, FakeGL } from '../../../src/__tests__/helpers/fakeWebGL';

let gl: FakeGL;
let rafIds: Map<number, (t: number) => void>;
let nextRafId: number;
let now: number;
let reduce: boolean;

function frames(n: number): void {
  for (let i = 0; i < n; i++) {
    const pending = [...rafIds.values()];
    rafIds.clear();
    now += 16;
    pending.forEach((cb) => cb(now));
  }
}

const countGl = (method: string) => gl.calls.filter(([m]) => m === method).length;
const uniformCalls = (method: string, name: string) =>
  gl.calls.filter(([m, loc]) => m === method && loc === name);
const draws = () => countGl('drawArrays');

let seq = 0;
function makeEl(attrs: Record<string, string> = {}): GlyphPlayerHTMLElement {
  const tag = `glyph-player-vars-${++seq}`;
  registerGlyphPlayerElement(tag);
  const el = document.createElement(tag) as GlyphPlayerHTMLElement;
  for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
  document.body.appendChild(el);
  return el;
}

beforeEach(() => {
  gl = new FakeGL({ floatFbo: true });
  rafIds = new Map();
  nextRafId = 1;
  now = 1000;
  reduce = false;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, kind: string) {
    if (kind === 'webgl') return gl as never;
    if (kind === '2d') return new Fake2D(this) as never;
    return null;
  } as never);
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 300, height: 150 } as DOMRect);
  vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => {
    const id = nextRafId++;
    rafIds.set(id, cb);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    rafIds.delete(id);
  });
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return reduce && query.includes('prefers-reduced-motion');
    },
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('parseVars', () => {
  it('parses plain objects with every supported variable key', () => {
    const out = parseVars({
      speed: 1.8,
      intensity: 1.4,
      bloom: 0.9,
      trails: 0.5,
      rgbSplit: 0.3,
      glitch: 0.2,
      cellSize: 12,
      scale: 2.2,
      loopDuration: 10,
      colors: ['#000', '#111111', '#222222', '#fff'],
      c0: '#101010',
      c1: '#ff00aa',
      c2: '#00ffaa',
      c3: '#fefefe',
      text: 'LIVE',
      kineticText: 'KINETIC',
      scene: 'sdf_torus',
      renderStyle: 'braille_dots',
      seamlessLoop: true,
      edgeDetection: false,
    });
    expect(out).toEqual({
      speed: 1.8,
      intensity: 1.4,
      bloom: 0.9,
      trails: 0.5,
      rgbSplit: 0.3,
      glitch: 0.2,
      cellSize: 12,
      scale: 2.2,
      loopDuration: 10,
      colors: ['#000', '#111111', '#222222', '#fff'],
      c0: '#101010',
      c1: '#ff00aa',
      c2: '#00ffaa',
      c3: '#fefefe',
      text: 'LIVE',
      kineticText: 'KINETIC',
      scene: 'sdf_torus',
      renderStyle: 'braille_dots',
      seamlessLoop: true,
      edgeDetection: false,
    });
  });

  it('parses JSON strings and comma-separated colors strings', () => {
    const out = parseVars(
      JSON.stringify({
        speed: 2.1,
        colors: '#010203, #040506, #070809, #ffffff',
        c1: '#ff00aa',
        text: 'HELLO',
        edgeDetection: false,
      })
    );
    expect(out).toEqual({
      speed: 2.1,
      colors: ['#010203', '#040506', '#070809', '#ffffff'],
      c1: '#ff00aa',
      text: 'HELLO',
      edgeDetection: false,
    });
  });

  it('parses concise HTML shorthand (key=value;key2=value2)', () => {
    const out = parseVars(
      'speed=1.8; bloom=0.9; c1=#ff00aa; text=LIVE=NOW; seamlessLoop=true; edgeDetection=0; scene=ribbons; renderStyle=pixel; colors=#000,#111,#222,#333; ; broken; =noname;'
    );
    expect(out).toEqual({
      speed: 1.8,
      bloom: 0.9,
      c1: '#ff00aa',
      text: 'LIVE=NOW',
      seamlessLoop: true,
      edgeDetection: false,
      scene: 'ribbons',
      renderStyle: 'pixel',
      colors: ['#000', '#111', '#222', '#333'],
    });
    expect(parseVars('seamlessLoop=1;edgeDetection=false')).toEqual({
      seamlessLoop: true,
      edgeDetection: false,
    });
    expect(parseVars('seamlessLoop=maybe;speed=;speed=abc')).toEqual({});
  });

  it('blocks prototype pollution, hostile keys, bad hex, wrong types and oversized strings without throwing', () => {
    const protoPolluted = JSON.parse('{"__proto__":{"polluted":true},"constructor":"bad","prototype":"x","speed":2}');
    const out = parseVars(protoPolluted);
    expect(out).toEqual({ speed: 2 });
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();

    expect(parseVars('__proto__=evil;constructor=bad;prototype=1;toString=nope;c1=red;c2=#12345;c3=#gggggg')).toEqual({});

    expect(
      parseVars({
        scene: 'toString',
        renderStyle: '__proto__',
        colors: ['#fff', 'red', '#000', '#123456'],
        c0: 'rgb(1,2,3)',
        c1: 123,
        speed: Number.NaN,
        bloom: Infinity,
        cellSize: '12',
        seamlessLoop: 'true',
        text: 42,
        unknownKey: 'dropped',
      })
    ).toEqual({});

    // Inherited properties must not be read (hasOwnProperty guard)
    const inherited = Object.create({ speed: 3.5, c0: '#ffffff' });
    inherited.bloom = 0.7;
    expect(parseVars(inherited)).toEqual({ bloom: 0.7 });

    // 200-char text cap & 16 KB string cap
    expect(parseVars({ text: 'A'.repeat(400) }).text).toHaveLength(200);
    expect(parseVars('speed=1;' + 'a'.repeat(16 * 1024))).toEqual({});

    for (const bad of ['', '   ', '{broken', '[1,2]', null, undefined, 123, [], true]) {
      expect(parseVars(bad)).toEqual({});
    }
  });
});

describe('varsToOptionsPatch', () => {
  const baseColors = DEFAULT_GLYPH_PLAYER_OPTIONS.colors;

  it('maps text -> kineticText and prefers explicit kineticText when both are present', () => {
    expect(varsToOptionsPatch({ text: 'LIVE' }, baseColors)).toEqual({ kineticText: 'LIVE' });
    expect(varsToOptionsPatch({ text: 'ALIAS', kineticText: 'EXPLICIT' }, baseColors)).toEqual({
      kineticText: 'EXPLICIT',
    });
  });

  it('applies single-stop c0..c3 overrides cleanly without needing all 4 stops', () => {
    const patch = varsToOptionsPatch({ c1: '#ff00aa', c3: '#00ff00' }, baseColors);
    expect(patch.colors).toEqual([baseColors[0], '#ff00aa', baseColors[2], '#00ff00']);

    const fullPlusStop = varsToOptionsPatch(
      { colors: ['#111', '#222', '#333', '#444'], c0: '#000', c2: '#abc' },
      baseColors
    );
    expect(fullPlusStop.colors).toEqual(['#000', '#222', '#abc', '#444']);
  });
});

describe('<glyph-player vars> and setVars() live WebGL updates', () => {
  it('updates uniforms live with 0 WebGL re-init (createProgram / createFramebuffer called once)', () => {
    const createProgramSpy = vi.spyOn(gl, 'createProgram');
    const createFboSpy = vi.spyOn(gl, 'createFramebuffer');
    const el = makeEl({ vars: 'speed=1.5;bloom=0.9;scale=2.5;cellSize=14;edgeDetection=false' });
    frames(2);

    const programsAfterMount = createProgramSpy.mock.calls.length;
    const fbosAfterMount = createFboSpy.mock.calls.length;
    expect(programsAfterMount).toBe(5);
    expect(fbosAfterMount).toBeGreaterThan(0);

    expect(uniformCalls('uniform1f', 'u_bloom').some(([, , v]) => Math.abs((v as number) - 0.9) < 1e-4)).toBe(true);
    expect(uniformCalls('uniform1f', 'u_scale').some(([, , v]) => Math.abs((v as number) - 2.5) < 1e-4)).toBe(true);
    expect(uniformCalls('uniform1f', 'u_edgeOn').some(([, , v]) => v === 0)).toBe(true);

    const texUploadsBefore = countGl('texImage2D');
    gl.calls.length = 0;

    // Imperative setVars + attribute update -> 0 createProgram, 0 createFramebuffer, 0 unnecessary texImage2D
    el.setVars({ bloom: 1.2, c1: '#ff0000', scale: 99 }); // scale 99 clamped to 4
    el.setAttribute('vars', 'glitch=0.45');
    frames(2);

    expect(createProgramSpy).toHaveBeenCalledTimes(programsAfterMount);
    expect(createFboSpy).toHaveBeenCalledTimes(fbosAfterMount);
    expect(countGl('texImage2D')).toBe(0);
    expect(texUploadsBefore).toBeGreaterThan(0);

    // Imperative bloom=1.2 and scale=4 survived subsequent `vars` attribute update!
    expect(uniformCalls('uniform1f', 'u_bloom').some(([, , v]) => Math.abs((v as number) - 1.2) < 1e-4)).toBe(true);
    expect(uniformCalls('uniform1f', 'u_scale').some(([, , v]) => Math.abs((v as number) - 4) < 1e-4)).toBe(true);
    expect(uniformCalls('uniform1f', 'u_glitch').some(([, , v]) => Math.abs((v as number) - 0.45) < 1e-4)).toBe(true);
    // Single-stop c1=#ff0000 updated u_c1 to (1, 0, 0) while u_c3 remained white (1, 1, 1)
    expect(uniformCalls('uniform3f', 'u_c1').some(([, , r, g, b]) => r === 1 && g === 0 && b === 0)).toBe(true);
    expect(uniformCalls('uniform3f', 'u_c3').some(([, , r, g, b]) => r === 1 && g === 1 && b === 1)).toBe(true);
  });

  it('clamps scale lower bound (including 0) to 0.25', () => {
    const el = makeEl();
    frames(1);
    gl.calls.length = 0;
    el.setVars({ scale: 0 });
    frames(1);
    expect(uniformCalls('uniform1f', 'u_scale').some(([, , v]) => Math.abs((v as number) - 0.25) < 1e-4)).toBe(true);
  });

  it('re-uploads text texture only when text/kineticText changes (0 WebGL re-init)', () => {
    const el = makeEl({ scene: 'kinetic_text', 'kinetic-text': 'INIT' });
    frames(1);
    gl.calls.length = 0;

    el.setVars({ text: 'LIVE' });
    frames(1);
    expect(countGl('texImage2D')).toBe(1);
    expect(countGl('createProgram')).toBe(0);
    expect(countGl('createFramebuffer')).toBe(0);

    // Calling setVars with identical text does NOT re-upload texture
    gl.calls.length = 0;
    el.setVars({ text: 'LIVE', speed: 2.0 });
    frames(1);
    expect(countGl('texImage2D')).toBe(0);

    // Switching back to kineticText and full colors resets older aliases cleanly
    el.setVars({ kineticText: 'NEXT', colors: ['#000000', '#00ff00', '#0000ff', '#ffffff'] });
    frames(1);
    expect(countGl('texImage2D')).toBe(1);
    expect(uniformCalls('uniform3f', 'u_c1').some(([, , r, g, b]) => r === 0 && g === 1 && b === 0)).toBe(true);
  });

  it('enforces precedence: defaults < preset < explicit attributes < vars attribute < imperative runtimeVars', () => {
    const preset = btoa(JSON.stringify({ cellSize: 10, bloom: 0.2, glitch: 0.1, rgbSplit: 0.1 }));
    const el = makeEl({
      preset,
      'cell-size': '14',
      bloom: '0.4',
      glitch: '0.3',
      vars: 'bloom=0.7;glitch=0.6',
    });
    frames(1);
    // explicit attr beats preset for cellSize (14)
    expect(uniformCalls('uniform2f', 'u_cell').some(([, , w]) => w === 14)).toBe(true);
    // vars attr beats explicit attr for bloom (0.7) and glitch (0.6)
    expect(uniformCalls('uniform1f', 'u_bloom').some(([, , v]) => Math.abs((v as number) - 0.7) < 1e-4)).toBe(true);
    expect(uniformCalls('uniform1f', 'u_glitch').some(([, , v]) => Math.abs((v as number) - 0.6) < 1e-4)).toBe(true);
    // preset beats default for rgbSplit (0.1 vs default 0.12)
    expect(uniformCalls('uniform1f', 'u_rgbSplit').some(([, , v]) => Math.abs((v as number) - 0.1) < 1e-4)).toBe(true);

    // Imperative setVars beats vars attribute AND survives subsequent HTML attribute mutations
    gl.calls.length = 0;
    el.setVars({ glitch: 0.95 });
    el.setAttribute('cell-size', '18');
    frames(1);
    expect(uniformCalls('uniform2f', 'u_cell').some(([, , w]) => w === 18)).toBe(true);
    expect(uniformCalls('uniform1f', 'u_glitch').some(([, , v]) => Math.abs((v as number) - 0.95) < 1e-4)).toBe(true);
  });

  it('redraws a frozen still frame when setVars() is called under prefers-reduced-motion', () => {
    reduce = true;
    const el = makeEl();
    frames(6);
    const before = draws();
    frames(4);
    expect(draws()).toBe(before); // frozen

    el.setVars({ bloom: 1.1 });
    frames(6);
    const after = draws();
    expect(after).toBeGreaterThan(before);
    frames(4);
    expect(draws()).toBe(after); // frozen again
  });

  it('handles setVars() safely on WebGL-unavailable fallback handle and on empty/invalid patches', () => {
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    const canvas = document.createElement('canvas');
    const handle = mountGlyphPlayer(canvas);
    expect(() => {
      handle.setVars({ speed: 2.0, c1: '#ff00aa' });
      handle.setVars({});
      handle.setOptions({ bloom: 0.8 });
      handle.play();
      handle.pause();
      handle.destroy();
    }).not.toThrow();
  });
});
