// @vitest-environment jsdom
/**
 * Characterization ("golden master") tests for AsciiWebGLEngine (TD-023, safety net for the TD-003 refactor
 * of renderStep / captureAsciiFrame). They record CURRENT behaviour against a recording fake WebGL context:
 * the pass/uniform sequence per scene and render style, and the text/SVG produced by captureAsciiFrame.
 * A snapshot diff here means observable engine behaviour changed: review it, do not blindly update it.
 */
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG } from '../data/presets';
import type { RenderStyleId, SceneId, StudioConfig } from '../types/studio';
import { AsciiWebGLEngine } from '../engine/AsciiWebGLEngine';
import { threeModelModule } from '../engine/threeModelLoader';
import {
  GL,
  formatPasses,
  hash,
  installFakeCanvasEnv,
  summarizePasses,
  type FakeEnv,
  type FakeGlOptions,
} from './helpers/fakeWebGL';

const threeMock = vi.hoisted(() => ({ instances: [] as { render: ReturnType<typeof vi.fn> }[] }));
vi.mock('../engine/ThreeModelRenderer', () => ({
  ThreeModelRenderer: class {
    canvas = { width: 768, height: 768 };
    modelName = 'mock';
    render = vi.fn();
    dispose = vi.fn();
    syncSceneObjects = vi.fn();
    setBuiltInSculpture = vi.fn();
    constructor() {
      threeMock.instances.push(this);
    }
  },
}));

let env: FakeEnv;
let engine: AsciiWebGLEngine | null = null;

function cfg(over: Partial<StudioConfig> = {}): StudioConfig {
  return { ...structuredClone(DEFAULT_CONFIG), playing: true, interactive: false, ...over };
}

function make(over: Partial<StudioConfig> = {}, glOpts: FakeGlOptions & { webgl1?: boolean } = {}) {
  env = installFakeCanvasEnv(glOpts);
  engine = new AsciiWebGLEngine(env.canvas, cfg(over));
  return { engine, gl: env.gl };
}

/** Renders one deterministic frame and returns only the calls it made. */
function frame(e: AsciiWebGLEngine, dt = 1 / 60) {
  const before = env.gl.calls.length;
  e.renderDeterministicFrame(dt);
  return env.gl.calls.slice(before);
}

const priv = (e: AsciiWebGLEngine) => e as unknown as Record<string, unknown>;

// ThreeModelRenderer is loaded on demand (ADR-007). Resolve the (mocked) chunk up front so these
// characterization tests keep locking the synchronous render path once 3D is available;
// the loading window itself is covered by engine_assets_ready.test.ts.
beforeAll(async () => {
  await threeModelModule.load();
});

beforeEach(() => {
  threeMock.instances.length = 0;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});
afterEach(() => {
  engine?.dispose();
  engine = null;
  env?.restore();
  vi.restoreAllMocks();
});

