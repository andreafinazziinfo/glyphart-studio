import type { GpuTelemetry, RenderStyleId, SceneId, StudioConfig } from '../types/studio';

/*
 * Frame-cost estimator (Piano v9 N5). Pure module: a documented weight table turns a `StudioConfig`
 * plus the output size into an estimated GPU cost in ms/frame, a light/medium/heavy band and the
 * factor that costs most. Nothing here touches the engine or the DOM.
 *
 * Model: cost = FIXED_MS + sum(term), every term in ms for a 1-megapixel canvas, scaled by the
 * actual pixel count. The weights are heuristics for a mid-range integrated GPU at 1 MP (they rank
 * settings correctly; the absolute value is an order of magnitude, see `compareWithMeasured`).
 */

export type PerfBand = 'light' | 'medium' | 'heavy';

/** Estimated ms/frame for scenes, per megapixel. Raymarched/3D scenes cost more than 2D fields. */
export const SCENE_MS_PER_MP: Record<SceneId, number> = {
  humanoid_3d: 1.6, // three.js render + upload of the 3D canvas as a texture
  model_3d: 1.9,
  sdf_torus: 1.3, // raymarched
  fluid_swirl: 1.1, // plus a ping-pong fluid pass
  curl_aurora: 0.8,
  ribbons: 0.55,
  topo_waves: 0.5,
  media_upload: 0.6, // video frame upload
  kinetic_text: 0.3,
  fire_embers: 0.85,
  water_caustics: 0.9,
  wind_flow: 0.75,
};

/** Master pass (glyph lookup) per megapixel, by render style. */
export const STYLE_MS_PER_MP: Record<RenderStyleId, number> = {
  pixel: 0.4,
  ascii: 0.6,
  halftone: 0.7,
  native: 0.75,
  atkinson: 0.8,
  stipple_dither: 0.85,
  braille_dots: 0.9,
  risograph: 0.95,
  crt_vhs: 1.0,
  contour_ink: 1.15,
  edge: 1.05,
  liquid_glass: 1.25,
};

export const WEIGHTS = {
  /** Constant per-frame overhead (state, draw calls). */
  fixedMs: 0.4,
  /** Trails/temporal pass: always runs; blending previous frame costs extra. */
  trailsBaseMsPerMp: 0.15,
  trailsMsPerMp: 0.35, // x trails (0..0.92)
  temporalMsPerMp: 0.2, // x temporalSmooth (0..0.85)
  /** Dual-pass separable bloom, only when bloom > 0. */
  bloomBaseMsPerMp: 0.5,
  bloomMsPerMp: 0.9, // x bloom (0..1)
  rgbSplitMsPerMp: 0.25, // x rgbSplit (extra texture taps)
  glitchMsPerMp: 0.15, // x glitch
  edgeMsPerMp: 0.4, // edge detection (Sobel taps)
  ditheringMsPerMp: 0.1,
  ansiBgMsPerMp: 0.05,
  particlesMsPerMp: 0.45, // x particles
  warpMsPerMp: 0.1, // each of waveWarp / twist / kaleidoscope when active
  scanlinesMsPerMp: 0.05,
  vignetteMsPerMp: 0.03,
  /** Per 10,000 grid cells (cell sampling cost grows as cells get smaller). */
  gridMsPer10kCells: 0.04,
  /** Extra layer: composite pass per megapixel, on top of its scene cost. */
  compositeMsPerMp: 0.4,
  /** Custom GLSL is unknown code: assume a medium-heavy shader. */
  customShaderMsPerMp: 1.0,
  /** Extra for image-based lighting / lip-sync on 3D scenes. */
  pbrMsPerMp: 0.5,
  lipSyncMs: 0.1,
  audioReactiveMs: 0.05,
  /** Height of a glyph cell relative to its width (engine: cellSize * 1.48). */
  cellAspect: 1.48,
} as const;

