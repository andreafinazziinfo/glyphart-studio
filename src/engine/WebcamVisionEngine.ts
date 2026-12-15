import type { WebcamVisionMode } from '../types/studio';
import { logger } from '../utils/logger';

const log = logger.scope('webcam');

/**
 * Real-time pose estimation output extracted from client-side webcam vision.
 * Maps directly onto HumanoidPoseState fields (headYaw, armsRaise, torsoTwist).
 */
export interface VisionPoseOutput {
  headYaw: number;     // -1 .. 1
  armsRaise: number;   // -0.4 .. 1.4
  torsoTwist: number;  // -1 .. 1
  confidence: number;  // 0 .. 1
}

interface BorderAnchor {
  r: number;
  g: number;
  b: number;
  y: number;
  cb: number;
  cr: number;
  initialized: boolean;
}

interface TrackedLandmarks {
  headX: number;
  headY: number;
  headPresent: boolean;
  torsoX: number;
  torsoY: number;
  torsoPresent: boolean;
  leftArmX: number;
  leftArmY: number;
  leftArmPresent: boolean;
  rightArmX: number;
  rightArmY: number;
  rightArmPresent: boolean;
}

interface PoseRoiStats {
  totalMass: number;
  headMass: number;
  headSumX: number;
  headSumY: number;
  headArea: number;
  armMassL: number;
  armSumXL: number;
  armSumYL: number;
  armMotionL: number;
  armTopYL: number;
  armAreaL: number;
  armMassR: number;
  armSumXR: number;
  armSumYR: number;
  armMotionR: number;
  armTopYR: number;
  armAreaR: number;
  torsoMass: number;
  torsoMassL: number;
  torsoMassR: number;
  torsoSumX: number;
  torsoSumY: number;
  torsoArea: number;
}

const PROC_W = 320;
const PROC_H = 240;
const PIXEL_COUNT = PROC_W * PROC_H;

const OUT_W = 512;
const OUT_H = 384;

const CALIBRATION_FRAMES = 10;
const DEFAULT_SENSITIVITY = 0.45;

function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const denom = edge1 - edge0;
  if (denom <= 1e-6) return x >= edge1 ? 1 : 0;
  const t = clamp((x - edge0) / denom, 0, 1);
  return t * t * (3 - 2 * t);
}

function safeDiv(num: number, den: number): number {
  return den > 0 ? num / den : 0;
}

function centroidOr(present: boolean, sum: number, mass: number, fallback: number): number {
  return present ? sum / mass : fallback;
}

function computeArmElevation(
  present: boolean,
  armCy: number,
  armTopY: number,
  meanMotion: number
): number {
  if (present) {
    const centroidElev = clamp((0.60 - armCy) / 0.44, -0.4, 1.2);
    const topBoost = armTopY < 0.45 ? clamp((0.45 - armTopY) / 0.36, 0, 1) * 0.38 : 0;
    const motionBoost = clamp(meanMotion * 2.2, 0, 0.45);
    return clamp(centroidElev + topBoost + motionBoost, -0.4, 1.4);
  }
  if (meanMotion > 0.04) {
    return clamp(-0.18 + meanMotion * 2.5, -0.4, 0.8);
  }
  return -0.18;
}

/**
 * Velocity-adaptive One-Euro low-pass filter (Casiez et al., 2012).
 * Minimizes jitter during stillness while keeping rapid gestures snappy.
 */
class OneEuroFilter {
  private readonly minCutoff: number;
  private readonly beta: number;
  private readonly dCutoff: number;
  private initialized = false;
  private prevRaw = 0;
  private prevFiltered = 0;
  private prevDerivative = 0;

  constructor(minCutoff = 1.2, beta = 0.85, dCutoff = 1.0) {
    this.minCutoff = minCutoff;
    this.beta = beta;
    this.dCutoff = dCutoff;
  }

  private static smoothingFactor(dt: number, cutoff: number): number {
    const r = 2 * Math.PI * cutoff * dt;
    return r / (r + 1);
  }

  public filter(value: number, dt: number): number {
    if (!this.initialized) {
      this.initialized = true;
      this.prevRaw = value;
      this.prevFiltered = value;
      this.prevDerivative = 0;
      return value;
    }

    const alphaD = OneEuroFilter.smoothingFactor(dt, this.dCutoff);
    const rawDeriv = (value - this.prevRaw) / dt;
    const smoothDeriv = alphaD * rawDeriv + (1 - alphaD) * this.prevDerivative;

    const adaptiveCutoff = this.minCutoff + this.beta * Math.abs(smoothDeriv);
    const alpha = OneEuroFilter.smoothingFactor(dt, adaptiveCutoff);
    const filtered = alpha * value + (1 - alpha) * this.prevFiltered;

    this.prevRaw = value;
    this.prevDerivative = smoothDeriv;
    this.prevFiltered = filtered;
    return filtered;
  }

  public reset(initialValue = 0): void {
    this.initialized = false;
    this.prevRaw = initialValue;
    this.prevFiltered = initialValue;
    this.prevDerivative = 0;
  }
}

/**
 * 100% Client-Side Webcam Silhouette Segmentation & 3D Humanoid Pose MoCap Engine.
 *
 * - Zero external ML downloads or backend dependencies (instant offline execution).
 * - Internal 320x240 processing pipeline with zero per-frame typed-array allocations.
 * - Outputs a crisp 512x384 canvas ready for AsciiWebGLEngine live media texture sampling.
 */
export class WebcamVisionEngine {
  private frameFailureLogged = false;
  private _mode: WebcamVisionMode = 'off';
  private sensitivity = DEFAULT_SENSITIVITY;
  private disposed = false;

  // Offscreen canvases
  private procCanvas: HTMLCanvasElement | null = null;
  private procCtx: CanvasRenderingContext2D | null = null;
  private maskCanvas: HTMLCanvasElement | null = null;
  private maskCtx: CanvasRenderingContext2D | null = null;
  private outputCanvas: HTMLCanvasElement | null = null;
  private outputCtx: CanvasRenderingContext2D | null = null;
  private compositedImageData: ImageData | null = null;

  // Pre-allocated processing buffers (320 x 240 = 76,800 pixels)
  private readonly bgR = new Float32Array(PIXEL_COUNT);
  private readonly bgG = new Float32Array(PIXEL_COUNT);
  private readonly bgB = new Float32Array(PIXEL_COUNT);
  private readonly bgY = new Float32Array(PIXEL_COUNT);
  private readonly bgCb = new Float32Array(PIXEL_COUNT);
  private readonly bgCr = new Float32Array(PIXEL_COUNT);
  private readonly bgVar = new Float32Array(PIXEL_COUNT);

