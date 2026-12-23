/**
 * Image depth + parallax (Piano v10 F7, ADR-026).
 *
 * Depth is an 8-bit grayscale plane: 0 = far, 255 = near. It comes either from a user-supplied depth map
 * (same aspect as the source image) or from the built-in heuristic (`heuristicDepth`). Everything in this
 * folder is pure (no DOM, no clock, no Math.random) except `domRasterizer.ts`, the only canvas touchpoint.
 */

export const DEPTH_MOTION_IDS = ['sway', 'pointer'] as const;
export type DepthMotionId = (typeof DEPTH_MOTION_IDS)[number];

export const DEPTH_LIMITS = {
  /** Longest side (px) of the CPU working image the parallax warp reads and writes. */
  maxSide: 768,
  /** Largest displacement, as a fraction of the image width, at strength 1 for the nearest/farthest pixel. */
  maxShiftFraction: 0.05,
  /** Offsets are snapped to 1/steps so a still pointer never re-uploads the texture. */
  offsetSteps: 48,
  /** Accepted relative difference between the aspect of the depth map and of the source image. */
  aspectTolerance: 0.03,
  /** Largest accepted depth map (px per side), for the panel and the automation API alike. */
  maxMapSide: 2048,
} as const;

/** A plane of 8-bit values, row-major. */
export interface DepthPlane {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}

export interface RgbaImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray;
}

/** Where the depth currently in use comes from. */
export type DepthKind = 'none' | 'heuristic' | 'map';

/** Why a depth map was refused (shown as a notice next to the control). */
export type DepthNotice = 'aspect' | 'decode' | 'too-large' | 'unsupported' | 'no-source' | null;

export interface ParallaxOffset {
  /** -1 .. 1 */
  x: number;
  y: number;
}
