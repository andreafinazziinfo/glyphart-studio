import type { StudioConfig } from '../types/studio';
import { estimateFrameCost } from './costEstimator';

/*
 * Pre-export load check (TD-049 c). Pure: turns the frame-cost estimate plus duration, fps and size
 * into a frame count, a rough memory need and a rough render time, and says whether the export is
 * "very heavy" enough to warrant a confirmation. Like the cost model, the numbers are order-of-magnitude
 * heuristics, tuned to warn rarely: a false alarm costs one click, a missed one can crash the tab.
 */

export type HeavyExportKind = 'mp4' | 'gif' | 'zip' | 'webm';

/**
 * Share of a raw RGBA frame (w x h x 4) that the export keeps in memory until the file is written:
 * PNG frames for the ZIP, indexed LZW frames for the GIF, the muxer queue and output for MP4 / WebM.
 */
const RETAINED_RATIO: Record<HeavyExportKind, number> = { zip: 0.35, gif: 0.2, webm: 0.1, mp4: 0.08 };
/** Per-frame overhead on top of the GPU cost: readback, encode, progress. */
const FRAME_OVERHEAD_MS = 12;

export const HEAVY_MEMORY_MB = 1024;
export const HEAVY_SECONDS = 150;

export interface ExportLoadInput {
  config: StudioConfig;
  kind: HeavyExportKind;
  durationSec: number;
  fps: number;
  width: number;
  height: number;
  dpr?: number;
}

export interface ExportLoad {
  frames: number;
  memoryMb: number;
  seconds: number;
  heavy: boolean;
}

export function assessExportLoad({ config, kind, durationSec, fps, width, height, dpr = 1 }: ExportLoadInput): ExportLoad {
  const d = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 0;
  const f = Number.isFinite(fps) && fps > 0 ? fps : 0;
  const w = Number.isFinite(width) && width > 0 ? width : 1280;
  const h = Number.isFinite(height) && height > 0 ? height : 720;
  const frames = Math.ceil(d * f);
  const frameMs = estimateFrameCost({ config, width: w, height: h, dpr }).ms + FRAME_OVERHEAD_MS;
  const rawFrameBytes = w * h * 4;
  const retainedBytes = frames * rawFrameBytes * RETAINED_RATIO[kind];
  const memoryMb = Math.round(retainedBytes / (1024 * 1024));
  const seconds = Math.round((frames * frameMs) / 1000);
  return { frames, memoryMb, seconds, heavy: memoryMb >= HEAVY_MEMORY_MB || seconds >= HEAVY_SECONDS };
}
