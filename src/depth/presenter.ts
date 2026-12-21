import type { StudioConfig } from '../types/studio';
import type { DepthSession } from './depthSession';
import { parallaxOffset } from './parallax';
import type { ParallaxOffset } from './types';

/** The one engine method the depth feature uses (the same call the media upload makes). */
export interface MediaTarget {
  setMediaElement(
    el: HTMLImageElement | HTMLVideoElement | HTMLCanvasElement | null,
    width?: number,
    height?: number
  ): void;
}

type DepthConfig = Pick<StudioConfig, 'scene' | 'depthParallax' | 'depthMotion' | 'depthInvert'>;

/** Depth parallax is on only for the uploaded-media scene with a positive strength. */
export function hasDepthParallax(cfg: Partial<DepthConfig>): boolean {
  return cfg.scene === 'media_upload' && typeof cfg.depthParallax === 'number' && cfg.depthParallax > 0;
}

/** Warps and uploads one frame. False (and nothing changed) when there is no source or no 2D canvas. */
export function presentDepthFrame(
  session: DepthSession,
  target: MediaTarget,
  cfg: Partial<DepthConfig>,
  offset: ParallaxOffset
): boolean {
  const frame = session.render(offset, cfg.depthParallax ?? 0, cfg.depthInvert === true);
  if (!frame) return false;
  target.setMediaElement(frame.surface as HTMLCanvasElement, frame.width, frame.height);
  return true;
}

/** Puts the untouched, full-resolution image back as the media source. */
export function restoreOriginalMedia(session: DepthSession, target: MediaTarget): void {
  const orig = session.original();
  if (orig) target.setMediaElement(orig.source as HTMLImageElement, orig.width, orig.height);
}

/**
 * Offline-export side of the feature: the same warp, driven by the export clock instead of the pointer and
 * never by `prefers-reduced-motion` (an export must not depend on the machine that renders it). `pointer`
 * motion exports a centred (offset 0) frame. Returns null when the feature is off, so exports of any other
 * project do nothing extra.
 */
export function createDepthExportDriver(
  session: DepthSession | undefined,
  target: MediaTarget,
  cfg: Partial<DepthConfig>
): { frame(time: number): void; restore(): void } | null {
  if (!session || !hasDepthParallax(cfg) || !session.hasSource()) return null;
  session.lockForExport();
  let released = false;
  return {
    frame(time) {
      presentDepthFrame(session, target, cfg, parallaxOffset({ motion: cfg.depthMotion ?? 'sway', time }));
    },
    restore() {
      if (released) return;
      released = true;
      session.unlockForExport();
      restoreOriginalMedia(session, target);
    },
  };
}
