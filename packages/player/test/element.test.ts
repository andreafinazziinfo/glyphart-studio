// @vitest-environment jsdom
// <glyph-player> accessibility and the `preset` attribute (Piano v9 N1): role / label, reduced motion, precedence.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerGlyphPlayerElement, type GlyphPlayerHTMLElement } from '../index';
import { Fake2D, FakeGL } from '../../../src/__tests__/helpers/fakeWebGL';

let gl: FakeGL;
let rafIds: Map<number, (t: number) => void>;
let nextRafId: number;
let now: number;
let reduce: boolean;
let mqListeners: Array<() => void>;

/** Runs `n` animation frames (each frame runs the callbacks queued by the previous one). */
function frames(n: number): void {
  for (let i = 0; i < n; i++) {
    const pending = [...rafIds.values()];
    rafIds.clear();
    now += 16;
    pending.forEach((cb) => cb(now));
  }
}
const draws = () => gl.calls.filter(([m]) => m === 'drawArrays').length;

let seq = 0;
function make(attrs: Record<string, string> = {}): GlyphPlayerHTMLElement {
  const tag = `glyph-player-a11y-${++seq}`;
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
  mqListeners = [];
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, kind: string) {
    if (kind === 'webgl') return gl as never;
    if (kind === '2d') return new Fake2D(this) as never;
    return null;
  } as never);
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 300, height: 150 } as DOMRect);
  // requestAnimationFrame with real semantics: ids, and cancelling one id (0 included) only removes that callback.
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
    addEventListener: (_: string, cb: () => void) => mqListeners.push(cb),
    removeEventListener: (_: string, cb: () => void) => {
      mqListeners = mqListeners.filter((l) => l !== cb);
    },
  }));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

describe('<glyph-player> accessibility', () => {
  it('exposes one labelled image and hides the canvas from assistive tech', () => {
    const el = make();
    expect(el.getAttribute('role')).toBe('img');
    expect(el.getAttribute('aria-label')).toBe('Animated ASCII artwork');
    expect(el.shadowRoot!.querySelector('canvas')!.getAttribute('aria-hidden')).toBe('true');
  });

  it('keeps a role / label chosen by the page author', () => {
    const el = make({ role: 'presentation', 'aria-label': 'Team photo as ASCII' });
    expect(el.getAttribute('role')).toBe('presentation');
    expect(el.getAttribute('aria-label')).toBe('Team photo as ASCII');
    const el2 = make({ 'aria-labelledby': 'caption' });
    expect(el2.hasAttribute('aria-label')).toBe(false);
  });
});

describe('<glyph-player> reduced motion', () => {
  it('animates normally when the visitor has no preference', () => {
    make();
    frames(6);
    expect(draws()).toBeGreaterThanOrEqual(5);
    expect(rafIds.size).toBe(1); // loop still running
  });

  it('draws a still frame and stops the loop when prefers-reduced-motion is set', () => {
    reduce = true;
    make();
    frames(8);
    const drawn = draws();
    expect(drawn).toBeGreaterThanOrEqual(1); // a real picture is shown...
    expect(drawn).toBeLessThanOrEqual(3 * 6); // at most ~3 frames (a frame is several draw calls), not 8
    frames(8);
    expect(draws()).toBe(drawn); // ...and nothing animates afterwards
    expect(rafIds.size).toBe(0);
  });

  it('follows a live preference change both ways', () => {
    const el = make();
    frames(3);
    reduce = true;
    mqListeners.forEach((cb) => cb());
    frames(6);
    const frozen = draws();
    frames(4);
    expect(draws()).toBe(frozen);
    reduce = false;
    mqListeners.forEach((cb) => cb());
    frames(4);
    expect(draws()).toBeGreaterThan(frozen);
    el.remove();
    expect(mqListeners.length).toBe(0); // listener released on disconnect
  });

  it('re-renders a still frame when an attribute changes while frozen', () => {
    reduce = true;
    const el = make();
    frames(6);
    const before = draws();
    el.setAttribute('scene', 'sdf_torus');
    frames(6);
    expect(draws()).toBeGreaterThan(before);
    frames(4);
    const after = draws();
    frames(4);
    expect(draws()).toBe(after);
  });

  it('ignore-reduced-motion keeps animating', () => {
    reduce = true;
    const el = make({ 'ignore-reduced-motion': '' });
    frames(8);
    const a = draws();
    frames(4);
    expect(draws()).toBeGreaterThan(a);
    el.removeAttribute('ignore-reduced-motion');
    frames(8);
    const b = draws();
    frames(4);
    expect(draws()).toBe(b);
  });
});

describe('<glyph-player preset>', () => {
  const preset = btoa(JSON.stringify({ scene: 'topo_waves', cellSize: 14, embedAutoPause: false }));

  it('applies the preset and lets explicit attributes win', () => {
    const spy = vi.spyOn(gl, 'uniform2f');
    const el = make({ preset });
    frames(2);
    // cell size 14 * dpr 1 is uploaded by the post pass
    expect(spy.mock.calls.some(([, x]) => x === 14)).toBe(true);
    spy.mockClear();
    el.setAttribute('cell-size', '20');
    frames(2);
    expect(spy.mock.calls.some(([, x]) => x === 20)).toBe(true);
  });

  it('ignores an unusable preset and keeps the defaults', () => {
    expect(() => make({ preset: 'garbage!!' })).not.toThrow();
    frames(2);
    expect(draws()).toBeGreaterThan(0);
  });
});