describe('initialisation', () => {
  it('creates the six pipeline programs in order and a full-screen quad', () => {
    const { gl } = make();
    expect(gl.programs.map((p) => gl.programLabel(p))).toEqual([
      'scene',
      'fluid',
      'composite',
      'trails',
      'bloom',
      'ascii',
    ]);
    expect(gl.calls.find((c) => c[0] === 'bufferData')).toEqual([
      'bufferData',
      GL.ARRAY_BUFFER,
      'Float32Array(8)',
      GL.STATIC_DRAW,
    ]);
  });

  it('allocates the FBO set sized from the canvas (800x450 -> 600x337 scene targets)', () => {
    const { gl } = make();
    // scene + overlay + 2 composite + 2 trails + 2 bloom + 2 fluid
    expect(gl.fbos).toHaveLength(10);
    const sizes = gl.textures.filter((t) => t.width > 0).map((t) => `${t.width}x${t.height}`);
    expect(sizes.filter((s) => s === '600x337')).toHaveLength(6);
    expect(sizes.filter((s) => s === '320x320')).toHaveLength(2);
    expect(sizes.filter((s) => s === '512x512')).toHaveLength(2);
  });

  it('uploads POT glyph atlases (512x1024 fill with 64 glyphs, 256x128 edge atlas)', () => {
    make();
    const dims = env.ctx2d.map((c) => `${c.canvas.width}x${c.canvas.height}`);
    expect(dims).toContain('512x1024');
    expect(dims).toContain('256x128');
    const fill = env.ctx2d.find((c) => c.canvas.width === 512)!;
    expect(fill.texts).toHaveLength(64);
    const edge = env.ctx2d.find((c) => c.canvas.width === 256)!;
    expect(edge.texts.map((t) => t.ch)).toEqual(['|', '-', '/', '\\']);
    for (const w of [512, 1024, 256, 128]) expect(Math.log2(w) % 1).toBe(0);
  });

  it('uses RGBA16F float FBOs when EXT_color_buffer_float is present, RGBA8 otherwise', () => {
    const f = make({}, { floatFbo: true });
    expect(f.gl.calls.some((c) => c[0] === 'texImage2D' && c[3] === GL.RGBA16F)).toBe(true);
    f.engine.dispose();
    env.restore();
    const n = make({}, { floatFbo: false });
    expect(n.gl.calls.some((c) => c[0] === 'texImage2D' && c[3] === GL.RGBA16F)).toBe(false);
  });

  it('falls back to WebGL1 when webgl2 is unavailable and never asks for float extensions', () => {
    const { gl, engine: e } = make({}, { webgl1: true, floatFbo: true });
    expect(gl.count('getExtension')).toBe(0);
    expect(frame(e).filter((c) => c[0] === 'drawArrays')).toHaveLength(5); // no fluid pass for the default scene
  });

  it('does nothing (and does not throw) without any GL context', () => {
    env = installFakeCanvasEnv({ noGl: true });
    engine = new AsciiWebGLEngine(env.canvas, cfg());
    expect(() => engine!.renderDeterministicFrame(0.016)).not.toThrow();
    expect(engine.captureAsciiFrame('txt')).toBe('');
    expect(engine.compileCustomShader('void mainImage(out vec4 c,in vec2 f){c=vec4(1.);}').ok).toBe(false);
  });
});

