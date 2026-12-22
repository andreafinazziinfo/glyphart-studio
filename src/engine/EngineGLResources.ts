import { PauseSources } from './renderScheduler';
import type { GlyphFrame } from '../animation/textReveal/types';
import { ASCII_RAMPS } from '../data/presets';
import {
  BuiltInSculptureId,
  GpuTelemetry,
  SceneObject3D,
  StudioConfig,
} from '../types/studio';
import type { OfflineAudioBandFrame } from './AudioReactiveEngine';
import {
  buildEdgeGlyphAtlas,
  buildFillGlyphAtlas64,
  buildKineticRevealCanvas,
  buildKineticTextCanvas,
  normalizeRamp64,
} from './glyphAtlas';
import {
  ASCII_POST_FRAG,
  BLOOM_BLUR_FRAG,
  buildCustomGlslFragmentShader,
  FLUID_STEP_FRAG,
  LAYER_COMPOSITE_FRAG,
  SCENE_FRAG,
  TRAILS_BLEND_FRAG,
  VERT_SHADER,
} from './shaders';
import type { ThreeModelRenderer } from './ThreeModelRenderer';
import { threeModelModule } from './threeModelLoader';
import { logger } from '../utils/logger';
import { parseGlslInfoLogLine, validateGlslSource } from './glslGuard';
import {
  BUILTIN_SHADER_UNIFORMS,
  SLIDER_DEFINE_RE,
  type ActiveOverlayLayer,
  type ExtendedThreeModelRenderer,
  type FBO,
} from './engineTables';

const log = logger.scope('engine');

/**
 * GPU resource layer of the engine (Piano v10 Q7): shared state, program/texture/FBO creation,
 * custom shader compilation, glyph atlases and the on-demand 3D renderer. Moved verbatim out of
 * `AsciiWebGLEngine` (members only changed from `private` to `protected`); the render pipeline,
 * the public API and `renderStep` stay in `AsciiWebGLEngine`, the only subclass.
 */
export abstract class EngineGLResources {
  protected canvas!: HTMLCanvasElement;
  protected gl!: WebGL2RenderingContext | WebGLRenderingContext | null;
  protected isWebGL2 = false;
  protected floatFboSupported = false;
  protected floatLinearSupported = false;
  protected maxTextureSize = 4096;
  protected exportSizeActive = false;
  protected contextLost = false;
  /** Counts context losses: GPU handles kept aside by `holdFeedback` are dead once it changes. */
  protected contextGeneration = 0;
  protected wasRunningBeforeLoss = false;
  protected quadBuf: WebGLBuffer | null = null;
  protected uniformCache = new WeakMap<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  protected attribCache = new WeakMap<WebGLProgram, number>();

  protected sceneProg: WebGLProgram | null = null;
  protected fluidProg: WebGLProgram | null = null;
  protected compositeProg: WebGLProgram | null = null;
  protected trailsProg: WebGLProgram | null = null;
  protected bloomProg: WebGLProgram | null = null;
  protected asciiProg: WebGLProgram | null = null;
  protected customShaderProg: WebGLProgram | null = null;
  // Transparent-background export pass (ADR-011): created lazily on the first transparent export,
  // never touched by the live loop or by opaque exports.
  protected asciiAlphaProg: WebGLProgram | null = null;
  protected alphaFBO: FBO | null = null;
  protected alphaCanvas: HTMLCanvasElement | null = null;
  protected alphaPassActive = false;
  protected compiledCustomCode = '';
  protected compiledCustomSource = '';
  protected customUniformDefaults: Record<string, number> = {};
  protected customUniformValues: Record<string, number> = {};

