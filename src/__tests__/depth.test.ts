import { describe, expect, it } from 'vitest';
import { aspectMatches, fitSize } from '../depth/depthGeometry';
import { boxBlur, depthFromImage, heuristicDepth, lumaPlane, normalizePlane, resamplePlane } from '../depth/depthMap';
import { maxShiftPx, offsetKey, parallaxOffset, quantizeOffset } from '../depth/parallax';
import { warpParallax } from '../depth/warp';
import { DEPTH_LIMITS, type DepthPlane, type RgbaImage } from '../depth/types';
import { gradientImage } from './helpers/fakeDepthRasterizer';

const solid = (w: number, h: number, rgb: [number, number, number]): RgbaImage => {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([rgb[0], rgb[1], rgb[2], 255], i * 4);
  return { width: w, height: h, data };
};
const plane = (w: number, h: number, fn: (x: number, y: number) => number): DepthPlane => {
  const data = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = fn(x, y);
  return { width: w, height: h, data };
};

describe('depth map helpers', () => {
  it('fitSize keeps the aspect, never upscales and never returns 0', () => {
    expect(fitSize(1536, 864)).toEqual({ width: 768, height: 432 });
    expect(fitSize(100, 50)).toEqual({ width: 100, height: 50 });
    expect(fitSize(0, 0)).toEqual({ width: 1, height: 1 });
    expect(fitSize(10000, 1).height).toBe(1);
  });

  it('aspectMatches accepts the same picture at another resolution and rejects another shape', () => {
    expect(aspectMatches(1920, 1080, 960, 540)).toBe(true);
    expect(aspectMatches(1920, 1080, 960, 545)).toBe(true); // within 3 %
    expect(aspectMatches(1920, 1080, 1080, 1920)).toBe(false);
    expect(aspectMatches(0, 10, 10, 10)).toBe(false);
  });

  it('lumaPlane weighs green most and treats transparency as black', () => {
    const img: RgbaImage = { width: 3, height: 1, data: new Uint8ClampedArray([255, 0, 0, 255, 0, 255, 0, 255, 255, 255, 255, 0]) };
    expect(Array.from(lumaPlane(img).data)).toEqual([54, 182, 0]);
    expect(depthFromImage(solid(2, 2, [200, 200, 200])).data[0]).toBe(200);
  });

  it('resamplePlane is the identity at equal size and bilinear otherwise', () => {
    const p = plane(2, 1, (x) => (x === 0 ? 0 : 100));
    expect(resamplePlane(p, 2, 1)).toBe(p);
    expect(Array.from(resamplePlane(p, 3, 1).data)).toEqual([0, 50, 100]);
    expect(resamplePlane(p, 4, 3).data).toHaveLength(12);
  });

  it('boxBlur keeps a flat plane flat and spreads an impulse', () => {
    expect(Array.from(boxBlur(plane(5, 5, () => 90), 2).data).every((v) => v === 90)).toBe(true);
    const impulse = plane(7, 1, (x) => (x === 3 ? 210 : 0));
    const out = boxBlur(impulse, 1).data;
    expect([out[2], out[3], out[4]]).toEqual([70, 70, 70]);
    expect(boxBlur(impulse, 0)).toBe(impulse);
  });

  it('normalizePlane stretches to 0..255 and keeps a flat plane at mid gray', () => {
    const n = normalizePlane(plane(3, 1, (x) => 100 + x * 10));
    expect([n.data[0], n.data[2]]).toEqual([0, 255]);
    expect(normalizePlane(plane(2, 2, () => 7)).data[0]).toBe(128);
  });
});

describe('heuristicDepth', () => {
  it('is deterministic, full range, and as large as the image', () => {
    const img = gradientImage(48, 32);
    const a = heuristicDepth(img);
    const b = heuristicDepth(img);
    expect(a.width).toBe(48);
    expect(a.height).toBe(32);
    expect(Array.from(a.data)).toEqual(Array.from(b.data));
    expect(Math.min(...a.data)).toBe(0);
    expect(Math.max(...a.data)).toBe(255);
  });

  it('puts the bottom of a flat image nearer than the top', () => {
    const d = heuristicDepth(solid(20, 20, [128, 128, 128]));
    expect(d.data[19 * 20 + 10]).toBeGreaterThan(d.data[10]);
  });

  it('puts a bright object nearer than a dark background', () => {
    const img = solid(40, 40, [10, 10, 10]);
    for (let y = 16; y < 24; y++) for (let x = 16; x < 24; x++) img.data.set([250, 250, 250, 255], (y * 40 + x) * 4);
    const d = heuristicDepth(img);
    expect(d.data[20 * 40 + 20]).toBeGreaterThan(d.data[20 * 40 + 2]);
  });
});

