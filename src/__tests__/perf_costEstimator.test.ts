import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../data/presets';
import {
  BAND_LIGHT_MAX_MS,
  BAND_MEDIUM_MAX_MS,
  bandFor,
  compareWithMeasured,
  estimateFrameCost,
  gridCells,
  SCENE_MS_PER_MP,
  STYLE_MS_PER_MP,
} from '../perf/costEstimator';
import { TEMPLATES } from '../data/templates';
import type { GpuTelemetry, StudioConfig } from '../types/studio';

const base = (over: Partial<StudioConfig> = {}): StudioConfig => ({
  ...DEFAULT_CONFIG,
  scene: 'topo_waves',
  renderStyle: 'ascii',
  cellSize: 8,
  bloom: 0,
  trails: 0,
  rgbSplit: 0,
  glitch: 0,
  particles: 0,
  edgeDetection: false,
  layers: [],
  overlay: { ...DEFAULT_CONFIG.overlay, enabled: false },
  customShader: { ...DEFAULT_CONFIG.customShader, enabled: false },
  ...over,
});
const est = (c: StudioConfig, w = 1280, h = 720, dpr = 1) => estimateFrameCost({ config: c, width: w, height: h, dpr });
const layer = (scene: StudioConfig['scene'], over = {}) => ({
  id: scene,
  name: scene,
  enabled: true,
  scene,
  opacity: 1,
  blendMode: 'normal' as const,
  scale: 1,
  speed: 1,
  ...over,
});