describe('renderStep pass structure (golden master)', () => {
  const SCENES: SceneId[] = [
    'humanoid_3d',
    'ribbons',
    'model_3d',
    'sdf_torus',
    'fluid_swirl',
    'curl_aurora',
    'topo_waves',
    'kinetic_text',
    'media_upload',
  ];
  const STYLES: RenderStyleId[] = ['ascii', 'halftone', 'pixel', 'atkinson', 'braille_dots'];

  it.each(SCENES)('scene %s', (scene) => {
    const { engine: e, gl } = make({ scene }, { floatFbo: true });
    const calls = frame(e);
    const passes = summarizePasses(gl, calls);
    expect(passes.map((p) => p.program)).toEqual(
      scene === 'fluid_swirl'
        ? ['fluid', 'scene', 'trails', 'bloom', 'bloom', 'ascii']
        : ['scene', 'trails', 'bloom', 'bloom', 'ascii']
    );
    expect(formatPasses(passes)).toMatchSnapshot();
    if (scene === 'model_3d') {
      expect(threeMock.instances).toHaveLength(1);
      expect(threeMock.instances[0].render).toHaveBeenCalledTimes(1);
    } else {
      expect(threeMock.instances).toHaveLength(0);
    }
  });

  it.each(STYLES)('render style %s drives uRenderStyle in the master pass only', (style) => {
    const { engine: e, gl } = make({ renderStyle: style });
    const passes = summarizePasses(gl, frame(e));
    const ascii = passes[passes.length - 1];
    expect(ascii.program).toBe('ascii');
    expect(ascii.target).toBe('screen');
    expect(ascii.uniforms.uRenderStyle).toBe(String(STYLES.indexOf(style)));
    expect(formatPasses([ascii])).toMatchSnapshot();
  });

  it('renders the final pass to the default framebuffer at canvas size', () => {
    const { engine: e, gl } = make();
    const calls = frame(e);
    const last = calls.filter((c) => c[0] === 'bindFramebuffer').pop();
    expect(last).toEqual(['bindFramebuffer', GL.FRAMEBUFFER, null]);
    expect(calls.filter((c) => c[0] === 'viewport').pop()).toEqual(['viewport', 0, 0, 800, 450]);
    expect(gl.count('drawArrays')).toBeGreaterThan(0);
  });

  it('ping-pongs trail buffers: consecutive frames alternate the trails target', () => {
    const { engine: e, gl } = make();
    const t1 = summarizePasses(gl, frame(e)).find((p) => p.program === 'trails')!;
    const t2 = summarizePasses(gl, frame(e)).find((p) => p.program === 'trails')!;
    const t3 = summarizePasses(gl, frame(e)).find((p) => p.program === 'trails')!;
    expect(t1.target).not.toBe(t2.target);
    expect(t1.target).toBe(t3.target);
  });

  it('config -> master pass uniform mapping (non-default values)', () => {
    const { engine: e, gl } = make({
      cellSize: 12,
      contrast: 1.5,
      brightness: 0.1,
      glow: 0.7,
      bloom: 0.4,
      rgbSplit: 0.2,
      glitch: 0.3,
      scanlines: 0.5,
      vignette: 0.6,
      edgeDetection: false,
      edgeThreshold: 0.4,
      dithering: true,
      invert: true,
      ansiBg: true,
      colorMode: 'source',
      splitView: true,
      splitPos: 0.3,
      colors: ['#ff0000', '#00ff00', '#0000ff', '#808080'],
    });
    const ascii = summarizePasses(gl, frame(e)).pop()!;
    expect(ascii.uniforms).toMatchObject({
      u_cell: '12,17.76',
      u_edgeOn: '0',
      u_edgeThreshold: '0.4',
      u_dither: '1',
      u_invert: '1',
      u_ansiBg: '1',
      u_colorMode: '1',
      u_contrast: '1.5',
      u_brightness: '0.1',
      u_glow: '0.7',
      u_bloom: '0.4',
      u_rgbSplit: '0.2',
      u_glitch: '0.3',
      u_scanlines: '0.5',
      u_vignette: '0.6',
      u_splitOn: '1',
      u_splitPos: '0.3',
      u_c0: '1,0,0',
      u_c1: '0,1,0',
      u_c2: '0,0,1',
    });
  });

  it('scene pass receives mirror/kaleidoscope/twist/warp/scale/intensity and 0 particles on overlay passes', () => {
    const { engine: e, gl } = make({
      scene: 'sdf_torus',
      mirrorX: true,
      mirrorY: false,
      kaleidoscope: 4,
      twist: 0.5,
      waveWarp: 0.25,
      scale: 1.7,
      intensity: 0.8,
      particles: 0.6,
    });
    const scene = summarizePasses(gl, frame(e)).find((p) => p.program === 'scene')!;
    expect(scene.uniforms).toMatchObject({
      u_scene: '3',
      u_mirrorX: '1',
      u_mirrorY: '0',
      u_kaleidoscope: '4',
      u_twist: '0.5',
      u_waveWarp: '0.25',
      u_scale: '1.7',
      u_intensity: '0.8',
      u_particles: '0.6',
    });
  });

  it('multi-layer compositor: scene + (overlay, composite) per active layer, solo wins, max 5 layers', () => {
    const layer = (scene: SceneId, blendMode: StudioConfig['overlay']['blendMode'], extra = {}) => ({
      id: scene + blendMode,
      enabled: true,
      scene,
      opacity: 0.5,
      blendMode,
      scale: 1.2,
      speed: 2,
      ...extra,
    });
    const layers = [
      layer('ribbons', 'add'),
      layer('topo_waves', 'difference'),
      layer('curl_aurora', 'mask'),
      layer('sdf_torus', 'normal'),
      layer('kinetic_text', 'screen'),
      layer('humanoid_3d', 'add'),
      { ...layer('ribbons', 'add'), enabled: false },
    ] as unknown as StudioConfig['layers'];
    const { engine: e, gl } = make({ layers });
    const passes = summarizePasses(gl, frame(e));
    expect(passes.filter((p) => p.program === 'composite')).toHaveLength(5);
    expect(passes.filter((p) => p.program === 'scene')).toHaveLength(6);
    expect(passes.filter((p) => p.program === 'composite').map((p) => p.uniforms.uBlendMode)).toEqual([
      '1',
      '3',
      '4',
      '0',
      '2',
    ]);
    // overlay passes run at layer speed/scale; base keeps its own
    expect(passes.filter((p) => p.program === 'scene').map((p) => p.uniforms.u_scale)).toEqual([
      '1',
      '1.2',
      '1.2',
      '1.2',
      '1.2',
      '1.2',
    ]);
    expect(formatPasses(passes)).toMatchSnapshot();

    // solo restricts to the solo layer
    const solo = layers!.map((l, i) => (i === 2 ? { ...l, solo: true } : l));
    e.updateConfig(cfg({ layers: solo }));
    expect(summarizePasses(gl, frame(e)).filter((p) => p.program === 'composite')).toHaveLength(1);
  });

  it('legacy single overlay is used when layers is empty', () => {
    const { engine: e, gl } = make({
      overlay: { enabled: true, scene: 'ribbons', opacity: 0.4, blendMode: 'screen', scale: 1, speed: 1 },
    });
    const passes = summarizePasses(gl, frame(e));
    expect(passes.filter((p) => p.program === 'composite')).toHaveLength(1);
    expect(passes.find((p) => p.program === 'composite')!.uniforms).toMatchObject({
      uOpacity: '0.4',
      uBlendMode: '2',
    });
  });

  it('audio routing: offline bands boost routed targets, clamped to their maxima', () => {
    const { engine: e, gl } = make({
      audioRouting: { bass: 'intensity', mid: 'bloom', treble: 'kaleidoscope' },
      audioGain: 2,
      intensity: 2.5,
      bloom: 1.2,
    });
    e.setOfflineAudioOverride({ bass: 0.5, mid: 0.9, treble: 0.8, level: 0.4, beat: 1 });
    const passes = summarizePasses(gl, frame(e));
    const scene = passes.find((p) => p.program === 'scene')!;
    const ascii = passes.pop()!;
    expect(scene.uniforms.u_intensity).toBe('2.6'); // min(2.6, 2.5 + 1*0.65)
    expect(scene.uniforms.u_audio).toBe('1,1.5,1.5'); // bands * gain, clamped at 1.5
    expect(scene.uniforms.u_kaleidoscope).toBe('6'); // treble routed > 0.35
    expect(ascii.uniforms.u_bloom).toBe('1.3'); // min(1.3, ...)
    e.setOfflineAudioOverride(null);
    expect(summarizePasses(gl, frame(e)).find((p) => p.program === 'scene')!.uniforms.u_audio).toBe('0,0,0');
  });

  it('seamlessLoop remaps time through a raised cosine over loopDuration', () => {
    const { engine: e, gl } = make({ seamlessLoop: true, loopDuration: 4, speed: 1 });
    e.setSimTime(0);
    const t = (dt: number) => {
      e.setSimTime(e.getSimTime());
      return Number(summarizePasses(gl, frame(e, dt)).find((p) => p.program === 'scene')!.uniforms.u_time);
    };
    expect(t(0)).toBeCloseTo(0, 5);
    e.setSimTime(1);
    expect(t(0)).toBeCloseTo(2, 4); // period/2*(1-cos(2*pi*1/4)) = 2
    e.setSimTime(2);
    expect(t(0)).toBeCloseTo(4, 4);
    e.setSimTime(4);
    expect(t(0)).toBeCloseTo(0, 4);
  });

  it('simTime advances by dt*speed only for deterministic frames or while playing', () => {
    const { engine: e } = make({ speed: 2, playing: false });
    e.renderDeterministicFrame(0.5);
    expect(e.getSimTime()).toBeCloseTo(1, 6);
    e.setSimTime(Number.NaN);
    expect(e.getSimTime()).toBe(0);
  });

  it('context loss: renderStep draws nothing, captures return empty, restore rebuilds the pipeline', () => {
    const { engine: e, gl } = make();
    frame(e);
    env.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    expect(frame(e).filter((c) => c[0] === 'drawArrays')).toHaveLength(0);
    expect(e.captureAsciiFrame('txt')).toBe('');
    const programsBefore = gl.programs.length;
    env.canvas.dispatchEvent(new Event('webglcontextrestored'));
    // 6 pipeline programs + the custom program, which restore recompiles even while the custom shader is disabled
    expect(gl.programs.length).toBe(programsBefore + 7);
    expect(frame(e).filter((c) => c[0] === 'drawArrays')).toHaveLength(5);
  });

  it('paused engines skip redundant frames when tracking fps, but deterministic frames always draw', () => {
    const { engine: e, gl } = make({ playing: false });
    const step = (e as unknown as { renderStep: (dt: number, now: number, track: boolean) => void }).renderStep.bind(e);
    step(0.016, 1000, true); // dirty after construction -> draws once
    const drawn = gl.count('drawArrays');
    expect(drawn).toBeGreaterThan(0);
    step(0.016, 1016, true); // settled and clean -> skipped
    expect(gl.count('drawArrays')).toBe(drawn);
    frame(e);
    expect(gl.count('drawArrays')).toBeGreaterThan(drawn);
  });

  it('paused-offscreen reports zero-fps telemetry and draws nothing', () => {
    const tele = vi.fn();
    env = installFakeCanvasEnv();
    engine = new AsciiWebGLEngine(env.canvas, cfg(), undefined, undefined, tele);
    engine.setPausedOffscreen(true);
    expect(tele).toHaveBeenCalledWith(expect.objectContaining({ fps: 0, passes: 0, pausedOffscreen: true }));
    const before = env.gl.count('drawArrays');
    (priv(engine).renderStep as (dt: number, now: number, t: boolean) => void).call(engine, 0.016, 10_000, true);
    expect(env.gl.count('drawArrays')).toBe(before);
  });
});

