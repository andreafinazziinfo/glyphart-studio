/**
 * Recording fake WebGL2 / 2D contexts for characterization tests of AsciiWebGLEngine (TD-023).
 *
 * jsdom has no WebGL, so the engine is driven against a fake context that records every call.
 * `summarizePasses` folds that log into one record per draw call (program, target, viewport and
 * the uniforms set for it), which is what the golden-master snapshots lock down.
 * Nothing here talks to a GPU: it only checks WHAT the engine asks for, not how it looks.
 */
import { vi } from 'vitest';
import {
  ASCII_POST_ALPHA_FRAG,
  ASCII_POST_FRAG,
  BLOOM_BLUR_FRAG,
  FLUID_STEP_FRAG,
  LAYER_COMPOSITE_FRAG,
  SCENE_FRAG,
  TRAILS_BLEND_FRAG,
  VERT_SHADER,
} from '../../engine/shaders';

// Real WebGL enum values (only the ones the engine touches).
export const GL = {
  DEPTH_BUFFER_BIT: 0x0100,
  COLOR_BUFFER_BIT: 0x4000,
  TRIANGLE_STRIP: 5,
  ARRAY_BUFFER: 0x8892,
  STATIC_DRAW: 0x88e4,
  FLOAT: 0x1406,
  UNSIGNED_BYTE: 0x1401,
  HALF_FLOAT: 0x140b,
  RGBA: 0x1908,
  RGBA16F: 0x881a,
  TEXTURE_2D: 0x0de1,
  TEXTURE0: 0x84c0,
  TEXTURE_WRAP_S: 0x2802,
  TEXTURE_WRAP_T: 0x2803,
  TEXTURE_MIN_FILTER: 0x2801,
  TEXTURE_MAG_FILTER: 0x2800,
  CLAMP_TO_EDGE: 0x812f,
  LINEAR: 0x2601,
  FRAMEBUFFER: 0x8d40,
  COLOR_ATTACHMENT0: 0x8ce0,
  FRAMEBUFFER_COMPLETE: 0x8cd5,
  VERTEX_SHADER: 0x8b31,
  FRAGMENT_SHADER: 0x8b30,
  COMPILE_STATUS: 0x8b81,
  LINK_STATUS: 0x8b82,
} as const;

export type GlCall = [method: string, ...args: unknown[]];

export interface FakeGlOptions {
  /** Expose EXT_color_buffer_float so FBOs are RGBA16F (the CI/desktop path). */
  floatFbo?: boolean;
  /** Fragment shader source fragments that make compileShader fail (custom GLSL error tests). */
  failCompileWhen?: (source: string) => string | null;
}

interface Handle {
  kind: string;
  id: number;
}
interface ShaderHandle extends Handle {
  type: number;
  source: string;
}
interface ProgramHandle extends Handle {
  shaders: ShaderHandle[];
}
interface LocHandle {
  kind: 'loc';
  prog: ProgramHandle;
  name: string;
}
interface TexHandle extends Handle {
  width: number;
  height: number;
}
interface FboHandle extends Handle {
  tex: TexHandle | null;
}

/** Deterministic test image, value in 0..1 per channel. Includes black areas, a bright bar and a gradient. */
export function testPixel(x: number, y: number, w: number, h: number): [number, number, number] {
  const u = x / Math.max(1, w - 1);
  const v = y / Math.max(1, h - 1);
  if (u < 0.08) return [0, 0, 0];
  if (u > 0.45 && u < 0.5) return [1, 1, 1];
  if (v > 0.9) return [0.02, 0.02, 0.02];
  return [u, v, 0.5 + 0.5 * Math.sin(x * 0.07 + y * 0.05)];
}

export class FakeGL {
  readonly calls: GlCall[] = [];
  readonly isFake = true;
  private nextId = 1;
  private readonly opts: FakeGlOptions;
  readonly programs: ProgramHandle[] = [];
  readonly shaders: ShaderHandle[] = [];
  readonly fbos: FboHandle[] = [];
  readonly textures: TexHandle[] = [];
  private boundTex: TexHandle | null = null;
  private boundFbo: FboHandle | null = null;