describe('estimateFrameCost', () => {
  it('is monotonic: heavier settings never estimate cheaper', () => {
    const ref = est(base()).ms;
    const heavier: Array<[string, StudioConfig]> = [
      ['bloom', base({ bloom: 0.5 })],
      ['bloom max', base({ bloom: 1 })],
      ['trails', base({ trails: 0.8 })],
      ['temporal', base({ temporalSmooth: 0.7 })],
      ['rgbSplit', base({ rgbSplit: 1 })],
      ['glitch', base({ glitch: 1 })],
      ['edge', base({ edgeDetection: true })],
      ['particles', base({ particles: 1 })],
      ['warp', base({ waveWarp: 0.5, twist: 1, kaleidoscope: 6 })],
      ['dithering', base({ dithering: true })],
      ['smaller cells', base({ cellSize: 4 })],
      ['custom shader', base({ customShader: { ...DEFAULT_CONFIG.customShader, enabled: true } })],
      ['overlay', base({ overlay: { ...DEFAULT_CONFIG.overlay, enabled: true, scene: 'ribbons' } })],
      ['layers', base({ layers: [layer('ribbons'), layer('sdf_torus')] })],
      ['heavier scene', base({ scene: 'model_3d' })],
      ['heavier style', base({ renderStyle: 'braille_dots' })],
    ];
    for (const [name, cfg] of heavier) expect(est(cfg).ms, name).toBeGreaterThan(ref);
    expect(est(base({ bloom: 1 })).ms).toBeGreaterThan(est(base({ bloom: 0.5 })).ms);
    expect(est(base({ cellSize: 4 })).ms).toBeGreaterThan(est(base({ cellSize: 6 })).ms);
    expect(est(base({ layers: [layer('ribbons'), layer('sdf_torus')] })).ms).toBeGreaterThan(est(base({ layers: [layer('ribbons')] })).ms);
  });

  it('grows with resolution and device pixel ratio never lowers it', () => {
    const c = base({ bloom: 0.5 });
    expect(est(c, 1920, 1080).ms).toBeGreaterThan(est(c, 1280, 720).ms);
    expect(est(c, 3840, 2160).ms).toBeGreaterThan(est(c, 1920, 1080).ms);
    // same device pixels, higher dpr: fewer css pixels, so fewer cells, never more cost
    expect(est(c, 1280, 720, 2).ms).toBeLessThanOrEqual(est(c, 1280, 720, 1).ms);
  });

  it('ignores disabled layers and honours solo', () => {
    const c = base();
    expect(est({ ...c, layers: [layer('sdf_torus', { enabled: false })] }).ms).toBe(est(c).ms);
    const withSolo = est({ ...c, layers: [layer('ribbons'), layer('sdf_torus', { solo: true })] }).ms;
    const both = est({ ...c, layers: [layer('ribbons'), layer('sdf_torus')] }).ms;
    expect(withSolo).toBeLessThan(both);
  });

  it('counts 3D lighting only on 3D scenes', () => {
    expect(est(base({ scene: 'humanoid_3d', pbrEnvironment: true })).ms).toBeGreaterThan(est(base({ scene: 'humanoid_3d', pbrEnvironment: false })).ms);
    expect(est(base({ scene: 'topo_waves', pbrEnvironment: true })).ms).toBe(est(base({ scene: 'topo_waves', pbrEnvironment: false })).ms);
  });

  it('puts known cases in the expected bands (1280x720)', () => {
    expect(est(base({ scene: 'kinetic_text' })).band).toBe('light');
    expect(est(base({ scene: 'topo_waves', bloom: 0.4 })).band).toBe('light');
    const mid = base({ scene: 'sdf_torus', bloom: 0.6, trails: 0.5, renderStyle: 'halftone' });
    expect(est(mid, 1920, 1080).band).toBe('medium');
    const heavy = base({
      scene: 'model_3d',
      renderStyle: 'braille_dots',
      bloom: 1,
      trails: 0.9,
      rgbSplit: 1,
      glitch: 1,
      particles: 1,
      edgeDetection: true,
      pbrEnvironment: true,
      layers: [layer('sdf_torus'), layer('fluid_swirl'), layer('curl_aurora')],
    });
    expect(est(heavy, 1920, 1080).band).toBe('heavy');
  });

  it('every template and the default config estimate a finite, positive cost', () => {
    for (const cfg of [DEFAULT_CONFIG, ...TEMPLATES.map((t) => ({ ...DEFAULT_CONFIG, ...t.config }))] as StudioConfig[]) {
      const e = est(cfg, 1280, 720, 2);
      expect(Number.isFinite(e.ms)).toBe(true);
      expect(e.ms).toBeGreaterThan(0);
      expect(['light', 'medium', 'heavy']).toContain(e.band);
    }
  });

  it('reports the largest factor and sorts factors descending', () => {
    const e = est(base({ scene: 'topo_waves', bloom: 1, trails: 0 }));
    expect(e.top).toBe('bloom');
    const ms = e.factors.map((f) => f.ms);
    expect([...ms].sort((a, b) => b - a)).toEqual(ms);
    expect(e.factors.reduce((a, f) => a + f.ms, 0)).toBeCloseTo(e.ms, 1);
  });

  it('survives garbage input (NaN, zero size, missing optionals)', () => {
    const c = { ...base(), bloom: Number.NaN, cellSize: Number.NaN, trails: -3 } as StudioConfig;
    const e = estimateFrameCost({ config: c, width: 0, height: Number.NaN });
    expect(Number.isFinite(e.ms)).toBe(true);
    expect(gridCells(0, 0, 8)).toBe(0);
    expect(gridCells(100, 100, 8, 0)).toBeGreaterThan(0);
  });

  it('keeps the weight tables complete and the band thresholds ordered', () => {
    expect(Object.keys(SCENE_MS_PER_MP)).toHaveLength(12);
    expect(Object.keys(STYLE_MS_PER_MP)).toHaveLength(11);
    expect(BAND_LIGHT_MAX_MS).toBeLessThan(BAND_MEDIUM_MAX_MS);
    expect(bandFor(BAND_LIGHT_MAX_MS)).toBe('light');
    expect(bandFor(BAND_MEDIUM_MAX_MS)).toBe('medium');
    expect(bandFor(BAND_MEDIUM_MAX_MS + 0.01)).toBe('heavy');
  });
});

describe('compareWithMeasured', () => {
  const tel = (over: Partial<GpuTelemetry> = {}): GpuTelemetry => ({
    fps: 60,
    frameMs: 2,
    passes: 5,
    width: 1280,
    height: 720,
    vramMb: 10,
    pausedOffscreen: false,
    ...over,
  });
  const e = est(base());

  it('returns nothing while paused offscreen or without data', () => {
    expect(compareWithMeasured(e, tel({ pausedOffscreen: true })).measuredMs).toBeNull();
    expect(compareWithMeasured(e, tel({ fps: 0 })).measuredMs).toBeNull();
    expect(compareWithMeasured(e, null).ratio).toBeNull();
  });

  it('uses frameMs at full frame rate and never flags a slowdown', () => {
    const c = compareWithMeasured(e, tel({ fps: 60, frameMs: 1 }));
    expect(c.measuredMs).toBe(1);
    expect(c.slowerThanEstimated).toBe(false);
  });

  it('uses the frame period when fps drops and flags a clearly slower frame', () => {
    const c = compareWithMeasured(e, tel({ fps: 20, frameMs: 3 }));
    expect(c.measuredMs).toBe(50);
    expect(c.ratio).toBeGreaterThan(1.5);
    expect(c.slowerThanEstimated).toBe(true);
  });
});