describe('custom GLSL shader path', () => {
  const OK = 'void mainImage(out vec4 fragColor, in vec2 fragCoord){ fragColor = vec4(1.0); }';

  it('replaces the scene pass with the custom program and sets Shadertoy uniforms', () => {
    const { engine: e, gl } = make({ customShader: { enabled: true, code: OK } });
    const passes = summarizePasses(gl, frame(e));
    expect(passes.map((p) => p.program)).toEqual(['custom', 'trails', 'bloom', 'bloom', 'ascii']);
    expect(Object.keys(passes[0].uniforms).sort()).toEqual(['iFrame', 'iMouse', 'iResolution', 'iTime', 'u_audio']);
  });

  it('promotes @slider defines to uniforms, fast-paths slider-only edits and keeps the last good program on error', () => {
    const src = (v: number) => `#define SPEED ${v} // @slider 0 5\n${OK}`;
    const { engine: e, gl } = make();
    expect(e.compileCustomShader(src(1)).ok).toBe(true);
    const progs = gl.programs.length;
    const fsSource = gl.shaders[gl.shaders.length - 1].source;
    expect(fsSource).toContain('uniform float SPEED;');
    expect(e.compileCustomShader(src(3)).ok).toBe(true);
    expect(gl.programs.length).toBe(progs); // no recompile for slider-only change
    e.setCustomShaderUniforms({ SPEED: 4, bad: Number.NaN });
    e.updateConfig(cfg({ customShader: { enabled: true, code: src(3) } }));
    const custom = summarizePasses(gl, frame(e))[0];
    expect(custom.program).toBe('custom');
    expect(custom.uniforms.SPEED).toBe('4');
    expect(custom.uniforms.bad).toBeUndefined();
  });

  it('reports compile errors with the line mapped back to user code and keeps the previous program', () => {
    env = installFakeCanvasEnv({
      failCompileWhen: (s) => (s.includes('BROKEN') ? 'ERROR: 0:12: syntax error' : null),
    });
    engine = new AsciiWebGLEngine(env.canvas, cfg());
    const good = engine.compileCustomShader(OK);
    expect(good).toEqual({ ok: true, error: null, line: null });
    const bad = engine.compileCustomShader('BROKEN');
    expect(bad.ok).toBe(false);
    expect(bad.error).toContain('syntax error');
    expect(bad.line).toBeGreaterThanOrEqual(1);
    expect(priv(engine).customShaderProg).not.toBeNull();
  });
});