  private readonly curLuma = new Float32Array(PIXEL_COUNT);
  private readonly prevLuma = new Float32Array(PIXEL_COUNT);
  private readonly motionMap = new Float32Array(PIXEL_COUNT);
  private readonly rawMask = new Float32Array(PIXEL_COUNT);
  private readonly blurMaskA = new Float32Array(PIXEL_COUNT);
  private readonly blurMaskB = new Float32Array(PIXEL_COUNT);
  private readonly smoothMask = new Float32Array(PIXEL_COUNT);

  // Corner-edge luminance & chroma background model (5 border anchors)
  private readonly borderAnchors: BorderAnchor[] = [
    { r: 0, g: 0, b: 0, y: 0, cb: 128, cr: 128, initialized: false }, // top-left
    { r: 0, g: 0, b: 0, y: 0, cb: 128, cr: 128, initialized: false }, // top-center
    { r: 0, g: 0, b: 0, y: 0, cb: 128, cr: 128, initialized: false }, // top-right
    { r: 0, g: 0, b: 0, y: 0, cb: 128, cr: 128, initialized: false }, // mid-left
    { r: 0, g: 0, b: 0, y: 0, cb: 128, cr: 128, initialized: false }, // mid-right
  ];

  // Background model calibration state
  private bgInitialized = false;
  private calibrationFrames = 0;
  private explicitRecalibrated = false;

  // One-Euro filters for smooth, snappy mocap output
  private readonly headYawFilter = new OneEuroFilter(1.25, 0.9, 1.0);
  private readonly armsRaiseFilter = new OneEuroFilter(1.15, 1.05, 1.0);
  private readonly torsoTwistFilter = new OneEuroFilter(1.05, 0.75, 1.0);
  private readonly confidenceFilter = new OneEuroFilter(1.6, 0.25, 1.0);

  // Latest pose & smoothed 2D diagnostic landmarks
  private lastPose: VisionPoseOutput = {
    headYaw: 0,
    armsRaise: 0,
    torsoTwist: 0,
    confidence: 0,
  };

  private readonly landmarks: TrackedLandmarks = {
    headX: 0.5,
    headY: 0.24,
    headPresent: false,
    torsoX: 0.5,
    torsoY: 0.62,
    torsoPresent: false,
    leftArmX: 0.24,
    leftArmY: 0.52,
    leftArmPresent: false,
    rightArmX: 0.76,
    rightArmY: 0.52,
    rightArmPresent: false,
  };

  // Pre-allocated scratch accumulators for estimatePose() (zero per-frame allocations)
  private readonly roiStats: PoseRoiStats = {
    totalMass: 0,
    headMass: 0,
    headSumX: 0,
    headSumY: 0,
    headArea: 0,
    armMassL: 0,
    armSumXL: 0,
    armSumYL: 0,
    armMotionL: 0,
    armTopYL: 1.0,
    armAreaL: 0,
    armMassR: 0,
    armSumXR: 0,
    armSumYR: 0,
    armMotionR: 0,
    armTopYR: 1.0,
    armAreaR: 0,
    torsoMass: 0,
    torsoMassL: 0,
    torsoMassR: 0,
    torsoSumX: 0,
    torsoSumY: 0,
    torsoArea: 0,
  };

  constructor() {
    this.initCanvases();
  }

  private initCanvases(): void {
    if (typeof document === 'undefined') return;

    this.procCanvas = document.createElement('canvas');
    this.procCanvas.width = PROC_W;
    this.procCanvas.height = PROC_H;
    this.procCtx = this.procCanvas.getContext('2d', { willReadFrequently: true });

    this.maskCanvas = document.createElement('canvas');
    this.maskCanvas.width = PROC_W;
    this.maskCanvas.height = PROC_H;
    this.maskCtx = this.maskCanvas.getContext('2d');
    if (this.maskCtx) {
      this.compositedImageData = this.maskCtx.createImageData(PROC_W, PROC_H);
    }

    this.outputCanvas = document.createElement('canvas');
    this.outputCanvas.width = OUT_W;
    this.outputCanvas.height = OUT_H;
    this.outputCtx = this.outputCanvas.getContext('2d');
    this.clearOutputCanvas();
  }

  public get mode(): WebcamVisionMode {
    return this._mode;
  }

  public set mode(next: WebcamVisionMode) {
    this.setMode(next);
  }

  public getMode(): WebcamVisionMode {
    return this._mode;
  }

  public setMode(next: WebcamVisionMode): void {
    if (this.disposed) return;
    if (this._mode === next) return;
    this._mode = next;

    if (next === 'off') {
      this.clearOutputCanvas();
    } else if (!this.bgInitialized) {
      this.calibrationFrames = 0;
    }
  }

  public getSensitivity(): number {
    return this.sensitivity;
  }

  public setSensitivity(val: number): void {
    if (!Number.isFinite(val)) return;
    this.sensitivity = clamp(val, 0.1, 1.0);
  }

  public isBackgroundCalibrated(): boolean {
    return this.bgInitialized && this.calibrationFrames >= CALIBRATION_FRAMES;
  }

  public getLastPose(): VisionPoseOutput {
    return { ...this.lastPose };
  }

  /**
   * Returns the 512x384 output silhouette / diagnostic canvas directly consumable
   * as a live media texture by AsciiWebGLEngine.
   */
  public getOutputCanvas(): HTMLCanvasElement {
    if (!this.outputCanvas) {
      if (typeof document === 'undefined') {
        throw new Error('WebcamVisionEngine requires a DOM environment to create outputCanvas.');
      }
      this.initCanvases();
    }
    return this.outputCanvas!;
  }

  /**
   * Captures a fresh clean background reference over the upcoming stable frames.
   */
  public recalibrateBackground(): void {
    this.bgInitialized = false;
    this.calibrationFrames = 0;
    this.explicitRecalibrated = true;
    this.motionMap.fill(0);
    this.rawMask.fill(0);
    this.smoothMask.fill(0);
    for (let i = 0; i < this.borderAnchors.length; i++) {
      this.borderAnchors[i].initialized = false;
    }
  }

