/** Deterministic helpers for the text reveal presets (no Math.random, no Date). */

/** 32-bit integer mix of up to three integers; stable across engines (only Math.imul and shifts). */
export function hash32(a: number, b = 0, c = 0): number {
  let h = (a | 0) ^ 0x9e3779b9;
  h = Math.imul(h ^ (b | 0), 0x85ebca6b);
  h ^= h >>> 13;
  h = Math.imul(h ^ (c | 0), 0xc2b2ae35);
  h ^= h >>> 16;
  h = Math.imul(h, 0x27d4eb2f);
  h ^= h >>> 15;
  return h >>> 0;
}

/** Uniform float in [0, 1) from the same inputs as `hash32`. */
export function rand01(a: number, b = 0, c = 0): number {
  return hash32(a, b, c) / 4294967296;
}

export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

/** Linear map of `p` from [from, to] to [0, 1], clamped. */
export function span(p: number, from: number, to: number): number {
  return to <= from ? (p >= to ? 1 : 0) : clamp01((p - from) / (to - from));
}

export function easeOutCubic(x: number): number {
  const u = 1 - clamp01(x);
  return 1 - u * u * u;
}

/** Ease-out with a small overshoot that settles exactly at 1 (x = 1 -> 1). */
export function easeOutBack(x: number): number {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  const u = clamp01(x) - 1;
  return 1 + c3 * u * u * u + c1 * u * u;
}

/** Falls to 0 with a few decaying bounces; x = 1 -> 0. */
export function bounceOffset(x: number): number {
  const u = clamp01(x);
  return (1 - u) * (1 - u) * Math.abs(Math.cos(u * Math.PI * 3.5));
}
