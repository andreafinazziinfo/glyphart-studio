// @vitest-environment jsdom
// @glyphart/player/vue: GlyphPlayer component, vars reactivity, expose, vGlyphPlayer, vGlyphVars, GlyphPlayerPlugin (Piano v10 F1).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GlyphPlayer,
  GlyphPlayerPlugin,
  glyphPlayerAttributes,
  vGlyphPlayer,
  vGlyphVars,
  type GlyphPlayerHTMLElement,
  type GlyphPlayerProps,
} from '../vue';
import { __createStubContext, type StubRef, type StubVNode } from './vue-stub';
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

function mountVueGlyphPlayer(initialProps: GlyphPlayerProps = {}, attrs: Record<string, unknown> = {}) {
  const props: Record<string, unknown> = { ...initialProps };
  let exposed: Record<string, unknown> = {};
  const ctx = __createStubContext();
  const render = ctx.runSetup(() =>
    (GlyphPlayer.setup as (p: Record<string, unknown>, c: { attrs: Record<string, unknown>; expose: (e: Record<string, unknown>) => void }) => () => StubVNode)(
      props,
      {
        attrs,
        expose: (e) => {
          exposed = e;
        },
      }
    )
  );
  const vnode = render();
  const el = document.createElement(String(vnode.type)) as GlyphPlayerHTMLElement;
  const vProps = vnode.props ?? {};
  for (const [k, v] of Object.entries(vProps)) {
    if (k === 'ref' || k === 'style' || v === undefined) continue;
    el.setAttribute(k, String(v));
  }
  document.body.appendChild(el);
  const elRef = vProps.ref as StubRef<GlyphPlayerHTMLElement | null>;
  elRef.value = el;
  ctx.triggerMounted();
  // Upgrade if element was created before registration in this test
  if (typeof customElements.upgrade === 'function') customElements.upgrade(el);
  return {
    el,
    vnode,
    props,
    exposed: exposed as {
      setVars: (v: Record<string, unknown>) => void;
      setOptions: (p: Record<string, unknown>) => void;
      play: () => void;
      pause: () => void;
      element: StubRef<GlyphPlayerHTMLElement | null>;
    },
    render,
    flushWatchers: () => ctx.flushWatchers(),
  };
}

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

describe('Vue glyphPlayerAttributes', () => {
  it('maps every typed prop including vars, preset and colors, and skips undefined', () => {
    expect(
      glyphPlayerAttributes({
        preset: { scene: 'ribbons' },
        vars: { speed: 1.8, bloom: 0.9 },
        scene: 'curl_aurora',
        renderStyle: 'halftone',
        colors: ['#000', '#111', '#222', '#333'],
        cellSize: 8,
        speed: 1.2,
        intensity: 1.5,
        bloom: 0.6,
        trails: 0.3,
        rgbSplit: 0.15,
        glitch: 0.05,
        seamlessLoop: true,
        loopDuration: 7,
        autoPause: false,
        scrollReactive: false,
        hoverBoost: true,
        kineticText: 'VUE',
        ignoreReducedMotion: true,
      })
    ).toEqual({
      preset: '{"scene":"ribbons"}',
      vars: '{"speed":1.8,"bloom":0.9}',
      scene: 'curl_aurora',
      'render-style': 'halftone',
      colors: '#000,#111,#222,#333',
      'cell-size': '8',
      speed: '1.2',
      intensity: '1.5',
      bloom: '0.6',
      trails: '0.3',
      'rgb-split': '0.15',
      glitch: '0.05',
      'seamless-loop': 'true',
      'loop-duration': '7',
      'auto-pause': 'false',
      'scroll-reactive': 'false',
      'hover-boost': 'true',
      'kinetic-text': 'VUE',
      'ignore-reduced-motion': '',
    });

    expect(glyphPlayerAttributes({})).toEqual({});
    expect(glyphPlayerAttributes({ preset: '#preset=x', vars: 'speed=2', colors: '#000,#111,#222,#333' })).toEqual({
      preset: '#preset=x',
      vars: 'speed=2',
      colors: '#000,#111,#222,#333',
    });
  });
});

