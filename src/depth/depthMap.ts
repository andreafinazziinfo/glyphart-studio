import type { DepthPlane, RgbaImage } from './types';

/** Rec. 709 luma of every pixel, 0..255. Transparent pixels count as black. */
export function lumaPlane(img: RgbaImage): DepthPlane {
  const { width, height, data } = img;
  const out = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) {
    const a = data[p + 3] / 255;
    out[i] = Math.round((0.2126 * data[p] + 0.7152 * data[p + 1] + 0.0722 * data[p + 2]) * a);
  }
  return { width, height, data: out };
}

/** A user-supplied depth map: its luma is the depth (white = near). Invert is applied later, at render time. */
export function depthFromImage(img: RgbaImage): DepthPlane {
  return lumaPlane(img);
}

/** Bilinear resample of a plane to another size (used to bring a depth map to the working size). */
export function resamplePlane(src: DepthPlane, width: number, height: number): DepthPlane {
  if (src.width === width && src.height === height) return src;
  const out = new Uint8Array(width * height);
  const sx = width > 1 ? (src.width - 1) / (width - 1) : 0;
  const sy = height > 1 ? (src.height - 1) / (height - 1) : 0;
  for (let y = 0; y < height; y++) {
    const fy = y * sy;
    const y0 = Math.floor(fy);
    const y1 = Math.min(src.height - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = x * sx;
      const x0 = Math.floor(fx);
      const x1 = Math.min(src.width - 1, x0 + 1);
      const tx = fx - x0;
      const a = src.data[y0 * src.width + x0];
      const b = src.data[y0 * src.width + x1];
      const c = src.data[y1 * src.width + x0];
      const d = src.data[y1 * src.width + x1];
      const top = a + (b - a) * tx;
      const bot = c + (d - c) * tx;
      out[y * width + x] = Math.round(top + (bot - top) * ty);
    }
  }
  return { width, height, data: out };
}

/** Separable box blur with edge clamping, O(n) per pass whatever the radius. */
export function boxBlur(src: DepthPlane, radius: number): DepthPlane {
  const r = Math.max(0, Math.floor(radius));
  if (r === 0) return src;
  const { width: w, height: h } = src;
  const tmp = new Float32Array(w * h);
  const out = new Uint8Array(w * h);
  const span = 2 * r + 1;
  for (let y = 0; y < h; y++) {
    const row = y * w;
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += src.data[row + Math.min(w - 1, Math.max(0, k))];
    for (let x = 0; x < w; x++) {
      tmp[row + x] = acc / span;
      acc += src.data[row + Math.min(w - 1, x + r + 1)] - src.data[row + Math.max(0, x - r)];
    }
  }
  for (let x = 0; x < w; x++) {
    let acc = 0;
    for (let k = -r; k <= r; k++) acc += tmp[Math.min(h - 1, Math.max(0, k)) * w + x];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = Math.round(acc / span);
      acc += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
    }
  }
  return { width: w, height: h, data: out };
}

/** Stretches a plane to the full 0..255 range (a flat plane stays flat, at mid gray). */
export function normalizePlane(src: DepthPlane): DepthPlane {
  let lo = 255;
  let hi = 0;
  for (let i = 0; i < src.data.length; i++) {
    const v = src.data[i];
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  const out = new Uint8Array(src.data.length);
  if (hi <= lo) {
    out.fill(128);
  } else {
    const k = 255 / (hi - lo);
    for (let i = 0; i < out.length; i++) out[i] = Math.round((src.data[i] - lo) * k);
  }
  return { width: src.width, height: src.height, data: out };
}

/** Sobel gradient magnitude of a plane, clamped to 0..255. */
function sobelMagnitude(src: DepthPlane): Uint8Array {
  const { width: w, height: h, data } = src;
  const out = new Uint8Array(w * h);
  const at = (x: number, y: number) => data[Math.min(h - 1, Math.max(0, y)) * w + Math.min(w - 1, Math.max(0, x))];
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const gx = at(x + 1, y - 1) + 2 * at(x + 1, y) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x - 1, y) - at(x - 1, y + 1);
      const gy = at(x - 1, y + 1) + 2 * at(x, y + 1) + at(x + 1, y + 1) - at(x - 1, y - 1) - 2 * at(x, y - 1) - at(x + 1, y - 1);
      out[y * w + x] = Math.min(255, Math.round(Math.hypot(gx, gy) / 4));
    }
  }
  return out;
}

/**
 * Built-in depth estimate when no depth map is supplied. It is a heuristic, not a model: it assumes that
 * nearer content is brighter, lower in the frame and richer in detail. 55 % smoothed luminance, 30 %
 * vertical ramp (bottom = near), 15 % smoothed edge strength, then stretched to the full range.
 * Deterministic: the same pixels always give the same plane.
 */
export function heuristicDepth(img: RgbaImage): DepthPlane {
  const { width: w, height: h } = img;
  const radius = Math.max(1, Math.round(Math.max(w, h) / 48));
  const luma = boxBlur(lumaPlane(img), radius);
  const edges = boxBlur({ width: w, height: h, data: sobelMagnitude(luma) }, radius * 2);
  const edgeNorm = normalizePlane(edges);
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) {
    const ramp = h > 1 ? (y / (h - 1)) * 255 : 128;
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      out[i] = Math.round(0.55 * luma.data[i] + 0.3 * ramp + 0.15 * edgeNorm.data[i]);
    }
  }
  return normalizePlane({ width: w, height: h, data: out });
}
