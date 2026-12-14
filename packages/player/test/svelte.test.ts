// @vitest-environment jsdom
// @glyphart/player/svelte: use:glyphPlayer on <canvas> and <glyph-player>, update() 0 re-init, destroy(), SSR attrs (Piano v10 F1).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  glyphPlayer,
  glyphPlayerAttributes,
  parseVars,
  type GlyphPlayerHTMLElement,
} from '../svelte';
import { Fake2D, FakeGL } from '../../../src/__tests__/helpers/fakeWebGL';

let gl: FakeGL;
let rafIds: Map<number, (t: number) => void>;
let nextRafId: number;
let now: number;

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

beforeEach(() => {
  gl = new FakeGL({ floatFbo: true });
  rafIds = new Map();
  nextRafId = 1;
  now = 1000;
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
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('Svelte glyphPlayerAttributes (SSR-safe)', () => {
  it('maps every typed prop including vars, preset, colors, label and ignoreReducedMotion', () => {
    expect(
      glyphPlayerAttributes({
        preset: { scene: 'ribbons' },
        vars: { speed: 1.8, c1: '#ff00aa' },
        scene: 'topo_waves',
        renderStyle: 'braille_dots',
        colors: ['#000', '#111', '#222', '#333'],
        cellSize: 10,
        speed: 1.5,
        intensity: 1.3,
        bloom: 0.7,
        trails: 0.4,
        rgbSplit: 0.2,
        glitch: 0.1,
        seamlessLoop: true,
        loopDuration: 8,
        autoPause: false,
        scrollReactive: false,
        hoverBoost: true,
        kineticText: 'SVELTE',
        label: 'Hero art',
        ignoreReducedMotion: true,
      })
    ).toEqual({
      preset: '{"scene":"ribbons"}',
      vars: '{"speed":1.8,"c1":"#ff00aa"}',
      scene: 'topo_waves',
      'render-style': 'braille_dots',
      colors: '#000,#111,#222,#333',
      'cell-size': '10',
      speed: '1.5',
      intensity: '1.3',
      bloom: '0.7',
      trails: '0.4',
      'rgb-split': '0.2',
      glitch: '0.1',
      'seamless-loop': 'true',
      'loop-duration': '8',
      'auto-pause': 'false',
      'scroll-reactive': 'false',
      'hover-boost': 'true',
      'kinetic-text': 'SVELTE',
      'aria-label': 'Hero art',
      'ignore-reduced-motion': '',
    });

    expect(glyphPlayerAttributes({})).toEqual({});
    expect(glyphPlayerAttributes({ preset: '#preset=abc', vars: 'speed=2', colors: '#000,#111,#222,#333' })).toEqual({
      preset: '#preset=abc',
      vars: 'speed=2',
      colors: '#000,#111,#222,#333',
    });
    expect(parseVars('speed=2.5')).toEqual({ speed: 2.5 });
  });
});

describe('Svelte use:glyphPlayer action', () => {
  it('mounts WebGL on <canvas>, updates via setOptions + setVars with 0 re-init, and destroys cleanly', () => {
    const createProgramSpy = vi.spyOn(gl, 'createProgram');
    const createFboSpy = vi.spyOn(gl, 'createFramebuffer');
    const canvas = document.createElement('canvas');
    document.body.appendChild(canvas);

    const action = glyphPlayer(canvas, {
      preset: { scene: 'ribbons', cellSize: 12 },
      colors: '#000000,#111111,#222222,#333333',
      vars: 'bloom=0.8;c1=#ff0000',
    });
    frames(2);
    const programsOnMount = createProgramSpy.mock.calls.length;
    const fbosOnMount = createFboSpy.mock.calls.length;
    expect(programsOnMount).toBe(5);
    expect(fbosOnMount).toBeGreaterThan(0);
    expect(uniformCalls('uniform1f', 'u_bloom').some(([, , v]) => Math.abs((v as number) - 0.8) < 1e-4)).toBe(true);
    expect(uniformCalls('uniform3f', 'u_c1').some(([, , r, g, b]) => r === 1 && g === 0 && b === 0)).toBe(true);

    gl.calls.length = 0;
    action.update?.({
      cellSize: 16,
      colors: ['#000000', '#00ff00', '#0000ff', '#ffffff'],
      vars: { glitch: 0.4, c3: '#0000ff' },
      paused: true,
    });
    frames(2);
    expect(createProgramSpy).toHaveBeenCalledTimes(programsOnMount);
    expect(createFboSpy).toHaveBeenCalledTimes(fbosOnMount);
    expect(rafIds.size).toBe(0); // paused

    action.update?.({ paused: false });
    frames(2);
    expect(uniformCalls('uniform2f', 'u_cell').some(([, , w]) => w === 16)).toBe(true);
    expect(uniformCalls('uniform1f', 'u_glitch').some(([, , v]) => Math.abs((v as number) - 0.4) < 1e-4)).toBe(true);
    expect(uniformCalls('uniform3f', 'u_c3').some(([, , r, g, b]) => r === 0 && g === 0 && b === 1)).toBe(true);

    action.destroy?.();
    expect(countGl('deleteProgram')).toBe(5);
    expect(rafIds.size).toBe(0);
  });

  it('supports starting paused on <canvas> and empty params', () => {
    const canvas = document.createElement('canvas');
    document.body.appendChild(canvas);
    const action = glyphPlayer(canvas, { paused: true });
    expect(rafIds.size).toBe(0);
    action.update?.(undefined);
    action.destroy?.();
  });

  it('registers <glyph-player> and pushes setOptions + setVars with 0 re-init', () => {
    const createProgramSpy = vi.spyOn(gl, 'createProgram');
    const createFboSpy = vi.spyOn(gl, 'createFramebuffer');
    const el = document.createElement('glyph-player') as GlyphPlayerHTMLElement;
    document.body.appendChild(el);

    const action = glyphPlayer(el, {
      scene: 'sdf_torus',
      vars: { bloom: 0.95, c2: '#00ff00' },
      label: 'Torus art',
      ignoreReducedMotion: true,
    });
    expect(customElements.get('glyph-player')).toBeDefined();
    expect(el.getAttribute('aria-label')).toBe('Torus art');
    expect(el.hasAttribute('ignore-reduced-motion')).toBe(true);
    frames(2);

    const programsOnMount = createProgramSpy.mock.calls.length;
    const fbosOnMount = createFboSpy.mock.calls.length;
    expect(programsOnMount).toBe(5);
    expect(fbosOnMount).toBeGreaterThan(0);

    gl.calls.length = 0;
    action.update?.({
      cellSize: 18,
      vars: 'glitch=0.5',
      ignoreReducedMotion: false,
      paused: true,
    });
    expect(el.hasAttribute('ignore-reduced-motion')).toBe(false);
    expect(rafIds.size).toBe(0);

    action.update?.({ paused: false });
    frames(2);
    expect(createProgramSpy).toHaveBeenCalledTimes(programsOnMount);
    expect(createFboSpy).toHaveBeenCalledTimes(fbosOnMount);
    expect(uniformCalls('uniform2f', 'u_cell').some(([, , w]) => w === 18)).toBe(true);
    expect(uniformCalls('uniform1f', 'u_glitch').some(([, , v]) => Math.abs((v as number) - 0.5) < 1e-4)).toBe(true);

    action.update?.(undefined);
    action.destroy?.();
  });
});