describe('Vue <GlyphPlayer> component', () => {
  it('renders <glyph-player> with default a11y, custom label, aria-labelledby and style merging', () => {
    const m1 = mountVueGlyphPlayer({ scene: 'topo_waves', label: 'Topo art' }, { style: { height: '300px' }, id: 'v1' });
    expect(m1.vnode.type).toBe('glyph-player');
    expect(m1.vnode.props?.role).toBe('img');
    expect(m1.vnode.props?.['aria-label']).toBe('Topo art');
    expect(m1.vnode.props?.id).toBe('v1');
    expect(m1.vnode.props?.style).toEqual({ display: 'block', width: '100%', height: '300px' });
    expect(customElements.get('glyph-player')).toBeDefined();

    const m2 = mountVueGlyphPlayer({}, { 'aria-labelledby': 'heading', style: 'height: 200px' });
    expect(m2.vnode.props?.['aria-label']).toBeUndefined();
    expect(m2.vnode.props?.style).toBe('height: 200px');

    const m3 = mountVueGlyphPlayer();
    expect(m3.vnode.props?.['aria-label']).toBe('Animated ASCII artwork');
    expect(m3.vnode.props?.style).toEqual({ display: 'block', width: '100%', height: '420px' });
  });

  it('watches props.vars and calls setVars with 0 WebGL re-init, and exposes imperative methods', () => {
    const createProgramSpy = vi.spyOn(gl, 'createProgram');
    const createFboSpy = vi.spyOn(gl, 'createFramebuffer');
    const m = mountVueGlyphPlayer({ scene: 'ribbons', vars: { bloom: 0.85, c1: '#ff0000' } });
    frames(2);
    const programsOnMount = createProgramSpy.mock.calls.length;
    const fbosOnMount = createFboSpy.mock.calls.length;
    expect(programsOnMount).toBe(5);
    expect(fbosOnMount).toBeGreaterThan(0);
    expect(uniformCalls('uniform1f', 'u_bloom').some(([, , v]) => Math.abs((v as number) - 0.85) < 1e-4)).toBe(true);

    // Reactive props.vars change triggers watch -> setVars with 0 WebGL re-init
    gl.calls.length = 0;
    m.props.vars = { bloom: 1.15, glitch: 0.4, c2: '#00ff00' };
    m.flushWatchers();
    frames(2);
    expect(createProgramSpy).toHaveBeenCalledTimes(programsOnMount);
    expect(createFboSpy).toHaveBeenCalledTimes(fbosOnMount);
    expect(uniformCalls('uniform1f', 'u_bloom').some(([, , v]) => Math.abs((v as number) - 1.15) < 1e-4)).toBe(true);
    expect(uniformCalls('uniform1f', 'u_glitch').some(([, , v]) => Math.abs((v as number) - 0.4) < 1e-4)).toBe(true);
    expect(uniformCalls('uniform3f', 'u_c2').some(([, , r, g, b]) => r === 0 && g === 1 && b === 0)).toBe(true);

    // Imperative expose API
    expect(m.exposed.element.value).toBe(m.el);
    m.exposed.pause();
    expect(rafIds.size).toBe(0);
    m.exposed.play();
    expect(rafIds.size).toBe(1);
    gl.calls.length = 0;
    m.exposed.setOptions({ cellSize: 20 });
    m.exposed.setVars({ bloom: 0.35 });
    frames(2);
    expect(createProgramSpy).toHaveBeenCalledTimes(programsOnMount);
    expect(createFboSpy).toHaveBeenCalledTimes(fbosOnMount);
    expect(uniformCalls('uniform2f', 'u_cell').some(([, , w]) => w === 20)).toBe(true);
    expect(uniformCalls('uniform1f', 'u_bloom').some(([, , v]) => Math.abs((v as number) - 0.35) < 1e-4)).toBe(true);
  });
});

