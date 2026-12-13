// @vitest-environment jsdom
// Characterization tests for the standalone @glyphart/player runtime (TD-005, now inside the coverage perimeter):
// mount / options / lifecycle against the recording FakeGL, plus the <glyph-player> custom element.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DEFAULT_GLYPH_PLAYER_OPTIONS,
  mountGlyphPlayer,
  registerGlyphPlayerElement,
  type GlyphPlayerHandle,
} from '../../packages/player/index';
import { Fake2D, FakeGL } from './helpers/fakeWebGL';

let gl: FakeGL | null;
let rafQueue: Array<(t: number) => void>;
let ioCallbacks: Array<(entries: Array<{ isIntersecting: boolean }>) => void>;
let roCallbacks: Array<() => void>;
let now = 0;

function makeCanvas(w = 300, h = 150): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  vi.spyOn(canvas, 'getBoundingClientRect').mockReturnValue({ width: w, height: h } as DOMRect);
  return canvas;
}

function frame(step = 16): void {
  const pending = rafQueue;
  rafQueue = [];
  now += step;
  for (const cb of pending) cb(now);
}

const drawCount = (g: FakeGL) => g.calls.filter(([m]) => m === 'drawArrays').length;

beforeEach(() => {
  gl = new FakeGL({ floatFbo: true });
  rafQueue = [];
  ioCallbacks = [];
  roCallbacks = [];
  now = 1000;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, kind: string) {
    if (kind === 'webgl') return gl as never;
    if (kind === '2d') return new Fake2D(this) as never;
    return null;
  } as never);
  vi.stubGlobal('requestAnimationFrame', (cb: (t: number) => void) => rafQueue.push(cb));
  vi.stubGlobal('cancelAnimationFrame', () => {
    rafQueue = [];
  });
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal(
    'IntersectionObserver',
    class {
      constructor(cb: (e: Array<{ isIntersecting: boolean }>) => void) {
        ioCallbacks.push(cb);
      }
      observe() {}
      disconnect() {}
    }
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      constructor(cb: () => void) {
        roCallbacks.push(cb);
      }
      observe() {}
      disconnect() {}
    }
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('mountGlyphPlayer', () => {
  it('exposes the documented defaults', () => {
    expect(DEFAULT_GLYPH_PLAYER_OPTIONS).toMatchObject({ scene: 'humanoid_3d', renderStyle: 'ascii', cellSize: 8, autoPause: true });
    expect(DEFAULT_GLYPH_PLAYER_OPTIONS.colors).toHaveLength(4);
  });

  it('returns an inert handle when WebGL is unavailable', () => {
    gl = null;
    const h = mountGlyphPlayer(makeCanvas());
    expect(() => {
      h.setOptions({ speed: 2 });
      h.play();
      h.pause();
      h.destroy();
    }).not.toThrow();
  });

  it('compiles the programs, sizes the canvas to the layout and draws frames', () => {
    const canvas = makeCanvas(320, 200);
    const h = mountGlyphPlayer(canvas);
    expect(canvas.width).toBe(320);
    expect(canvas.height).toBe(200);
    expect(gl!.programs.length).toBeGreaterThanOrEqual(4);
    const before = drawCount(gl!);
    frame();
    frame();
    expect(drawCount(gl!)).toBeGreaterThan(before);
    h.destroy();
  });

  it.each(['humanoid_3d', 'ribbons', 'model_3d', 'sdf_torus', 'fluid_swirl', 'curl_aurora', 'topo_waves', 'kinetic_text', 'media_upload'] as const)(
    'renders the %s scene in every style',
    (scene) => {
      const h = mountGlyphPlayer(makeCanvas(), { scene });
      for (const renderStyle of ['ascii', 'halftone', 'pixel', 'atkinson', 'braille_dots'] as const) {
        h.setOptions({ renderStyle });
        frame();
      }
      h.destroy();
    }
  );

  it('pause stops the loop, play resumes it, destroy releases every GL resource', () => {
    const h = mountGlyphPlayer(makeCanvas());
    frame();
    h.pause();
    const paused = drawCount(gl!);
    frame();
    frame();
    expect(drawCount(gl!)).toBe(paused);
    h.play();
    frame();
    expect(drawCount(gl!)).toBeGreaterThan(paused);
    h.destroy();
    const names = gl!.calls.map(([m]) => m);
    expect(names).toContain('deleteProgram');
    expect(names).toContain('deleteTexture');
    const afterDestroy = drawCount(gl!);
    h.play();
    h.setOptions({ speed: 3 });
    frame();
    expect(drawCount(gl!)).toBe(afterDestroy);
    h.destroy(); // idempotent
  });

  it('setOptions applies palette, atlas, text and runtime-binding changes', () => {
    const h = mountGlyphPlayer(makeCanvas());
    const uploads = () => gl!.calls.filter(([m]) => m === 'texImage2D').length;
    const base = uploads();
    h.setOptions({ colors: ['#000', '#123456', '#abcdef', '#ffffff'] });
    expect(uploads()).toBe(base);
    h.setOptions({ ramp: ' .#', fontStack: 'monospace' });
    expect(uploads()).toBe(base + 2);
    h.setOptions({ kineticText: 'HELLO' });
    expect(uploads()).toBe(base + 3);
    h.setOptions({ autoPause: false, scrollReactive: true, hoverBoost: false });
    h.setOptions({ scrollReactive: false });
    h.setOptions({ seamlessLoop: true, loopDuration: 4 });
    for (let i = 0; i < 5; i++) frame(500);
    h.destroy();
  });

  it('pointer interaction orbits, hovers and releases without throwing', () => {
    const canvas = makeCanvas();
    const h = mountGlyphPlayer(canvas, { interactive: true, hoverBoost: true });
    canvas.dispatchEvent(new Event('pointerenter'));
    canvas.dispatchEvent(new MouseEvent('pointerdown', { clientX: 10, clientY: 10, bubbles: true }));
    window.dispatchEvent(new MouseEvent('pointermove', { clientX: 60, clientY: 40 }));
    frame();
    window.dispatchEvent(new Event('pointerup'));
    canvas.dispatchEvent(new Event('pointerleave'));
    frame();
    h.destroy();
  });

  it('scroll-reactive mode follows window scroll', () => {
    const h = mountGlyphPlayer(makeCanvas(), { scrollReactive: true });
    window.dispatchEvent(new Event('scroll'));
    frame();
    h.destroy();
  });

  it('auto-pause stops drawing while the canvas is off screen and resumes when visible', () => {
    const h = mountGlyphPlayer(makeCanvas(), { autoPause: true });
    const io = ioCallbacks[ioCallbacks.length - 1];
    io([{ isIntersecting: false }]);
    const hidden = drawCount(gl!);
    frame();
    expect(drawCount(gl!)).toBe(hidden);
    io([{ isIntersecting: false }]); // no change
    io([{ isIntersecting: true }]);
    frame();
    expect(drawCount(gl!)).toBeGreaterThan(hidden);
    h.destroy();
  });

  describe('tab visibility', () => {
    const setHidden = (hidden: boolean): void => {
      Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
      document.dispatchEvent(new Event('visibilitychange'));
    };
    afterEach(() => {
      Reflect.deleteProperty(document, 'hidden');
    });

    it('stops drawing while the tab is hidden and resumes when it is shown again', () => {
      const h = mountGlyphPlayer(makeCanvas(), { autoPause: true });
      setHidden(true);
      const before = drawCount(gl!);
      frame();
      expect(drawCount(gl!)).toBe(before);
      setHidden(false);
      frame();
      expect(drawCount(gl!)).toBeGreaterThan(before);
      h.destroy();
    });

    it('stays paused when the canvas scrolls back into view while the tab is hidden', () => {
      const h = mountGlyphPlayer(makeCanvas(), { autoPause: true });
      const io = ioCallbacks[ioCallbacks.length - 1];
      io([{ isIntersecting: false }]);
      setHidden(true);
      io([{ isIntersecting: true }]);
      const before = drawCount(gl!);
      frame();
      expect(drawCount(gl!)).toBe(before);
      h.destroy();
    });

    it('ignores tab visibility with autoPause off and unbinds the listener on destroy', () => {
      const add = vi.spyOn(document, 'addEventListener');
      const remove = vi.spyOn(document, 'removeEventListener');
      const off = mountGlyphPlayer(makeCanvas(), { autoPause: false });
      expect(add).not.toHaveBeenCalledWith('visibilitychange', expect.anything());
      setHidden(true);
      const before = drawCount(gl!);
      frame();
      expect(drawCount(gl!)).toBeGreaterThan(before);
      off.destroy();
      setHidden(false);

      const on = mountGlyphPlayer(makeCanvas(), { autoPause: true });
      expect(add).toHaveBeenCalledWith('visibilitychange', expect.anything());
      on.setOptions({ autoPause: false });
      expect(remove).toHaveBeenCalledWith('visibilitychange', expect.anything());
      on.setOptions({ autoPause: true });
      on.destroy();
      expect(remove).toHaveBeenCalledTimes(2);
    });
  });

  it('re-allocates framebuffers when the layout size changes', () => {
    const canvas = makeCanvas(300, 150);
    const h = mountGlyphPlayer(canvas);
    const fbosBefore = gl!.fbos.length;
    (canvas.getBoundingClientRect as ReturnType<typeof vi.fn>).mockReturnValue({ width: 600, height: 300 } as DOMRect);
    roCallbacks[roCallbacks.length - 1]();
    expect(canvas.width).toBe(600);
    expect(gl!.fbos.length).toBeGreaterThan(fbosBefore);
    roCallbacks[roCallbacks.length - 1](); // same size: no-op
    h.destroy();
    roCallbacks[roCallbacks.length - 1](); // after destroy: no-op
  });

  it('works without Resize / IntersectionObserver support', () => {
    vi.stubGlobal('ResizeObserver', undefined);
    vi.stubGlobal('IntersectionObserver', undefined);
    const h = mountGlyphPlayer(makeCanvas());
    frame();
    h.destroy();
  });
});