describe('atlas / kinetic text sync', () => {
  it('rebuilds the fill atlas only when ramp or font changes, edge atlas only when font changes', () => {
    const { engine: e } = make();
    const count = () => env.ctx2d.filter((c) => c.canvas.width === 512).length;
    const edge = () => env.ctx2d.filter((c) => c.canvas.width === 256).length;
    const c0 = count();
    const e0 = edge();
    e.updateConfig(cfg({ intensity: 1.2 }));
    expect(count()).toBe(c0);
    e.updateConfig(cfg({ rampId: 'detailed' }));
    expect(count()).toBe(c0 + 1);
    expect(edge()).toBe(e0);
    e.updateConfig(cfg({ rampId: 'detailed', fontId: 'serif' as never }));
    expect(count()).toBe(c0 + 2);
    expect(edge()).toBe(e0 + 1);
  });

  it('normalises custom ramps to exactly 64 glyphs in the atlas', () => {
    make({ rampId: 'custom', customRamp: '.#' });
    const fill = env.ctx2d.find((c) => c.canvas.width === 512)!;
    expect(fill.texts.map((t) => t.ch).join('')).toBe('.'.repeat(63) + '#');
  });

  it('kinetic text uploads a 1024x512 canvas when the text changes', () => {
    const { engine: e } = make({ scene: 'kinetic_text', kineticText: 'HELLO' });
    const n = () => env.ctx2d.filter((c) => c.canvas.width === 1024 && c.canvas.height === 512).length;
    const before = n();
    e.updateConfig(cfg({ scene: 'kinetic_text', kineticText: 'WORLD' }));
    expect(n()).toBe(before + 1);
    e.updateConfig(cfg({ scene: 'kinetic_text', kineticText: 'WORLD' }));
    expect(n()).toBe(before + 1);
  });
});