describe('Vue directives (vGlyphPlayer, vGlyphVars) and GlyphPlayerPlugin', () => {
  it('vGlyphPlayer mounts on <canvas>, updates with 0 re-init, and destroys on unmount', () => {
    const createProgramSpy = vi.spyOn(gl, 'createProgram');
    const createFboSpy = vi.spyOn(gl, 'createFramebuffer');
    const canvas = document.createElement('canvas');
    document.body.appendChild(canvas);

    vGlyphPlayer.mounted?.(canvas, {
      value: { preset: { scene: 'ribbons' }, colors: '#000,#111,#222,#333', vars: 'bloom=0.75', paused: false },
      oldValue: null,
    });
    frames(2);
    const programsOnMount = createProgramSpy.mock.calls.length;
    const fbosOnMount = createFboSpy.mock.calls.length;
    expect(programsOnMount).toBe(5);
    expect(fbosOnMount).toBeGreaterThan(0);
    expect(uniformCalls('uniform1f', 'u_bloom').some(([, , v]) => Math.abs((v as number) - 0.75) < 1e-4)).toBe(true);

    gl.calls.length = 0;
    vGlyphPlayer.updated?.(canvas, {
      value: { cellSize: 16, colors: ['#000', '#111', '#222', '#fff'], vars: { glitch: 0.5 }, paused: true },
      oldValue: null,
    });
    expect(rafIds.size).toBe(0);
    vGlyphPlayer.updated?.(canvas, { value: { paused: false }, oldValue: null });
    frames(2);
    expect(createProgramSpy).toHaveBeenCalledTimes(programsOnMount);
    expect(createFboSpy).toHaveBeenCalledTimes(fbosOnMount);
    expect(uniformCalls('uniform2f', 'u_cell').some(([, , w]) => w === 16)).toBe(true);
    expect(uniformCalls('uniform1f', 'u_glitch').some(([, , v]) => Math.abs((v as number) - 0.5) < 1e-4)).toBe(true);

    vGlyphPlayer.unmounted?.(canvas, { value: undefined, oldValue: null });
    expect(countGl('deleteProgram')).toBe(5);
    // Starting paused on canvas
    const canvas2 = document.createElement('canvas');
    vGlyphPlayer.mounted?.(canvas2, { value: { paused: true }, oldValue: null });
    expect(rafIds.size).toBe(0);
    vGlyphPlayer.unmounted?.(canvas2, { value: undefined, oldValue: null });
  });

  it('vGlyphPlayer and vGlyphVars push live updates onto <glyph-player> with 0 re-init', () => {
    const createProgramSpy = vi.spyOn(gl, 'createProgram');
    const createFboSpy = vi.spyOn(gl, 'createFramebuffer');
    const el = document.createElement('glyph-player') as GlyphPlayerHTMLElement;
    document.body.appendChild(el);

    vGlyphPlayer.mounted?.(el, { value: { scene: 'sdf_torus', vars: { bloom: 0.6 }, paused: true }, oldValue: null });
    const programsOnMount = createProgramSpy.mock.calls.length;
    const fbosOnMount = createFboSpy.mock.calls.length;
    expect(rafIds.size).toBe(0);
    vGlyphPlayer.updated?.(el, { value: { cellSize: 14, vars: 'glitch=0.3', paused: false }, oldValue: null });
    frames(2);
    expect(uniformCalls('uniform2f', 'u_cell').some(([, , w]) => w === 14)).toBe(true);
    expect(uniformCalls('uniform1f', 'u_glitch').some(([, , v]) => Math.abs((v as number) - 0.3) < 1e-4)).toBe(true);

    gl.calls.length = 0;
    vGlyphVars.mounted?.(el, { value: 'bloom=1.1', oldValue: null });
    vGlyphVars.updated?.(el, { value: { c0: '#ff0000' }, oldValue: null });
    frames(2);
    expect(createProgramSpy).toHaveBeenCalledTimes(programsOnMount);
    expect(createFboSpy).toHaveBeenCalledTimes(fbosOnMount);
    expect(uniformCalls('uniform1f', 'u_bloom').some(([, , v]) => Math.abs((v as number) - 1.1) < 1e-4)).toBe(true);
    expect(uniformCalls('uniform3f', 'u_c0').some(([, , r, g, b]) => r === 1 && g === 0 && b === 0)).toBe(true);

    vGlyphPlayer.updated?.(el, { value: { paused: true }, oldValue: null });
    expect(rafIds.size).toBe(0);
    vGlyphPlayer.unmounted?.(el, { value: undefined, oldValue: null });
  });

  it('GlyphPlayerPlugin installs component and both directives', () => {
    const components: Record<string, unknown> = {};
    const directives: Record<string, unknown> = {};
    const app = {
      component(name: string, comp: unknown) {
        components[name] = comp;
        return app;
      },
      directive(name: string, dir: unknown) {
        directives[name] = dir;
        return app;
      },
    };
    GlyphPlayerPlugin.install(app);
    expect(components.GlyphPlayer).toBe(GlyphPlayer);
    expect(directives['glyph-player']).toBe(vGlyphPlayer);
    expect(directives['glyph-vars']).toBe(vGlyphVars);
  });
});