  /**
   * Processes a single webcam video frame according to the active WebcamVisionMode.
   * - 'off': returns null immediately.
   * - 'silhouette': segments human foreground onto pure #000000 black on outputCanvas, returns null.
   * - 'mocap': segments foreground, tracks head/arms/torso pose with One-Euro smoothing,
   *   renders silhouette + diagnostic skeleton onto outputCanvas, and returns VisionPoseOutput.
   */
  public processFrame(video: HTMLVideoElement, dt: number): VisionPoseOutput | null {
    if (this.disposed || this._mode === 'off') {
      return null;
    }

    if (
      !video ||
      video.readyState < 2 ||
      video.videoWidth <= 0 ||
      video.videoHeight <= 0 ||
      !this.procCtx ||
      !this.maskCtx ||
      !this.outputCtx ||
      !this.compositedImageData ||
      !this.maskCanvas
    ) {
      return null;
    }

    const safeDt = Number.isFinite(dt) && dt > 0 ? clamp(dt, 1 / 120, 0.1) : 1 / 60;

    let frameData: Uint8ClampedArray;
    try {
      this.drawMirroredCoverFrame(video);
      frameData = this.procCtx.getImageData(0, 0, PROC_W, PROC_H).data;
    } catch (err) {
      // Video not ready / canvas tainted for this frame: skip it. Logged once to avoid per-frame spam.
      if (!this.frameFailureLogged) {
        this.frameFailureLogged = true;
        log.debug('Webcam frame read failed (further failures suppressed)', err);
      }
      return null;
    }

    // 1. Update adaptive background model + corner-edge anchors + foreground segmentation mask
    this.computeSegmentationMask(frameData, safeDt);

    // 2. Render crisp feathered silhouette onto pure #000000 black
    this.renderSilhouetteOutput(frameData);

    // 3. In 'mocap' mode, extract humanoid pose & overlay diagnostic skeleton HUD
    if (this._mode === 'mocap') {
      const pose = this.estimatePose(safeDt);
      this.renderDiagnosticSkeletonOverlay(pose);
      return pose;
    }

    return null;
  }

  /**
   * Resets internal background models, motion buffers, filter states, and clears output canvas.
   */
  public reset(): void {
    this.bgR.fill(0);
    this.bgG.fill(0);
    this.bgB.fill(0);
    this.bgY.fill(0);
    this.bgCb.fill(128);
    this.bgCr.fill(128);
    this.bgVar.fill(10);

    this.curLuma.fill(0);
    this.prevLuma.fill(0);
    this.motionMap.fill(0);
    this.rawMask.fill(0);
    this.blurMaskA.fill(0);
    this.blurMaskB.fill(0);
    this.smoothMask.fill(0);

    for (let i = 0; i < this.borderAnchors.length; i++) {
      const a = this.borderAnchors[i];
      a.r = 0;
      a.g = 0;
      a.b = 0;
      a.y = 0;
      a.cb = 128;
      a.cr = 128;
      a.initialized = false;
    }

    this.bgInitialized = false;
    this.calibrationFrames = 0;
    this.explicitRecalibrated = false;

    this.headYawFilter.reset(0);
    this.armsRaiseFilter.reset(0);
    this.torsoTwistFilter.reset(0);
    this.confidenceFilter.reset(0);

    this.lastPose = {
      headYaw: 0,
      armsRaise: 0,
      torsoTwist: 0,
      confidence: 0,
    };

    this.landmarks.headX = 0.5;
    this.landmarks.headY = 0.24;
    this.landmarks.headPresent = false;
    this.landmarks.torsoX = 0.5;
    this.landmarks.torsoY = 0.62;
    this.landmarks.torsoPresent = false;
    this.landmarks.leftArmX = 0.24;
    this.landmarks.leftArmY = 0.52;
    this.landmarks.leftArmPresent = false;
    this.landmarks.rightArmX = 0.76;
    this.landmarks.rightArmY = 0.52;
    this.landmarks.rightArmPresent = false;

    this.clearOutputCanvas();
  }

  /**
   * Releases canvas resources and marks the engine disposed.
   */
  public dispose(): void {
    if (this.disposed) return;
    this._mode = 'off';
    this.reset();
    this.disposed = true;

    if (this.procCanvas) {
      this.procCanvas.width = 0;
      this.procCanvas.height = 0;
      this.procCanvas = null;
    }
    if (this.maskCanvas) {
      this.maskCanvas.width = 0;
      this.maskCanvas.height = 0;
      this.maskCanvas = null;
    }
    if (this.outputCanvas) {
      this.outputCanvas.width = 0;
      this.outputCanvas.height = 0;
      this.outputCanvas = null;
    }
    this.procCtx = null;
    this.maskCtx = null;
    this.outputCtx = null;
    this.compositedImageData = null;
  }

  // ---------------------------------------------------------------------------
  // Internal Processing Pipeline
  // ---------------------------------------------------------------------------

  private clearOutputCanvas(): void {
    if (!this.outputCtx) return;
    this.outputCtx.fillStyle = '#000000';
    this.outputCtx.fillRect(0, 0, OUT_W, OUT_H);
  }

  /**
   * Draws video mirrored horizontally with aspect-ratio cover crop into 320x240 procCanvas.
   */
  private drawMirroredCoverFrame(video: HTMLVideoElement): void {
    const ctx = this.procCtx!;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const targetAspect = PROC_W / PROC_H;
    const srcAspect = vw / vh;

    let sx = 0;
    let sy = 0;
    let sw = vw;
    let sh = vh;

    if (srcAspect > targetAspect) {
      sw = vh * targetAspect;
      sx = (vw - sw) * 0.5;
    } else if (srcAspect < targetAspect) {
      sh = vw / targetAspect;
      sy = (vh - sh) * 0.5;
    }

    ctx.save();
    ctx.translate(PROC_W, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, sx, sy, sw, sh, 0, 0, PROC_W, PROC_H);
    ctx.restore();
  }

