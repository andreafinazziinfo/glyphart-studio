import { depthFromImage, heuristicDepth, resamplePlane } from './depthMap';
import type { DepthPlane, ParallaxOffset, RgbaImage } from './types';
import { warpParallax } from './warp';

/**
 * The pixel math of the depth feature, loaded on first use (`DepthSession.ensureCompute`) so the entry
 * chunk only carries the small state and offset code. Pure.
 */
export interface DepthCompute {
  heuristicDepth(img: RgbaImage): DepthPlane;
  /** A user depth map (luma of the image) brought to the working size. */
  mapPlane(raw: RgbaImage, width: number, height: number): DepthPlane;
  warp(
    src: RgbaImage,
    depth: DepthPlane,
    offset: ParallaxOffset,
    strength: number,
    invert: boolean,
    out: Uint8ClampedArray
  ): void;
}

export const depthCompute: DepthCompute = {
  heuristicDepth,
  mapPlane: (raw, width, height) => resamplePlane(depthFromImage(raw), width, height),
  warp: warpParallax,
};