describe('captureAsciiFrame txt (golden master)', () => {
  const base: Partial<StudioConfig> = { cellSize: 10 };
  const variants: [string, Partial<StudioConfig>][] = [
    ['default palette', {}],
    ['invert', { invert: true }],
    ['dithering', { dithering: true }],
    ['contrast/brightness', { contrast: 1.8, brightness: -0.1 }],
    ['detailed ramp', { rampId: 'detailed' }],
    ['blocks ramp (custom)', { rampId: 'custom', customRamp: ' ░▒▓█' }],
  ];

  it.each(variants)('txt: %s', (_n, over) => {
    const { engine: e } = make({ ...base, ...over }, { floatFbo: true });
    e.renderDeterministicFrame(0);
    const txt = e.captureAsciiFrame('txt');
    const lines = txt.split('\n');
    expect(lines).toHaveLength(Math.max(20, Math.min(80, Math.floor(450 / (10 * 1.48)))));
    expect(new Set(lines.map((l) => Array.from(l).length))).toEqual(new Set([80]));
    expect(txt).toMatchSnapshot();
  });

  it('float and byte framebuffers give the same text for the same pixels', () => {
    const a = make({ cellSize: 10 }, { floatFbo: true });
    a.engine.renderDeterministicFrame(0);
    const fl = a.engine.captureAsciiFrame('txt');
    expect(a.gl.calls.some((c) => c[0] === 'readPixels' && c[5] === 'FLOAT')).toBe(true);
    a.engine.dispose();
    env.restore();
    const b = make({ cellSize: 10 }, { floatFbo: false });
    b.engine.renderDeterministicFrame(0);
    expect(b.engine.captureAsciiFrame('txt')).toBe(fl);
    expect(b.gl.calls.some((c) => c[0] === 'readPixels' && c[5] === 'UNSIGNED_BYTE')).toBe(true);
  });

  it('black regions stay blank unless invert is on; framebuffer is unbound afterwards', () => {
    const { engine: e, gl } = make({ cellSize: 10 });
    e.renderDeterministicFrame(0);
    const txt = e.captureAsciiFrame('txt');
    // leftmost 8% of the test image is black
    expect(txt.split('\n').every((l) => l.startsWith(' '))).toBe(true);
    expect(gl.calls[gl.calls.length - 1]).toEqual(['bindFramebuffer', GL.FRAMEBUFFER, null]);
  });

  it('clamps grid size: cellSize is floored at 6px; huge cells floor at 40x20', () => {
    const small = make({ cellSize: 1 });
    small.engine.renderDeterministicFrame(0);
    const s = small.engine.captureAsciiFrame('txt').split('\n');
    expect([Array.from(s[0]).length, s.length]).toEqual([133, 50]); // floor(800/6), floor(450/(6*1.48)): cellSize is floored at 6px
    small.engine.dispose();
    env.restore();
    const big = make({ cellSize: 60 });
    big.engine.renderDeterministicFrame(0);
    const b = big.engine.captureAsciiFrame('txt').split('\n');
    expect([Array.from(b[0]).length, b.length]).toEqual([40, 20]);
  });
});

