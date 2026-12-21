import { DEPTH_LIMITS, type DepthMotionId, type ParallaxOffset } from './types';

const TAU = Math.PI * 2;

export interface OffsetInput {
  motion: DepthMotionId;
  /** Seconds. Live: playback clock. Exports: the export clock (first frame is 0). */
  time: number;
  /** Pointer position in -1..1 (only used by `pointer`; exports pass 0, 0). */
  pointer?: { x: number; y: number };
  /** `prefers-reduced-motion`: no movement at all. */
  reduced?: boolean;
}

export const clamp1 = (v: number) => (Number.isFinite(v) ? Math.max(-1, Math.min(1, v)) : 0);

/** Snaps to 1/offsetSteps: equal keys mean equal frames, so nothing is re-uploaded for a still input. */
export function quantizeOffset(o: ParallaxOffset): ParallaxOffset {
  const n = DEPTH_LIMITS.offsetSteps;
  return { x: Math.round(clamp1(o.x) * n) / n + 0, y: Math.round(clamp1(o.y) * n) / n + 0 };
}

/**
 * Virtual camera offset, always inside -1..1 and deterministic: `sway` is a slow Lissajous of the clock
 * (6 s horizontal, 9 s vertical at 35 %), `pointer` follows the pointer. Reduced motion gives (0, 0).
 */
export function parallaxOffset(input: OffsetInput): ParallaxOffset {
  if (input.reduced) return { x: 0, y: 0 };
  if (input.motion === 'pointer') {
    const p = input.pointer ?? { x: 0, y: 0 };
    return quantizeOffset({ x: clamp1(p.x), y: clamp1(p.y) * 0.6 });
  }
  const t = Number.isFinite(input.time) ? input.time : 0;
  return quantizeOffset({ x: Math.sin((TAU * t) / 6), y: 0.35 * Math.sin((TAU * t) / 9 + 1) });
}

/** Stable key of a quantized offset (used to skip identical frames). */
export function offsetKey(o: ParallaxOffset): string {
  return `${o.x},${o.y}`;
}

/** Largest displacement in pixels for an image `width` px wide at the given strength (0..1). */
export function maxShiftPx(width: number, strength: number): number {
  const s = Number.isFinite(strength) ? Math.max(0, Math.min(1, strength)) : 0;
  return DEPTH_LIMITS.maxShiftFraction * width * s;
}