  protected sceneFBO: FBO | null = null;
  protected overlayFBO: FBO | null = null;
  protected compositeFBOs: [FBO | null, FBO | null] = [null, null];
  protected lastCompositedFBO: FBO | null = null;
  protected trailFBOs: [FBO | null, FBO | null] = [null, null];
  protected trailPing = 0;
  protected bloomFBOs: [FBO | null, FBO | null] = [null, null];
  protected fluidFBOs: [FBO | null, FBO | null] = [null, null];
  protected fluidPing = 0;

  protected fillAtlasTex: WebGLTexture | null = null;
  protected edgeAtlasTex: WebGLTexture | null = null;
  protected mediaTex: WebGLTexture | null = null;
  protected kineticTex: WebGLTexture | null = null;
  protected threeTex: WebGLTexture | null = null;

  protected mediaSource: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement | null = null;
  protected mediaWidth = 1024;
  protected mediaHeight = 512;
  protected kineticWidth = 1024;
  protected kineticHeight = 512;
  protected threeWidth = 768;
  protected threeHeight = 768;
  protected hasUploadedMedia = false;

  protected threeRenderer: ThreeModelRenderer | null = null;
  protected threeRequest: Promise<ThreeModelRenderer | null> | null = null;
  protected threeLoadFailed = false;
  protected disposed = false;
  protected sceneObjects3D: SceneObject3D[] = [];
  protected currentBuiltInSculpture: BuiltInSculptureId | null = null;
  protected offlineAudioOverride: OfflineAudioBandFrame | null = null;

  protected currentAtlasKey = '';
  protected currentFontKey = '';
  protected currentKineticText = '';
  /** True while `setKineticRevealFrame` owns the text texture (a text change then re-syncs the static text). */
  protected kineticRevealActive = false;
  protected config!: StudioConfig;

  protected simTime = 0;
  protected frameIndex = 0;
  protected dpr = 1;
  protected mouse = { x: 0.5, y: 0.5, sx: 0.5, sy: 0.5, vx: 0, vy: 0 };
  protected orbit = { yaw: 0, pitch: 0, syaw: 0, spitch: 0 };
  /** Preview pointer and orbit while an export session runs; user input goes here, not into the export. */
  protected liveInput: { mouse: EngineGLResources['mouse']; orbit: EngineGLResources['orbit'] } | null = null;
  protected rafId = 0;
  protected lastTs = 0;
  protected fpsFrames = 0;
  protected fpsTimer = 0;
  protected telemetryFrames = 0;
  protected telemetryTimer = 0;
  protected telemetryFrameMsAcc = 0;
  protected lastPassCount = 0;
  protected readonly pauseSources = new PauseSources(false);
  protected dirtyWhilePaused = true;

  // Per-frame state shared by the renderStep passes. Scalars and a reused object:
  // the passes must not allocate per frame on the hot path.
  protected frameAudio: [number, number, number] = [0, 0, 0];
  protected frameAudioLevel = 0;
  protected readonly frameFx = { intensity: 0, scale: 0, bloom: 0, glitch: 0, rgbSplit: 0, kaleido: 0 };

  protected onFps?: (fps: number) => void;
  protected onAudioLevel?: (level: number) => void;
  protected onTelemetry?: (t: GpuTelemetry) => void;

  /** Flags that the next frame may differ, so a paused engine must draw it once. */
  protected markDirty(): void {
    this.dirtyWhilePaused = true;
  }

  protected detectCapabilities() {
    this.floatFboSupported = false;
    this.floatLinearSupported = false;
    this.maxTextureSize = 4096;
    if (!this.gl) return;
    if (typeof this.gl.getParameter === 'function') {
      const maxTex = Number(this.gl.getParameter(this.gl.MAX_TEXTURE_SIZE));
      if (Number.isFinite(maxTex) && maxTex >= 256) {
        this.maxTextureSize = Math.min(4096, Math.floor(maxTex));
      }
    }
    if (!this.isWebGL2) return;
    const gl2 = this.gl as WebGL2RenderingContext;
    this.floatFboSupported = Boolean(gl2.getExtension('EXT_color_buffer_float'));
    this.floatLinearSupported = Boolean(gl2.getExtension('OES_texture_float_linear'));
  }

