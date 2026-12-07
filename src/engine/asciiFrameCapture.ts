/**
 * CPU serialisers for `AsciiWebGLEngine.captureAsciiFrame` (TXT and the five SVG styles).
 *
 * Pure functions over an RGBA8 readback of the composited scene: they mirror what the GPU
 * master pass draws (ramp lookup, contrast/brightness shaping, Bayer dither, palette mapping)
 * so the vector export matches the live view. Extracted from the engine in TD-003; output is
 * locked byte-for-byte by the characterization snapshots.
 */
import type { StudioConfig } from '../types/studio';

export type Rgb = [number, number, number];

export interface AsciiCaptureInput {
  /** RGBA8 pixels of the composited scene, bottom-up rows (GL readPixels order). */
  pixels: Uint8Array;
  width: number;
  height: number;
  /** CSS size of the view and the clamped cell size used to derive the grids. */
  viewW: number;
  viewH: number;
  cellPx: number;
  /** Character grid used by TXT, ASCII SVG and Braille SVG. */
  cols: number;
  rows: number;
  /** Active 64-glyph ramp, one entry per code point. */
  ramp: string[];
  /** Normalised palette colours c0..c3. */
  palette: readonly [Rgb, Rgb, Rgb, Rgb];
  config: StudioConfig;
}

const BAYER4 = [
  0 / 16, 8 / 16, 2 / 16, 10 / 16,
  12 / 16, 4 / 16, 14 / 16, 6 / 16,
  3 / 16, 11 / 16, 1 / 16, 9 / 16,
  15 / 16, 7 / 16, 13 / 16, 5 / 16,
];

function bayer4(x: number, y: number): number {
  return BAYER4[((y & 3) << 2) | (x & 3)];
}

/** Rec. 709 luma of the pixel at byte offset `off`, in 0..1. */
function lumaAt(pixels: Uint8Array, off: number): number {
  return (pixels[off] * 0.2126 + pixels[off + 1] * 0.7152 + pixels[off + 2] * 0.0722) / 255;
}

/** Contrast/brightness/invert shaping of the GPU master pass, with optional 4x4 Bayer dither. */
function computeShaped(
  config: StudioConfig,
  lum: number,
  col: number,
  row: number,
  applyDither: boolean
): number {
  let adj = Math.max(0, Math.min(1, (lum - 0.5) * config.contrast + 0.5 + config.brightness));
  if (config.invert) adj = 1 - adj;
  let shaped = Math.max(0, Math.min(1, Math.pow(Math.max(adj, 0.0001), 0.86) * 1.12));
  if (applyDither && config.dithering) {
    shaped = Math.max(0, Math.min(1, shaped + (bayer4(col, row) - 0.5) * 0.12));
  }
  return shaped;
}

/** Plain-text frame: one ramp glyph per cell, rows top to bottom. */
export function buildAsciiFrameText(input: AsciiCaptureInput): string {
  const { pixels, width, height, cols, rows, ramp, config } = input;
  const lines: string[] = [];
  for (let r = 0; r < rows; r++) {
    let line = '';
    const py = Math.min(height - 1, Math.floor((1 - (r + 0.5) / rows) * height));
    for (let c = 0; c < cols; c++) {
      const px = Math.min(width - 1, Math.floor(((c + 0.5) / cols) * width));
      const lum = lumaAt(pixels, (py * width + px) * 4);
      if (!config.invert && lum < 0.015) {
        line += ' ';
        continue;
      }
      const shaped = computeShaped(config, lum, c, r, true);
      line += ramp[Math.min(63, Math.floor(shaped * 63.999))];
    }
    lines.push(line);
  }
  return lines.join('\n');
}
