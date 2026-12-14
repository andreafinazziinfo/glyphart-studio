// @vitest-environment jsdom
// @glyphart/player/react: render, prop -> attribute mapping, ref forwarding and registration (Piano v9 N1).
import { createRef } from 'react';
import { render } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { GlyphPlayer, glyphPlayerAttributes, type GlyphPlayerHTMLElement } from '../react';
import { Fake2D, FakeGL } from '../../../src/__tests__/helpers/fakeWebGL';

let gl: FakeGL;
let rafIds: Map<number, (t: number) => void>;
let nextRafId: number;

beforeEach(() => {
  gl = new FakeGL({ floatFbo: true });
  rafIds = new Map();
  nextRafId = 1;
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, kind: string) {
    if (kind === 'webgl') return gl as never;
    if (kind === '2d') return new Fake2D(this) as never;
    return null;
  } as never);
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
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('glyphPlayerAttributes', () => {
  it('maps every typed prop to the element attribute name, as strings', () => {
    expect(
      glyphPlayerAttributes({
        preset: '#preset=abc',
        scene: 'curl_aurora',
        renderStyle: 'pixel',
        colors: ['#000', '#111', '#222', '#333'],
        cellSize: 6,
        speed: 1.5,
        intensity: 2,
        bloom: 0.3,
        trails: 0.4,
        rgbSplit: 0.2,
        glitch: 0.1,
        seamlessLoop: true,
        loopDuration: 9,
        autoPause: false,
        scrollReactive: false,
        hoverBoost: true,
        kineticText: 'HI',
        ignoreReducedMotion: true,
      })
    ).toEqual({
      preset: '#preset=abc',
      scene: 'curl_aurora',
      'render-style': 'pixel',
      colors: '#000,#111,#222,#333',
      'cell-size': '6',
      speed: '1.5',
      intensity: '2',
      bloom: '0.3',
      trails: '0.4',
      'rgb-split': '0.2',
      glitch: '0.1',
      'seamless-loop': 'true',
      'loop-duration': '9',
      'auto-pause': 'false',
      'scroll-reactive': 'false',
      'hover-boost': 'true',
      'kinetic-text': 'HI',
      'ignore-reduced-motion': '',
    });
  });

  it('skips undefined props, accepts a colours string and serialises object preset and vars', () => {
    expect(glyphPlayerAttributes({})).toEqual({});
    expect(glyphPlayerAttributes({ colors: '#000,#111,#222,#333' }).colors).toBe('#000,#111,#222,#333');
    expect(JSON.parse(glyphPlayerAttributes({ preset: { scene: 'ribbons' } }).preset)).toEqual({ scene: 'ribbons' });
    expect(JSON.parse(glyphPlayerAttributes({ vars: { speed: 1.8, c1: '#ff00aa' } }).vars)).toEqual({
      speed: 1.8,
      c1: '#ff00aa',
    });
    expect(glyphPlayerAttributes({ vars: 'bloom=0.9;text=LIVE' }).vars).toBe('bloom=0.9;text=LIVE');
  });
});

describe('<GlyphPlayer>', () => {
  it('renders a labelled <glyph-player> with attributes, class, style and passthrough props', () => {
    const { container } = render(
      <GlyphPlayer
        scene="topo_waves"
        renderStyle="atkinson"
        seamlessLoop={false}
        vars={{ bloom: 0.9, c1: '#ff00aa' }}
        className="hero"
        style={{ height: 300 }}
        id="hero"
        data-x="1"
        label="Hero artwork"
      />
    );
    const el = container.querySelector('glyph-player') as HTMLElement;
    expect(el).not.toBeNull();
    expect(el.getAttribute('scene')).toBe('topo_waves');
    expect(el.getAttribute('render-style')).toBe('atkinson');
    expect(el.getAttribute('seamless-loop')).toBe('false');
    expect(JSON.parse(el.getAttribute('vars')!)).toEqual({ bloom: 0.9, c1: '#ff00aa' });
    expect(el.getAttribute('class')).toBe('hero');
    expect(el.id).toBe('hero');
    expect(el.getAttribute('data-x')).toBe('1');
    expect(el.getAttribute('role')).toBe('img');
    expect(el.getAttribute('aria-label')).toBe('Hero artwork');
    expect(el.style.height).toBe('300px');
    expect(el.style.display).toBe('block');
    // player props must not leak as unknown attributes
    expect(el.hasAttribute('renderstyle')).toBe(false);
    expect(el.hasAttribute('label')).toBe(false);
  });

  it('has a default accessible name, lets aria-label / aria-labelledby win', () => {
    const { container, rerender } = render(<GlyphPlayer />);
    expect(container.querySelector('glyph-player')!.getAttribute('aria-label')).toBe('Animated ASCII artwork');
    rerender(<GlyphPlayer aria-label="Custom" />);
    expect(container.querySelector('glyph-player')!.getAttribute('aria-label')).toBe('Custom');
    rerender(<GlyphPlayer aria-labelledby="title" />);
    const el = container.querySelector('glyph-player')!;
    expect(el.hasAttribute('aria-label')).toBe(false);
    expect(el.getAttribute('aria-labelledby')).toBe('title');
  });

  it('registers the custom element on mount, mounts a canvas and renders frames', () => {
    const { container } = render(<GlyphPlayer scene="ribbons" />);
    expect(customElements.get('glyph-player')).toBeDefined();
    const el = container.querySelector('glyph-player') as HTMLElement;
    expect(el.shadowRoot!.querySelector('canvas')).not.toBeNull();
    const pending = [...rafIds.values()];
    rafIds.clear();
    pending.forEach((cb) => cb(1016));
    expect(gl.calls.some(([m]) => m === 'drawArrays')).toBe(true);
  });

  it('forwards the ref to the element (typed, with play / pause / setOptions / setVars)', () => {
    const ref = createRef<GlyphPlayerHTMLElement>();
    render(<GlyphPlayer ref={ref} />);
    expect(ref.current).toBeInstanceOf(HTMLElement);
    expect(ref.current!.tagName).toBe('GLYPH-PLAYER');
    gl.calls.length = 0;
    expect(() => {
      ref.current!.pause();
      ref.current!.play();
      ref.current!.setOptions({ speed: 2 });
      ref.current!.setVars({ bloom: 1.1, c1: '#ff0000' });
    }).not.toThrow();
    const pending = [...rafIds.values()];
    rafIds.clear();
    pending.forEach((cb) => cb(1016));
    expect(gl.calls.filter(([m]) => m === 'createProgram').length).toBe(0);
    expect(gl.calls.some(([m, loc, v]) => m === 'uniform1f' && loc === 'u_bloom' && Math.abs((v as number) - 1.1) < 1e-4)).toBe(true);
  });

  it('updates the element when props change and unmounts cleanly', () => {
    const { container, rerender, unmount } = render(<GlyphPlayer scene="ribbons" bloom={0.1} />);
    const el = container.querySelector('glyph-player') as HTMLElement;
    rerender(<GlyphPlayer scene="sdf_torus" bloom={0.9} />);
    expect(el.getAttribute('scene')).toBe('sdf_torus');
    expect(el.getAttribute('bloom')).toBe('0.9');
    unmount();
    expect(container.querySelector('glyph-player')).toBeNull();
  });
});