describe('<glyph-player> custom element', () => {
  it('registers idempotently and mounts a canvas in its shadow root with attribute-driven options', () => {
    registerGlyphPlayerElement('glyph-player-test');
    registerGlyphPlayerElement('glyph-player-test');
    const el = document.createElement('glyph-player-test') as HTMLElement & GlyphPlayerHandle;
    el.setAttribute('scene', 'ribbons');
    el.setAttribute('render-style', 'halftone');
    el.setAttribute('colors', '#111, #222, #333, #444');
    el.setAttribute('cell-size', '12');
    el.setAttribute('speed', 'not-a-number');
    el.setAttribute('seamless-loop', 'false');
    el.setAttribute('auto-pause', '');
    el.setAttribute('hover-boost', '0');
    el.setAttribute('kinetic-text', 'GLYPH');
    document.body.appendChild(el);
    expect(el.shadowRoot!.querySelector('canvas')).not.toBeNull();
    frame();
    el.setAttribute('scene', 'unknown-scene');
    el.setAttribute('colors', 'only,two');
    el.setOptions({ intensity: 2 });
    el.pause();
    el.play();
    frame();
    el.remove();
    el.setOptions({ intensity: 1 }); // after disconnect: no handle, no throw
    el.play();
    el.pause();
  });

  it('reconnecting an element mounts it again', () => {
    registerGlyphPlayerElement('glyph-player-test2');
    const el = document.createElement('glyph-player-test2');
    document.body.appendChild(el);
    el.remove();
    document.body.appendChild(el);
    expect(el.shadowRoot!.querySelector('canvas')).not.toBeNull();
    el.remove();
  });
});
