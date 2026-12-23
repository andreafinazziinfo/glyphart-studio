import { isSettled, shouldSkipFrame } from './renderScheduler';
import { hexToRgbNormalized } from '../data/presets';
import {
  AudioTarget,
  AudioTelemetry,
  BuiltInSculptureId,
  GpuTelemetry,
  RenderStyleId,
  SceneId,
  SceneObject3D,
  StudioConfig,
} from '../types/studio';
import { AudioReactiveEngine } from './AudioReactiveEngine';
import { ASCII_POST_ALPHA_FRAG, VERT_SHADER } from './shaders';
import {
  type AsciiCaptureInput,
  buildAsciiCellGrid,
  buildAsciiFrameSvg,
  buildAsciiFrameText,
} from './asciiFrameCapture';
import { premultipliedBottomUpToStraight } from './alphaReadback';
import { runAll } from '../utils/runAll';
import type { ExportFrameOptions } from '../utils/transparentExport';
import { serializeCellGridJson } from '../utils/cellGridJson';
import { EngineGLResources } from './EngineGLResources';
import { BLEND_MODE_INDEX, RENDER_STYLE_INDEX, SCENE_INDEX, type ActiveOverlayLayer, type ExtendedThreeModelRenderer, type FBO } from './engineTables';

/** Scenes loaded one after another in place of the preview: see `beginSceneSequence`. */
export interface SceneSequence {
  /** `isOpenScene`: the scene of the preview, drawn with the slider values the user moved. */
  load(config: StudioConfig, objects: SceneObject3D[], isOpenScene?: boolean): void;
  end(liveConfig: StudioConfig, liveObjects: SceneObject3D[]): void;
}

/** Label of the default sculpture; must equal SCULPTURE_LABELS.cyber_humanoid (unit-tested). */
export const DEFAULT_MODEL_LABEL = 'Cyber Humanoid (Built-in 3D)';

/**
 * Render pipeline and public API of the studio engine. GPU resources and shared state live in
 * `EngineGLResources` (Piano v10 Q7 split, pure move).
 */
export class AsciiWebGLEngine extends EngineGLResources {
  public readonly audioEngine: AudioReactiveEngine;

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
    this.contextGeneration++;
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
    this.asciiAlphaProg = null;
    this.alphaFBO = null;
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
    super();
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

