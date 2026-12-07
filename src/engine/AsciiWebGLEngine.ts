import { PauseSources, isSettled, shouldSkipFrame } from './renderScheduler';
import { ASCII_RAMPS, hexToRgbNormalized } from '../data/presets';
import {
  AudioTarget,
  AudioTelemetry,
  BlendModeId,
  BuiltInSculptureId,
  CompositorLayer,
  GpuTelemetry,
  RenderStyleId,
  SceneId,
  SceneObject3D,
  StudioConfig,
} from '../types/studio';
import { AudioReactiveEngine, OfflineAudioBandFrame } from './AudioReactiveEngine';
import {
  buildEdgeGlyphAtlas,
  buildFillGlyphAtlas64,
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

const log = logger.scope('engine');

/** Label of the default sculpture; must equal SCULPTURE_LABELS.cyber_humanoid (unit-tested). */
export const DEFAULT_MODEL_LABEL = 'Cyber Humanoid (Built-in 3D)';

const SLIDER_DEFINE_RE =
  /^(\s*)#define\s+([A-Za-z_][A-Za-z0-9_]*)\s+([-+]?(?:\d+\.?\d*|\.\d+))\s*\/\/\s*@slider\b(.*)$/;

const BUILTIN_SHADER_UNIFORMS = new Set([
  'iTime',
  'iResolution',
  'iMouse',
  'u_audio',
  'iFrame',
]);

const SCENE_INDEX: Record<SceneId, number> = {
  humanoid_3d: 0,
  ribbons: 1,
  model_3d: 2,
  sdf_torus: 3,
  fluid_swirl: 4,
  curl_aurora: 5,
  topo_waves: 6,
  kinetic_text: 7,
  media_upload: 8,
};

const RENDER_STYLE_INDEX: Record<RenderStyleId, number> = {
  ascii: 0,
  halftone: 1,
  pixel: 2,
  atkinson: 3,
  braille_dots: 4,
};

const BLEND_MODE_INDEX: Record<BlendModeId, number> = {
  normal: 0,
  add: 1,
  screen: 2,
  difference: 3,
  mask: 4,
};

interface FBO {
  framebuffer: WebGLFramebuffer;
  texture: WebGLTexture;
  width: number;
  height: number;
  isFloat: boolean;
}

type ActiveOverlayLayer = Pick<
  CompositorLayer,
  'scene' | 'opacity' | 'blendMode' | 'scale' | 'speed'
>;

type Pick3DResult = {
  id: string;
  position?: [number, number, number];
  rotation?: [number, number, number];
  scale?: [number, number, number];
};

type ExtendedThreeModelRenderer = {
  setBuiltInSculpture?: (id: BuiltInSculptureId) => void;
  loadModelFromUrl?: (
    url: string,
    label?: string
  ) => Promise<string | { name: string; clips?: string[] }>;
  pickAndDrag3DObject?: (
    uvX: number,
    uvY: number,
    dx: number,
    dy: number,
    mode: 'translate' | 'rotate' | 'scale',
    selectedId: string | null
  ) => Pick3DResult | null;
};

export class AsciiWebGLEngine {
  private canvas: HTMLCanvasElement;
  private gl: WebGL2RenderingContext | WebGLRenderingContext | null;
  private isWebGL2 = false;
  private floatFboSupported = false;
  private floatLinearSupported = false;
  private contextLost = false;
  private wasRunningBeforeLoss = false;
  private quadBuf: WebGLBuffer | null = null;
  private uniformCache = new WeakMap<WebGLProgram, Map<string, WebGLUniformLocation | null>>();
  private attribCache = new WeakMap<WebGLProgram, number>();

  private sceneProg: WebGLProgram | null = null;
  private fluidProg: WebGLProgram | null = null;
  private compositeProg: WebGLProgram | null = null;
  private trailsProg: WebGLProgram | null = null;
  private bloomProg: WebGLProgram | null = null;
  private asciiProg: WebGLProgram | null = null;
  private customShaderProg: WebGLProgram | null = null;
  private compiledCustomCode = '';
  private compiledCustomSource = '';
  private customUniformDefaults: Record<string, number> = {};
  private customUniformValues: Record<string, number> = {};

  private sceneFBO: FBO | null = null;
  private overlayFBO: FBO | null = null;
  private compositeFBOs: [FBO | null, FBO | null] = [null, null];
  private lastCompositedFBO: FBO | null = null;
  private trailFBOs: [FBO | null, FBO | null] = [null, null];
  private trailPing = 0;
  private bloomFBOs: [FBO | null, FBO | null] = [null, null];
  private fluidFBOs: [FBO | null, FBO | null] = [null, null];
  private fluidPing = 0;

  private fillAtlasTex: WebGLTexture | null = null;
  private edgeAtlasTex: WebGLTexture | null = null;
  private mediaTex: WebGLTexture | null = null;
  private kineticTex: WebGLTexture | null = null;
  private threeTex: WebGLTexture | null = null;

  private mediaSource: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement | null = null;
  private mediaWidth = 1024;
  private mediaHeight = 512;
  private kineticWidth = 1024;
  private kineticHeight = 512;
  private threeWidth = 768;
  private threeHeight = 768;
  private hasUploadedMedia = false;

  private threeRenderer: ThreeModelRenderer | null = null;
  private threeRequest: Promise<ThreeModelRenderer | null> | null = null;
  private threeLoadFailed = false;
  private disposed = false;
  private sceneObjects3D: SceneObject3D[] = [];
  private currentBuiltInSculpture: BuiltInSculptureId | null = null;
  public readonly audioEngine: AudioReactiveEngine;
  private offlineAudioOverride: OfflineAudioBandFrame | null = null;

  private currentAtlasKey = '';
  private currentFontKey = '';
  private currentKineticText = '';
  private config: StudioConfig;

  private simTime = 0;
  private frameIndex = 0;
  private dpr = 1;
  private mouse = { x: 0.5, y: 0.5, sx: 0.5, sy: 0.5, vx: 0, vy: 0 };
  private orbit = { yaw: 0, pitch: 0, syaw: 0, spitch: 0 };
  private rafId = 0;
  private lastTs = 0;
  private fpsFrames = 0;
  private fpsTimer = 0;
  private telemetryFrames = 0;
  private telemetryTimer = 0;
  private telemetryFrameMsAcc = 0;
  private lastPassCount = 0;
  private readonly pauseSources = new PauseSources(false);
  private dirtyWhilePaused = true;

  // Per-frame state shared by the renderStep passes. Scalars and a reused object:
  // the passes must not allocate per frame on the hot path.
  private frameAudio: [number, number, number] = [0, 0, 0];
  private frameAudioLevel = 0;
  private readonly frameFx = { intensity: 0, scale: 0, bloom: 0, glitch: 0, rgbSplit: 0, kaleido: 0 };

  private onFps?: (fps: number) => void;
  private onAudioLevel?: (level: number) => void;
  private onTelemetry?: (t: GpuTelemetry) => void;

  /** Flags that the next frame may differ, so a paused engine must draw it once. */
  private markDirty(): void {
    this.dirtyWhilePaused = true;
  }

  /** Audio-reactive visuals and playing video/webcam change the frame without any API call. */
  private hasLiveSource(): boolean {
    if (this.config.audioReactive) return true;
    const m = this.mediaSource;
    return m instanceof HTMLVideoElement && !m.paused && !m.ended;
  }

  private applyPauseChange(): void {
    if (this.pauseSources.effective) {
      this.onTelemetry?.({
        fps: 0,
        frameMs: 0,
        passes: 0,
        width: this.canvas.width,
        height: this.canvas.height,
        vramMb: this.estimateVramMb(),
        pausedOffscreen: true,
      });
    } else {
      const now = performance.now();
      this.markDirty();
      this.lastTs = now;
      this.fpsFrames = 0;
      this.fpsTimer = now;
      this.telemetryFrames = 0;
      this.telemetryFrameMsAcc = 0;
      this.telemetryTimer = now;
    }
  }

  private readonly handleVisibilityChange = () => {
    if (typeof document !== 'undefined') {
      if (this.pauseSources.setDocumentHidden(document.hidden)) {
        this.applyPauseChange();
      }
    }
  };

  private readonly handleContextLost = (e: Event) => {
    e.preventDefault();
    this.contextLost = true;
    this.wasRunningBeforeLoss = this.rafId !== 0;
    this.stop();
  };

  private readonly handleContextRestored = () => {
    this.contextLost = false;
    this.markDirty();
    this.quadBuf = null;
    this.sceneProg = null;
    this.fluidProg = null;
    this.compositeProg = null;
    this.trailsProg = null;
    this.bloomProg = null;
    this.asciiProg = null;
    this.customShaderProg = null;
    this.compiledCustomCode = '';
    this.compiledCustomSource = '';
    this.sceneFBO = null;
    this.overlayFBO = null;
    this.compositeFBOs = [null, null];
    this.lastCompositedFBO = null;
    this.trailFBOs = [null, null];
    this.bloomFBOs = [null, null];
    this.fluidFBOs = [null, null];
    this.fillAtlasTex = null;
    this.edgeAtlasTex = null;
    this.mediaTex = null;
    this.kineticTex = null;
    this.threeTex = null;
    this.threeWidth = 768;
    this.threeHeight = 768;
    this.uniformCache = new WeakMap();
    this.attribCache = new WeakMap();

    this.currentAtlasKey = '';
    this.currentFontKey = '';
    this.currentKineticText = '';

    if (this.gl) {
      this.initGL();
      if (
        (this.mediaSource instanceof HTMLImageElement ||
          this.mediaSource instanceof HTMLCanvasElement) &&
        this.mediaTex
      ) {
        this.gl.bindTexture(this.gl.TEXTURE_2D, this.mediaTex);
        this.gl.texImage2D(
          this.gl.TEXTURE_2D,
          0,
          this.gl.RGBA,
          this.gl.RGBA,
          this.gl.UNSIGNED_BYTE,
          this.mediaSource
        );
      }
      if (this.config.customShader?.code && !this.customShaderProg) {
        const preservedUniforms = { ...this.customUniformValues };
        this.compileCustomShader(this.config.customShader.code);
        this.setCustomShaderUniforms(preservedUniforms);
      }
    }

    if (this.wasRunningBeforeLoss) {
      this.wasRunningBeforeLoss = false;
      this.start();
    }
  };

  constructor(
    canvas: HTMLCanvasElement,
    initialConfig: StudioConfig,
    onFps?: (fps: number) => void,
    onAudioLevel?: (level: number) => void,
    onTelemetry?: (t: GpuTelemetry) => void
  ) {
    this.canvas = canvas;
    this.config = { ...initialConfig };
    this.onFps = onFps;
    this.onAudioLevel = onAudioLevel;
    this.onTelemetry = onTelemetry;
    this.audioEngine = new AudioReactiveEngine();

    const contextAttrs: WebGLContextAttributes = {
      alpha: false,
      antialias: false,
      preserveDrawingBuffer: false,
      powerPreference: 'high-performance',
    };

    const gl2 = canvas.getContext('webgl2', contextAttrs);
    if (gl2) {
      this.gl = gl2;
      this.isWebGL2 = true;
    } else {
      this.gl = canvas.getContext('webgl', contextAttrs);
      this.isWebGL2 = false;
    }

    this.canvas.addEventListener('webglcontextlost', this.handleContextLost, false);
    this.canvas.addEventListener('webglcontextrestored', this.handleContextRestored, false);
    if (typeof document !== 'undefined') {
      this.pauseSources.setDocumentHidden(document.hidden);
      document.addEventListener('visibilitychange', this.handleVisibilityChange, false);
    }

    if (this.gl) {
      this.initGL();
    }
  }

  private detectCapabilities() {
    this.floatFboSupported = false;
    this.floatLinearSupported = false;
    if (!this.gl || !this.isWebGL2) return;
    const gl2 = this.gl as WebGL2RenderingContext;
    this.floatFboSupported = Boolean(gl2.getExtension('EXT_color_buffer_float'));
    this.floatLinearSupported = Boolean(gl2.getExtension('OES_texture_float_linear'));
  }

  private uLoc(prog: WebGLProgram, name: string): WebGLUniformLocation | null {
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

  private compileShader(type: number, src: string): WebGLShader | null {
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

  private createProgram(vsSrc: string, fsSrc: string): WebGLProgram | null {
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

  private parseGlslErrorLine(log: string, lineOffset: number): number | null {
    const match =
      log.match(/ERROR:\s*\d+:(\d+)/i) ||
      log.match(/\b\d+:(\d+)\s*[:(]/) ||
      log.match(/\bline\s+(\d+)/i);
    if (!match) return null;
    const rawLine = parseInt(match[1], 10);
    if (Number.isNaN(rawLine)) return null;
    return Math.max(1, rawLine - lineOffset);
  }

  private transformCustomShaderSliders(userCode: string): {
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
   * and hot-swaps the custom shader program while preserving the previous working program on error.
   * `#define NAME VAL // @slider ...` lines are promoted to live `uniform float NAME;` declarations
   * (preserving exact line count for accurate error line mapping) for 60 FPS zero-recompile scrubbing.
   */
  public compileCustomShader(code: string): {
    ok: boolean;
    error: string | null;
    line: number | null;
  } {
    const gl = this.gl;
    if (!gl || this.contextLost) {
      return { ok: false, error: 'WebGL context is not initialized.', line: null };
    }

    this.markDirty();
    const { transformedCode, defaults } = this.transformCustomShaderSliders(code);

    // Zero-recompile fast path when only @slider numeric defaults changed
    if (this.customShaderProg && transformedCode === this.compiledCustomSource) {
      this.compiledCustomCode = code;
      this.customUniformDefaults = defaults;
      for (const [name, val] of Object.entries(defaults)) {
        this.customUniformValues[name] = val;
      }
      return { ok: true, error: null, line: null };
    }

    const { source, lineOffset } = buildCustomGlslFragmentShader(transformedCode);

    const vs = gl.createShader(gl.VERTEX_SHADER);
    const fs = gl.createShader(gl.FRAGMENT_SHADER);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return { ok: false, error: 'Failed to allocate WebGL shader objects.', line: null };
    }

    gl.shaderSource(vs, VERT_SHADER);
    gl.compileShader(vs);
    if (!gl.getShaderParameter(vs, gl.COMPILE_STATUS)) {
      const vsLog = (gl.getShaderInfoLog(vs) || 'Vertex shader compile error').trim();
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return { ok: false, error: vsLog, line: null };
    }

    gl.shaderSource(fs, source);
    gl.compileShader(fs);
    if (!gl.getShaderParameter(fs, gl.COMPILE_STATUS)) {
      const fsLog = (gl.getShaderInfoLog(fs) || 'Fragment shader compile error').trim();
      const mappedLine = this.parseGlslErrorLine(fsLog, lineOffset);
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return { ok: false, error: fsLog, line: mappedLine };
    }

    const prog = gl.createProgram();
    if (!prog) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return { ok: false, error: 'Failed to create WebGL program.', line: null };
    }

    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    gl.deleteShader(vs);
    gl.deleteShader(fs);

    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const linkLog = (gl.getProgramInfoLog(prog) || 'GLSL program link error').trim();
      gl.deleteProgram(prog);
      return { ok: false, error: linkLog, line: null };
    }

    if (this.customShaderProg) {
      gl.deleteProgram(this.customShaderProg);
    }
    this.customShaderProg = prog;
    this.compiledCustomCode = code;
    this.compiledCustomSource = transformedCode;
    this.customUniformDefaults = defaults;
    this.customUniformValues = { ...defaults };
    return { ok: true, error: null, line: null };
  }

  private createTexture(): WebGLTexture | null {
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

  private createFBO(width: number, height: number): FBO | null {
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

  private destroyFBO(fbo: FBO | null) {
    if (!fbo || !this.gl) return;
    this.gl.deleteFramebuffer(fbo.framebuffer);
    this.gl.deleteTexture(fbo.texture);
  }

  private initGL() {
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

  private bindQuad(prog: WebGLProgram) {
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

  private getActiveRampString(): string {
    if (this.config.rampId === 'custom') {
      return normalizeRamp64(this.config.customRamp);
    }
    return normalizeRamp64(ASCII_RAMPS[this.config.rampId].chars);
  }

  private syncAtlases() {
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

  private getActiveOverlayLayers(cfg: StudioConfig = this.config): ActiveOverlayLayer[] {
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

  private syncKineticText(force = false) {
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
   * Returns the 3D renderer, or null while the on-demand `vendor-3d` chunk is still downloading
   * (the load is started here; the engine re-renders as soon as it is ready).
   */
  private ensureThreeRenderer(): ThreeModelRenderer | null {
    if (this.threeRenderer) return this.threeRenderer;
    const Ctor = threeModelModule.get();
    if (!Ctor) {
      void this.requestThreeRenderer();
      return null;
    }
    this.threeRenderer = new Ctor(768, 768);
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

  private requestThreeRenderer(): Promise<ThreeModelRenderer | null> {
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

  /**
   * Resolves once every on-demand asset the current config needs is ready (today: the 3D engine
   * chunk for `model_3d`, on the base scene or any active layer). Await it before any export, bake
   * or capture so the first frames are not rendered without the 3D layer (ADR-007). Resolves
   * immediately when nothing is needed; rejects if the chunk cannot be loaded (never continues silently).
   */
  public async whenAssetsReady(): Promise<void> {
    const needs3D =
      this.config.scene === 'model_3d' ||
      this.getActiveOverlayLayers().some((layer) => layer.scene === 'model_3d');
    if (!needs3D || this.threeRenderer) return;
    this.threeLoadFailed = false; // an explicit export retries a previously failed load
    const tr = await this.requestThreeRenderer();
    if (!tr && !this.disposed) throw new Error('3D engine is not available: cannot render the 3D scene.');
  }

  public setBuiltInSculpture(id: BuiltInSculptureId): void {
    this.config.builtInSculpture = id;
    // Without a renderer yet, the sculpture is applied from config when the renderer is created.
    if (this.threeRenderer) {
      this.currentBuiltInSculpture = id;
      (this.threeRenderer as unknown as ExtendedThreeModelRenderer).setBuiltInSculpture?.(id);
    }
    this.markDirty();
  }

  public async load3DModel(file: File): Promise<{ name: string; clips: string[] }> {
    this.threeLoadFailed = false;
    const tr = await this.requestThreeRenderer();
    if (!tr) throw new Error('3D engine is not available.');
    try {
      const name = await tr.loadModelFile(file);
      return { name, clips: tr.getAnimationClipNames() };
    } finally {
      this.markDirty();
    }
  }

  public async loadModelFromUrl(
    url: string,
    label?: string
  ): Promise<{ name: string; clips: string[] }> {
    this.threeLoadFailed = false;
    const tr = await this.requestThreeRenderer();
    if (!tr) throw new Error('3D engine is not available.');
    const ext = tr as unknown as ExtendedThreeModelRenderer;
    if (typeof ext.loadModelFromUrl !== 'function') {
      throw new Error('URL 3D model loading is not available on ThreeModelRenderer.');
    }
    try {
      const result = await ext.loadModelFromUrl(url, label);
      if (typeof result === 'string') {
        return { name: result, clips: tr.getAnimationClipNames() };
      }
      return {
        name: result?.name || label || tr.modelName,
        clips: result?.clips ?? tr.getAnimationClipNames(),
      };
    } finally {
      this.markDirty();
    }
  }

  public pickAndDrag3DObject(
    uvX: number,
    uvY: number,
    dx: number,
    dy: number,
    mode: 'translate' | 'rotate' | 'scale',
    selectedId: string | null
  ): {
    id: string;
    position?: [number, number, number];
    rotation?: [number, number, number];
    scale?: [number, number, number];
  } | null {
    if (!this.threeRenderer) return null;
    const ext = this.threeRenderer as unknown as ExtendedThreeModelRenderer;
    this.markDirty();
    return ext.pickAndDrag3DObject?.(uvX, uvY, dx, dy, mode, selectedId) ?? null;
  }

  public setGizmoState(
    selectedId: string | null,
    mode: 'off' | 'translate' | 'rotate' | 'scale'
  ): void {
    this.threeRenderer?.setGizmoState(selectedId, mode);
    this.markDirty();
  }

  public pickGizmoAxis(ndcX: number, ndcY: number): 'x' | 'y' | 'z' | null {
    return this.threeRenderer?.pickGizmoAxis(ndcX, ndcY) ?? null;
  }

  public setGizmoActiveAxis(axis: 'x' | 'y' | 'z' | null): void {
    this.threeRenderer?.setGizmoActiveAxis(axis);
    this.markDirty();
  }

  public applyViewportGizmoDrag(
    selectedId: string,
    dx: number,
    dy: number,
    mode: 'translate' | 'rotate' | 'scale',
    currentObj: SceneObject3D,
    axis?: 'x' | 'y' | 'z' | null
  ): Partial<SceneObject3D> | null {
    if (!this.threeRenderer) return null;
    this.markDirty();
    return this.threeRenderer.applyViewportGizmoDrag(selectedId, dx, dy, mode, currentObj, axis);
  }

  public reset3DModel(): { name: string; clips: string[] } {
    this.currentBuiltInSculpture = 'cyber_humanoid';
    this.markDirty();
    // Nothing loaded yet means nothing to reset: a new renderer starts as the default humanoid.
    if (!this.threeRenderer) return { name: DEFAULT_MODEL_LABEL, clips: [] };
    this.threeRenderer.resetToDefaultHumanoid();
    return { name: this.threeRenderer.modelName, clips: this.threeRenderer.getAnimationClipNames() };
  }

  public selectAnimationClip(index: number) {
    this.threeRenderer?.selectAnimationClip(index);
    this.markDirty();
  }

  public syncSceneObjects3D(objects: SceneObject3D[]) {
    this.sceneObjects3D = objects;
    this.markDirty();
    if (this.threeRenderer) {
      this.threeRenderer.syncSceneObjects(objects);
    }
  }

  public setMediaElement(
    el: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement | null,
    width = 1024,
    height = 512
  ) {
    this.mediaSource = el;
    this.mediaWidth = Math.max(1, width);
    this.mediaHeight = Math.max(1, height);
    this.hasUploadedMedia = Boolean(el);
    this.markDirty();
    if (
      !this.contextLost &&
      (el instanceof HTMLImageElement || el instanceof HTMLCanvasElement) &&
      this.gl &&
      this.mediaTex
    ) {
      this.gl.bindTexture(this.gl.TEXTURE_2D, this.mediaTex);
      this.gl.texImage2D(this.gl.TEXTURE_2D, 0, this.gl.RGBA, this.gl.RGBA, this.gl.UNSIGNED_BYTE, el);
    }
  }

  public setOfflineAudioOverride(
    bands: { bass: number; mid: number; treble: number; level: number; beat: number } | null
  ): void {
    this.markDirty();
    if (!bands) {
      this.offlineAudioOverride = null;
      return;
    }
    this.offlineAudioOverride = {
      bass: Number.isFinite(bands.bass) ? Math.max(0, bands.bass) : 0,
      mid: Number.isFinite(bands.mid) ? Math.max(0, bands.mid) : 0,
      treble: Number.isFinite(bands.treble) ? Math.max(0, bands.treble) : 0,
      level: Number.isFinite(bands.level) ? Math.max(0, bands.level) : 0,
      beat: Number.isFinite(bands.beat) ? Math.max(0, bands.beat) : 0,
    };
  }

  /** UI-level pause: true while Paint / a fullscreen modal covers the viewport. Independent of tab visibility. */
  public setPausedOffscreen(paused: boolean) {
    if (this.pauseSources.setUiCovered(paused)) {
      this.applyPauseChange();
    }
  }

  public setSimTime(t: number): void {
    this.simTime = Number.isFinite(t) ? t : 0;
    this.markDirty();
  }

  public getSimTime(): number {
    return this.simTime;
  }

  public getAudioTelemetry(): AudioTelemetry {
    return this.audioEngine.getTelemetry();
  }

  private getEffectiveTime(): number {
    if (!this.config.seamlessLoop) return this.simTime;
    const period = Math.max(2, this.config.loopDuration || 6);
    const phase = ((this.simTime % period) + period) % period;
    return period * 0.5 * (1 - Math.cos((2 * Math.PI * phase) / period));
  }

  public updateConfig(next: StudioConfig) {
    const prevSculpture = this.config.builtInSculpture;
    this.config = { ...next };
    this.markDirty();
    this.syncAtlases();

    const activeLayers = this.getActiveOverlayLayers(next);

    if (
      next.scene === 'model_3d' ||
      activeLayers.some((layer) => layer.scene === 'model_3d')
    ) {
      this.threeLoadFailed = false;
      this.ensureThreeRenderer();
    }

    if (
      next.builtInSculpture &&
      (next.builtInSculpture !== prevSculpture ||
        (this.threeRenderer && next.builtInSculpture !== this.currentBuiltInSculpture))
    ) {
      this.setBuiltInSculpture(next.builtInSculpture);
    }

    if (
      next.scene === 'kinetic_text' ||
      activeLayers.some((layer) => layer.scene === 'kinetic_text')
    ) {
      this.syncKineticText(next.kineticText !== this.currentKineticText);
    }

    if (
      next.customShader?.enabled &&
      next.customShader.code &&
      (!this.customShaderProg || next.customShader.code !== this.compiledCustomCode)
    ) {
      this.compileCustomShader(next.customShader.code);
    }
  }

  public setPointer(normX: number, normY: number) {
    this.mouse.x = Math.min(1, Math.max(0, normX));
    this.mouse.y = Math.min(1, Math.max(0, normY));
    this.markDirty();
  }

  public addOrbitDelta(deltaYaw: number, deltaPitch: number) {
    this.orbit.yaw += deltaYaw;
    this.orbit.pitch = Math.max(-0.85, Math.min(0.85, this.orbit.pitch + deltaPitch));
    this.markDirty();
  }

  public getOrbit(): { yaw: number; pitch: number } {
    return { yaw: this.orbit.yaw, pitch: this.orbit.pitch };
  }

  public setOrbit(yaw: number, pitch: number) {
    this.orbit.yaw = yaw;
    this.orbit.pitch = Math.max(-0.85, Math.min(0.85, pitch));
    this.orbit.syaw = yaw;
    this.orbit.spitch = this.orbit.pitch;
    this.markDirty();
  }

  public resetOrbit() {
    this.orbit.yaw = 0;
    this.orbit.pitch = 0;
    this.markDirty();
  }

  public resize() {
    if (!this.gl || this.contextLost) return;
    const rect = this.canvas.getBoundingClientRect();
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.max(64, Math.floor(rect.width * this.dpr));
    const h = Math.max(64, Math.floor(rect.height * this.dpr));

    if (this.canvas.width === w && this.canvas.height === h && this.sceneFBO) return;

    this.markDirty();
    this.canvas.width = w;
    this.canvas.height = h;

    const fboW = Math.max(256, Math.min(1280, Math.floor(w * 0.75)));
    const fboH = Math.max(256, Math.min(1280, Math.floor(h * 0.75)));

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

    if (!this.bloomFBOs[0]) {
      this.bloomFBOs = [this.createFBO(320, 320), this.createFBO(320, 320)];
    }
    if (!this.fluidFBOs[0]) {
      this.fluidFBOs = [this.createFBO(512, 512), this.createFBO(512, 512)];
    }
  }

  public start() {
    if (this.rafId) return;
    this.markDirty();
    this.lastTs = performance.now();
    this.fpsTimer = this.lastTs;
    this.telemetryTimer = this.lastTs;
    const loop = (now: number) => {
      const dt = Math.min((now - this.lastTs) * 0.001, 0.05);
      this.lastTs = now;
      this.renderStep(dt, now, true);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  public stop() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
  }

  /**
   * Deterministic offline frame render for frame-accurate MP4/GIF Broadcast Export.
   */
  public renderDeterministicFrame(dt: number) {
    this.renderStep(dt, performance.now(), false);
    this.markDirty();
  }

  public dispose() {
    this.disposed = true;
    this.stop();
    this.canvas.removeEventListener('webglcontextlost', this.handleContextLost, false);
    this.canvas.removeEventListener('webglcontextrestored', this.handleContextRestored, false);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange, false);
    }
    this.audioEngine.dispose();
    this.threeRenderer?.dispose();
    if (!this.gl) return;
    this.destroyFBO(this.sceneFBO);
    this.destroyFBO(this.overlayFBO);
    this.destroyFBO(this.compositeFBOs[0]);
    this.destroyFBO(this.compositeFBOs[1]);
    this.destroyFBO(this.trailFBOs[0]);
    this.destroyFBO(this.trailFBOs[1]);
    this.destroyFBO(this.bloomFBOs[0]);
    this.destroyFBO(this.bloomFBOs[1]);
    this.destroyFBO(this.fluidFBOs[0]);
    this.destroyFBO(this.fluidFBOs[1]);
    this.compositeFBOs = [null, null];
    this.lastCompositedFBO = null;
    if (this.fillAtlasTex) this.gl.deleteTexture(this.fillAtlasTex);
    if (this.edgeAtlasTex) this.gl.deleteTexture(this.edgeAtlasTex);
    if (this.mediaTex) this.gl.deleteTexture(this.mediaTex);
    if (this.kineticTex) this.gl.deleteTexture(this.kineticTex);
    if (this.threeTex) this.gl.deleteTexture(this.threeTex);
    if (this.sceneProg) this.gl.deleteProgram(this.sceneProg);
    if (this.fluidProg) this.gl.deleteProgram(this.fluidProg);
    if (this.compositeProg) this.gl.deleteProgram(this.compositeProg);
    if (this.trailsProg) this.gl.deleteProgram(this.trailsProg);
    if (this.bloomProg) this.gl.deleteProgram(this.bloomProg);
    if (this.asciiProg) this.gl.deleteProgram(this.asciiProg);
    if (this.customShaderProg) this.gl.deleteProgram(this.customShaderProg);
    if (this.quadBuf) this.gl.deleteBuffer(this.quadBuf);
    this.threeTex = null;
  }

  private estimateVramMb(): number {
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

  private renderScenePass(
    targetFBO: FBO,
    sceneId: SceneId,
    timeVal: number,
    scaleVal: number,
    intensityVal: number,
    audio: [number, number, number],
    effKaleido: number,
    includeParticles: boolean
  ) {
    const gl = this.gl!;
    const prog = this.sceneProg!;
    let activeMediaTex: WebGLTexture | null;
    let activeMediaW: number;
    let activeMediaH: number;
    if (sceneId === 'model_3d') {
      activeMediaTex = this.threeTex;
      activeMediaW = this.threeWidth;
      activeMediaH = this.threeHeight;
    } else if (sceneId === 'kinetic_text') {
      activeMediaTex = this.kineticTex;
      activeMediaW = this.kineticWidth;
      activeMediaH = this.kineticHeight;
    } else {
      activeMediaTex = this.mediaTex;
      activeMediaW = this.mediaWidth;
      activeMediaH = this.mediaHeight;
    }

    gl.bindFramebuffer(gl.FRAMEBUFFER, targetFBO.framebuffer);
    gl.viewport(0, 0, targetFBO.width, targetFBO.height);
    gl.useProgram(prog);
    this.bindQuad(prog);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.fluidFBOs[this.fluidPing]?.texture || activeMediaTex);
    gl.uniform1i(this.uLoc(prog, 'u_fluidTex'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, activeMediaTex);
    gl.uniform1i(this.uLoc(prog, 'u_mediaTex'), 1);

    gl.uniform2f(this.uLoc(prog, 'u_resolution'), targetFBO.width, targetFBO.height);
    gl.uniform1f(this.uLoc(prog, 'u_time'), timeVal);
    gl.uniform2f(this.uLoc(prog, 'u_mouse'), this.mouse.sx, this.mouse.sy);
    gl.uniform2f(this.uLoc(prog, 'u_orbit'), this.orbit.syaw, this.orbit.spitch);
    gl.uniform3f(this.uLoc(prog, 'u_audio'), audio[0], audio[1], audio[2]);
    gl.uniform1i(this.uLoc(prog, 'u_scene'), SCENE_INDEX[sceneId]);
    gl.uniform1f(this.uLoc(prog, 'u_intensity'), intensityVal);
    gl.uniform1f(this.uLoc(prog, 'u_scale'), scaleVal);
    gl.uniform2f(this.uLoc(prog, 'u_mediaSize'), activeMediaW, activeMediaH);
    gl.uniform1f(this.uLoc(prog, 'u_hasMedia'), this.hasUploadedMedia ? 1.0 : 0.0);

    gl.uniform1f(this.uLoc(prog, 'u_waveWarp'), this.config.waveWarp);
    gl.uniform1f(this.uLoc(prog, 'u_kaleidoscope'), effKaleido);
    gl.uniform1f(this.uLoc(prog, 'u_twist'), this.config.twist);
    gl.uniform1f(this.uLoc(prog, 'u_mirrorX'), this.config.mirrorX ? 1.0 : 0.0);
    gl.uniform1f(this.uLoc(prog, 'u_mirrorY'), this.config.mirrorY ? 1.0 : 0.0);
    gl.uniform1f(this.uLoc(prog, 'u_particles'), includeParticles ? this.config.particles : 0.0);
    gl.uniform4f(
      this.uLoc(prog, 'u_pose'),
      this.config.pose.headYaw,
      this.config.pose.armsRaise,
      this.config.pose.torsoTwist,
      this.config.pose.haloSpeed
    );
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  private renderStep(dt: number, now = performance.now(), trackFps = false) {
    if (trackFps && this.pauseSources.effective) {
      this.reportPausedTelemetry(now);
      return;
    }
    if (!this.isPipelineReady()) return;

    const tx = this.config.interactive ? this.mouse.x : 0.5;
    const ty = this.config.interactive ? this.mouse.y : 0.5;
    if (this.shouldSkipIdleFrame(trackFps, tx, ty)) return;

    const frameStart = performance.now();
    let passes = 0;

    const effectiveTime = this.prepareFrameInputs(dt, trackFps, tx, ty);

    const canComposite = Boolean(
      this.overlayFBO && this.compositeFBOs[0] && this.compositeFBOs[1] && this.compositeProg
    );
    const activeLayers = canComposite ? this.getActiveOverlayLayers() : [];
    const useCustomShader = Boolean(this.config.customShader?.enabled && this.customShaderProg);

    // Sources (3D canvas, live video) + PASS 0: fluid ping-pong step
    passes += this.renderSourcePasses(useCustomShader, activeLayers, effectiveTime, dt, trackFps);

    // PASS 1: Base Layer (Live Custom GLSL Shader OR Active Procedural/3D/Media Scene) -> sceneFBO
    this.renderBaseLayerPass(useCustomShader, effectiveTime);
    passes++;

    // PASS 1B & 1C: N-Layer Stack Compositor (up to 5 overlay layers via ping-pong compositeFBOs)
    passes += this.compositeOverlayLayers(this.sceneFBO!, activeLayers, effectiveTime);
    const compositedSceneTex = this.lastCompositedFBO!.texture;

    // PASS 2: Motion Trails / Afterimage + Temporal Anti-Flicker Ping-Pong
    const finalSceneTex = this.renderTrailsPass(compositedSceneTex);
    passes++;

    // PASS 3: Dual-Pass Separable Unreal Bloom (Extract+H -> V)
    const bloomTex = this.renderBloomPasses(finalSceneTex);
    passes += 2;

    // PASS 4: Master Multi-Style Renderer (ASCII HD 64 / Halftone / Pixel / Atkinson / Braille)
    this.renderMasterPass(finalSceneTex, bloomTex, effectiveTime);
    passes++;
    this.lastPassCount = passes;
    this.frameIndex++;

    const frameMs = performance.now() - frameStart;

    if (trackFps) {
      this.reportFrameTelemetry(now, frameMs);
    }
  }

  /**
   * Guard: a live context plus every program and FBO the mandatory passes use. The passes
   * below rely on this check for their non-null assertions.
   */
  private isPipelineReady(): boolean {
    return !(
      this.contextLost ||
      !this.gl ||
      !this.sceneProg ||
      !this.fluidProg ||
      !this.trailsProg ||
      !this.bloomProg ||
      !this.asciiProg ||
      !this.sceneFBO ||
      !this.trailFBOs[0] ||
      !this.trailFBOs[1] ||
      !this.bloomFBOs[0] ||
      !this.bloomFBOs[1]
    );
  }

  /** Zero idle GPU burn when the user paused playback and orbit/pointer damping has settled. */
  private shouldSkipIdleFrame(trackFps: boolean, tx: number, ty: number): boolean {
    return shouldSkipFrame({
      trackFps,
      playing: this.config.playing,
      dirty: this.dirtyWhilePaused,
      settled: isSettled([
        [this.orbit.syaw, this.orbit.yaw],
        [this.orbit.spitch, this.orbit.pitch],
        [this.mouse.sx, tx],
        [this.mouse.sy, ty],
      ]),
      liveSource: this.hasLiveSource(),
    });
  }

  /**
   * Input stage: advances the clock, damps pointer/orbit, samples audio (reporting the level
   * every third live frame) and computes the audio-routed effective params.
   * Returns the effective (loop-remapped) time for this frame.
   */
  private prepareFrameInputs(dt: number, trackFps: boolean, tx: number, ty: number): number {
    this.advanceSimClock(dt, trackFps);
    const effectiveTime = this.getEffectiveTime();
    this.dampPointerAndOrbit(dt, tx, ty);

    this.sampleFrameAudio(dt);
    if (trackFps && this.onAudioLevel && this.fpsFrames % 3 === 0) {
      this.onAudioLevel(this.frameAudioLevel);
    }

    this.computeEffectiveParams();
    return effectiveTime;
  }

  /**
   * Source stage: refreshes the 3D canvas and live video textures and steps the fluid
   * simulation when a base or overlay layer uses them. Returns the passes drawn (0 or 1).
   */
  private renderSourcePasses(
    useCustomShader: boolean,
    activeLayers: ActiveOverlayLayer[],
    effectiveTime: number,
    dt: number,
    trackFps: boolean
  ): number {
    if (this.sceneInUse('model_3d', useCustomShader, activeLayers)) {
      this.updateThreeSource(effectiveTime, dt, trackFps);
    }
    if (this.sceneInUse('media_upload', useCustomShader, activeLayers)) {
      this.uploadLiveVideoFrame();
    }
    if (
      this.sceneInUse('fluid_swirl', useCustomShader, activeLayers) &&
      this.fluidFBOs[0] &&
      this.fluidFBOs[1]
    ) {
      this.renderFluidPass(effectiveTime);
      return 1;
    }
    return 0;
  }

  /** PASS 1: base layer into sceneFBO, either the live custom GLSL shader or the active scene. */
  private renderBaseLayerPass(useCustomShader: boolean, effectiveTime: number): void {
    const sceneFBO = this.sceneFBO!;
    if (useCustomShader && this.customShaderProg) {
      this.renderCustomShaderPass(sceneFBO, this.customShaderProg, effectiveTime);
      return;
    }
    const fx = this.frameFx;
    this.renderScenePass(
      sceneFBO,
      this.config.scene,
      effectiveTime,
      fx.scale,
      fx.intensity,
      this.frameAudio,
      fx.kaleido,
      true
    );
  }


  /** Simulation clock: advances for deterministic frames or while playing; a paused live frame clears the dirty flag. */
  private advanceSimClock(dt: number, trackFps: boolean): void {
    if (this.config.playing || !trackFps) {
      this.simTime += dt * this.config.speed;
    } else {
      this.dirtyWhilePaused = false;
    }
  }

  /** Exponential damping of pointer (with velocity) and orbit toward their targets. */
  private dampPointerAndOrbit(dt: number, tx: number, ty: number): void {
    const damp = 1 - Math.exp(-dt * 6.5);
    const prevSx = this.mouse.sx;
    const prevSy = this.mouse.sy;
    this.mouse.sx += (tx - this.mouse.sx) * damp;
    this.mouse.sy += (ty - this.mouse.sy) * damp;
    this.mouse.vx = this.mouse.sx - prevSx;
    this.mouse.vy = this.mouse.sy - prevSy;

    this.orbit.syaw += (this.orbit.yaw - this.orbit.syaw) * damp;
    this.orbit.spitch += (this.orbit.pitch - this.orbit.spitch) * damp;
  }

  /**
   * Samples the audio FFT (or consumes the deterministic offline override when exporting)
   * into frameAudio / frameAudioLevel. Allocates exactly what the inline code did.
   */
  private sampleFrameAudio(dt: number): void {
    if (this.offlineAudioOverride) {
      const safeGain =
        Number.isFinite(this.config.audioGain) && this.config.audioGain >= 0
          ? this.config.audioGain
          : 1.0;
      const o = this.offlineAudioOverride;
      const bass = Math.min(1.5, o.bass * safeGain);
      const mid = Math.min(1.5, o.mid * safeGain);
      const treble = Math.min(1.5, o.treble * safeGain);
      this.frameAudio = [bass, mid, treble];
      this.frameAudioLevel = Math.min(1, Math.max(o.level * safeGain, o.beat * 0.5));
    } else if (this.config.audioReactive) {
      const audio = this.audioEngine.sample(this.config.audioGain, dt);
      this.frameAudio = audio;
      this.frameAudioLevel = Math.min(1, audio[0] * 0.65 + audio[1] * 0.35);
    } else {
      this.frameAudio = [0, 0, 0];
      this.frameAudioLevel = 0;
    }
  }

  /** Sum of the audio bands routed to `target` for the current frame. */
  private routedAudio(target: AudioTarget): number {
    const audio = this.frameAudio;
    let sum = 0;
    if (this.config.audioRouting.bass === target) sum += audio[0];
    if (this.config.audioRouting.mid === target) sum += audio[1];
    if (this.config.audioRouting.treble === target) sum += audio[2];
    return sum;
  }

  /** Config values boosted by routed audio and clamped, written into the reused frameFx. */
  private computeEffectiveParams(): void {
    const fx = this.frameFx;
    fx.intensity = Math.min(2.6, this.config.intensity + this.routedAudio('intensity') * 0.65);
    fx.scale = Math.min(2.4, this.config.scale + this.routedAudio('scale') * 0.35);
    fx.bloom = Math.min(1.3, this.config.bloom + this.routedAudio('bloom') * 0.55);
    fx.glitch = Math.min(1.0, this.config.glitch + this.routedAudio('glitch') * 0.65);
    fx.rgbSplit = Math.min(1.0, this.config.rgbSplit + this.routedAudio('rgbSplit') * 0.6);
    fx.kaleido =
      this.config.kaleidoscope >= 2
        ? this.config.kaleidoscope
        : this.routedAudio('kaleidoscope') > 0.35
          ? 6
          : 0;
  }

  /** True when `scene` feeds the base layer (unless a custom shader replaces it) or any active overlay layer. */
  private sceneInUse(
    scene: SceneId,
    useCustomShader: boolean,
    activeLayers: ActiveOverlayLayer[]
  ): boolean {
    if (!useCustomShader && this.config.scene === scene) return true;
    for (let i = 0; i < activeLayers.length; i++) {
      if (activeLayers[i].scene === scene) return true;
    }
    return false;
  }

  /**
   * Source: renders the Three.js 3D Studio canvas into its dedicated threeTex (avoids a
   * mediaTex collision). Starts the lazy chunk load on first use (ADR-007).
   */
  private updateThreeSource(effectiveTime: number, dt: number, trackFps: boolean): void {
    const gl = this.gl!;
    if (!this.threeRenderer) {
      this.ensureThreeRenderer();
    }
    if (!this.threeRenderer || !this.threeTex) return;
    this.threeRenderer.render(
      effectiveTime,
      this.config.playing || !trackFps ? dt * this.config.speed : 0,
      this.orbit.syaw,
      this.orbit.spitch,
      this.frameFx.scale,
      this.frameFx.intensity,
      this.frameAudio,
      this.config.pose,
      this.frameAudioLevel,
      this.config.pbrEnvironment ?? true,
      this.config.vrmLipSync ?? true
    );
    this.threeWidth = this.threeRenderer.canvas.width;
    this.threeHeight = this.threeRenderer.canvas.height;
    gl.bindTexture(gl.TEXTURE_2D, this.threeTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.threeRenderer.canvas);
  }

  /** Source: uploads the current live video/webcam frame into mediaTex once it has data. */
  private uploadLiveVideoFrame(): void {
    const gl = this.gl!;
    if (
      !(
        this.mediaSource instanceof HTMLVideoElement &&
        this.mediaSource.readyState >= 2 &&
        this.mediaTex
      )
    ) {
      return;
    }
    this.mediaWidth = this.mediaSource.videoWidth || this.mediaWidth;
    this.mediaHeight = this.mediaSource.videoHeight || this.mediaHeight;
    gl.bindTexture(gl.TEXTURE_2D, this.mediaTex);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, this.mediaSource);
  }

  /** PASS 0: one fluid simulation step, ping-ponging fluidFBOs (both must exist). */
  private renderFluidPass(effectiveTime: number): void {
    const gl = this.gl!;
    const prog = this.fluidProg!;
    const audio = this.frameAudio;
    const readFBO = this.fluidFBOs[this.fluidPing]!;
    const writeFBO = this.fluidFBOs[1 - this.fluidPing]!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, writeFBO.framebuffer);
    gl.viewport(0, 0, writeFBO.width, writeFBO.height);
    gl.useProgram(prog);
    this.bindQuad(prog);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, readFBO.texture);
    gl.uniform1i(this.uLoc(prog, 'u_prev'), 0);
    gl.uniform2f(this.uLoc(prog, 'u_resolution'), writeFBO.width, writeFBO.height);
    gl.uniform1f(this.uLoc(prog, 'u_time'), effectiveTime);
    gl.uniform2f(this.uLoc(prog, 'u_mouse'), this.mouse.sx, this.mouse.sy);
    gl.uniform2f(this.uLoc(prog, 'u_mouseVel'), this.mouse.vx, this.mouse.vy);
    gl.uniform1f(this.uLoc(prog, 'u_intensity'), this.frameFx.intensity);
    gl.uniform1f(this.uLoc(prog, 'u_scale'), this.frameFx.scale);
    gl.uniform3f(this.uLoc(prog, 'u_audio'), audio[0], audio[1], audio[2]);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.fluidPing = 1 - this.fluidPing;
  }

  /** PASS 1 (custom GLSL): Shadertoy-style uniforms plus @slider uniforms into the scene target. */
  private renderCustomShaderPass(target: FBO, prog: WebGLProgram, effectiveTime: number): void {
    const gl = this.gl!;
    const audio = this.frameAudio;
    gl.bindFramebuffer(gl.FRAMEBUFFER, target.framebuffer);
    gl.viewport(0, 0, target.width, target.height);
    gl.useProgram(prog);
    this.bindQuad(prog);
    gl.uniform1f(this.uLoc(prog, 'iTime'), effectiveTime);
    gl.uniform2f(this.uLoc(prog, 'iResolution'), target.width, target.height);
    gl.uniform4f(
      this.uLoc(prog, 'iMouse'),
      this.mouse.sx * target.width,
      this.mouse.sy * target.height,
      this.mouse.x * target.width,
      this.mouse.y * target.height
    );
    gl.uniform3f(this.uLoc(prog, 'u_audio'), audio[0], audio[1], audio[2]);
    gl.uniform1f(this.uLoc(prog, 'iFrame'), this.frameIndex);
    for (const [name, defaultVal] of Object.entries(this.customUniformDefaults)) {
      const loc = this.uLoc(prog, name);
      if (loc !== null) {
        const val = this.customUniformValues[name];
        gl.uniform1f(loc, Number.isFinite(val) ? val : defaultVal);
      }
    }
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /**
   * PASS 1B/1C: N-layer stack compositor. Each active layer renders into overlayFBO and is
   * blended over the running result, ping-ponging compositeFBOs. Stores the final target in
   * lastCompositedFBO (read back by captureAsciiFrame) and returns the number of passes drawn.
   */
  private compositeOverlayLayers(
    baseFBO: FBO,
    activeLayers: ActiveOverlayLayer[],
    effectiveTime: number
  ): number {
    const gl = this.gl!;
    let passes = 0;
    let currentSourceFBO: FBO = baseFBO;
    if (activeLayers.length > 0 && this.overlayFBO && this.compositeProg) {
      const fx = this.frameFx;
      let ping = 0;
      for (const layer of activeLayers) {
        const targetCompositeFBO = this.compositeFBOs[ping];
        if (!targetCompositeFBO) break;

        this.renderScenePass(
          this.overlayFBO,
          layer.scene,
          effectiveTime * layer.speed,
          layer.scale,
          fx.intensity,
          this.frameAudio,
          fx.kaleido,
          false
        );
        passes++;

        gl.bindFramebuffer(gl.FRAMEBUFFER, targetCompositeFBO.framebuffer);
        gl.viewport(0, 0, targetCompositeFBO.width, targetCompositeFBO.height);
        gl.useProgram(this.compositeProg);
        this.bindQuad(this.compositeProg);

        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, currentSourceFBO.texture);
        gl.uniform1i(this.uLoc(this.compositeProg, 'uBaseTex'), 0);
        gl.activeTexture(gl.TEXTURE1);
        gl.bindTexture(gl.TEXTURE_2D, this.overlayFBO.texture);
        gl.uniform1i(this.uLoc(this.compositeProg, 'uOverlayTex'), 1);
        gl.uniform1f(this.uLoc(this.compositeProg, 'uOpacity'), layer.opacity);
        gl.uniform1i(
          this.uLoc(this.compositeProg, 'uBlendMode'),
          BLEND_MODE_INDEX[layer.blendMode] ?? 0
        );
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        passes++;

        currentSourceFBO = targetCompositeFBO;
        ping = 1 - ping;
      }
    }
    this.lastCompositedFBO = currentSourceFBO;
    return passes;
  }

  /**
   * PASS 2: motion trails / afterimage + temporal anti-flicker, ping-ponging trailFBOs.
   * Returns the texture holding the trailed scene.
   */
  private renderTrailsPass(sceneTex: WebGLTexture): WebGLTexture {
    const gl = this.gl!;
    const prog = this.trailsProg!;
    const tRead = this.trailFBOs[this.trailPing]!;
    const tWrite = this.trailFBOs[1 - this.trailPing]!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, tWrite.framebuffer);
    gl.viewport(0, 0, tWrite.width, tWrite.height);
    gl.useProgram(prog);
    this.bindQuad(prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sceneTex);
    gl.uniform1i(this.uLoc(prog, 'u_curr'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, tRead.texture);
    gl.uniform1i(this.uLoc(prog, 'u_prev'), 1);
    gl.uniform1f(this.uLoc(prog, 'u_trails'), this.config.trails);
    gl.uniform1f(this.uLoc(prog, 'u_temporal'), this.config.temporalSmooth);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    this.trailPing = 1 - this.trailPing;
    return this.trailFBOs[this.trailPing]!.texture;
  }

  /**
   * PASS 3: dual-pass separable bloom (extract + horizontal into bloomFBOs[0], vertical into
   * bloomFBOs[1]). Always draws two passes; returns the blurred texture.
   */
  private renderBloomPasses(sceneTex: WebGLTexture): WebGLTexture {
    const gl = this.gl!;
    const prog = this.bloomProg!;
    const b0 = this.bloomFBOs[0]!;
    const b1 = this.bloomFBOs[1]!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, b0.framebuffer);
    gl.viewport(0, 0, b0.width, b0.height);
    gl.useProgram(prog);
    this.bindQuad(prog);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sceneTex);
    gl.uniform1i(this.uLoc(prog, 'u_tex'), 0);
    gl.uniform2f(this.uLoc(prog, 'u_dir'), 1.8 / b0.width, 0.0);
    gl.uniform1f(this.uLoc(prog, 'u_extract'), 1.0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);

    gl.bindFramebuffer(gl.FRAMEBUFFER, b1.framebuffer);
    gl.viewport(0, 0, b1.width, b1.height);
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, b0.texture);
    gl.uniform2f(this.uLoc(prog, 'u_dir'), 0.0, 1.8 / b1.height);
    gl.uniform1f(this.uLoc(prog, 'u_extract'), 0.0);
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    return b1.texture;
  }

  /**
   * PASS 4: master multi-style renderer (ASCII HD 64 / Halftone / Pixel / Atkinson / Braille)
   * to the default framebuffer at canvas size.
   */
  private renderMasterPass(sceneTex: WebGLTexture, bloomTex: WebGLTexture, effectiveTime: number): void {
    const gl = this.gl!;
    const prog = this.asciiProg!;
    const fx = this.frameFx;
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, this.canvas.width, this.canvas.height);
    gl.useProgram(prog);
    this.bindQuad(prog);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, sceneTex);
    gl.uniform1i(this.uLoc(prog, 'u_sceneTex'), 0);
    gl.activeTexture(gl.TEXTURE1);
    gl.bindTexture(gl.TEXTURE_2D, bloomTex);
    gl.uniform1i(this.uLoc(prog, 'u_bloomTex'), 1);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.fillAtlasTex);
    gl.uniform1i(this.uLoc(prog, 'u_fillAtlas'), 2);
    gl.activeTexture(gl.TEXTURE3);
    gl.bindTexture(gl.TEXTURE_2D, this.edgeAtlasTex);
    gl.uniform1i(this.uLoc(prog, 'u_edgeAtlas'), 3);

    const cellW = this.config.cellSize * this.dpr;
    const cellH = this.config.cellSize * 1.48 * this.dpr;
    const c0 = hexToRgbNormalized(this.config.colors[0]);
    const c1 = hexToRgbNormalized(this.config.colors[1]);
    const c2 = hexToRgbNormalized(this.config.colors[2]);
    const c3 = hexToRgbNormalized(this.config.colors[3]);

    gl.uniform2f(this.uLoc(prog, 'u_resolution'), this.canvas.width, this.canvas.height);
    gl.uniform2f(this.uLoc(prog, 'u_cell'), cellW, cellH);
    gl.uniform1f(this.uLoc(prog, 'u_time'), effectiveTime);
    gl.uniform1i(
      this.uLoc(prog, 'uRenderStyle'),
      RENDER_STYLE_INDEX[this.config.renderStyle] ?? 0
    );
    gl.uniform1f(this.uLoc(prog, 'u_edgeOn'), this.config.edgeDetection ? 1.0 : 0.0);
    gl.uniform1f(this.uLoc(prog, 'u_edgeThreshold'), this.config.edgeThreshold);
    gl.uniform1f(this.uLoc(prog, 'u_dither'), this.config.dithering ? 1.0 : 0.0);
    gl.uniform1f(this.uLoc(prog, 'u_invert'), this.config.invert ? 1.0 : 0.0);
    gl.uniform1f(this.uLoc(prog, 'u_ansiBg'), this.config.ansiBg ? 1.0 : 0.0);

    gl.uniform1i(this.uLoc(prog, 'u_colorMode'), this.config.colorMode === 'source' ? 1 : 0);
    gl.uniform3f(this.uLoc(prog, 'u_c0'), c0[0], c0[1], c0[2]);
    gl.uniform3f(this.uLoc(prog, 'u_c1'), c1[0], c1[1], c1[2]);
    gl.uniform3f(this.uLoc(prog, 'u_c2'), c2[0], c2[1], c2[2]);
    gl.uniform3f(this.uLoc(prog, 'u_c3'), c3[0], c3[1], c3[2]);
    gl.uniform1f(this.uLoc(prog, 'u_contrast'), this.config.contrast);
    gl.uniform1f(this.uLoc(prog, 'u_brightness'), this.config.brightness);

    gl.uniform1f(this.uLoc(prog, 'u_glow'), this.config.glow);
    gl.uniform1f(this.uLoc(prog, 'u_bloom'), fx.bloom);
    gl.uniform1f(this.uLoc(prog, 'u_rgbSplit'), fx.rgbSplit);
    gl.uniform1f(this.uLoc(prog, 'u_glitch'), fx.glitch);
    gl.uniform1f(this.uLoc(prog, 'u_scanlines'), this.config.scanlines);
    gl.uniform1f(this.uLoc(prog, 'u_vignette'), this.config.vignette);
    gl.uniform1f(this.uLoc(prog, 'u_splitOn'), this.config.splitView ? 1.0 : 0.0);
    gl.uniform1f(this.uLoc(prog, 'u_splitPos'), this.config.splitPos);

    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
  }

  /** Telemetry while paused offscreen: zero fps, no passes, throttled to one report per 400 ms. */
  private reportPausedTelemetry(now: number): void {
    if (now - this.telemetryTimer < 400) return;
    this.onTelemetry?.({
      fps: 0,
      frameMs: 0,
      passes: 0,
      width: this.canvas.width,
      height: this.canvas.height,
      vramMb: this.estimateVramMb(),
      pausedOffscreen: true,
    });
    this.telemetryFrames = 0;
    this.telemetryFrameMsAcc = 0;
    this.telemetryTimer = now;
  }

  /** FPS (every 500 ms) and GPU telemetry (every 400 ms) for live, fps-tracked frames. */
  private reportFrameTelemetry(now: number, frameMs: number): void {
    this.fpsFrames++;
    if (now - this.fpsTimer >= 500) {
      const fps = Math.round((this.fpsFrames * 1000) / Math.max(1, now - this.fpsTimer));
      this.onFps?.(fps);
      this.fpsFrames = 0;
      this.fpsTimer = now;
    }

    this.telemetryFrames++;
    this.telemetryFrameMsAcc += frameMs;
    if (now - this.telemetryTimer >= 400) {
      const elapsed = Math.max(1, now - this.telemetryTimer);
      const tFps = Math.round((this.telemetryFrames * 1000) / elapsed);
      const avgFrameMs = Number((this.telemetryFrameMsAcc / Math.max(1, this.telemetryFrames)).toFixed(2));
      const isPausedOffscreen = this.pauseSources.effective;
      this.onTelemetry?.({
        fps: tFps,
        frameMs: avgFrameMs,
        passes: this.lastPassCount,
        width: this.canvas.width,
        height: this.canvas.height,
        vramMb: this.estimateVramMb(),
        pausedOffscreen: isPausedOffscreen,
      });
      this.telemetryFrames = 0;
      this.telemetryFrameMsAcc = 0;
      this.telemetryTimer = now;
    }
  }

  public capturePNG(): string {
    this.renderStep(0);
    return this.canvas.toDataURL('image/png');
  }

  /**
   * Downsamples the live WebGL canvas via an offscreen 2D canvas into an ASCII grid
   * with normalized 64-char ramp glyphs and exact 24-bit RGB foreground/background colors.
   * Works reliably on any active scene (3D, fluid, webcam, custom GLSL, multi-layer overlay).
   */
  public captureAsciiGrid(
    cols?: number,
    rows?: number
  ): {
    cols: number;
    rows: number;
    chars: string[];
    colors: [number, number, number][];
    bgColors: [number, number, number][];
  } {
    this.renderStep(0);
    const viewW = this.canvas.clientWidth || this.canvas.width || 640;
    const viewH = this.canvas.clientHeight || this.canvas.height || 360;
    const cell = Math.max(this.config.cellSize, 6);

    const targetCols = Math.max(
      8,
      Math.min(240, cols ?? Math.max(40, Math.min(120, Math.floor(viewW / cell))))
    );
    const targetRows = Math.max(
      4,
      Math.min(120, rows ?? Math.max(20, Math.min(60, Math.floor(viewH / (cell * 1.48)))))
    );

    const total = targetCols * targetRows;
    const chars: string[] = new Array(total);
    const colors: [number, number, number][] = new Array(total);
    const bgColors: [number, number, number][] = new Array(total);

    const offscreen = document.createElement('canvas');
    offscreen.width = targetCols;
    offscreen.height = targetRows;
    const ctx = offscreen.getContext('2d', { willReadFrequently: true });

    if (!ctx || this.canvas.width === 0 || this.canvas.height === 0) {
      for (let i = 0; i < total; i++) {
        chars[i] = ' ';
        colors[i] = [0, 0, 0];
        bgColors[i] = [0, 0, 0];
      }
      return { cols: targetCols, rows: targetRows, chars, colors, bgColors };
    }

    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.canvas, 0, 0, targetCols, targetRows);
    const imgData = ctx.getImageData(0, 0, targetCols, targetRows).data;
    const ramp = Array.from(this.getActiveRampString());
    const useAnsiBg = this.config.ansiBg;

    for (let i = 0; i < total; i++) {
      const off = i * 4;
      const rv = imgData[off];
      const gv = imgData[off + 1];
      const bv = imgData[off + 2];
      const rawLum = (rv * 0.2126 + gv * 0.7152 + bv * 0.0722) / 255;

      if (rawLum < 0.012) {
        chars[i] = ' ';
        colors[i] = [0, 0, 0];
        bgColors[i] = [0, 0, 0];
        continue;
      }

      const boostedLum = Math.min(1, Math.pow(Math.max(rawLum * 1.45, 0.0001), 0.78));
      const idx = Math.min(63, Math.max(0, Math.floor(boostedLum * 63.999)));
      chars[i] = ramp[idx] ?? ' ';

      const maxCh = Math.max(rv, gv, bv, 1);
      const targetPeak = Math.min(255, Math.round((0.35 + 0.65 * boostedLum) * 255));
      const gain = Math.max(1, targetPeak / maxCh);
      const fgR = Math.min(255, Math.round(rv * gain));
      const fgG = Math.min(255, Math.round(gv * gain));
      const fgB = Math.min(255, Math.round(bv * gain));
      colors[i] = [fgR, fgG, fgB];

      if (useAnsiBg) {
        const bgScale = 0.24 * boostedLum;
        bgColors[i] = [
          Math.min(255, Math.round(fgR * bgScale)),
          Math.min(255, Math.round(fgG * bgScale)),
          Math.min(255, Math.round(fgB * bgScale)),
        ];
      } else {
        bgColors[i] = [0, 0, 0];
      }
    }

    return { cols: targetCols, rows: targetRows, chars, colors, bgColors };
  }

  /**
   * Reads back the last composited scene (pre-trails, pre-ASCII) as 8-bit RGBA, converting
   * float targets. Leaves the default framebuffer bound. Null when there is nothing to read.
   */
  private readCompositedScenePixels(): { pixels: Uint8Array; width: number; height: number } | null {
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

  public captureAsciiFrame(format: 'txt' | 'svg'): string {
    const readback = this.readCompositedScenePixels();
    if (!readback) return '';
    const { pixels, width, height } = readback;

    const viewW = this.canvas.clientWidth || this.canvas.width || 640;
    const viewH = this.canvas.clientHeight || this.canvas.height || 360;
    const cellPx = Math.max(this.config.cellSize, 6);
    const cols = Math.max(40, Math.min(140, Math.floor(viewW / cellPx)));
    const rows = Math.max(20, Math.min(80, Math.floor(viewH / (cellPx * 1.48))));
    const ramp = Array.from(this.getActiveRampString());

    const c0 = hexToRgbNormalized(this.config.colors[0]);
    const c1 = hexToRgbNormalized(this.config.colors[1]);
    const c2 = hexToRgbNormalized(this.config.colors[2]);
    const c3 = hexToRgbNormalized(this.config.colors[3]);

    const BAYER4 = [
      0 / 16, 8 / 16, 2 / 16, 10 / 16,
      12 / 16, 4 / 16, 14 / 16, 6 / 16,
      3 / 16, 11 / 16, 1 / 16, 9 / 16,
      15 / 16, 7 / 16, 13 / 16, 5 / 16,
    ];
    const BRAILLE_THRESH = [
      0.5 / 8, 4.5 / 8,
      6.5 / 8, 2.5 / 8,
      3.5 / 8, 7.5 / 8,
      5.5 / 8, 1.5 / 8,
    ];

    const bayer4 = (x: number, y: number): number => BAYER4[((y & 3) << 2) | (x & 3)];
    const smoothstep = (e0: number, e1: number, x: number): number => {
      const t = Math.max(0, Math.min(1, (x - e0) / Math.max(1e-6, e1 - e0)));
      return t * t * (3 - 2 * t);
    };

    const mapPaletteRgb = (t: number, rv: number, gv: number): [number, number, number] => {
      const hueBias = Math.max(0, Math.min(1, ((rv - gv) / 255) * 0.45 + 0.5));
      const mid0 = c1[0] + (c2[0] - c1[0]) * hueBias;
      const mid1 = c1[1] + (c2[1] - c1[1]) * hueBias;
      const mid2 = c1[2] + (c2[2] - c1[2]) * hueBias;
      let r: number;
      let g: number;
      let b: number;
      if (t < 0.35) {
        const f = t / 0.35;
        r = c0[0] + (c1[0] - c0[0]) * f;
        g = c0[1] + (c1[1] - c0[1]) * f;
        b = c0[2] + (c1[2] - c0[2]) * f;
      } else if (t < 0.72) {
        const f = (t - 0.35) / 0.37;
        r = c1[0] + (mid0 - c1[0]) * f;
        g = c1[1] + (mid1 - c1[1]) * f;
        b = c1[2] + (mid2 - c1[2]) * f;
      } else {
        const f = (t - 0.72) / 0.28;
        r = mid0 + (c3[0] - mid0) * f;
        g = mid1 + (c3[1] - mid1) * f;
        b = mid2 + (c3[2] - mid2) * f;
      }
      return [
        Math.max(0, Math.min(255, Math.round(r * 255))),
        Math.max(0, Math.min(255, Math.round(g * 255))),
        Math.max(0, Math.min(255, Math.round(b * 255))),
      ];
    };

    const resolveCellRgb = (
      shaped: number,
      rawLum: number,
      rv: number,
      gv: number,
      bv: number
    ): [number, number, number] => {
      if (this.config.colorMode === 'source') {
        const inv = 1 / Math.max(rawLum, 0.08);
        const hi = smoothstep(0.75, 1.0, shaped) * 0.45;
        const nr = Math.min(1, (rv / 255) * inv);
        const ng = Math.min(1, (gv / 255) * inv);
        const nb = Math.min(1, (bv / 255) * inv);
        return [
          Math.max(0, Math.min(255, Math.round((nr + (1 - nr) * hi) * 255))),
          Math.max(0, Math.min(255, Math.round((ng + (1 - ng) * hi) * 255))),
          Math.max(0, Math.min(255, Math.round((nb + (1 - nb) * hi) * 255))),
        ];
      }
      return mapPaletteRgb(shaped, rv, gv);
    };

    const rgbStr = (rgb: [number, number, number], scale = 1): string => {
      const r = Math.max(0, Math.min(255, Math.round(rgb[0] * scale)));
      const g = Math.max(0, Math.min(255, Math.round(rgb[1] * scale)));
      const b = Math.max(0, Math.min(255, Math.round(rgb[2] * scale)));
      return `rgb(${r},${g},${b})`;
    };

    const quantizeRgbStr = (rgb: [number, number, number], scale = 1): string => {
      const q = (v: number) => Math.max(0, Math.min(255, Math.round((v * scale) / 8) * 8));
      return `rgb(${q(rgb[0])},${q(rgb[1])},${q(rgb[2])})`;
    };

    const escapeXml = (ch: string): string => {
      if (ch === '&') return '&amp;';
      if (ch === '<') return '&lt;';
      if (ch === '>') return '&gt;';
      if (ch === '"') return '&quot;';
      return ch;
    };

    const computeShaped = (lum: number, col: number, row: number, applyDither: boolean): number => {
      let adj = Math.max(
        0,
        Math.min(1, (lum - 0.5) * this.config.contrast + 0.5 + this.config.brightness)
      );
      if (this.config.invert) adj = 1 - adj;
      let shaped = Math.max(0, Math.min(1, Math.pow(Math.max(adj, 0.0001), 0.86) * 1.12));
      if (applyDither && this.config.dithering) {
        shaped = Math.max(0, Math.min(1, shaped + (bayer4(col, row) - 0.5) * 0.12));
      }
      return shaped;
    };

    if (format === 'txt') {
      const lines: string[] = [];
      for (let r = 0; r < rows; r++) {
        let line = '';
        const py = Math.min(height - 1, Math.floor((1 - (r + 0.5) / rows) * height));
        for (let c = 0; c < cols; c++) {
          const px = Math.min(width - 1, Math.floor(((c + 0.5) / cols) * width));
          const off = (py * width + px) * 4;
          const lum = (pixels[off] * 0.2126 + pixels[off + 1] * 0.7152 + pixels[off + 2] * 0.0722) / 255;
          if (!this.config.invert && lum < 0.015) {
            line += ' ';
            continue;
          }
          const shaped = computeShaped(lum, c, r, true);
          line += ramp[Math.min(63, Math.floor(shaped * 63.999))];
        }
        lines.push(line);
      }
      return lines.join('\n');
    }

    const style = this.config.renderStyle ?? 'ascii';
    const hasGlow = this.config.bloom > 0.08;
    const glowStdDev = Math.max(0.8, Math.min(3.2, this.config.bloom * 2.4)).toFixed(2);
    const glowDefs = hasGlow
      ? `<defs><filter id="gf-glow" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="${glowStdDev}" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`
      : '';
    const glowAttr = hasGlow ? ' filter="url(#gf-glow)"' : '';

    // Style 1: Halftone Dots — crisp vector <circle> dots sized proportionally to cell luminance
    if (style === 'halftone') {
      const cellDim = 10;
      const sqCols = Math.max(32, Math.min(140, Math.floor(viewW / cellPx)));
      const sqRows = Math.max(18, Math.min(100, Math.floor(viewH / cellPx)));
      const svgW = sqCols * cellDim;
      const svgH = sqRows * cellDim;
      const bgRects: string[] = [];
      const dots: string[] = [];

      for (let r = 0; r < sqRows; r++) {
        const py = Math.min(height - 1, Math.floor((1 - (r + 0.5) / sqRows) * height));
        const cy = (r + 0.5) * cellDim;
        for (let c = 0; c < sqCols; c++) {
          const px = Math.min(width - 1, Math.floor(((c + 0.5) / sqCols) * width));
          const off = (py * width + px) * 4;
          const rv = pixels[off];
          const gv = pixels[off + 1];
          const bv = pixels[off + 2];
          const lum = (rv * 0.2126 + gv * 0.7152 + bv * 0.0722) / 255;
          if (!this.config.invert && lum < 0.014) continue;

          const shaped = computeShaped(lum, c, r, true);
          if (shaped < 0.02) continue;

          const rgb = resolveCellRgb(shaped, lum, rv, gv, bv);
          if (this.config.ansiBg) {
            bgRects.push(
              `<rect x="${c * cellDim}" y="${r * cellDim}" width="${cellDim}" height="${cellDim}" fill="${rgbStr(rgb, shaped * 0.28)}"/>`
            );
          }

          const radius = Math.max(0.45, Math.min(cellDim * 0.48, shaped * cellDim * 0.48));
          const cx = (c + 0.5) * cellDim;
          const fill = rgbStr(rgb, 0.42 + 0.88 * shaped);
          dots.push(`<circle cx="${cx}" cy="${cy}" r="${radius.toFixed(2)}" fill="${fill}"/>`);
        }
      }

      const parts = [
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}" style="background:#000">`,
      ];
      if (glowDefs) parts.push(glowDefs);
      if (bgRects.length > 0) parts.push(`<g shape-rendering="crispEdges">${bgRects.join('')}</g>`);
      parts.push(`<g${glowAttr}>${dots.join('')}</g></svg>`);
      return parts.join('');
    }

    // Style 2 & 3: Pixel Mosaic & Atkinson 4x4 Ordered Threshold Dither — crisp vector <rect> tiles
    if (style === 'pixel' || style === 'atkinson') {
      const isAtkinson = style === 'atkinson';
      const stepPx = isAtkinson ? Math.max(4, Math.round(cellPx * 0.55)) : cellPx;
      const tileDim = isAtkinson ? 8 : 10;
      const sqCols = Math.max(32, Math.min(isAtkinson ? 160 : 140, Math.floor(viewW / stepPx)));
      const sqRows = Math.max(18, Math.min(isAtkinson ? 120 : 100, Math.floor(viewH / stepPx)));
      const svgW = sqCols * tileDim;
      const svgH = sqRows * tileDim;
      const bgStyle =
        isAtkinson && this.config.ansiBg && this.config.colorMode === 'palette'
          ? `rgb(${Math.round(c0[0] * 0.34 * 255)},${Math.round(c0[1] * 0.34 * 255)},${Math.round(c0[2] * 0.34 * 255)})`
          : '#000';
      const rects: string[] = [];

      for (let r = 0; r < sqRows; r++) {
        const py = Math.min(height - 1, Math.floor((1 - (r + 0.5) / sqRows) * height));
        for (let c = 0; c < sqCols; c++) {
          const px = Math.min(width - 1, Math.floor(((c + 0.5) / sqCols) * width));
          const off = (py * width + px) * 4;
          const rv = pixels[off];
          const gv = pixels[off + 1];
          const bv = pixels[off + 2];
          const lum = (rv * 0.2126 + gv * 0.7152 + bv * 0.0722) / 255;
          if (!this.config.invert && lum < 0.014) continue;

          const shaped = computeShaped(lum, c, r, !isAtkinson);
          if (shaped < 0.015) continue;

          let fill: string;
          if (isAtkinson) {
            const thresh = bayer4(c, r) * 0.88 + 0.06;
            const atkLum = smoothstep(0.06, 0.94, shaped);
            if (atkLum < thresh) continue;

            if (this.config.colorMode === 'palette') {
              const f = smoothstep(0.22, 0.92, shaped);
              const ar = Math.round((c1[0] + (c3[0] - c1[0]) * f) * 255);
              const ag = Math.round((c1[1] + (c3[1] - c1[1]) * f) * 255);
              const ab = Math.round((c1[2] + (c3[2] - c1[2]) * f) * 255);
              fill = `rgb(${ar},${ag},${ab})`;
            } else {
              const rgb = resolveCellRgb(shaped, lum, rv, gv, bv);
              fill = rgbStr(rgb, 1.12);
            }
          } else {
            const rgb = resolveCellRgb(shaped, lum, rv, gv, bv);
            fill = rgbStr(rgb, 0.18 + 0.96 * shaped);
          }

          rects.push(
            `<rect x="${c * tileDim}" y="${r * tileDim}" width="${tileDim}" height="${tileDim}" fill="${fill}"/>`
          );
        }
      }

      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}" style="background:${bgStyle}">${glowDefs}<g shape-rendering="crispEdges"${glowAttr}>${rects.join('')}</g></svg>`;
    }

    // Style 4: Braille Matrix — crisp 2x4 sub-dot <circle> matrices matching GPU Braille style
    if (style === 'braille_dots') {
      const charW = 8;
      const charH = 12;
      const subW = charW / 2;
      const subH = charH / 4;
      const dotR = (Math.min(subW, subH) * 0.36).toFixed(2);
      const svgW = cols * charW;
      const svgH = rows * charH;
      const bgRects: string[] = [];
      const dots: string[] = [];

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if (this.config.ansiBg) {
            const cpx = Math.min(width - 1, Math.floor(((c + 0.5) / cols) * width));
            const cpy = Math.min(height - 1, Math.floor((1 - (r + 0.5) / rows) * height));
            const coff = (cpy * width + cpx) * 4;
            const cr = pixels[coff];
            const cg = pixels[coff + 1];
            const cb = pixels[coff + 2];
            const clum = (cr * 0.2126 + cg * 0.7152 + cb * 0.0722) / 255;
            if (this.config.invert || clum >= 0.014) {
              const cShaped = computeShaped(clum, c, r, false);
              const cRgb = resolveCellRgb(cShaped, clum, cr, cg, cb);
              if (cShaped > 0.03) {
                bgRects.push(
                  `<rect x="${c * charW}" y="${r * charH}" width="${charW}" height="${charH}" fill="${rgbStr(cRgb, cShaped * 0.28)}"/>`
                );
              }
            }
          }

          for (let sy = 0; sy < 4; sy++) {
            const gpuSy = 3 - sy;
            const v = 1 - (r + (sy + 0.5) / 4) / rows;
            const py = Math.max(0, Math.min(height - 1, Math.floor(v * height)));
            const cy = (r * charH + (sy + 0.5) * subH).toFixed(1);

            for (let sx = 0; sx < 2; sx++) {
              const u = (c + (sx + 0.5) / 2) / cols;
              const px = Math.max(0, Math.min(width - 1, Math.floor(u * width)));
              const off = (py * width + px) * 4;
              const rv = pixels[off];
              const gv = pixels[off + 1];
              const bv = pixels[off + 2];
              const subLum = (rv * 0.2126 + gv * 0.7152 + bv * 0.0722) / 255;
              if (!this.config.invert && subLum < 0.014) continue;

              const subShaped = computeShaped(subLum, c, r, false);
              let subThresh = BRAILLE_THRESH[gpuSy * 2 + sx] * 0.78 + 0.06;
              if (this.config.dithering) {
                subThresh = Math.max(
                  0.02,
                  Math.min(0.96, subThresh + (bayer4(c + sx, r + gpuSy) - 0.5) * 0.16)
                );
              }
              if (subShaped < subThresh) continue;

              const subRgb = resolveCellRgb(subShaped, subLum, rv, gv, bv);
              const cx = (c * charW + (sx + 0.5) * subW).toFixed(1);
              dots.push(
                `<circle cx="${cx}" cy="${cy}" r="${dotR}" fill="${rgbStr(subRgb, 0.38 + 0.92 * subShaped)}"/>`
              );
            }
          }
        }
      }

      const parts = [
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}" style="background:#000">`,
      ];
      if (glowDefs) parts.push(glowDefs);
      if (bgRects.length > 0) parts.push(`<g shape-rendering="crispEdges">${bgRects.join('')}</g>`);
      parts.push(`<g${glowAttr}>${dots.join('')}</g></svg>`);
      return parts.join('');
    }

    // Style 0: ASCII HD 64 — coalesced <text> rows with <tspan> color runs, Sobel edge glyphs & optional ansiBg <rect> layer
    const charW = 8;
    const charH = 12;
    const svgW = cols * charW;
    const svgH = rows * charH;
    const bgRects: string[] = [];
    const textRows: string[] = [];
    const stepX = Math.max(1, Math.round(width / cols));
    const stepY = Math.max(1, Math.round(height / rows));
    const edgeLimit = Math.max(0.15, this.config.edgeThreshold);

    const sampleLumAt = (sx: number, sy: number): number => {
      const cx = Math.max(0, Math.min(width - 1, sx));
      const cy = Math.max(0, Math.min(height - 1, sy));
      const o = (cy * width + cx) * 4;
      return (pixels[o] * 0.2126 + pixels[o + 1] * 0.7152 + pixels[o + 2] * 0.0722) / 255;
    };

    const safeCustomFont = this.config.customFontName?.trim().replace(/["'<>\\]/g, '');
    const svgFontFamily = safeCustomFont
      ? `'${safeCustomFont}', 'JetBrains Mono', 'Fira Code', monospace`
      : `'JetBrains Mono', 'Fira Code', monospace`;

    for (let r = 0; r < rows; r++) {
      const py = Math.min(height - 1, Math.floor((1 - (r + 0.5) / rows) * height));
      const yPos = (r + 1) * charH - 2;
      const rowY = r * charH;

      const tspans: string[] = [];
      let runStart = -1;
      let runCols = 0;
      let runFill = '';
      let runChars = '';
      let lastFlushedEnd = -1;

      let bgStart = -1;
      let bgLen = 0;
      let bgFill = '';

      const flushTextRun = () => {
        if (!runChars) return;
        const xAttr = runStart !== lastFlushedEnd ? ` x="${runStart * charW}"` : '';
        tspans.push(`<tspan${xAttr} fill="${runFill}">${runChars}</tspan>`);
        lastFlushedEnd = runStart + runCols;
        runStart = -1;
        runCols = 0;
        runFill = '';
        runChars = '';
      };

      const flushBgRun = () => {
        if (bgLen <= 0 || !bgFill) return;
        bgRects.push(
          `<rect x="${bgStart * charW}" y="${rowY}" width="${bgLen * charW}" height="${charH}" fill="${bgFill}"/>`
        );
        bgStart = -1;
        bgLen = 0;
        bgFill = '';
      };

      for (let c = 0; c < cols; c++) {
        const px = Math.min(width - 1, Math.floor(((c + 0.5) / cols) * width));
        const off = (py * width + px) * 4;
        const rv = pixels[off];
        const gv = pixels[off + 1];
        const bv = pixels[off + 2];
        const lum = (rv * 0.2126 + gv * 0.7152 + bv * 0.0722) / 255;

        if (!this.config.invert && lum < 0.02) {
          flushTextRun();
          flushBgRun();
          continue;
        }

        const shaped = computeShaped(lum, c, r, true);
        const rgb = resolveCellRgb(shaped, lum, rv, gv, bv);

        if (this.config.ansiBg) {
          const cellBgScale = shaped * 0.28;
          const bgr = Math.round(rgb[0] * cellBgScale);
          const bgg = Math.round(rgb[1] * cellBgScale);
          const bgb = Math.round(rgb[2] * cellBgScale);
          if (bgr > 2 || bgg > 2 || bgb > 2) {
            const cellBgFill = quantizeRgbStr(rgb, cellBgScale);
            if (cellBgFill === bgFill && bgStart + bgLen === c) {
              bgLen++;
            } else {
              flushBgRun();
              bgStart = c;
              bgLen = 1;
              bgFill = cellBgFill;
            }
          } else {
            flushBgRun();
          }
        }

        let ch = ramp[Math.min(63, Math.floor(shaped * 63.999))];
        if (this.config.edgeDetection) {
          const tl = sampleLumAt(px - stepX, py + stepY);
          const t = sampleLumAt(px, py + stepY);
          const tr = sampleLumAt(px + stepX, py + stepY);
          const l = sampleLumAt(px - stepX, py);
          const rLum = sampleLumAt(px + stepX, py);
          const bl = sampleLumAt(px - stepX, py - stepY);
          const b = sampleLumAt(px, py - stepY);
          const br = sampleLumAt(px + stepX, py - stepY);

          const gx = -tl - 2 * l - bl + tr + 2 * rLum + br;
          const gy = -tl - 2 * t - tr + bl + 2 * b + br;
          const edgeStrength = Math.hypot(gx, gy);
          if (edgeStrength > edgeLimit) {
            const ang = Math.abs(Math.atan2(gy, gx));
            ch =
              ang < 0.39 || ang > 2.75
                ? '|'
                : ang > 1.18 && ang < 1.96
                  ? '-'
                  : gx * gy > 0
                    ? '/'
                    : '\\';
          }
        }

        if (ch === ' ') {
          flushTextRun();
          continue;
        }

        const fill = quantizeRgbStr(rgb, 0.32 + 0.92 * shaped);
        if (fill === runFill && runStart >= 0) {
          runChars += escapeXml(ch);
          runCols++;
        } else {
          flushTextRun();
          runStart = c;
          runCols = 1;
          runFill = fill;
          runChars = escapeXml(ch);
        }
      }

      flushTextRun();
      flushBgRun();

      if (tspans.length > 0) {
        textRows.push(`<text y="${yPos}" xml:space="preserve">${tspans.join('')}</text>`);
      }
    }

    const parts: string[] = [
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}" style="background:#000">`,
      `<style>text{font-family:${svgFontFamily};font-size:13px;font-weight:700;}</style>`,
    ];
    if (glowDefs) {
      parts.push(glowDefs);
    }
    if (bgRects.length > 0) {
      parts.push(`<g shape-rendering="crispEdges">${bgRects.join('')}</g>`);
    }
    parts.push(
      `<g font-family="${svgFontFamily}" font-size="13" font-weight="700"${glowAttr}>${textRows.join('')}</g>`,
      '</svg>'
    );
    return parts.join('');
  }
}