/** Band thresholds in ms/frame (60 fps = 16.6 ms; leave room for the browser and the UI). */
export const BAND_LIGHT_MAX_MS = 6;
export const BAND_MEDIUM_MAX_MS = 12;

export type CostFactorId =
  | 'scene'
  | 'layers'
  | 'style'
  | 'grid'
  | 'bloom'
  | 'trails'
  | 'rgbSplit'
  | 'glitch'
  | 'edge'
  | 'particles'
  | 'warp'
  | 'customShader'
  | 'model3d'
  | 'post'
  | 'base';

export interface CostFactor {
  id: CostFactorId;
  ms: number;
}

export interface CostEstimate {
  /** Estimated ms per frame (2 decimals). */
  ms: number;
  /** Frame rate the estimate allows (capped at 60). */
  fps: number;
  band: PerfBand;
  /** Contributions, largest first (the `base` overhead is excluded from `top`). */
  factors: CostFactor[];
  top: CostFactorId;
  cells: number;
  megapixels: number;
}

export interface EstimateInput {
  config: StudioConfig;
  /** Canvas size in device pixels. */
  width: number;
  height: number;
  /** Device pixel ratio (to derive the cell grid from device pixels). Default 1. */
  dpr?: number;
}

const clamp01 = (v: number): number => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : 0);
const pos = (v: number): number => (Number.isFinite(v) && v > 0 ? v : 0);

/** Number of glyph cells the master pass draws for this canvas and cell size. */
export function gridCells(width: number, height: number, cellSize: number, dpr = 1): number {
  const cell = Math.max(Number.isFinite(cellSize) ? cellSize : 8, 1);
  const d = dpr > 0 ? dpr : 1;
  const cssW = pos(width) / d;
  const cssH = pos(height) / d;
  return Math.ceil(cssW / cell) * Math.ceil(cssH / (cell * WEIGHTS.cellAspect));
}

export function bandFor(ms: number): PerfBand {
  if (ms <= BAND_LIGHT_MAX_MS) return 'light';
  if (ms <= BAND_MEDIUM_MAX_MS) return 'medium';
  return 'heavy';
}

const is3d = (scene: SceneId): boolean => scene === 'humanoid_3d' || scene === 'model_3d';

/** Enabled extra layers: the N-layer stack when present, otherwise the 2-layer overlay. */
function activeLayerScenes(config: StudioConfig): SceneId[] {
  if (config.layers && config.layers.length > 0) {
    const layers = config.layers.filter((l) => l.enabled);
    const solo = layers.filter((l) => l.solo);
    return (solo.length > 0 ? solo : layers).map((l) => l.scene);
  }
  return config.overlay?.enabled ? [config.overlay.scene] : [];
}

function computeModel3dMs(config: StudioConfig, has3d: boolean, mp: number): number {
  if (!has3d) return 0;
  return (
    (config.pbrEnvironment ? WEIGHTS.pbrMsPerMp * mp : 0) +
    (config.vrmLipSync ? WEIGHTS.lipSyncMs : 0)
  );
}

function computePostMsPerMp(config: StudioConfig): number {
  return (
    (config.dithering ? WEIGHTS.ditheringMsPerMp : 0) +
    (config.ansiBg ? WEIGHTS.ansiBgMsPerMp : 0) +
    (config.scanlines > 0 ? WEIGHTS.scanlinesMsPerMp : 0) +
    (config.vignette > 0 ? WEIGHTS.vignetteMsPerMp : 0)
  );
}