  protected uLoc(prog: WebGLProgram, name: string): WebGLUniformLocation | null {
    let map = this.uniformCache.get(prog);
    if (!map) {
      map = new Map<string, WebGLUniformLocation | null>();
      this.uniformCache.set(prog, map);
    }
    if (map.has(name)) {
      return map.get(name) ?? null;
    }
    const loc = this.gl ? this.gl.getUniformLocation(prog, name) : null;
    map.set(name, loc);
    return loc;
  }

  protected compileShader(type: number, src: string): WebGLShader | null {
    const gl = this.gl!;
    const sh = gl.createShader(type);
    if (!sh) return null;
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
      log.error('GLSL compile error', gl.getShaderInfoLog(sh));
      gl.deleteShader(sh);
      return null;
    }
    return sh;
  }

  protected createProgram(vsSrc: string, fsSrc: string): WebGLProgram | null {
    const gl = this.gl!;
    const vs = this.compileShader(gl.VERTEX_SHADER, vsSrc);
    const fs = this.compileShader(gl.FRAGMENT_SHADER, fsSrc);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return null;
    }
    const prog = gl.createProgram();
    if (!prog) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return null;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      log.error('GLSL link error', gl.getProgramInfoLog(prog));
      gl.deleteProgram(prog);
      return null;
    }
    return prog;
  }

  protected linkCustomShaderProgram(
    gl: WebGL2RenderingContext | WebGLRenderingContext,
    source: string,
    lineOffset: number
  ): { prog: WebGLProgram | null; error: string | null; line: number | null } {
    const vs = gl.createShader(gl.VERTEX_SHADER);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return { prog: null, error: 'Failed to allocate WebGL shader objects.', line: null };
    }

    gl.shaderSource(vs, VERT_SHADER);
    gl.compileShader(vs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
      const vsLog = (gl.getShaderInfoLog(vs) || 'Vertex shader compile error').trim();
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return { prog: null, error: vsLog, line: null };
    }

    gl.shaderSource(fs, source);
    gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
      const fsLog = (gl.getShaderInfoLog(fs) || 'Fragment shader compile error').trim();
      const mappedLine = parseGlslInfoLogLine(fsLog, lineOffset);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return { prog: null, error: fsLog, line: mappedLine };
    }

    const prog = gl.createProgram();
    if (!prog) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return { prog: null, error: 'Failed to create WebGL program.', line: null };
    }

    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const linkLog = (gl.getProgramInfoLog(prog) || 'GLSL program link error').trim();
      gl.deleteProgram(prog);
      return { prog: null, error: linkLog, line: null };
    }
    return { prog, error: null, line: null };
  }

  protected transformCustomShaderSliders(userCode: string): {
    transformedCode: string;
    defaults: Record<string, number>;
  } {
    const defaults: Record<string, number> = {};
    const lines = userCode.split('\n');
    const transformedLines = lines.map((rawLine) => {
      const hasCr = rawLine.endsWith('\r');
      const line = hasCr ? rawLine.slice(0, -1) : rawLine;
      const match = line.match(SLIDER_DEFINE_RE);
      if (!match) return rawLine;
      const [, indent, name, rawValue] = match;
      if (BUILTIN_SHADER_UNIFORMS.has(name)) return rawLine;
      const parsed = parseFloat(rawValue);
      if (!Number.isFinite(parsed)) return rawLine;

      const suffix = hasCr ? '\r' : '';
      if (Object.prototype.hasOwnProperty.call(defaults, name)) {
        defaults[name] = parsed;
        return `${indent}// @slider duplicate ${name}${suffix}`;
      }
      defaults[name] = parsed;
      return `${indent}uniform float ${name};${suffix}`;
    });
    return {
      transformedCode: transformedLines.join('\n'),
      defaults,
    };
  }

  public setCustomShaderUniforms(values: Record<string, number>): void {
    for (const [name, val] of Object.entries(values)) {
      if (Number.isFinite(val)) {
        this.customUniformValues[name] = val;
      }
    }
    this.markDirty();
  }

  /**
   * Compiles Shadertoy-style GLSL code (`void mainImage(out vec4 fragColor, in vec2 fragCoord)`)
   * after running the static safety guard (`validateGlslSource`), hot-swapping the custom shader
   * program while preserving the previous working program on error.
   * `#define NAME VAL // @slider ...` lines are promoted to live `uniform float NAME;` declarations
   * (preserving exact line count for accurate error line mapping) for 60 FPS zero-recompile scrubbing.
   */
  public compileCustomShader(code: string): {
    ok: boolean;
    error: string | null;
    line: number | null;
    warnings?: string[];
  } {
    const gl = this.gl;
    if (!gl || this.contextLost) {
      return { ok: false, error: 'WebGL context is not initialized.', line: null };
    }

    const guard = validateGlslSource(code);
    if (!guard.ok) {
      return {
        ok: false,
        error: guard.error,
        line: guard.line,
        ...(guard.warnings.length > 0 ? { warnings: guard.warnings } : {}),
      };
    }

    this.markDirty();
    const { transformedCode, defaults } = this.transformCustomShaderSliders(code);
    const warningsExtra = guard.warnings.length > 0 ? { warnings: guard.warnings } : {};

    // Zero-recompile fast path when only @slider numeric defaults changed
    if (this.customShaderProg && transformedCode === this.compiledCustomSource) {
      this.compiledCustomCode = code;
      this.customUniformDefaults = defaults;
      Object.assign(this.customUniformValues, defaults);
      return { ok: true, error: null, line: null, ...warningsExtra };
    }

    const { source, lineOffset } = buildCustomGlslFragmentShader(transformedCode);
    const linked = this.linkCustomShaderProgram(gl, source, lineOffset);
    if (!linked.prog) {
      return { ok: false, error: linked.error, line: linked.line, ...warningsExtra };
    }

    if (this.customShaderProg) {
      gl.deleteProgram(this.customShaderProg);
    }
    this.customShaderProg = linked.prog;
    this.compiledCustomCode = code;
    this.compiledCustomSource = transformedCode;
    this.customUniformDefaults = defaults;
    this.customUniformValues = { ...defaults };
    return { ok: true, error: null, line: null, ...warningsExtra };
  }

  protected createTexture(): WebGLTexture | null {
    const gl = this.gl!;
    const tex = gl.createTexture();
    if (!tex) return null;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    return tex;
  }

  protected createFBO(width: number, height: number): FBO | null {
    const gl = this.gl;
    if (!gl) return null;
    const tex = this.createTexture();
    const fb = gl.createFramebuffer();
    if (!tex || !fb) {
      if (tex) gl.deleteTexture(tex);
      if (fb) gl.deleteFramebuffer(fb);
      return null;
    }

    let isFloat = false;
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);

    if (this.isWebGL2 && this.floatFboSupported) {
      const gl2 = gl as WebGL2RenderingContext;
      gl2.texImage2D(gl2.TEXTURE_2D, 0, gl2.RGBA16F, width, height, 0, gl2.RGBA, gl2.HALF_FLOAT, null);
      gl2.framebufferTexture2D(gl2.FRAMEBUFFER, gl2.COLOR_ATTACHMENT0, gl2.TEXTURE_2D, tex, 0);
      if (gl2.checkFramebufferStatus(gl2.FRAMEBUFFER) === gl2.FRAMEBUFFER_COMPLETE) {
        isFloat = true;
      } else if (this.floatLinearSupported) {
        gl2.texImage2D(gl2.TEXTURE_2D, 0, gl2.RGBA16F, width, height, 0, gl2.RGBA, gl2.FLOAT, null);
        gl2.framebufferTexture2D(gl2.FRAMEBUFFER, gl2.COLOR_ATTACHMENT0, gl2.TEXTURE_2D, tex, 0);
        if (gl2.checkFramebufferStatus(gl2.FRAMEBUFFER) === gl2.FRAMEBUFFER_COMPLETE) {
          isFloat = true;
        }
      }

      if (!isFloat) {
        this.floatFboSupported = false;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
        gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
      }
    } else {
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    }

    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) {
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.deleteFramebuffer(fb);
      gl.deleteTexture(tex);
      return null;
    }

    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { framebuffer: fb, texture: tex, width, height, isFloat };
  }

  protected destroyFBO(fbo: FBO | null) {
    if (!fbo || !this.gl) return;
    this.gl.deleteFramebuffer(fbo.framebuffer);
    this.gl.deleteTexture(fbo.texture);
  }

  /**
   * Keeps a ping-pong feedback pair (trails or fluid) of the live preview aside, untouched, and
   * returns the function that puts it back. With `fresh` the engine gets a cleared pair to draw on
   * meanwhile; otherwise the pair is left empty for `allocateSceneFBOs`. Throws, with the live pair
   * still in place, when the GPU cannot allocate the fresh pair.
   */
  protected holdFeedback(kind: 'trail' | 'fluid', fresh: boolean): () => void {
    const fbos = kind === 'trail' ? 'trailFBOs' : 'fluidFBOs';
    const ping = kind === 'trail' ? 'trailPing' : 'fluidPing';
    const held = this[fbos];
    const heldPing = this[ping];
    const [a, b] = held;
    if (!a || !b) return () => {};
    const generation = this.contextGeneration;
    if (fresh) {
      const next: [FBO | null, FBO | null] = [this.createFBO(a.width, a.height), this.createFBO(b.width, b.height)];
      if (!next[0] || !next[1]) {
        next.forEach((fbo) => this.destroyFBO(fbo));
        throw new Error('Export unavailable: the GPU could not allocate the export buffers.');
      }
      this[fbos] = next;
      this[ping] = 0;
    } else {
      this[fbos] = [null, null];
    }
    return () => {
      const current = this[fbos];
      const alive = generation === this.contextGeneration;
      const sameSize = current[0]?.width === a.width && current[0]?.height === a.height;
      if (alive && sameSize && !this.disposed) {
        current.forEach((fbo) => this.destroyFBO(fbo));
        this[fbos] = held;
        this[ping] = heldPing;
        return;
      }
      // Context lost, canvas resized or engine disposed meanwhile: the live history is gone, but
      // exported frames must not show up as trails in the preview either.
      if (alive) held.forEach((fbo) => this.destroyFBO(fbo));
      if (!this.disposed) current.forEach((fbo) => this.clearFBO(fbo));
    };
  }

  protected clearFBO(fbo: FBO | null): void {
    const gl = this.gl;
    if (!fbo || !gl || this.contextLost) return;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo.framebuffer);
    gl.clearColor(0, 0, 0, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }

  protected initGL() {
    const gl = this.gl!;
    this.detectCapabilities();

    this.sceneProg = this.createProgram(VERT_SHADER, SCENE_FRAG);
    this.fluidProg = this.createProgram(VERT_SHADER, FLUID_STEP_FRAG);
    this.compositeProg = this.createProgram(VERT_SHADER, LAYER_COMPOSITE_FRAG);
    this.trailsProg = this.createProgram(VERT_SHADER, TRAILS_BLEND_FRAG);
    this.bloomProg = this.createProgram(VERT_SHADER, BLOOM_BLUR_FRAG);
    this.asciiProg = this.createProgram(VERT_SHADER, ASCII_POST_FRAG);

    this.quadBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);

    this.fillAtlasTex = this.createTexture();
    this.edgeAtlasTex = this.createTexture();
    this.mediaTex = this.createTexture();
    this.kineticTex = this.createTexture();
    this.threeTex = this.createTexture();

    const blackPixel = new Uint8Array([0, 0, 0, 255]);
    gl.bindTexture(gl.TEXTURE_2D, this.mediaTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, blackPixel);
    gl.bindTexture(gl.TEXTURE_2D, this.kineticTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, blackPixel);
    gl.bindTexture(gl.TEXTURE_2D, this.threeTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, blackPixel);

    this.syncAtlases();
    this.syncKineticText(true);
    if (this.config.customShader?.enabled && this.config.customShader.code) {
      this.compileCustomShader(this.config.customShader.code);
    }
    this.resize();
  }

  protected bindQuad(prog: WebGLProgram) {
    const gl = this.gl!;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.quadBuf);
    let loc = this.attribCache.get(prog);
    if (loc === undefined) {
      loc = gl.getAttribLocation(prog, 'a_pos');
      this.attribCache.set(prog, loc);
    }
    if (loc >= 0) {
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    }
  }

  protected getActiveRampString(): string {
    if (this.config.rampId === 'custom') {
      return normalizeRamp64(this.config.customRamp);
    }
    return normalizeRamp64(ASCII_RAMPS[this.config.rampId].chars);
  }

  protected syncAtlases() {
    if (this.contextLost || !this.gl || !this.fillAtlasTex || !this.edgeAtlasTex) return;
    const rampStr = this.getActiveRampString();
    const fontId = this.config.fontId;
    const customFontName = this.config.customFontName ?? '';

    const fillKey = `${fontId}::${customFontName}::${rampStr}`;
    if (fillKey !== this.currentAtlasKey) {
      this.currentAtlasKey = fillKey;
      const atlasCanvas = buildFillGlyphAtlas64(rampStr, fontId, this.config.customFontName);
      this.gl.bindTexture(this.gl.TEXTURE_2D, this.fillAtlasTex);
      this.gl.texImage2D(this.gl.TEXTURE_2D, 0, this.gl.RGBA, this.gl.RGBA, this.gl.UNSIGNED_BYTE, atlasCanvas);
    }

    const fontKey = `${fontId}::${customFontName}`;
    if (fontKey !== this.currentFontKey) {
      this.currentFontKey = fontKey;
      const edgeCanvas = buildEdgeGlyphAtlas(fontId, this.config.customFontName);
      this.gl.bindTexture(this.gl.TEXTURE_2D, this.edgeAtlasTex);
      this.gl.texImage2D(this.gl.TEXTURE_2D, 0, this.gl.RGBA, this.gl.RGBA, this.gl.UNSIGNED_BYTE, edgeCanvas);
    }
  }

  protected getActiveOverlayLayers(cfg: StudioConfig = this.config): ActiveOverlayLayer[] {
    if (cfg.layers && cfg.layers.length > 0) {
      const enabled = cfg.layers.filter((layer) => layer.enabled);
      const hasSolo = enabled.some((layer) => layer.solo === true);
      const active = hasSolo ? enabled.filter((layer) => layer.solo === true) : enabled;
      return active.slice(0, 5);
    }
    if (cfg.overlay?.enabled) {
      return [cfg.overlay];
    }
    return [];
  }

  protected syncKineticText(force = false) {
    if (this.contextLost || !this.gl || !this.kineticTex) return;
    const needed =
      force ||
      this.config.scene === 'kinetic_text' ||
      this.getActiveOverlayLayers().some((layer) => layer.scene === 'kinetic_text');
    if (!needed) return;
    if (!force && this.config.kineticText === this.currentKineticText) {
      return;
    }
    this.currentKineticText = this.config.kineticText;
    const txtCanvas = buildKineticTextCanvas(this.config.kineticText);
    this.kineticWidth = txtCanvas.width;
    this.kineticHeight = txtCanvas.height;
    this.gl.bindTexture(this.gl.TEXTURE_2D, this.kineticTex);
    this.gl.texImage2D(this.gl.TEXTURE_2D, 0, this.gl.RGBA, this.gl.RGBA, this.gl.UNSIGNED_BYTE, txtCanvas);
  }

  /**
   * Text reveal (Piano v10 F5): draws one frame of the kinetic text glyph by glyph into the text
   * texture, or with `null` returns to the static text. Scenes without a reveal never call it, so
   * their path (`syncKineticText`) is unchanged. Exports call it from the baked step before
   * `renderDeterministicFrame`, live playback from `useKineticReveal`.
   */
  public setKineticRevealFrame(frames: readonly GlyphFrame[] | null): void {
    if (this.contextLost || !this.gl || !this.kineticTex) return;
    if (frames === null) {
      if (!this.kineticRevealActive) return;
      this.kineticRevealActive = false;
      this.syncKineticText(true);
      this.markDirty();
      return;
    }
    this.kineticRevealActive = true;
    const txtCanvas = buildKineticRevealCanvas(this.config.kineticText, frames);
    this.kineticWidth = txtCanvas.width;
    this.kineticHeight = txtCanvas.height;
    this.gl.bindTexture(this.gl.TEXTURE_2D, this.kineticTex);
    this.gl.texImage2D(this.gl.TEXTURE_2D, 0, this.gl.RGBA, this.gl.RGBA, this.gl.UNSIGNED_BYTE, txtCanvas);
    this.markDirty();
  }

  /**
   * Returns the 3D renderer, or null while the on-demand `vendor-3d` chunk is still downloading
   * (the load is started here; the engine re-renders as soon as it is ready).
   */
  protected ensureThreeRenderer(): ThreeModelRenderer | null {
    if (this.threeRenderer) return this.threeRenderer;
    const Ctor = threeModelModule.get();
    if (!Ctor) {
      void this.requestThreeRenderer();
      return null;
    }
    this.threeRenderer = new Ctor(768, 768);
    this.threeRenderer.onContextStateChange = (state) => {
      if (state === 'ok') this.markDirty(); // 3D context restored: redraw the layer
    };
    if (this.config.builtInSculpture && this.config.builtInSculpture !== 'cyber_humanoid') {
      (this.threeRenderer as unknown as ExtendedThreeModelRenderer).setBuiltInSculpture?.(
        this.config.builtInSculpture
      );
    }
    this.currentBuiltInSculpture = this.config.builtInSculpture ?? 'cyber_humanoid';
    if (this.sceneObjects3D.length > 0) {
      this.threeRenderer.syncSceneObjects(this.sceneObjects3D);
    }
    return this.threeRenderer;
  }

  protected requestThreeRenderer(): Promise<ThreeModelRenderer | null> {
    if (this.threeRenderer) return Promise.resolve(this.threeRenderer);
    if (this.threeLoadFailed || this.disposed) return Promise.resolve(null);
    if (!this.threeRequest) {
      this.threeRequest = threeModelModule.load().then(
        () => {
          this.threeRequest = null;
          if (this.disposed) return null;
          const tr = this.ensureThreeRenderer();
          this.markDirty();
          return tr;
        },
        (err: unknown) => {
          this.threeRequest = null;
          this.threeLoadFailed = true; // no retry on every frame; updateConfig re-arms it
          log.error('3D engine chunk failed to load', err);
          return null;
        }
      );
    }
    return this.threeRequest;
  }

  protected computeSceneFboSize(canvasW: number, canvasH: number, fullRes: boolean): [number, number] {
    if (fullRes) {
      const cap = Math.max(64, this.maxTextureSize);
      return [
        Math.max(64, Math.min(cap, Math.floor(canvasW))),
        Math.max(64, Math.min(cap, Math.floor(canvasH))),
      ];
    }
    return [
      Math.max(256, Math.min(1280, Math.floor(canvasW * 0.75))),
      Math.max(256, Math.min(1280, Math.floor(canvasH * 0.75))),
    ];
  }

  protected allocateSceneFBOs(fboW: number, fboH: number): void {
    this.destroyFBO(this.sceneFBO);
    this.destroyFBO(this.overlayFBO);
    this.destroyFBO(this.compositeFBOs[0]);
    this.destroyFBO(this.compositeFBOs[1]);
    this.destroyFBO(this.trailFBOs[0]);
    this.destroyFBO(this.trailFBOs[1]);
    this.lastCompositedFBO = null;

    this.sceneFBO = this.createFBO(fboW, fboH);
    this.overlayFBO = this.createFBO(fboW, fboH);
    this.compositeFBOs = [this.createFBO(fboW, fboH), this.createFBO(fboW, fboH)];
    this.trailFBOs = [this.createFBO(fboW, fboH), this.createFBO(fboW, fboH)];
  }

  /** Plain RGBA8 render target (never float): the transparent pass reads it back as bytes. */
  protected createByteFBO(width: number, height: number): FBO | null {
    const gl = this.gl;
    if (!gl) return null;
    const tex = this.createTexture();
    const fb = gl.createFramebuffer();
    if (!tex || !fb) {
      if (tex) gl.deleteTexture(tex);
      if (fb) gl.deleteFramebuffer(fb);
      return null;
    }
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, width, height, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    const complete = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    if (!complete) {
      gl.deleteFramebuffer(fb);
      gl.deleteTexture(tex);
      return null;
    }
    return { framebuffer: fb, texture: tex, width, height, isFloat: false };
  }

  protected estimateVramMb(): number {
    let bytes = this.canvas.width * this.canvas.height * 4 * 2;
    const addFbo = (fbo: FBO | null) => {
      if (fbo) bytes += fbo.width * fbo.height * (fbo.isFloat ? 8 : 4);
    };
    addFbo(this.sceneFBO);
    addFbo(this.overlayFBO);
    addFbo(this.compositeFBOs[0]);
    addFbo(this.compositeFBOs[1]);
    addFbo(this.trailFBOs[0]);
    addFbo(this.trailFBOs[1]);
    addFbo(this.bloomFBOs[0]);
    addFbo(this.bloomFBOs[1]);
    addFbo(this.fluidFBOs[0]);
    addFbo(this.fluidFBOs[1]);
    bytes += 512 * 1024 * 4 + 256 * 128 * 4;
    bytes += this.mediaWidth * this.mediaHeight * 4;
    bytes += this.kineticWidth * this.kineticHeight * 4;
    if (this.threeTex) {
      bytes += this.threeWidth * this.threeHeight * 4;
    }
    return Number((bytes / (1024 * 1024)).toFixed(1));
  }

  /**
   * Reads back the last composited scene (pre-trails, pre-ASCII) as 8-bit RGBA, converting
   * float targets. Leaves the default framebuffer bound. Null when there is nothing to read.
   */
  protected readCompositedScenePixels(): { pixels: Uint8Array; width: number; height: number } | null {
    const gl = this.gl;
    if (this.contextLost || !gl) return null;
    const sourceFBO = this.lastCompositedFBO ?? this.sceneFBO;
    if (!sourceFBO) return null;

    const { width, height, framebuffer, isFloat } = sourceFBO;
    const pixels = new Uint8Array(width * height * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, framebuffer);
    if (isFloat) {
      const floatPixels = new Float32Array(width * height * 4);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.FLOAT, floatPixels);
      for (let i = 0; i < floatPixels.length; i++) {
        pixels[i] = Math.max(0, Math.min(255, Math.round(floatPixels[i] * 255)));
      }
    } else {
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return { pixels, width, height };
  }

  /** Implemented by `AsciiWebGLEngine` (called by `initGL`). */
  public abstract resize(): void;
}
