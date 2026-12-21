import { clamp1, maxShiftPx } from './parallax';
import type { DepthPlane, ParallaxOffset, RgbaImage } from './types';

/**
 * Parallax warp. For every output pixel the source is sampled at
 * `p + offset * (depth - 0.5) * maxShift` (bilinear, edges clamped), so near pixels (depth 1) travel
 * `maxShift / 2` and far pixels the same in the opposite direction; mid depth stays put. The shift is
 * therefore bounded by `maxShiftPx / 2` on each axis. `out` must hold `width * height * 4` bytes.
 */
export function warpParallax(
  src: RgbaImage,
  depth: DepthPlane,
  offset: ParallaxOffset,
  strength: number,
  invert: boolean,
  out: Uint8ClampedArray
): void {
  const { width: w, height: h } = src;
  if (depth.width !== w || depth.height !== h) throw new Error('depth plane and image sizes differ');
  if (out.length < w * h * 4) throw new Error('output buffer too small');
  const amp = maxShiftPx(w, strength);
  const ox = clamp1(offset.x) * amp;
  const oy = clamp1(offset.y) * amp;
  const s = src.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      const raw = depth.data[i];
      const d = (invert ? 255 - raw : raw) / 255 - 0.5;
      let fx = x + ox * d;
      let fy = y + oy * d;
      fx = fx < 0 ? 0 : fx > w - 1 ? w - 1 : fx;
      fy = fy < 0 ? 0 : fy > h - 1 ? h - 1 : fy;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      const x1 = x0 + 1 < w ? x0 + 1 : x0;
      const y1 = y0 + 1 < h ? y0 + 1 : y0;
      const tx = fx - x0;
      const ty = fy - y0;
      const p00 = (y0 * w + x0) * 4;
      const p10 = (y0 * w + x1) * 4;
      const p01 = (y1 * w + x0) * 4;
      const p11 = (y1 * w + x1) * 4;
      const o = i * 4;
      for (let c = 0; c < 4; c++) {
        const top = s[p00 + c] + (s[p10 + c] - s[p00 + c]) * tx;
        const bot = s[p01 + c] + (s[p11 + c] - s[p01 + c]) * tx;
        out[o + c] = Math.round(top + (bot - top) * ty);
      }
    }
  }
}