/** Estimates the cost of one frame. Heavier settings never estimate cheaper (tested). */
export function estimateFrameCost({ config, width, height, dpr = 1 }: EstimateInput): CostEstimate {
  const w = pos(width) || 1280;
  const h = pos(height) || 720;
  const mp = (w * h) / 1_000_000;
  const cells = gridCells(w, h, config.cellSize, dpr);
  const W = WEIGHTS;

  const layerScenes = activeLayerScenes(config);
  const scenes: SceneId[] = [config.scene, ...layerScenes];
  const model3d = scenes.some(is3d);

  const warp =
    (pos(config.waveWarp) > 0 ? 1 : 0) +
    (pos(Math.abs(config.twist)) > 0 ? 1 : 0) +
    (pos(config.kaleidoscope) > 0 ? 1 : 0);

  const raw: Array<[CostFactorId, number]> = [
    ['base', W.fixedMs + (config.audioReactive ? W.audioReactiveMs : 0)],
    ['scene', SCENE_MS_PER_MP[config.scene] * mp],
    ['layers', layerScenes.reduce((a, s) => a + (SCENE_MS_PER_MP[s] + W.compositeMsPerMp) * mp, 0)],
    ['style', STYLE_MS_PER_MP[config.renderStyle] * mp],
    ['grid', (cells / 10_000) * W.gridMsPer10kCells],
    [
      'trails',
      (W.trailsBaseMsPerMp + W.trailsMsPerMp * clamp01(config.trails) + W.temporalMsPerMp * clamp01(config.temporalSmooth)) * mp,
    ],
    ['bloom', config.bloom > 0 ? (W.bloomBaseMsPerMp + W.bloomMsPerMp * clamp01(config.bloom)) * mp : 0],
    ['rgbSplit', W.rgbSplitMsPerMp * clamp01(config.rgbSplit) * mp],
    ['glitch', W.glitchMsPerMp * clamp01(config.glitch) * mp],
    ['edge', config.edgeDetection ? W.edgeMsPerMp * mp : 0],
    ['particles', W.particlesMsPerMp * clamp01(config.particles) * mp],
    ['warp', W.warpMsPerMp * warp * mp],
    ['customShader', config.customShader?.enabled ? W.customShaderMsPerMp * mp : 0],
    ['model3d', computeModel3dMs(config, model3d, mp)],
    ['post', computePostMsPerMp(config) * mp],
  ];

  const factors = raw
    .filter(([, ms]) => ms > 0)
    .map(([id, ms]) => ({ id, ms: Math.round(ms * 1000) / 1000 }))
    .sort((a, b) => b.ms - a.ms);
  const total = factors.reduce((a, f) => a + f.ms, 0);
  const ms = Math.round(total * 100) / 100;
  const top = factors.find((f) => f.id !== 'base')?.id ?? 'base';
  return {
    ms,
    fps: Math.min(60, Math.round(1000 / Math.max(ms, 0.01))),
    band: bandFor(ms),
    factors,
    top,
    cells,
    megapixels: Math.round(mp * 100) / 100,
  };
}

export interface MeasuredComparison {
  /** Measured cost in ms, or null while paused / no data. */
  measuredMs: number | null;
  /** measured / estimated, null when nothing was measured. */
  ratio: number | null;
  /** The real frame is clearly slower than the estimate (estimate too optimistic). */
  slowerThanEstimated: boolean;
}

/**
 * Measured cost from engine telemetry. `frameMs` is the CPU time the engine spent submitting the
 * frame (the GPU runs asynchronously), so when the frame rate drops below the display rate the
 * period `1000 / fps` is the better signal. At >= 58 fps only `frameMs` is known: the true GPU
 * cost is hidden behind vsync and the estimate cannot be falsified.
 */
export function compareWithMeasured(estimate: CostEstimate, t: GpuTelemetry | null | undefined): MeasuredComparison {
  if (!t || t.pausedOffscreen || !(t.fps > 0) || !(t.frameMs >= 0)) {
    return { measuredMs: null, ratio: null, slowerThanEstimated: false };
  }
  const period = t.fps < 58 ? 1000 / t.fps : 0;
  const measuredMs = Math.round(Math.max(t.frameMs, period) * 100) / 100;
  const ratio = estimate.ms > 0 ? Math.round((measuredMs / estimate.ms) * 100) / 100 : null;
  return { measuredMs, ratio, slowerThanEstimated: ratio !== null && ratio > 1.5 && t.fps < 58 };
}