  constructor(opts: FakeGlOptions = {}) {
    this.opts = opts;
    for (const [k, v] of Object.entries(GL)) {
      (this as unknown as Record<string, number>)[k] = v;
    }
  }

  private rec(method: string, ...args: unknown[]) {
    this.calls.push([method, ...args]);
  }
  private handle<T extends Handle>(kind: string, extra: Omit<T, 'kind' | 'id'>): T {
    return { kind, id: this.nextId++, ...extra } as T;
  }

  getExtension(name: string) {
    this.rec('getExtension', name);
    if (name === 'EXT_color_buffer_float') return this.opts.floatFbo ? {} : null;
    return null;
  }
  createShader(type: number) {
    const sh = this.handle<ShaderHandle>('shader', { type, source: '' });
    this.shaders.push(sh);
    this.rec('createShader', type === GL.VERTEX_SHADER ? 'VERTEX' : 'FRAGMENT');
    return sh;
  }
  shaderSource(sh: ShaderHandle, src: string) {
    sh.source = src;
    this.rec('shaderSource', `shader#${sh.id}`, `sha:${hash(src).slice(0, 10)}`);
  }
  compileShader(sh: ShaderHandle) {
    this.rec('compileShader', `shader#${sh.id}`);
  }
  getShaderParameter(sh: ShaderHandle) {
    return this.opts.failCompileWhen?.(sh.source) == null;
  }
  getShaderInfoLog(sh: ShaderHandle) {
    return this.opts.failCompileWhen?.(sh.source) ?? '';
  }
  deleteShader(sh: ShaderHandle) {
    this.rec('deleteShader', `shader#${sh.id}`);
  }
  createProgram() {
    const p = this.handle<ProgramHandle>('program', { shaders: [] });
    this.programs.push(p);
    this.rec('createProgram');
    return p;
  }
  attachShader(p: ProgramHandle, sh: ShaderHandle) {
    p.shaders.push(sh);
    this.rec('attachShader', `program#${p.id}`, `shader#${sh.id}`);
  }
  linkProgram(p: ProgramHandle) {
    this.rec('linkProgram', `program#${p.id}`);
  }
  getProgramParameter() {
    return true;
  }
  getProgramInfoLog() {
    return '';
  }
  deleteProgram(p: ProgramHandle) {
    this.rec('deleteProgram', `program#${p.id}`);
  }
  useProgram(p: ProgramHandle | null) {
    this.rec('useProgram', p ? `program#${p.id}` : null);
  }
  getUniformLocation(prog: ProgramHandle, name: string): LocHandle {
    return { kind: 'loc', prog, name };
  }
  getAttribLocation() {
    return 0;
  }
  createBuffer() {
    return this.handle('buffer', {});
  }
  bindBuffer(target: number, b: Handle | null) {
    this.rec('bindBuffer', target, b ? `buffer#${b.id}` : null);
  }
  bufferData(target: number, data: ArrayBufferView, usage: number) {
    this.rec('bufferData', target, `${data.constructor.name}(${(data as Float32Array).length})`, usage);
  }
  enableVertexAttribArray(i: number) {
    this.rec('enableVertexAttribArray', i);
  }
  vertexAttribPointer(...a: unknown[]) {
    this.rec('vertexAttribPointer', ...a);
  }
  createTexture() {
    const t = this.handle<TexHandle>('texture', { width: 0, height: 0 });
    this.textures.push(t);
    return t;
  }
  bindTexture(target: number, t: TexHandle | null) {
    this.boundTex = t;
    this.rec('bindTexture', target, t ? `texture#${t.id}` : null);
  }
  activeTexture(unit: number) {
    this.rec('activeTexture', unit - GL.TEXTURE0);
  }
  texParameteri(...a: unknown[]) {
    this.rec('texParameteri', ...a);
  }
  texImage2D(...a: unknown[]) {
    // 9-arg form (allocate) or 6-arg form (upload from canvas/image/video).
    if (a.length >= 9 && this.boundTex) {
      this.boundTex.width = a[3] as number;
      this.boundTex.height = a[4] as number;
      this.rec('texImage2D', a[0], a[1], a[2], a[3], a[4], a[7], a[8] === null ? 'null' : 'pixels');
    } else {
      const src = a[5] as { width?: number; height?: number; constructor: { name: string } } | undefined;
      this.rec('texImage2D', 'upload', src?.constructor?.name ?? '?', src?.width, src?.height);
    }
  }
  createFramebuffer() {
    const f = this.handle<FboHandle>('framebuffer', { tex: null });
    this.fbos.push(f);
    return f;
  }
  bindFramebuffer(target: number, f: FboHandle | null) {
    this.boundFbo = f;
    this.rec('bindFramebuffer', target, f ? `fbo#${f.id}` : null);
  }
  framebufferTexture2D(_t: number, _a: number, _tt: number, tex: TexHandle) {
    if (this.boundFbo) this.boundFbo.tex = tex;
    this.rec('framebufferTexture2D', this.boundFbo ? `fbo#${this.boundFbo.id}` : null, `texture#${tex.id}`);
  }
  checkFramebufferStatus() {
    return GL.FRAMEBUFFER_COMPLETE;
  }
  deleteFramebuffer(f: FboHandle) {
    this.rec('deleteFramebuffer', `fbo#${f.id}`);
  }
  deleteTexture(t: TexHandle) {
    this.rec('deleteTexture', `texture#${t.id}`);
  }
  deleteBuffer(b: Handle) {
    this.rec('deleteBuffer', `buffer#${b.id}`);
  }
  clearColor(...a: unknown[]) {
    this.rec('clearColor', ...a);
  }
  clear(mask: number) {
    this.rec('clear', mask);
  }
  viewport(x: number, y: number, w: number, h: number) {
    this.rec('viewport', x, y, w, h);
  }
  drawArrays(mode: number, first: number, count: number) {
    this.rec('drawArrays', mode, first, count);
  }
  readPixels(x: number, y: number, w: number, h: number, _f: number, type: number, out: Uint8Array | Float32Array) {
    this.rec('readPixels', x, y, w, h, type === GL.FLOAT ? 'FLOAT' : 'UNSIGNED_BYTE');
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const [r, g, b] = testPixel(i, j, w, h);
        const o = (j * w + i) * 4;
        if (type === GL.FLOAT) {
          out[o] = r;
          out[o + 1] = g;
          out[o + 2] = b;
          out[o + 3] = 1;
        } else {
          out[o] = Math.round(r * 255);
          out[o + 1] = Math.round(g * 255);
          out[o + 2] = Math.round(b * 255);
          out[o + 3] = 255;
        }
      }
    }
  }

  // Uniforms: recorded with the NAME of the location, not an opaque handle.
  private uni(method: string, loc: LocHandle | null, ...v: number[]) {
    if (!loc) return;
    this.rec(method, loc.name, ...v);
  }
  uniform1i(l: LocHandle | null, a: number) {
    this.uni('uniform1i', l, a);
  }
  uniform1f(l: LocHandle | null, a: number) {
    this.uni('uniform1f', l, a);
  }
  uniform2f(l: LocHandle | null, a: number, b: number) {
    this.uni('uniform2f', l, a, b);
  }
  uniform3f(l: LocHandle | null, a: number, b: number, c: number) {
    this.uni('uniform3f', l, a, b, c);
  }
  uniform4f(l: LocHandle | null, a: number, b: number, c: number, d: number) {
    this.uni('uniform4f', l, a, b, c, d);
  }

  /** Name of a program by its fragment shader, e.g. 'scene', 'ascii', 'custom'. */
  programLabel(p: ProgramHandle | null | undefined): string {
    if (!p) return 'none';
    const fs = p.shaders.find((s) => s.type === GL.FRAGMENT_SHADER)?.source ?? '';
    if (fs === SCENE_FRAG) return 'scene';
    if (fs === FLUID_STEP_FRAG) return 'fluid';
    if (fs === LAYER_COMPOSITE_FRAG) return 'composite';
    if (fs === TRAILS_BLEND_FRAG) return 'trails';
    if (fs === BLOOM_BLUR_FRAG) return 'bloom';
    if (fs === ASCII_POST_FRAG) return 'ascii';
    if (fs === ASCII_POST_ALPHA_FRAG) return 'ascii_alpha';
    void VERT_SHADER;
    return 'custom';
  }
  clearCalls() {
    this.calls.length = 0;
  }
  count(method: string): number {
    return this.calls.filter((c) => c[0] === method).length;
  }
}