describe('parallax offset', () => {
  it('stays inside -1..1 and is deterministic for the same clock', () => {
    for (let t = 0; t < 40; t += 0.37) {
      const o = parallaxOffset({ motion: 'sway', time: t });
      expect(Math.abs(o.x)).toBeLessThanOrEqual(1);
      expect(Math.abs(o.y)).toBeLessThanOrEqual(0.35 + 1 / DEPTH_LIMITS.offsetSteps);
      expect(o).toEqual(parallaxOffset({ motion: 'sway', time: t }));
    }
    expect(parallaxOffset({ motion: 'sway', time: 0 }).x).toBe(0);
  });

  it('reduced motion gives no movement for either motion', () => {
    expect(parallaxOffset({ motion: 'sway', time: 1.5, reduced: true })).toEqual({ x: 0, y: 0 });
    expect(parallaxOffset({ motion: 'pointer', time: 1.5, pointer: { x: 1, y: 1 }, reduced: true })).toEqual({ x: 0, y: 0 });
  });

  it('pointer follows the input, clamps it, and a missing pointer is the centre', () => {
    expect(parallaxOffset({ motion: 'pointer', time: 0, pointer: { x: 0.5, y: 0 } }).x).toBeCloseTo(0.5, 1);
    expect(parallaxOffset({ motion: 'pointer', time: 0, pointer: { x: 9, y: -9 } })).toEqual({ x: 1, y: -29 / 48 }); // y is damped to 60 % then snapped to 1/48
    expect(parallaxOffset({ motion: 'pointer', time: 0 })).toEqual({ x: 0, y: 0 });
  });

  it('quantizeOffset removes -0 and non-finite values, offsetKey changes only on a real step', () => {
    expect(Object.is(quantizeOffset({ x: -0.001, y: 0 }).x, 0)).toBe(true);
    expect(quantizeOffset({ x: NaN, y: Infinity })).toEqual({ x: 0, y: 0 });
    expect(offsetKey(quantizeOffset({ x: 0.5, y: 0.1 }))).toBe(offsetKey(quantizeOffset({ x: 0.5004, y: 0.1004 })));
  });

  it('maxShiftPx scales with width and strength and ignores bad strengths', () => {
    expect(maxShiftPx(100, 1)).toBe(DEPTH_LIMITS.maxShiftFraction * 100);
    expect(maxShiftPx(100, 0)).toBe(0);
    expect(maxShiftPx(100, 5)).toBe(maxShiftPx(100, 1));
    expect(maxShiftPx(100, NaN)).toBe(0);
  });
});

describe('warpParallax', () => {
  const W = 40;
  const H = 8;
  // A white vertical bar on black at x = 20.
  const bar = (() => {
    const img = solid(W, H, [0, 0, 0]);
    for (let y = 0; y < H; y++) img.data.set([255, 255, 255, 255], (y * W + 20) * 4);
    return img;
  })();
  const run = (depthValue: number, off: { x: number; y: number }, strength = 1, invert = false) => {
    const out = new Uint8ClampedArray(W * H * 4);
    warpParallax(bar, plane(W, H, () => depthValue), off, strength, invert, out);
    return out;
  };
  const brightColumn = (out: Uint8ClampedArray) => {
    let best = 0;
    for (let x = 0; x < W; x++) if (out[x * 4] > out[best * 4]) best = x;
    return best;
  };

  it('offset 0, strength 0 and mid depth leave the image untouched', () => {
    expect(Array.from(run(255, { x: 0, y: 0 }))).toEqual(Array.from(bar.data));
    expect(Array.from(run(255, { x: 1, y: 0 }, 0))).toEqual(Array.from(bar.data));
    expect(brightColumn(run(128, { x: 1, y: 0 }))).toBe(20); // mid depth is the focus plane
  });

  it('near and far content move in opposite directions, by the same amount', () => {
    const near = brightColumn(run(255, { x: 1, y: 0 }));
    const far = brightColumn(run(0, { x: 1, y: 0 }));
    expect(near).toBeLessThan(20);
    expect(far).toBeGreaterThan(20);
    expect(20 - near).toBe(far - 20);
  });

  it('the shift is bounded by half of maxShiftPx, and invert swaps near and far', () => {
    const limit = maxShiftPx(W, 1) / 2;
    expect(Math.abs(20 - brightColumn(run(255, { x: 1, y: 0 })))).toBeLessThanOrEqual(Math.ceil(limit));
    expect(Math.abs(20 - brightColumn(run(255, { x: 5, y: 0 })))).toBeLessThanOrEqual(Math.ceil(limit)); // offset clamped
    expect(brightColumn(run(255, { x: 1, y: 0 }, 1, true))).toBe(brightColumn(run(0, { x: 1, y: 0 })));
  });

  it('is deterministic and rejects mismatched buffers', () => {
    expect(Array.from(run(200, { x: 0.6, y: -0.2 }, 0.7))).toEqual(Array.from(run(200, { x: 0.6, y: -0.2 }, 0.7)));
    expect(() => warpParallax(bar, plane(3, 3, () => 0), { x: 0, y: 0 }, 1, false, new Uint8ClampedArray(W * H * 4))).toThrow();
    expect(() => warpParallax(bar, plane(W, H, () => 0), { x: 0, y: 0 }, 1, false, new Uint8ClampedArray(4))).toThrow();
  });
});