  /**
   * Samples the 5 outer corner-edge strips (top-left, top-center, top-right, mid-left, mid-right)
   * to maintain a live room-wall luminance & chroma reference that works even if the user
   * starts seated directly in front of the camera.
   */
  private updateBorderAnchors(data: Uint8ClampedArray, dt: number): void {
    const regions: readonly [number, number, number, number][] = [
      [2, 2, 34, 28],                        // 0: top-left corner
      [PROC_W / 2 - 22, 2, PROC_W / 2 + 22, 16], // 1: top-center edge
      [PROC_W - 34, 2, PROC_W - 2, 28],      // 2: top-right corner
      [2, 56, 18, 128],                      // 3: mid-left edge
      [PROC_W - 18, 56, PROC_W - 2, 128],    // 4: mid-right edge
    ];

    const adaptAlpha = clamp(dt * 1.4, 0.02, 0.14);

    for (let aIdx = 0; aIdx < regions.length; aIdx++) {
      const [x0, y0, x1, y1] = regions[aIdx];
      let sumR = 0;
      let sumG = 0;
      let sumB = 0;
      let motionSum = 0;
      let count = 0;

      for (let y = y0; y < y1; y += 2) {
        const row = y * PROC_W;
        for (let x = x0; x < x1; x += 2) {
          const pIdx = row + x;
          const o = pIdx * 4;
          sumR += data[o];
          sumG += data[o + 1];
          sumB += data[o + 2];
          motionSum += this.motionMap[pIdx];
          count++;
        }
      }

      if (count === 0) continue;
      const meanMotion = motionSum / count;
      const anchor = this.borderAnchors[aIdx];

      // Skip updating border anchor while a hand/limb is actively waving over that border
      if (anchor.initialized && meanMotion > 0.14) continue;

      const r = sumR / count;
      const g = sumG / count;
      const b = sumB / count;
      const yVal = 0.299 * r + 0.587 * g + 0.114 * b;
      const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

      if (!anchor.initialized) {
        anchor.r = r;
        anchor.g = g;
        anchor.b = b;
        anchor.y = yVal;
        anchor.cb = cb;
        anchor.cr = cr;
        anchor.initialized = true;
      } else {
        anchor.r += (r - anchor.r) * adaptAlpha;
        anchor.g += (g - anchor.g) * adaptAlpha;
        anchor.b += (b - anchor.b) * adaptAlpha;
        anchor.y += (yVal - anchor.y) * adaptAlpha;
        anchor.cb += (cb - anchor.cb) * adaptAlpha;
        anchor.cr += (cr - anchor.cr) * adaptAlpha;
      }
    }
  }

  /**
   * Computes the foreground soft alpha mask by combining:
   * - Adaptive per-pixel RGB/YCbCr background-delta distance (with slow static-pixel drift adaptation)
   * - Corner-edge luminance & chroma reference distance (for immediate green-screen-free segmentation)
   * - Motion energy & luminance gradient edge boost
   * - Dual-pass 3x3 box-blur feathering + asymmetric temporal stabilization
   */
  private initBackgroundModel(data: Uint8ClampedArray): void {
    for (let i = 0; i < PIXEL_COUNT; i++) {
      const o = i * 4;
      const r = data[o];
      const g = data[o + 1];
      const b = data[o + 2];
      const y = 0.299 * r + 0.587 * g + 0.114 * b;
      const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

      this.curLuma[i] = y;
      this.prevLuma[i] = y;
      this.motionMap[i] = 0;

      this.bgR[i] = r;
      this.bgG[i] = g;
      this.bgB[i] = b;
      this.bgY[i] = y;
      this.bgCb[i] = cb;
      this.bgCr[i] = cr;
      this.bgVar[i] = 10;
    }
    this.bgInitialized = true;
    this.calibrationFrames = 1;
  }