describe('captureAsciiFrame svg (golden master)', () => {
  const structure = (svg: string) => ({
    length: svg.length,
    sha: hash(svg).slice(0, 16),
    head: svg.slice(0, 160),
    rect: (svg.match(/<rect /g) ?? []).length,
    circle: (svg.match(/<circle /g) ?? []).length,
    tspan: (svg.match(/<tspan/g) ?? []).length,
    text: (svg.match(/<text /g) ?? []).length,
    glow: svg.includes('gf-glow'),
  });

  const styles: RenderStyleId[] = ['ascii', 'halftone', 'pixel', 'atkinson', 'braille_dots'];
  const mods: [string, Partial<StudioConfig>][] = [
    ['palette', {}],
    ['source colours + ansiBg + invert', { colorMode: 'source', ansiBg: true, invert: true }],
    ['no glow, dithering', { bloom: 0, dithering: true, edgeDetection: false }],
  ];

  for (const style of styles) {
    it.each(mods)(`svg ${style}: %s`, (_n, over) => {
      const { engine: e } = make({ renderStyle: style, cellSize: 10, ...over }, { floatFbo: true });
      e.renderDeterministicFrame(0);
      const svg = e.captureAsciiFrame('svg');
      expect(svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg"')).toBe(true);
      expect(svg.endsWith('</svg>')).toBe(true);
      expect(structure(svg)).toMatchSnapshot();
    });
  }

  it('escapes XML in glyphs and sanitises the custom font name', () => {
    const { engine: e } = make({
      renderStyle: 'ascii',
      rampId: 'custom',
      customRamp: '&<>"',
      customFontName: `Ev"il'<x>`,
      edgeDetection: false,
    });
    e.renderDeterministicFrame(0);
    const svg = e.captureAsciiFrame('svg');
    expect(svg).toMatch(/&amp;|&lt;|&gt;|&quot;/);
    expect(svg).not.toMatch(/<tspan[^>]*>[^<]*[<>"][^<]*<\/tspan>/);
    expect(svg).toContain(`'Evilx'`);
  });

  it('ascii style replaces edge cells with | - / \\ when edge detection is on', () => {
    const { engine: e } = make({ renderStyle: 'ascii', cellSize: 10, edgeDetection: true, edgeThreshold: 0.15 });
    e.renderDeterministicFrame(0);
    const svg = e.captureAsciiFrame('svg');
    expect(svg).toMatch(/>[^<]*\|[^<]*<\/tspan>/);
  });
});

describe('captureAsciiGrid (ANSI export source, golden master)', () => {
  it('returns a grid derived from the 2D downsample with palette boost and ansiBg scaling', () => {
    const { engine: e } = make({ cellSize: 10, ansiBg: true });
    const g = e.captureAsciiGrid(40, 20);
    expect([g.cols, g.rows, g.chars.length, g.colors.length, g.bgColors.length]).toEqual([40, 20, 800, 800, 800]);
    expect(g.chars[0]).toBe(' ');
    expect(g.colors[0]).toEqual([0, 0, 0]);
    const lit = g.chars.findIndex((c) => c !== ' ');
    expect(lit).toBeGreaterThan(-1);
    expect(g.bgColors[lit].some((v) => v > 0)).toBe(true);
    expect({
      chars: g.chars.join(''),
      sample: [g.colors[lit], g.bgColors[lit], g.colors[g.colors.length - 41]],
    }).toMatchSnapshot();
  });

  it('clamps requested sizes to 8..240 x 4..120 and defaults from the viewport', () => {
    const { engine: e } = make({ cellSize: 10 });
    const g1 = e.captureAsciiGrid(1, 1);
    expect([g1.cols, g1.rows]).toEqual([8, 4]);
    const g2 = e.captureAsciiGrid(999, 999);
    expect([g2.cols, g2.rows]).toEqual([240, 120]);
    const g3 = e.captureAsciiGrid();
    expect([g3.cols, g3.rows]).toEqual([80, 30]);
  });

  it('bgColors stay black without ansiBg', () => {
    const { engine: e } = make({ cellSize: 10, ansiBg: false });
    const g = e.captureAsciiGrid(20, 10);
    expect(g.bgColors.every((c) => c[0] === 0 && c[1] === 0 && c[2] === 0)).toBe(true);
  });
});

describe('capturePNG and export frame path', () => {
  it('capturePNG renders one frame then reads the canvas as PNG', () => {
    const { engine: e, gl } = make({ playing: false });
    const toDataURL = vi.fn(() => 'data:image/png;base64,AAAA');
    env.canvas.toDataURL = toDataURL as never;
    gl.clearCalls();
    expect(e.capturePNG()).toBe('data:image/png;base64,AAAA');
    expect(toDataURL).toHaveBeenCalledWith('image/png');
  });

  it('export loop: N deterministic frames advance simTime by N*dt*speed and always draw', () => {
    const { engine: e, gl } = make({ speed: 1.5, playing: false });
    gl.clearCalls();
    for (let i = 0; i < 10; i++) e.renderDeterministicFrame(1 / 30);
    expect(e.getSimTime()).toBeCloseTo((10 / 30) * 1.5, 6);
    expect(gl.count('drawArrays')).toBe(50);
  });

  it('identical config and clock give byte-identical frame logs (determinism)', () => {
    const run = () => {
      const { engine: e, gl } = make({ scene: 'curl_aurora', renderStyle: 'halftone' });
      for (let i = 0; i < 3; i++) e.renderDeterministicFrame(1 / 30);
      const out = formatPasses(summarizePasses(gl));
      e.dispose();
      env.restore();
      return out;
    };
    expect(run()).toBe(run());
  });
});

describe('lifecycle', () => {
  it('dispose releases every program, FBO and texture it created', () => {
    const { engine: e, gl } = make();
    frame(e);
    e.dispose();
    expect(gl.count('deleteProgram')).toBe(6);
    expect(gl.count('deleteFramebuffer')).toBe(10);
    expect(gl.count('deleteTexture')).toBeGreaterThanOrEqual(10 + 5);
    engine = null;
  });

  it('orbit pitch is clamped to +-0.85 and resetOrbit clears it', () => {
    const { engine: e } = make();
    e.addOrbitDelta(0.3, 5);
    expect(e.getOrbit()).toEqual({ yaw: 0.3, pitch: 0.85 });
    e.setOrbit(1, -9);
    expect(e.getOrbit()).toEqual({ yaw: 1, pitch: -0.85 });
    e.resetOrbit();
    expect(e.getOrbit()).toEqual({ yaw: 0, pitch: 0 });
  });

  it('orbit feeds the scene pass u_orbit (damped toward the target)', () => {
    const { engine: e, gl } = make();
    e.setOrbit(1, 0.5);
    const scene = summarizePasses(gl, frame(e)).find((p) => p.program === 'scene')!;
    expect(scene.uniforms.u_orbit).toBe('1,0.5');
  });

  it('pointer is clamped to 0..1 and only used when interactive', () => {
    const { engine: e, gl } = make({ interactive: true });
    e.setPointer(5, -3);
    const u = summarizePasses(gl, frame(e, 10)).find((p) => p.program === 'scene')!.uniforms.u_mouse;
    const [mx, my] = u.split(',').map(Number);
    expect(mx).toBeGreaterThan(0.99);
    expect(my).toBeLessThan(0.01);
  });
});

describe('media and 3D delegation', () => {
  it('uploads canvas media once on set and uses u_hasMedia / u_mediaSize in the media_upload scene', () => {
    const { engine: e, gl } = make({ scene: 'media_upload' });
    const media = document.createElement('canvas');
    media.width = 320;
    media.height = 200;
    e.setMediaElement(media, 320, 200);
    expect(gl.calls.some((c) => c[0] === 'texImage2D' && c[1] === 'upload' && c[2] === 'HTMLCanvasElement')).toBe(true);
    const scene = summarizePasses(gl, frame(e)).find((p) => p.program === 'scene')!;
    expect(scene.uniforms).toMatchObject({ u_hasMedia: '1', u_mediaSize: '320,200', u_scene: '8' });
    e.setMediaElement(null);
    expect(summarizePasses(gl, frame(e)).find((p) => p.program === 'scene')!.uniforms.u_hasMedia).toBe('0');
  });

  it('model_3d: renders the Three canvas into its own texture each frame and forwards scene objects, gizmo and clips', () => {
    const { engine: e, gl } = make({ scene: 'model_3d' });
    frame(e);
    const three = threeMock.instances[0] as unknown as Record<string, ReturnType<typeof vi.fn>>;
    three.getAnimationClipNames = vi.fn(() => ['a']);
    three.setGizmoState = vi.fn();
    three.selectAnimationClip = vi.fn();
    three.pickGizmoAxis = vi.fn(() => 'x');
    three.setGizmoActiveAxis = vi.fn();
    three.applyViewportGizmoDrag = vi.fn(() => ({ id: 'o' }));
    three.resetToDefaultHumanoid = vi.fn();
    expect(gl.calls.some((c) => c[0] === 'texImage2D' && c[1] === 'upload' && c[3] === 768)).toBe(true);
    e.syncSceneObjects3D([]);
    expect(three.syncSceneObjects).toHaveBeenCalledWith([]);
    e.setGizmoState('o', 'rotate');
    expect(three.setGizmoState).toHaveBeenCalledWith('o', 'rotate');
    expect(e.pickGizmoAxis(0, 0)).toBe('x');
    e.setGizmoActiveAxis('y');
    e.selectAnimationClip(2);
    expect(three.selectAnimationClip).toHaveBeenCalledWith(2);
    expect(e.reset3DModel().clips).toEqual(['a']);
    expect(e.applyViewportGizmoDrag('o', 1, 1, 'translate', {} as never)).toEqual({ id: 'o' });
  });

  it('3D helpers are inert without a Three renderer', () => {
    const { engine: e } = make();
    expect(e.pickGizmoAxis(0, 0)).toBeNull();
    expect(e.pickAndDrag3DObject(0, 0, 0, 0, 'translate', null)).toBeNull();
    expect(e.applyViewportGizmoDrag('o', 0, 0, 'rotate', {} as never)).toBeNull();
    expect(threeMock.instances).toHaveLength(0);
  });
});