export interface PassRecord {
  program: string;
  target: string;
  viewport: string;
  uniforms: Record<string, string>;
}

const round = (n: number) => (Number.isInteger(n) ? String(n) : String(Math.round(n * 1e5) / 1e5));

/**
 * Folds a call log into one record per drawArrays. Uniforms are those set since the previous draw
 * (the engine sets them right before each draw). FBO targets are identified by size and creation order.
 */
export function summarizePasses(gl: FakeGL, calls: GlCall[] = gl.calls): PassRecord[] {
  const passes: PassRecord[] = [];
  let prog: ProgramHandle | null = null;
  let fbo: string | null = null;
  let vp = '';
  let uniforms: Record<string, string> = {};
  const fboOrder = new Map<string, number>();
  const progById = new Map(gl.programs.map((p) => [`program#${p.id}`, p]));
  const fboById = new Map(gl.fbos.map((f) => [`fbo#${f.id}`, f]));
  for (const [m, ...a] of calls) {
    if (m === 'useProgram') prog = a[0] ? (progById.get(a[0] as string) ?? null) : null;
    else if (m === 'bindFramebuffer') fbo = (a[1] as string | null) ?? null;
    else if (m === 'viewport') vp = `${a[2]}x${a[3]}`;
    else if (m.startsWith('uniform')) uniforms[a[0] as string] = (a.slice(1) as number[]).map(round).join(',');
    else if (m === 'drawArrays') {
      let target = 'screen';
      if (fbo) {
        if (!fboOrder.has(fbo)) fboOrder.set(fbo, fboOrder.size);
        const f = fboById.get(fbo);
        target = `fbo[${gl.fbos.indexOf(f!)}]`;
      }
      passes.push({ program: gl.programLabel(prog), target, viewport: vp, uniforms });
      uniforms = {};
    }
  }
  return passes;
}