  /**
   * Resolves once every on-demand asset the current config needs is ready (today: the 3D engine
   * chunk for `model_3d`, on the base scene or any active layer). Await it before any export, bake
   * or capture so the first frames are not rendered without the 3D layer (ADR-007). Resolves
   * immediately when nothing is needed; rejects if the chunk cannot be loaded (never continues silently).
   * `config`: a config about to be rendered instead of the current one (scenes of a sequence).
   */
  public async whenAssetsReady(config: StudioConfig = this.config): Promise<void> {
    const needs3D =
      config.scene === 'model_3d' ||
      this.getActiveOverlayLayers(config).some((layer) => layer.scene === 'model_3d');
    if (needs3D && this.threeRenderer?.isContextLost?.()) {
      // A lost 3D GPU context would silently bake black frames: wait briefly for the restore, else fail loudly (TD-006).
      if (!(await this.threeRenderer.whenContextReady())) {
        throw new Error('3D context lost: cannot render the 3D scene.');
      }
    }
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
    const prevStyle = this.config.renderStyle;
    this.config = { ...next };
    this.markDirty();
    this.syncAtlases();
    this.syncSceneFboForStyle(prevStyle, next.renderStyle);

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

  private syncSceneFboForStyle(prevStyle: RenderStyleId, nextStyle: RenderStyleId): void {
    if ((prevStyle === 'native') === (nextStyle === 'native')) return;
    if (!this.gl || this.contextLost || !this.sceneFBO || this.exportSizeActive) return;
    const [fboW, fboH] = this.computeSceneFboSize(
      this.canvas.width,
      this.canvas.height,
      nextStyle === 'native'
    );
    if (this.sceneFBO.width !== fboW || this.sceneFBO.height !== fboH) {
      this.allocateSceneFBOs(fboW, fboH);
    }
  }

  public setPointer(normX: number, normY: number) {
    const mouse = this.liveInput?.mouse ?? this.mouse;
    mouse.x = Math.min(1, Math.max(0, normX));
    mouse.y = Math.min(1, Math.max(0, normY));
    this.markDirty();
  }

  public addOrbitDelta(deltaYaw: number, deltaPitch: number) {
    const orbit = this.liveInput?.orbit ?? this.orbit;
    orbit.yaw += deltaYaw;
    orbit.pitch = Math.max(-0.85, Math.min(0.85, orbit.pitch + deltaPitch));
    this.markDirty();
  }

  public getOrbit(): { yaw: number; pitch: number } {
    const orbit = this.liveInput?.orbit ?? this.orbit;
    return { yaw: orbit.yaw, pitch: orbit.pitch };
  }

  /** Orbit of the preview, applied at once. During an export session it never reaches the exported frames. */
  public setOrbit(yaw: number, pitch: number) {
    this.applyOrbit(this.liveInput?.orbit ?? this.orbit, yaw, pitch);
  }

  /** Orbit of the frames being exported (timeline keyframes); the preview keeps its own. */
  public setExportOrbit(yaw: number, pitch: number) {
    this.applyOrbit(this.orbit, yaw, pitch);
  }

  private applyOrbit(orbit: EngineGLResources['orbit'], yaw: number, pitch: number): void {
    orbit.yaw = yaw;
    orbit.pitch = Math.max(-0.85, Math.min(0.85, pitch));
    orbit.syaw = yaw;
    orbit.spitch = orbit.pitch;
    this.markDirty();
  }

  public resetOrbit() {
    const orbit = this.liveInput?.orbit ?? this.orbit;
    orbit.yaw = 0;
    orbit.pitch = 0;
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

    const fullRes = this.exportSizeActive || this.config.renderStyle === 'native';
    const [fboW, fboH] = this.computeSceneFboSize(w, h, fullRes);
    this.allocateSceneFBOs(fboW, fboH);

    if (!this.bloomFBOs[0]) {
      this.bloomFBOs = [this.createFBO(320, 320), this.createFBO(320, 320)];
    }
    if (!this.fluidFBOs[0]) {
      this.fluidFBOs = [this.createFBO(512, 512), this.createFBO(512, 512)];
    }
  }

  /**
   * Temporarily resizes the canvas and scene FBOs to `targetW x targetH` (clamped to
   * `[64, maxTextureSize]`, scaling `dpr` proportionally so ASCII cell density stays identical)
   * while `fn` runs (sync or async), always restoring prior dimensions and FBOs in `finally`
   * (ADR-017).
   */
  public withExportSize<T>(targetW: number, targetH: number, fn: () => T): T {
    if (!this.gl || this.contextLost) {
      return fn();
    }
    const cap = Math.max(64, this.maxTextureSize);
    const safeW = Number.isFinite(targetW) ? targetW : this.canvas.width;
    const safeH = Number.isFinite(targetH) ? targetH : this.canvas.height;
    const w = Math.max(64, Math.min(cap, Math.floor(safeW)));
    const h = Math.max(64, Math.min(cap, Math.floor(safeH)));

    const prevW = this.canvas.width;
    const prevH = this.canvas.height;
    const prevDpr = this.dpr;
    const prevExportActive = this.exportSizeActive;
    const releaseTrails = this.holdFeedback('trail', false);

    const restore = () => {
      this.exportSizeActive = prevExportActive;
      this.dpr = prevDpr;
      this.canvas.width = prevW;
      this.canvas.height = prevH;
      if (this.gl && !this.contextLost) {
        const fullRes = prevExportActive || this.config.renderStyle === 'native';
        const [rfW, rfH] = this.computeSceneFboSize(prevW, prevH, fullRes);
        this.allocateSceneFBOs(rfW, rfH);
      }
      releaseTrails();
      this.markDirty();
    };

    this.exportSizeActive = true;
    this.canvas.width = w;
    this.canvas.height = h;
    this.dpr = prevDpr * (w / Math.max(1, prevW));
    const [fboW, fboH] = this.computeSceneFboSize(w, h, true);
    this.allocateSceneFBOs(fboW, fboH);
    this.markDirty();

    let result: T;
    try {
      result = fn();
    } catch (err) {
      restore();
      throw err;
    }
    if (result && typeof (result as unknown as PromiseLike<unknown>).then === 'function') {
      return (result as unknown as Promise<unknown>).finally(restore) as unknown as T;
    }
    restore();
    return result;
  }

  /**
   * Isolates an offline export from the live preview (TD-071). From here on frames start from the
   * state of a freshly opened Studio: clock and frame counter at 0, cleared trail and fluid buffers,
   * pointer at the centre, orbit already settled on its target, 3D animations at their start. The
   * returned function puts the preview back where it was. The caller stops the live loop first.
   * If opening or closing fails, the error is thrown but the preview state and the lock are given back.
   */
  public beginExportSession(): () => void {
    if (this.liveInput) throw new Error('An export session is already active.');
    const releaseTrails = this.holdFeedback('trail', true);
    let releaseFluid: () => void;
    try {
      releaseFluid = this.holdFeedback('fluid', true);
    } catch (err) {
      releaseTrails();
      throw err;
    }
    const { simTime, frameIndex, mouse, orbit } = this;
    const giveBack = () => {
      this.offlineAudioOverride = null;
      this.simTime = simTime;
      this.frameIndex = frameIndex;
      this.mouse = mouse;
      this.orbit = orbit;
      this.liveInput = null;
      this.markDirty();
      runAll([releaseFluid, releaseTrails]);
    };
    this.liveInput = { mouse, orbit };
    this.simTime = 0;
    this.frameIndex = 0;
    this.mouse = { x: 0.5, y: 0.5, sx: 0.5, sy: 0.5, vx: 0, vy: 0 };
    this.orbit = { ...orbit, syaw: orbit.yaw, spitch: orbit.pitch };
    // Without offline bands a file (or no source) must not leak its decaying live levels into the
    // export. A microphone is a live source by nature and stays live.
    if (this.audioEngine.mode !== 'mic') {
      this.offlineAudioOverride = { bass: 0, mid: 0, treble: 0, level: 0, beat: 0 };
    }
    let restoreThree: (() => void) | undefined;
    try {
      restoreThree = this.threeRenderer?.beginExportSession?.();
    } catch (err) {
      giveBack();
      throw err;
    }

    let ended = false;
    return () => {
      if (ended) return;
      ended = true;
      runAll([restoreThree, giveBack]);
    };
  }

  /**
   * Lets a sequence (TD-068) load other scenes into the engine and give the preview back afterwards.
   * Set aside untouched: trail history, custom shader program with its slider values, 3D objects.
   * `load` puts a scene in; every scene then opens its own `beginExportSession`. `end` returns the
   * preview and applies the live config and objects it is given. The caller stops the live loop first.
   * A 3D model the user loaded stays in every scene, also when it arrives halfway: only the renderer
   * has it, so once replaced it could not be rebuilt. `end` protects it only while the live
   * `builtInSculpture` is the one the sequence started with: a sculpture changed from config during
   * playback (API `setConfig`, undo) is mounted as it would be outside a sequence (TD-068 (7a)).
   * The open scene keeps drawing with the last shader that compiled when its own code is refused,
   * like the preview does (TD-068 (7b)).
   */
  public beginSceneSequence(): SceneSequence {
    const generation = this.contextGeneration;
    const releaseTrails = this.holdFeedback('trail', true);
    const { customShaderProg, compiledCustomCode, compiledCustomSource, customUniformDefaults, customUniformValues } = this;
    const startSculpture = this.config.builtInSculpture;
    const releaseObjects = this.threeRenderer?.holdSceneObjects?.();
    this.customShaderProg = null;
    this.dropCustomShader();

    const giveBackShader = () => {
      this.dropCustomShader();
      // After a context loss the held program is dead: `updateConfig` below compiles it again.
      if (generation !== this.contextGeneration) return;
      if (this.disposed) {
        if (customShaderProg) this.gl?.deleteProgram(customShaderProg);
        return;
      }
      Object.assign(this, { customShaderProg, compiledCustomCode, compiledCustomSource, customUniformDefaults, customUniformValues });
    };

    const applyConfig = (config: StudioConfig, protectModel = true) => {
      if (protectModel && this.threeRenderer?.hasExternalModel?.() && config.builtInSculpture) {
        // Recorded as already shown, so `updateConfig` does not mount it over the user's model.
        this.config.builtInSculpture = config.builtInSculpture;
        this.currentBuiltInSculpture = config.builtInSculpture;
      }
      this.updateConfig(config);
    };

    let ended = false;
    return {
      load: (config, objects, isOpenScene = false) => {
        // A shader that fails to compile must not leave the one of the previous scene in use.
        if (config.customShader?.code !== this.compiledCustomCode) this.dropCustomShader();
        applyConfig(config);
        // The open scene's code was refused: the preview keeps the last good program, so does the sequence.
        if (isOpenScene && config.customShader?.enabled && config.customShader.code && !this.customShaderProg && customShaderProg) {
          this.compileCustomShader(compiledCustomCode);
        }
        // Sliders moved in the GLSL Lab live only in the engine until they are written into the code.
        const moved = isOpenScene && config.customShader?.code === compiledCustomCode ? customUniformValues : {};
        this.customUniformValues = { ...this.customUniformDefaults, ...moved };
        this.syncSceneObjects3D(objects);
      },
      end: (config, objects) => {
        if (ended) return;
        ended = true;
        runAll([
          giveBackShader,
          releaseObjects,
          this.disposed
            ? null
            : () => {
                const changed = config.builtInSculpture !== startSculpture;
                applyConfig(config, !changed);
                // A scene may have recorded this sculpture as shown without mounting it: mount it now.
                if (changed && config.builtInSculpture) this.setBuiltInSculpture(config.builtInSculpture);
              },
          this.disposed ? null : () => this.syncSceneObjects3D(objects),
          releaseTrails, // last: updateConfig above may resize the scene buffers back to the preview size
        ]);
      },
    };
  }

  private dropCustomShader(): void {
    if (this.customShaderProg) this.gl?.deleteProgram(this.customShaderProg);
    this.customShaderProg = null;
    this.compiledCustomCode = '';
    this.compiledCustomSource = '';
    this.customUniformDefaults = {};
    this.customUniformValues = {};
  }

  public start() {
    if (this.rafId || this.disposed) return;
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
   * With `{ transparent: true }` the frame goes to the transparent export canvas
   * (`prepareTransparentExport`) instead of the visible canvas (ADR-011).
   */
  public renderDeterministicFrame(dt: number, options?: ExportFrameOptions) {
    if (options?.transparent) {
      this.renderTransparentFrame(dt);
      this.markDirty();
      return;
    }
    this.renderStep(dt, performance.now(), false);
    this.markDirty();
  }

  /**
   * Readies the transparent export pass (ADR-011) and returns the 2D canvas every transparent
   * frame is copied to, sized like the WebGL canvas. Exporters read frames from it.
   * Throws when the GPU cannot provide the RGBA8 target or the shader does not compile.
   */
  public prepareTransparentExport(): HTMLCanvasElement {
    const gl = this.gl;
    if (this.contextLost || !gl) {
      throw new Error('Transparent export unavailable: no WebGL context.');
    }
    if (!this.asciiAlphaProg) {
      this.asciiAlphaProg = this.createProgram(VERT_SHADER, ASCII_POST_ALPHA_FRAG);
      if (!this.asciiAlphaProg) {
        throw new Error('Transparent export unavailable: master shader failed to compile.');
      }
    }
    const width = this.canvas.width;
    const height = this.canvas.height;
    if (!this.alphaFBO || this.alphaFBO.width !== width || this.alphaFBO.height !== height) {
      this.destroyFBO(this.alphaFBO);
      this.alphaFBO = this.createByteFBO(width, height);
      if (!this.alphaFBO) {
        throw new Error('Transparent export unavailable: RGBA8 render target not supported.');
      }
    }
    if (!this.alphaCanvas) {
      this.alphaCanvas = document.createElement('canvas');
    }
    if (this.alphaCanvas.width !== width) this.alphaCanvas.width = width;
    if (this.alphaCanvas.height !== height) this.alphaCanvas.height = height;
    return this.alphaCanvas;
  }

  /**
   * One frame through the normal pipeline with the master pass redirected to the RGBA8 alpha
   * target, then read back (premultiplied, bottom-up) into the straight-alpha 2D canvas.
   */
  private renderTransparentFrame(dt: number): HTMLCanvasElement {
    const target = this.prepareTransparentExport();
    const frameBefore = this.frameIndex;
    this.alphaPassActive = true;
    try {
      this.renderStep(dt, performance.now(), false);
    } finally {
      this.alphaPassActive = false;
    }
    if (this.frameIndex !== frameBefore) {
      this.copyAlphaTargetTo(target);
    }
    return target;
  }

  private copyAlphaTargetTo(target: HTMLCanvasElement): void {
    const gl = this.gl!;
    const fbo = this.alphaFBO!;
    const { width, height } = fbo;
    const pixels = new Uint8Array(width * height * 4);
    gl.bindFramebuffer(gl.FRAMEBUFFER, fbo.framebuffer);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    const ctx = target.getContext('2d');
    if (!ctx) {
      throw new Error('Transparent export unavailable: no 2D canvas context.');
    }
    const image = ctx.createImageData(width, height);
    premultipliedBottomUpToStraight(pixels, width, height, image.data);
    ctx.putImageData(image, 0, 0);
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
    if (this.asciiAlphaProg) this.gl.deleteProgram(this.asciiAlphaProg);
    this.destroyFBO(this.alphaFBO);
    this.alphaFBO = null;
    if (this.quadBuf) this.gl.deleteBuffer(this.quadBuf);
    this.threeTex = null;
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
    if (this.threeRenderer.isContextLost?.()) {
      // Live preview keeps the last good 3D frame; deterministic frames (export, bake, capture) must not emit black ones.
      if (!trackFps) throw new Error('3D context lost: cannot render the 3D scene.');
      return;
    }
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
    // Transparent export (ADR-011): same uniforms, alpha program, RGBA8 target. Live/opaque: unchanged.
    const alphaTarget = this.alphaPassActive ? this.alphaFBO : null;
    const prog = alphaTarget ? this.asciiAlphaProg! : this.asciiProg!;
    const fx = this.frameFx;
    gl.bindFramebuffer(gl.FRAMEBUFFER, alphaTarget ? alphaTarget.framebuffer : null);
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

  public capturePNG(options?: ExportFrameOptions): string {
    if (options?.transparent) {
      return this.renderTransparentFrame(0).toDataURL('image/png');
    }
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

  /** Shared CPU-capture input of the TXT, SVG and cell-grid JSON exports (null when no frame can be read). */
  private buildAsciiCaptureInput(options?: ExportFrameOptions): AsciiCaptureInput | null {
    const readback = this.readCompositedScenePixels();
    if (!readback) return null;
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
    const input: AsciiCaptureInput = {
      pixels,
      width,
      height,
      viewW,
      viewH,
      cellPx,
      cols,
      rows,
      ramp,
      palette: [c0, c1, c2, c3],
      config: this.config,
      ...(options?.transparent ? { transparent: true } : {}),
    };
    return input;
  }

  public captureAsciiFrame(format: 'txt' | 'svg', options?: ExportFrameOptions): string {
    const input = this.buildAsciiCaptureInput(options);
    if (!input) return '';
    return format === 'txt' ? buildAsciiFrameText(input) : buildAsciiFrameSvg(input);
  }

  /** Current ASCII grid (glyph, fg, bg per cell) as JSON; same grid as the TXT export. '' when no frame. */
  public captureCellGridJson(): string {
    const input = this.buildAsciiCaptureInput();
    if (!input) return '';
    return serializeCellGridJson(buildAsciiCellGrid(input), this.config);
  }
}
