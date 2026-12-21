import { DEPTH_LIMITS } from './types';

/** Working size: the longest side is at most `max`, aspect preserved, never zero. */
export function fitSize(width: number, height: number, max: number = DEPTH_LIMITS.maxSide) {
  const w = Math.max(1, Math.floor(width));
  const h = Math.max(1, Math.floor(height));
  const k = Math.min(1, max / Math.max(w, h));
  return { width: Math.max(1, Math.round(w * k)), height: Math.max(1, Math.round(h * k)) };
}

/** True when the two aspect ratios differ by at most the tolerance (relative). */
export function aspectMatches(
  aw: number,
  ah: number,
  bw: number,
  bh: number,
  tolerance: number = DEPTH_LIMITS.aspectTolerance
): boolean {
  if (aw <= 0 || ah <= 0 || bw <= 0 || bh <= 0) return false;
  return Math.abs(aw / ah / (bw / bh) - 1) <= tolerance;
}