/** Compact, diff-friendly text for snapshots. */
export function formatPasses(passes: PassRecord[]): string {
  return passes
    .map((p, i) => {
      const u = Object.entries(p.uniforms)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([k, v]) => `    ${k} = ${v}`)
        .join('\n');
      return `#${i} ${p.program} -> ${p.target} @${p.viewport}\n${u}`;
    })
    .join('\n');
}

/** Small deterministic 53-bit string hash (cyrb53), hex. No node types needed. */
export function hash(s: string): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < s.length; i++) {
    const ch = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16).padStart(14, '0');
}

/** Fake CanvasRenderingContext2D recording text draws, with deterministic getImageData. */
export class Fake2D {
  readonly texts: { ch: string; x: number; y: number }[] = [];
  readonly ops: string[] = [];
  fillStyle = '';
  font = '';
  textAlign = '';
  textBaseline = '';
  shadowColor = '';
  shadowBlur = 0;
  imageSmoothingEnabled = false;
  constructor(readonly canvas: HTMLCanvasElement) {}
  fillRect(...a: number[]) {
    this.ops.push(`fillRect(${a.join(',')}) ${this.fillStyle}`);
  }
  fillText(ch: string, x: number, y: number) {
    this.texts.push({ ch, x, y });
    this.placed.push({ ch, x: this.tx + x * this.sc, y: this.ty + y * this.sc, alpha: this.globalAlpha, scale: this.sc });
  }
  /** Text reveal (F5): glyphs as drawn after translate / scale / globalAlpha. */
  readonly placed: { ch: string; x: number; y: number; alpha: number; scale: number }[] = [];
  globalAlpha = 1;
  private tx = 0;
  private ty = 0;
  private sc = 1;
  private stack: { tx: number; ty: number; sc: number; globalAlpha: number }[] = [];
  save() {
    this.stack.push({ tx: this.tx, ty: this.ty, sc: this.sc, globalAlpha: this.globalAlpha });
  }
  restore() {
    const top = this.stack.pop();
    if (top) {
      this.tx = top.tx;
      this.ty = top.ty;
      this.sc = top.sc;
      this.globalAlpha = top.globalAlpha;
    }
  }
  translate(x: number, y: number) {
    this.tx += x * this.sc;
    this.ty += y * this.sc;
  }
  scale(s: number) {
    this.sc *= s;
  }
  measureText(text: string) {
    return { width: Array.from(text).length * 10 };
  }
  createLinearGradient() {
    return { addColorStop: (o: number, c: string) => void this.ops.push(`stop(${o},${c})`) };
  }
  drawImage(_src: unknown, _x: number, _y: number, w: number, h: number) {
    this.ops.push(`drawImage(${w}x${h})`);
  }
  createImageData(w: number, h: number) {
    return { data: new Uint8ClampedArray(w * h * 4), width: w, height: h };
  }
  /** Last image written with putImageData (transparent export readback, ADR-011). */
  lastPut: { data: Uint8ClampedArray; width: number; height: number } | null = null;
  putImageData(img: { data: Uint8ClampedArray; width: number; height: number }) {
    this.lastPut = img;
    this.ops.push(`putImageData(${img.width}x${img.height})`);
  }
  getImageData(_x: number, _y: number, w: number, h: number) {
    const data = new Uint8ClampedArray(w * h * 4);
    for (let j = 0; j < h; j++)
      for (let i = 0; i < w; i++) {
        const [r, g, b] = testPixel(i, j, w, h);
        const o = (j * w + i) * 4;
        data[o] = Math.round(r * 255);
        data[o + 1] = Math.round(g * 255);
        data[o + 2] = Math.round(b * 255);
        data[o + 3] = 255;
      }
    return { data, width: w, height: h };
  }
}