  private updateLumaAndMotion(data: Uint8ClampedArray, motionDecay: number): void {
    for (let i = 0; i < PIXEL_COUNT; i++) {
      const o = i * 4;
      const y = 0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2];
      this.curLuma[i] = y;

      const diffY = Math.abs(y - this.prevLuma[i]);
      const instMotion = clamp((diffY - 9) / 34, 0, 1);
      const decayed = this.motionMap[i] * motionDecay;
      this.motionMap[i] = instMotion > decayed ? instMotion : decayed;
      this.prevLuma[i] = y;
    }
  }

  private refineCalibrationModel(data: Uint8ClampedArray): void {
    this.calibrationFrames++;
    const blend = 1 / this.calibrationFrames;
    for (let i = 0; i < PIXEL_COUNT; i++) {
      if (this.motionMap[i] > 0.12) continue;
      const o = i * 4;
      const r = data[o];
      const g = data[o + 1];
      const b = data[o + 2];
      const y = this.curLuma[i];
      const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
      const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

      const dY = Math.abs(y - this.bgY[i]);
      this.bgVar[i] = clamp(this.bgVar[i] + (dY - this.bgVar[i]) * blend, 6, 26);

      this.bgR[i] += (r - this.bgR[i]) * blend;
      this.bgG[i] += (g - this.bgG[i]) * blend;
      this.bgB[i] += (b - this.bgB[i]) * blend;
      this.bgY[i] += (y - this.bgY[i]) * blend;
      this.bgCb[i] += (cb - this.bgCb[i]) * blend;
      this.bgCr[i] += (cr - this.bgCr[i]) * blend;
    }
  }

  private computeMinBorderDist(
    r: number,
    g: number,
    b: number,
    y: number,
    cb: number,
    cr: number
  ): number {
    const anchors = this.borderAnchors;
    let minBorderDist = 1e6;
    for (let a = 0; a < 5; a++) {
      const anc = anchors[a];
      if (!anc.initialized) continue;
      const adr = r - anc.r;
      const adg = g - anc.g;
      const adb = b - anc.b;
      const aRgb = Math.sqrt((adr * adr + adg * adg + adb * adb) * 0.3333333);
      const aY = Math.abs(y - anc.y);
      const aCb = cb - anc.cb;
      const aCr = cr - anc.cr;
      const aChroma = Math.sqrt(aCb * aCb + aCr * aCr);
      const dist = aRgb * 0.45 + aY * 0.22 + aChroma * 1.52;
      if (dist < minBorderDist) minBorderDist = dist;
    }
    return minBorderDist;
  }

  private applyMaskPostProcess(dt: number): void {
    // Pass 2: 3x3 box blur #1 (denoises isolated speckles & bridges tiny gaps)
    this.boxBlur3x3(this.rawMask, this.blurMaskA);

    // Shape contrast on denoised mask so foreground interior is solid 1.0 and noise floor is 0.0
    for (let i = 0; i < PIXEL_COUNT; i++) {
      this.blurMaskA[i] = smoothstep(0.24, 0.72, this.blurMaskA[i]);
    }

    // Pass 3: 3x3 box blur #2 (silky feathered alpha edge around human silhouette)
    this.boxBlur3x3(this.blurMaskA, this.blurMaskB);

    // Pass 4: Asymmetric temporal alpha smoothing (fast attack, smooth release)
    const attack = clamp(dt * 34, 0.48, 0.78);
    const release = clamp(dt * 20, 0.28, 0.55);
    for (let i = 0; i < PIXEL_COUNT; i++) {
      const target = this.blurMaskB[i];
      const cur = this.smoothMask[i];
      const rate = target >= cur ? attack : release;
      this.smoothMask[i] = cur + (target - cur) * rate;
    }
  }

  private computeSegmentationMask(data: Uint8ClampedArray, dt: number): void {
    const motionDecay = Math.exp(-dt * 4.5);
    const driftAlpha = clamp(dt * 0.75, 0.004, 0.025);

    // Pass 0: Compute current luminance and temporal motion energy
    if (!this.bgInitialized) {
      this.initBackgroundModel(data);
    } else {
      this.updateLumaAndMotion(data, motionDecay);
    }
    this.updateBorderAnchors(data, dt);

    // Refine initial clean background model during first stable frames
    const inCalibration = this.calibrationFrames < CALIBRATION_FRAMES;
    if (inCalibration) {
      this.refineCalibrationModel(data);
    }

    // Sensitivity maps [0.1 .. 1.0] -> higher sensitivity = lower foreground threshold
    const thresholdLow = 54 - this.sensitivity * 38; // 0.45 -> 36.9
    const thresholdHigh = thresholdLow + 24;
    const motionGain = 28 + this.sensitivity * 20;
    const borderWeight = this.explicitRecalibrated ? 0.52 : 0.88;

    const invW = 1 / PROC_W;
    const invH = 1 / PROC_H;

    // Pass 1: Foreground probability from bg-delta + corner-edge model + motion + edge gradient
    for (let py = 0; py < PROC_H; py++) {
      const rowOffset = py * PROC_W;
      const ny = py * invH;
      const pyUp = py > 0 ? rowOffset - PROC_W : rowOffset;
      const pyDn = py < PROC_H - 1 ? rowOffset + PROC_W : rowOffset;

      // Soft vertical human prior: stronger near head/torso/shoulders, tapers at very top edge
      const verticalPrior = smoothstep(0.03, 0.22, ny);

      for (let px = 0; px < PROC_W; px++) {
        const idx = rowOffset + px;
        const o = idx * 4;
        const r = data[o];
        const g = data[o + 1];
        const b = data[o + 2];
        const y = this.curLuma[idx];
        const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
        const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;

        // 1A) Per-pixel learned background distance (RGB + YCbCr with shadow-tolerant chroma weighting)
        const dr = r - this.bgR[idx];
        const dg = g - this.bgG[idx];
        const db = b - this.bgB[idx];
        const dRgb = Math.sqrt((dr * dr + dg * dg + db * db) * 0.3333333);
        const dY = Math.abs(y - this.bgY[idx]);
        const dCb = cb - this.bgCb[idx];
        const dCr = cr - this.bgCr[idx];
        const dChroma = Math.sqrt(dCb * dCb + dCr * dCr);
        const noiseFloor = this.bgVar[idx] * 0.45;
        const bgScore = Math.max(0, dRgb * 0.48 + dY * 0.24 + dChroma * 1.48 - noiseFloor);

        // 1B) Corner-edge background anchor distance (min distance to any room-border anchor)
        const minBorderDist = this.computeMinBorderDist(r, g, b, y, cb, cr);

        // Spatial human-center prior keeps corner wall clutter suppressed while separating seated users
        const nx = px * invW;
        const dxCenter = (nx - 0.5) * 1.85;
        const radialPrior = clamp(1.08 - dxCenter * dxCenter * 0.62, 0.22, 1.0) * verticalPrior;
        const borderScore = minBorderDist < 1e5 ? minBorderDist * borderWeight * radialPrior : 0;

        let combinedScore = bgScore > borderScore ? bgScore : borderScore;

        // 1C) Motion energy boost (keeps moving arms/hands solid)
        const motion = this.motionMap[idx];
        combinedScore += motion * motionGain;

        // 1D) Lightweight 4-neighbor gradient edge boost (crisp silhouette boundary)
        const pxL = px > 0 ? idx - 1 : idx;
        const pxR = px < PROC_W - 1 ? idx + 1 : idx;
        const gx = Math.abs(this.curLuma[pxR] - this.curLuma[pxL]);
        const gy = Math.abs(this.curLuma[pyDn + px] - this.curLuma[pyUp + px]);
        const edge = clamp((gx + gy - 14) / 88, 0, 1);
        if (combinedScore > thresholdLow * 0.52) {
          combinedScore += edge * 12;
        }

        const prob = smoothstep(thresholdLow, thresholdHigh, combinedScore);
        this.rawMask[idx] = prob;

        // 1E) Slow adaptive background drift for confirmed static background pixels
        if (!inCalibration && prob < 0.16 && motion < 0.05) {
          this.bgR[idx] += (r - this.bgR[idx]) * driftAlpha;
          this.bgG[idx] += (g - this.bgG[idx]) * driftAlpha;
          this.bgB[idx] += (b - this.bgB[idx]) * driftAlpha;
          this.bgY[idx] += (y - this.bgY[idx]) * driftAlpha;
          this.bgCb[idx] += (cb - this.bgCb[idx]) * driftAlpha;
          this.bgCr[idx] += (cr - this.bgCr[idx]) * driftAlpha;
        }
      }
    }

    this.applyMaskPostProcess(dt);
  }

  private boxBlur3x3(src: Float32Array, dst: Float32Array): void {
    const inv9 = 1 / 9;

    // Copy border rows cleanly
    for (let x = 0; x < PROC_W; x++) {
      dst[x] = src[x];
      const bIdx = (PROC_H - 1) * PROC_W + x;
      dst[bIdx] = src[bIdx];
    }

    for (let y = 1; y < PROC_H - 1; y++) {
      const row = y * PROC_W;
      const rowUp = row - PROC_W;
      const rowDn = row + PROC_W;

      dst[row] = src[row];
      dst[row + PROC_W - 1] = src[row + PROC_W - 1];

      for (let x = 1; x < PROC_W - 1; x++) {
        const sum =
          src[rowUp + x - 1] +
          src[rowUp + x] +
          src[rowUp + x + 1] +
          src[row + x - 1] +
          src[row + x] +
          src[row + x + 1] +
          src[rowDn + x - 1] +
          src[rowDn + x] +
          src[rowDn + x + 1];
        dst[row + x] = sum * inv9;
      }
    }
  }

  /**
   * Composites the segmented foreground onto pure #000000 black and upscales cleanly
   * to the 512x384 output canvas.
   */
  private renderSilhouetteOutput(frameData: Uint8ClampedArray): void {
    const out = this.compositedImageData!.data;

    for (let i = 0; i < PIXEL_COUNT; i++) {
      const a = this.smoothMask[i];
      const o = i * 4;

      if (a < 0.015) {
        out[o] = 0;
        out[o + 1] = 0;
        out[o + 2] = 0;
        out[o + 3] = 255;
      } else {
        // Subtle silhouette rim lift makes ASCII/Halftone/Braille contours pop cleanly
        const rimBoost = 1 + 4 * a * (1 - a) * 0.16;
        const scale = a * rimBoost;
        out[o] = Math.min(255, frameData[o] * scale);
        out[o + 1] = Math.min(255, frameData[o + 1] * scale);
        out[o + 2] = Math.min(255, frameData[o + 2] * scale);
        out[o + 3] = 255;
      }
    }

    this.maskCtx!.putImageData(this.compositedImageData!, 0, 0);

    const oCtx = this.outputCtx!;
    oCtx.fillStyle = '#000000';
    oCtx.fillRect(0, 0, OUT_W, OUT_H);
    oCtx.imageSmoothingEnabled = true;
    oCtx.imageSmoothingQuality = 'high';
    oCtx.drawImage(this.maskCanvas!, 0, 0, OUT_W, OUT_H);
  }

  private resetRoiStats(): void {
    const s = this.roiStats;
    s.totalMass = 0;
    s.headMass = 0;
    s.headSumX = 0;
    s.headSumY = 0;
    s.headArea = 0;
    s.armMassL = 0;
    s.armSumXL = 0;
    s.armSumYL = 0;
    s.armMotionL = 0;
    s.armTopYL = 1.0;
    s.armAreaL = 0;
    s.armMassR = 0;
    s.armSumXR = 0;
    s.armSumYR = 0;
    s.armMotionR = 0;
    s.armTopYR = 1.0;
    s.armAreaR = 0;
    s.torsoMass = 0;
    s.torsoMassL = 0;
    s.torsoMassR = 0;
    s.torsoSumX = 0;
    s.torsoSumY = 0;
    s.torsoArea = 0;
  }

  private accumulateHeadSample(nx: number, ny: number, m: number, mot: number): void {
    if (nx < 0.25 || nx > 0.75) return;
    const s = this.roiStats;
    s.headArea++;
    if (m > 0.12) {
      const w = m * (1 + mot * 1.15);
      s.headMass += w;
      s.headSumX += nx * w;
      s.headSumY += ny * w;
    }
  }

  private accumulateArmSamples(nx: number, ny: number, m: number, mot: number): void {
    const s = this.roiStats;
    // Left Arm ROI: x in [0.02, 0.36]
    if (nx >= 0.02 && nx <= 0.36) {
      s.armAreaL++;
      s.armMotionL += mot;
      if (m > 0.14) {
        const w = m * (1 + mot * 1.4);
        s.armMassL += w;
        s.armSumXL += nx * w;
        s.armSumYL += ny * w;
        if (m > 0.35 && ny < s.armTopYL) {
          s.armTopYL = ny;
        }
      }
    }
    // Right Arm ROI: x in [0.64, 0.98]
    if (nx >= 0.64 && nx <= 0.98) {
      s.armAreaR++;
      s.armMotionR += mot;
      if (m > 0.14) {
        const w = m * (1 + mot * 1.4);
        s.armMassR += w;
        s.armSumXR += nx * w;
        s.armSumYR += ny * w;
        if (m > 0.35 && ny < s.armTopYR) {
          s.armTopYR = ny;
        }
      }
    }
  }

  private accumulateTorsoSample(nx: number, ny: number, m: number): void {
    if (nx < 0.16 || nx > 0.84) return;
    const s = this.roiStats;
    s.torsoArea++;
    if (m > 0.12) {
      s.torsoMass += m;
      s.torsoSumX += nx * m;
      s.torsoSumY += ny * m;
      if (nx < 0.5) {
        s.torsoMassL += m;
      } else {
        s.torsoMassR += m;
      }
    }
  }

  private collectPoseRoiStats(step: number): void {
    this.resetRoiStats();
    const s = this.roiStats;
    const invW = 1 / PROC_W;
    const invH = 1 / PROC_H;

    for (let py = 0; py < PROC_H; py += step) {
      const ny = py * invH;
      const row = py * PROC_W;

      const inHeadY = ny >= 0.04 && ny <= 0.44;
      const inArmY = ny >= 0.04 && ny <= 0.72;
      const inTorsoY = ny >= 0.40 && ny <= 0.88;

      for (let px = 0; px < PROC_W; px += step) {
        const idx = row + px;
        const m = this.smoothMask[idx];
        const mot = this.motionMap[idx];
        const nx = px * invW;

        s.totalMass += m;
        if (inHeadY) this.accumulateHeadSample(nx, ny, m, mot);
        if (inArmY) this.accumulateArmSamples(nx, ny, m, mot);
        if (inTorsoY) this.accumulateTorsoSample(nx, ny, m);
      }
    }
  }

  private updateDiagnosticLandmarks(
    dt: number,
    headPresent: boolean,
    headCx: number,
    headCy: number,
    torsoPresent: boolean,
    torsoCx: number,
    torsoCy: number,
    leftArmPresent: boolean,
    armCxL: number,
    armCyL: number,
    rightArmPresent: boolean,
    armCxR: number,
    armCyR: number
  ): void {
    const lmBlend = clamp(dt * 14, 0.15, 0.55);
    this.landmarks.headX += (headCx - this.landmarks.headX) * lmBlend;
    this.landmarks.headY += (headCy - this.landmarks.headY) * lmBlend;
    this.landmarks.headPresent = headPresent;
    this.landmarks.torsoX += (torsoCx - this.landmarks.torsoX) * lmBlend;
    this.landmarks.torsoY += (torsoCy - this.landmarks.torsoY) * lmBlend;
    this.landmarks.torsoPresent = torsoPresent;
    this.landmarks.leftArmX += (armCxL - this.landmarks.leftArmX) * lmBlend;
    this.landmarks.leftArmY += (armCyL - this.landmarks.leftArmY) * lmBlend;
    this.landmarks.leftArmPresent = leftArmPresent;
    this.landmarks.rightArmX += (armCxR - this.landmarks.rightArmX) * lmBlend;
    this.landmarks.rightArmY += (armCyR - this.landmarks.rightArmY) * lmBlend;
    this.landmarks.rightArmPresent = rightArmPresent;
  }

  /**
   * Analyzes foreground mask & motion distribution across upper-center (head),
   * upper-left/upper-right quadrants (arms), and mid-torso (horizontal balance),
   * smoothed with One-Euro filters.
   */
  private estimatePose(dt: number): VisionPoseOutput {
    // Subsample step=2 (160x120 = 19,200 samples) for ultra-fast spatial moment analysis
    const step = 2;
    this.collectPoseRoiStats(step);
    const s = this.roiStats;

    const totalSamples = (PROC_W / step) * (PROC_H / step);
    const fgRatio = s.totalMass / totalSamples;
    const headCoverage = safeDiv(s.headMass, s.headArea);
    const torsoCoverage = safeDiv(s.torsoMass, s.torsoArea);
    const armPresenceL = safeDiv(s.armMassL, s.armAreaL);
    const armPresenceR = safeDiv(s.armMassR, s.armAreaR);
    const meanArmMotionL = safeDiv(s.armMotionL, s.armAreaL);
    const meanArmMotionR = safeDiv(s.armMotionR, s.armAreaR);

    // Centroids with safe neutral fallbacks
    const headPresent = headCoverage > 0.035;
    const torsoPresent = torsoCoverage > 0.04;
    const leftArmPresent = armPresenceL > 0.025;
    const rightArmPresent = armPresenceR > 0.025;

    const headCx = centroidOr(headPresent, s.headSumX, s.headMass, 0.5);
    const headCy = centroidOr(headPresent, s.headSumY, s.headMass, 0.24);
    const torsoCx = centroidOr(torsoPresent, s.torsoSumX, s.torsoMass, 0.5);
    const torsoCy = centroidOr(torsoPresent, s.torsoSumY, s.torsoMass, 0.62);
    const armCxL = centroidOr(leftArmPresent, s.armSumXL, s.armMassL, 0.24);
    const armCyL = centroidOr(leftArmPresent, s.armSumYL, s.armMassL, 0.56);
    const armCxR = centroidOr(rightArmPresent, s.armSumXR, s.armMassR, 0.76);
    const armCyR = centroidOr(rightArmPresent, s.armSumYR, s.armMassR, 0.56);

    // Smooth 2D diagnostic landmarks for jitter-free skeleton drawing
    this.updateDiagnosticLandmarks(
      dt,
      headPresent,
      headCx,
      headCy,
      torsoPresent,
      torsoCx,
      torsoCy,
      leftArmPresent,
      armCxL,
      armCyL,
      rightArmPresent,
      armCxR,
      armCyR
    );

    // 1. Head Yaw (-1 .. 1): upper-center head centroid offset relative to center & torso
    let rawHeadYaw = 0;
    if (headPresent) {
      const centerOffset = (headCx - 0.5) / 0.18;
      const torsoOffset = (headCx - torsoCx) / 0.13;
      rawHeadYaw = clamp(centerOffset * 0.62 + torsoOffset * 0.38, -1, 1);
    }

    // 2. Arms Raise (-0.4 .. 1.4): upper-left & upper-right arm elevation + motion energy
    const elevL = computeArmElevation(leftArmPresent, armCyL, s.armTopYL, meanArmMotionL);
    const elevR = computeArmElevation(rightArmPresent, armCyR, s.armTopYR, meanArmMotionR);
    const maxArmElev = elevL > elevR ? elevL : elevR;
    const avgArmElev = (elevL + elevR) * 0.5;
    const rawArmsRaise = clamp(maxArmElev * 0.64 + avgArmElev * 0.36, -0.4, 1.4);

    // 3. Torso Twist (-1 .. 1): mid-torso horizontal balance + upper-body directional energy
    let rawTorsoTwist = 0;
    if (torsoPresent) {
      const massBalance = (s.torsoMassR - s.torsoMassL) / (s.torsoMassR + s.torsoMassL + 1e-4);
      const centroidShift = (torsoCx - 0.5) / 0.2;
      const motionAsym = clamp((meanArmMotionR - meanArmMotionL) * 1.8, -0.45, 0.45);
      rawTorsoTwist = clamp(massBalance * 0.52 + centroidShift * 0.38 + motionAsym * 0.22, -1, 1);
    }

    // 4. Tracking Confidence (0 .. 1)
    // Peaks when foreground fills a healthy human fraction (~6%..68% of frame) with head/torso detected
    const presenceLow = smoothstep(0.025, 0.10, fgRatio);
    const presenceHigh = 1 - smoothstep(0.72, 0.94, fgRatio);
    const bodyPresence = presenceLow * presenceHigh;
    const headScore = smoothstep(0.02, 0.14, headCoverage);
    const torsoScore = smoothstep(0.025, 0.16, torsoCoverage);
    const calScore = clamp(this.calibrationFrames / CALIBRATION_FRAMES, 0.25, 1);
    const rawConfidence = clamp(
      (bodyPresence * 0.45 + headScore * 0.28 + torsoScore * 0.27) * calScore,
      0,
      1
    );

    // Velocity-adaptive One-Euro smoothing
    const smoothHeadYaw = clamp(this.headYawFilter.filter(rawHeadYaw, dt), -1, 1);
    const smoothArmsRaise = clamp(this.armsRaiseFilter.filter(rawArmsRaise, dt), -0.4, 1.4);
    const smoothTorsoTwist = clamp(this.torsoTwistFilter.filter(rawTorsoTwist, dt), -1, 1);
    const smoothConfidence = clamp(this.confidenceFilter.filter(rawConfidence, dt), 0, 1);

    this.lastPose = {
      headYaw: smoothHeadYaw,
      armsRaise: smoothArmsRaise,
      torsoTwist: smoothTorsoTwist,
      confidence: smoothConfidence,
    };

    return { ...this.lastPose };
  }

  /**
   * Draws a crisp, minimalist diagnostic skeleton & tracking reticle overlay onto outputCanvas
   * when running in 'mocap' mode.
   */
  private renderDiagnosticSkeletonOverlay(pose: VisionPoseOutput): void {
    const ctx = this.outputCtx!;
    const lm = this.landmarks;
    const conf = pose.confidence;

    ctx.save();

    // Subtle corner framing brackets
    ctx.strokeStyle = `rgba(34, 211, 238, ${0.22 + conf * 0.25})`;
    ctx.lineWidth = 1.5;
    const pad = 12;
    const len = 18;
    ctx.beginPath();
    // Top-left
    ctx.moveTo(pad, pad + len);
    ctx.lineTo(pad, pad);
    ctx.lineTo(pad + len, pad);
    // Top-right
    ctx.moveTo(OUT_W - pad - len, pad);
    ctx.lineTo(OUT_W - pad, pad);
    ctx.lineTo(OUT_W - pad, pad + len);
    // Bottom-left
    ctx.moveTo(pad, OUT_H - pad - len);
    ctx.lineTo(pad, OUT_H - pad);
    ctx.lineTo(pad + len, OUT_H - pad);
    // Bottom-right
    ctx.moveTo(OUT_W - pad - len, OUT_H - pad);
    ctx.lineTo(OUT_W - pad, OUT_H - pad);
    ctx.lineTo(OUT_W - pad, OUT_H - pad - len);
    ctx.stroke();

    // Compute 2D skeleton joint positions from tracked landmarks & pose parameters
    const headX = lm.headX * OUT_W;
    const headY = lm.headY * OUT_H;

    const neckX = (lm.headX * 0.45 + lm.torsoX * 0.55) * OUT_W;
    const neckY = clamp(headY + OUT_H * 0.13, OUT_H * 0.26, OUT_H * 0.52);

    const shoulderHalfSpan = OUT_W * 0.145 * (1 - Math.abs(pose.torsoTwist) * 0.18);
    const shoulderTilt = pose.torsoTwist * 10;
    const lShoulderX = neckX - shoulderHalfSpan;
    const lShoulderY = neckY + 12 - shoulderTilt;
    const rShoulderX = neckX + shoulderHalfSpan;
    const rShoulderY = neckY + 12 + shoulderTilt;

    const pelvisX = lm.torsoX * OUT_W + pose.torsoTwist * 12;
    const pelvisY = clamp(lm.torsoY * OUT_H + OUT_H * 0.16, neckY + 75, OUT_H - 22);
    const spineX = (neckX + pelvisX) * 0.5;
    const spineY = (neckY + pelvisY) * 0.5;

    // Hands follow tracked arm centroids when detected, else synthesize smoothly from armsRaise
    const armLiftPx = pose.armsRaise * 85;
    const lHandX = lm.leftArmPresent ? lm.leftArmX * OUT_W : lShoulderX - 54;
    const lHandY = lm.leftArmPresent ? lm.leftArmY * OUT_H : clamp(lShoulderY + 72 - armLiftPx, 28, OUT_H - 28);
    const rHandX = lm.rightArmPresent ? lm.rightArmX * OUT_W : rShoulderX + 54;
    const rHandY = lm.rightArmPresent ? lm.rightArmY * OUT_H : clamp(rShoulderY + 72 - armLiftPx, 28, OUT_H - 28);

    const lElbowX = (lShoulderX + lHandX) * 0.5 - 12;
    const lElbowY = (lShoulderY + lHandY) * 0.5 + 14;
    const rElbowX = (rShoulderX + rHandX) * 0.5 + 12;
    const rElbowY = (rShoulderY + rHandY) * 0.5 + 14;

    const alpha = 0.25 + conf * 0.7;

    // Draw glowing bones
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(34, 211, 238, 0.75)';
    ctx.shadowBlur = 8;
    ctx.strokeStyle = `rgba(34, 211, 238, ${alpha})`;
    ctx.lineWidth = 2.4;

    ctx.beginPath();
    // Spine & head
    ctx.moveTo(pelvisX, pelvisY);
    ctx.lineTo(spineX, spineY);
    ctx.lineTo(neckX, neckY);
    ctx.lineTo(headX, headY);
    // Shoulders
    ctx.moveTo(lShoulderX, lShoulderY);
    ctx.lineTo(neckX, neckY);
    ctx.lineTo(rShoulderX, rShoulderY);
    // Left arm
    ctx.moveTo(lShoulderX, lShoulderY);
    ctx.lineTo(lElbowX, lElbowY);
    ctx.lineTo(lHandX, lHandY);
    // Right arm
    ctx.moveTo(rShoulderX, rShoulderY);
    ctx.lineTo(rElbowX, rElbowY);
    ctx.lineTo(rHandX, rHandY);
    ctx.stroke();

    // Head tracking halo ring
    ctx.beginPath();
    ctx.arc(headX, headY, 17, 0, Math.PI * 2);
    ctx.strokeStyle = `rgba(52, 211, 153, ${alpha * 0.9})`;
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Yaw direction indicator tick on head halo
    const yawAngle = -Math.PI * 0.5 + pose.headYaw * 0.95;
    ctx.beginPath();
    ctx.moveTo(headX + Math.cos(yawAngle) * 17, headY + Math.sin(yawAngle) * 17);
    ctx.lineTo(headX + Math.cos(yawAngle) * 26, headY + Math.sin(yawAngle) * 26);
    ctx.stroke();

    // Joint nodes
    ctx.shadowBlur = 0;
    const joints: readonly [number, number, boolean][] = [
      [headX, headY, lm.headPresent],
      [neckX, neckY, lm.torsoPresent],
      [lShoulderX, lShoulderY, lm.torsoPresent],
      [rShoulderX, rShoulderY, lm.torsoPresent],
      [lElbowX, lElbowY, lm.leftArmPresent],
      [lHandX, lHandY, lm.leftArmPresent],
      [rElbowX, rElbowY, lm.rightArmPresent],
      [rHandX, rHandY, lm.rightArmPresent],
      [spineX, spineY, lm.torsoPresent],
      [pelvisX, pelvisY, lm.torsoPresent],
    ];

    for (let i = 0; i < joints.length; i++) {
      const [jx, jy, active] = joints[i];
      ctx.beginPath();
      ctx.arc(jx, jy, active ? 4.2 : 3.0, 0, Math.PI * 2);
      ctx.fillStyle = active ? `rgba(110, 231, 183, ${alpha})` : `rgba(148, 163, 184, ${alpha * 0.65})`;
      ctx.fill();
    }

    // Compact bottom-left confidence bar
    const barX = 18;
    const barY = OUT_H - 24;
    const barW = 92;
    const barH = 5;
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.fillRect(barX, barY, barW, barH);
    ctx.fillStyle = conf > 0.45 ? '#34d399' : '#fbbf24';
    ctx.fillRect(barX, barY, Math.round(barW * conf), barH);

    ctx.restore();
  }
}