export interface FakeEnv {
  canvas: HTMLCanvasElement;
  gl: FakeGL;
  ctx2d: Fake2D[];
  restore: () => void;
}

/**
 * Installs the fakes: every canvas created through document.createElement gets a fake 2D context;
 * the returned engine canvas hands out `gl` for 'webgl2' (or 'webgl' when `webgl1`), is 800x450 and lays out as such.
 */
export function installFakeCanvasEnv(opts: FakeGlOptions & { webgl1?: boolean; noGl?: boolean } = {}): FakeEnv {
  const gl = new FakeGL(opts);
  const ctx2d: Fake2D[] = [];
  const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (
    this: HTMLCanvasElement,
    type: string
  ) {
    if (type === '2d') {
      const c = new Fake2D(this);
      ctx2d.push(c);
      return c as unknown as CanvasRenderingContext2D;
    }
    return null;
  } as never);
  const canvas = document.createElement('canvas');
  canvas.width = 800;
  canvas.height = 450;
  Object.defineProperty(canvas, 'clientWidth', { value: 800, configurable: true });
  Object.defineProperty(canvas, 'clientHeight', { value: 450, configurable: true });
  canvas.getBoundingClientRect = () =>
    ({ width: 800, height: 450, top: 0, left: 0, right: 800, bottom: 450, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  (canvas as unknown as { getContext: unknown }).getContext = (type: string, attrs?: unknown) => {
    void attrs;
    if (opts.noGl) return null;
    if (type === 'webgl2') return opts.webgl1 ? null : gl;
    if (type === 'webgl') return gl;
    return null;
  };
  // 2D contexts created after this point (atlases, offscreen) must still be fake.
  ctx2d.length = 0;
  return { canvas, gl, ctx2d, restore: () => spy.mockRestore() };
}
