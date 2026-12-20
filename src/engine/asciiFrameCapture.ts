/**
 * CPU serialisers for `AsciiWebGLEngine.captureAsciiFrame` (TXT and the five SVG styles).
 *
 * Pure functions over an RGBA8 readback of the composited scene: they mirror what the GPU
 * master pass draws (ramp lookup, contrast/brightness shaping, Bayer dither, palette mapping)
 * so the vector export matches the live view. Extracted from the engine in TD-003; output is
 * locked byte-for-byte by the characterization snapshots.
 */
import type { StudioConfig } from '../types/studio';
import { rgbToHex, type CellGrid } from '../utils/cellGridJson';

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
  /**
   * Transparent export (ADR-011): no page background on the <svg>. Per-cell ANSI background
   * rects stay (they are part of the artwork when `ansiBg` is on). Default false: unchanged output.
   */
  transparent?: boolean;
}

/** `style="background:..."` attribute of the root <svg>, omitted for transparent exports. */
function svgBackgroundAttr(input: AsciiCaptureInput, background: string): string {
  return input.transparent ? '' : ` style="background:${background}"`;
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

/**
 * Per-cell grid behind the cell-grid JSON export. Glyphs follow exactly the TXT rules above
 * (same threshold, shaping, dither and ramp lookup), so `chars.join('\n')` equals `buildAsciiFrameText`.
 * fg/bg use the colours of the ASCII SVG (`0.32 + 0.92 * shaped` glyph tint, `0.28 * shaped` ansiBg).
 */
export function buildAsciiCellGrid(input: AsciiCaptureInput): CellGrid {
  const { pixels, width, height, cols, rows, ramp, config } = input;
  const chars: string[] = [];
  const fg: string[] = [];
  const bg: string[] = [];
  const black = rgbToHex([0, 0, 0]);
  for (let r = 0; r < rows; r++) {
    let line = '';
    const py = Math.min(height - 1, Math.floor((1 - (r + 0.5) / rows) * height));
    for (let c = 0; c < cols; c++) {
      const px = Math.min(width - 1, Math.floor(((c + 0.5) / cols) * width));
      const off = (py * width + px) * 4;
      const lum = lumaAt(pixels, off);
      if (!config.invert && lum < 0.015) {
        line += ' ';
        fg.push(black);
        bg.push(black);
        continue;
      }
      const shaped = computeShaped(config, lum, c, r, true);
      line += ramp[Math.min(63, Math.floor(shaped * 63.999))];
      const rgb = resolveCellRgb(input, shaped, lum, pixels[off], pixels[off + 1], pixels[off + 2]);
      const fgScale = 0.32 + 0.92 * shaped;
      fg.push(rgbToHex([rgb[0] * fgScale, rgb[1] * fgScale, rgb[2] * fgScale]));
      const bgScale = config.ansiBg ? shaped * 0.28 : 0;
      bg.push(rgbToHex([rgb[0] * bgScale, rgb[1] * bgScale, rgb[2] * bgScale]));
    }
    chars.push(line);
  }
  return { cols, rows, chars, fg, bg };
}

// ---------------------------------------------------------------------------
// SVG shared helpers
// ---------------------------------------------------------------------------

function smoothstep(e0: number, e1: number, x: number): number {
  const t = Math.max(0, Math.min(1, (x - e0) / Math.max(1e-6, e1 - e0)));
  return t * t * (3 - 2 * t);
}

/** Palette ramp c0 -> c1 -> mid(c1..c2, hue-biased) -> c3, as 0..255 RGB. */
function mapPaletteRgb(palette: AsciiCaptureInput['palette'], t: number, rv: number, gv: number): Rgb {
  const [c0, c1, c2, c3] = palette;
  const hueBias = Math.max(0, Math.min(1, ((rv - gv) / 255) * 0.45 + 0.5));
  const mid0 = c1[0] + (c2[0] - c1[0]) * hueBias;
  const mid1 = c1[1] + (c2[1] - c1[1]) * hueBias;
  const mid2 = c1[2] + (c2[2] - c1[2]) * hueBias;
  let r: number;
  let g: number;
  let b: number;
  if (t < 0.35) {
    const f = t / 0.35;
    r = c0[0] + (c1[0] - c0[0]) * f;
    g = c0[1] + (c1[1] - c0[1]) * f;
    b = c0[2] + (c1[2] - c0[2]) * f;
  } else if (t < 0.72) {
    const f = (t - 0.35) / 0.37;
    r = c1[0] + (mid0 - c1[0]) * f;
    g = c1[1] + (mid1 - c1[1]) * f;
    b = c1[2] + (mid2 - c1[2]) * f;
  } else {
    const f = (t - 0.72) / 0.28;
    r = mid0 + (c3[0] - mid0) * f;
    g = mid1 + (c3[1] - mid1) * f;
    b = mid2 + (c3[2] - mid2) * f;
  }
  return [
    Math.max(0, Math.min(255, Math.round(r * 255))),
    Math.max(0, Math.min(255, Math.round(g * 255))),
    Math.max(0, Math.min(255, Math.round(b * 255))),
  ];
}

/** Cell colour: normalised source colour with highlight lift, or the palette mapping. */
function resolveCellRgb(
  input: AsciiCaptureInput,
  shaped: number,
  rawLum: number,
  rv: number,
  gv: number,
  bv: number
): Rgb {
  if (input.config.colorMode === 'source') {
    const inv = 1 / Math.max(rawLum, 0.08);
    const hi = smoothstep(0.75, 1.0, shaped) * 0.45;
    const nr = Math.min(1, (rv / 255) * inv);
    const ng = Math.min(1, (gv / 255) * inv);
    const nb = Math.min(1, (bv / 255) * inv);
    return [
      Math.max(0, Math.min(255, Math.round((nr + (1 - nr) * hi) * 255))),
      Math.max(0, Math.min(255, Math.round((ng + (1 - ng) * hi) * 255))),
      Math.max(0, Math.min(255, Math.round((nb + (1 - nb) * hi) * 255))),
    ];
  }
  return mapPaletteRgb(input.palette, shaped, rv, gv);
}

function rgbStr(rgb: Rgb, scale = 1): string {
  const r = Math.max(0, Math.min(255, Math.round(rgb[0] * scale)));
  const g = Math.max(0, Math.min(255, Math.round(rgb[1] * scale)));
  const b = Math.max(0, Math.min(255, Math.round(rgb[2] * scale)));
  return `rgb(${r},${g},${b})`;
}

/** Glow filter definition and the attribute that applies it (both empty when bloom is off). */
interface SvgGlow {
  defs: string;
  attr: string;
}

function buildSvgGlow(config: StudioConfig): SvgGlow {
  const hasGlow = config.bloom > 0.08;
  const glowStdDev = Math.max(0.8, Math.min(3.2, config.bloom * 2.4)).toFixed(2);
  return {
    defs: hasGlow
      ? `<defs><filter id="gf-glow" x="-15%" y="-15%" width="130%" height="130%"><feGaussianBlur stdDeviation="${glowStdDev}" result="blur"/><feMerge><feMergeNode in="blur"/><feMergeNode in="SourceGraphic"/></feMerge></filter></defs>`
      : '',
    attr: hasGlow ? ' filter="url(#gf-glow)"' : '',
  };
}

/** Black-background SVG with an optional crisp background-rect group and a glowing dot group. */
function wrapDotSvg(
  input: AsciiCaptureInput,
  svgW: number,
  svgH: number,
  glow: SvgGlow,
  bgRects: string[],
  dots: string[]
): string {
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}"${svgBackgroundAttr(input, '#000')}>`,
  ];
  if (glow.defs) parts.push(glow.defs);
  if (bgRects.length > 0) parts.push(`<g shape-rendering="crispEdges">${bgRects.join('')}</g>`);
  parts.push(`<g${glow.attr}>${dots.join('')}</g></svg>`);
  return parts.join('');
}

// ---------------------------------------------------------------------------
// Style 1: Halftone Dots
// ---------------------------------------------------------------------------

/** Halftone: crisp vector <circle> dots sized proportionally to cell luminance. */
function buildHalftoneSvg(input: AsciiCaptureInput, glow: SvgGlow): string {
  const { pixels, width, height, viewW, viewH, cellPx, config } = input;
  const cellDim = 10;
  const sqCols = Math.max(32, Math.min(140, Math.floor(viewW / cellPx)));
  const sqRows = Math.max(18, Math.min(100, Math.floor(viewH / cellPx)));
  const bgRects: string[] = [];
  const dots: string[] = [];

  for (let r = 0; r < sqRows; r++) {
    const py = Math.min(height - 1, Math.floor((1 - (r + 0.5) / sqRows) * height));
    const cy = (r + 0.5) * cellDim;
    for (let c = 0; c < sqCols; c++) {
      const px = Math.min(width - 1, Math.floor(((c + 0.5) / sqCols) * width));
      const off = (py * width + px) * 4;
      const lum = lumaAt(pixels, off);
      if (!config.invert && lum < 0.014) continue;

      const shaped = computeShaped(config, lum, c, r, true);
      if (shaped < 0.02) continue;

      const rgb = resolveCellRgb(input, shaped, lum, pixels[off], pixels[off + 1], pixels[off + 2]);
      if (config.ansiBg) {
        bgRects.push(
          `<rect x="${c * cellDim}" y="${r * cellDim}" width="${cellDim}" height="${cellDim}" fill="${rgbStr(rgb, shaped * 0.28)}"/>`
        );
      }

      const radius = Math.max(0.45, Math.min(cellDim * 0.48, shaped * cellDim * 0.48));
      const cx = (c + 0.5) * cellDim;
      const fill = rgbStr(rgb, 0.42 + 0.88 * shaped);
      dots.push(`<circle cx="${cx}" cy="${cy}" r="${radius.toFixed(2)}" fill="${fill}"/>`);
    }
  }

  return wrapDotSvg(input, sqCols * cellDim, sqRows * cellDim, glow, bgRects, dots);
}

// ---------------------------------------------------------------------------
// Styles 2 & 3: Pixel Mosaic and Atkinson 4x4 ordered-threshold dither
// ---------------------------------------------------------------------------

/** Atkinson tile fill, or null when the cell falls under its Bayer threshold. */
function atkinsonTileFill(
  input: AsciiCaptureInput,
  shaped: number,
  lum: number,
  off: number,
  c: number,
  r: number
): string | null {
  const thresh = bayer4(c, r) * 0.88 + 0.06;
  const atkLum = smoothstep(0.06, 0.94, shaped);
  if (atkLum < thresh) return null;

  if (input.config.colorMode === 'palette') {
    const [, c1, , c3] = input.palette;
    const f = smoothstep(0.22, 0.92, shaped);
    const ar = Math.round((c1[0] + (c3[0] - c1[0]) * f) * 255);
    const ag = Math.round((c1[1] + (c3[1] - c1[1]) * f) * 255);
    const ab = Math.round((c1[2] + (c3[2] - c1[2]) * f) * 255);
    return `rgb(${ar},${ag},${ab})`;
  }
  const { pixels } = input;
  const rgb = resolveCellRgb(input, shaped, lum, pixels[off], pixels[off + 1], pixels[off + 2]);
  return rgbStr(rgb, 1.12);
}

/** Pixel mosaic / Atkinson dither: crisp vector <rect> tiles. */
function buildTileSvg(input: AsciiCaptureInput, glow: SvgGlow, isAtkinson: boolean): string {
  const { pixels, width, height, viewW, viewH, cellPx, config } = input;
  const stepPx = isAtkinson ? Math.max(4, Math.round(cellPx * 0.55)) : cellPx;
  const tileDim = isAtkinson ? 8 : 10;
  const sqCols = Math.max(32, Math.min(isAtkinson ? 160 : 140, Math.floor(viewW / stepPx)));
  const sqRows = Math.max(18, Math.min(isAtkinson ? 120 : 100, Math.floor(viewH / stepPx)));
  const svgW = sqCols * tileDim;
  const svgH = sqRows * tileDim;
  const c0 = input.palette[0];
  const bgStyle =
    isAtkinson && config.ansiBg && config.colorMode === 'palette'
      ? `rgb(${Math.round(c0[0] * 0.34 * 255)},${Math.round(c0[1] * 0.34 * 255)},${Math.round(c0[2] * 0.34 * 255)})`
      : '#000';
  const rects: string[] = [];

  for (let r = 0; r < sqRows; r++) {
    const py = Math.min(height - 1, Math.floor((1 - (r + 0.5) / sqRows) * height));
    for (let c = 0; c < sqCols; c++) {
      const px = Math.min(width - 1, Math.floor(((c + 0.5) / sqCols) * width));
      const off = (py * width + px) * 4;
      const lum = lumaAt(pixels, off);
      if (!config.invert && lum < 0.014) continue;

      const shaped = computeShaped(config, lum, c, r, !isAtkinson);
      if (shaped < 0.015) continue;

      let fill: string | null;
      if (isAtkinson) {
        fill = atkinsonTileFill(input, shaped, lum, off, c, r);
        if (fill === null) continue;
      } else {
        const rgb = resolveCellRgb(input, shaped, lum, pixels[off], pixels[off + 1], pixels[off + 2]);
        fill = rgbStr(rgb, 0.18 + 0.96 * shaped);
      }

      rects.push(
        `<rect x="${c * tileDim}" y="${r * tileDim}" width="${tileDim}" height="${tileDim}" fill="${fill}"/>`
      );
    }
  }

  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}"${svgBackgroundAttr(input, bgStyle)}>${glow.defs}<g shape-rendering="crispEdges"${glow.attr}>${rects.join('')}</g></svg>`;
}

// ---------------------------------------------------------------------------
// Style 4: Braille Matrix
// ---------------------------------------------------------------------------

const BRAILLE_THRESH = [
  0.5 / 8, 4.5 / 8,
  6.5 / 8, 2.5 / 8,
  3.5 / 8, 7.5 / 8,
  5.5 / 8, 1.5 / 8,
];
const BRAILLE_CHAR_W = 8;
const BRAILLE_CHAR_H = 12;
const BRAILLE_SUB_W = BRAILLE_CHAR_W / 2;
const BRAILLE_SUB_H = BRAILLE_CHAR_H / 4;

/** ansiBg background rect for one Braille cell (sampled at the cell centre), or null. */
function brailleCellBackground(input: AsciiCaptureInput, c: number, r: number): string | null {
  const { pixels, width, height, cols, rows, config } = input;
  const cpx = Math.min(width - 1, Math.floor(((c + 0.5) / cols) * width));
  const cpy = Math.min(height - 1, Math.floor((1 - (r + 0.5) / rows) * height));
  const coff = (cpy * width + cpx) * 4;
  const clum = lumaAt(pixels, coff);
  if (!config.invert && clum < 0.014) return null;
  const cShaped = computeShaped(config, clum, c, r, false);
  const cRgb = resolveCellRgb(input, cShaped, clum, pixels[coff], pixels[coff + 1], pixels[coff + 2]);
  if (cShaped <= 0.03) return null;
  return `<rect x="${c * BRAILLE_CHAR_W}" y="${r * BRAILLE_CHAR_H}" width="${BRAILLE_CHAR_W}" height="${BRAILLE_CHAR_H}" fill="${rgbStr(cRgb, cShaped * 0.28)}"/>`;
}

/** Pushes the lit 2x4 sub-dots of one Braille cell (GPU sub-dot order and thresholds). */
function pushBrailleCellDots(
  input: AsciiCaptureInput,
  c: number,
  r: number,
  dotR: string,
  dots: string[]
): void {
  const { pixels, width, height, cols, rows, config } = input;
  for (let sy = 0; sy < 4; sy++) {
    const gpuSy = 3 - sy;
    const v = 1 - (r + (sy + 0.5) / 4) / rows;
    const py = Math.max(0, Math.min(height - 1, Math.floor(v * height)));
    const cy = (r * BRAILLE_CHAR_H + (sy + 0.5) * BRAILLE_SUB_H).toFixed(1);

    for (let sx = 0; sx < 2; sx++) {
      const u = (c + (sx + 0.5) / 2) / cols;
      const px = Math.max(0, Math.min(width - 1, Math.floor(u * width)));
      const off = (py * width + px) * 4;
      const subLum = lumaAt(pixels, off);
      if (!config.invert && subLum < 0.014) continue;

      const subShaped = computeShaped(config, subLum, c, r, false);
      let subThresh = BRAILLE_THRESH[gpuSy * 2 + sx] * 0.78 + 0.06;
      if (config.dithering) {
        subThresh = Math.max(0.02, Math.min(0.96, subThresh + (bayer4(c + sx, r + gpuSy) - 0.5) * 0.16));
      }
      if (subShaped < subThresh) continue;

      const subRgb = resolveCellRgb(input, subShaped, subLum, pixels[off], pixels[off + 1], pixels[off + 2]);
      const cx = (c * BRAILLE_CHAR_W + (sx + 0.5) * BRAILLE_SUB_W).toFixed(1);
      dots.push(`<circle cx="${cx}" cy="${cy}" r="${dotR}" fill="${rgbStr(subRgb, 0.38 + 0.92 * subShaped)}"/>`);
    }
  }
}

/** Braille matrix: crisp 2x4 sub-dot <circle> matrices matching the GPU Braille style. */
function buildBrailleSvg(input: AsciiCaptureInput, glow: SvgGlow): string {
  const { cols, rows, config } = input;
  const dotR = (Math.min(BRAILLE_SUB_W, BRAILLE_SUB_H) * 0.36).toFixed(2);
  const bgRects: string[] = [];
  const dots: string[] = [];

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      if (config.ansiBg) {
        const bg = brailleCellBackground(input, c, r);
        if (bg !== null) bgRects.push(bg);
      }
      pushBrailleCellDots(input, c, r, dotR, dots);
    }
  }

  return wrapDotSvg(input, cols * BRAILLE_CHAR_W, rows * BRAILLE_CHAR_H, glow, bgRects, dots);
}

// ---------------------------------------------------------------------------
// Style 0: ASCII HD 64
// ---------------------------------------------------------------------------

const ASCII_CHAR_W = 8;
const ASCII_CHAR_H = 12;

function quantizeRgbStr(rgb: Rgb, scale = 1): string {
  const q = (v: number) => Math.max(0, Math.min(255, Math.round((v * scale) / 8) * 8));
  return `rgb(${q(rgb[0])},${q(rgb[1])},${q(rgb[2])})`;
}

function escapeXml(ch: string): string {
  if (ch === '&') return '&amp;';
  if (ch === '<') return '&lt;';
  if (ch === '>') return '&gt;';
  if (ch === '"') return '&quot;';
  return ch;
}

/** Sobel sampling geometry shared by every row of one capture. */
interface AsciiSobelGrid {
  stepX: number;
  stepY: number;
  edgeLimit: number;
}

/** Run-length state of one SVG text row: coalesced <tspan> colour runs and background rects. */
interface AsciiRowRuns {
  rowY: number;
  tspans: string[];
  bgRects: string[];
  runStart: number;
  runCols: number;
  runFill: string;
  runChars: string;
  lastFlushedEnd: number;
  bgStart: number;
  bgLen: number;
  bgFill: string;
}

function flushTextRun(st: AsciiRowRuns): void {
  if (!st.runChars) return;
  const xAttr = st.runStart !== st.lastFlushedEnd ? ` x="${st.runStart * ASCII_CHAR_W}"` : '';
  st.tspans.push(`<tspan${xAttr} fill="${st.runFill}">${st.runChars}</tspan>`);
  st.lastFlushedEnd = st.runStart + st.runCols;
  st.runStart = -1;
  st.runCols = 0;
  st.runFill = '';
  st.runChars = '';
}

function flushBgRun(st: AsciiRowRuns): void {
  if (st.bgLen <= 0 || !st.bgFill) return;
  st.bgRects.push(
    `<rect x="${st.bgStart * ASCII_CHAR_W}" y="${st.rowY}" width="${st.bgLen * ASCII_CHAR_W}" height="${ASCII_CHAR_H}" fill="${st.bgFill}"/>`
  );
  st.bgStart = -1;
  st.bgLen = 0;
  st.bgFill = '';
}

/** Extends or restarts the ansiBg background run with this cell's dimmed, quantised colour. */
function addBgCell(st: AsciiRowRuns, rgb: Rgb, shaped: number, c: number): void {
  const cellBgScale = shaped * 0.28;
  const bgr = Math.round(rgb[0] * cellBgScale);
  const bgg = Math.round(rgb[1] * cellBgScale);
  const bgb = Math.round(rgb[2] * cellBgScale);
  if (!(bgr > 2 || bgg > 2 || bgb > 2)) {
    flushBgRun(st);
    return;
  }
  const cellBgFill = quantizeRgbStr(rgb, cellBgScale);
  if (cellBgFill === st.bgFill && st.bgStart + st.bgLen === c) {
    st.bgLen++;
  } else {
    flushBgRun(st);
    st.bgStart = c;
    st.bgLen = 1;
    st.bgFill = cellBgFill;
  }
}

/** Extends or restarts the text run with one glyph of the given fill. */
function addTextCell(st: AsciiRowRuns, fill: string, ch: string, c: number): void {
  if (fill === st.runFill && st.runStart >= 0) {
    st.runChars += escapeXml(ch);
    st.runCols++;
  } else {
    flushTextRun(st);
    st.runStart = c;
    st.runCols = 1;
    st.runFill = fill;
    st.runChars = escapeXml(ch);
  }
}

function sampleLumAt(input: AsciiCaptureInput, sx: number, sy: number): number {
  const { pixels, width, height } = input;
  const cx = Math.max(0, Math.min(width - 1, sx));
  const cy = Math.max(0, Math.min(height - 1, sy));
  return lumaAt(pixels, (cy * width + cx) * 4);
}

/** Sobel edge glyph (| - / \) at the cell centre, or `fallback` below the edge threshold. */
function sobelEdgeGlyph(
  input: AsciiCaptureInput,
  grid: AsciiSobelGrid,
  px: number,
  py: number,
  fallback: string
): string {
  const { stepX, stepY } = grid;
  const tl = sampleLumAt(input, px - stepX, py + stepY);
  const t = sampleLumAt(input, px, py + stepY);
  const tr = sampleLumAt(input, px + stepX, py + stepY);
  const l = sampleLumAt(input, px - stepX, py);
  const rLum = sampleLumAt(input, px + stepX, py);
  const bl = sampleLumAt(input, px - stepX, py - stepY);
  const b = sampleLumAt(input, px, py - stepY);
  const br = sampleLumAt(input, px + stepX, py - stepY);

  const gx = -tl - 2 * l - bl + tr + 2 * rLum + br;
  const gy = -tl - 2 * t - tr + bl + 2 * b + br;
  const edgeStrength = Math.hypot(gx, gy);
  if (edgeStrength <= grid.edgeLimit) return fallback;
  const ang = Math.abs(Math.atan2(gy, gx));
  if (ang < 0.39 || ang > 2.75) return '|';
  if (ang > 1.18 && ang < 1.96) return '-';
  return gx * gy > 0 ? '/' : '\\';
}

/** One <text> row (empty string when the row has no visible glyph); pushes its ansiBg rects. */
function buildAsciiSvgRow(
  input: AsciiCaptureInput,
  grid: AsciiSobelGrid,
  r: number,
  bgRects: string[]
): string {
  const { pixels, width, height, cols, rows, ramp, config } = input;
  const py = Math.min(height - 1, Math.floor((1 - (r + 0.5) / rows) * height));
  const st: AsciiRowRuns = {
    rowY: r * ASCII_CHAR_H,
    tspans: [],
    bgRects,
    runStart: -1,
    runCols: 0,
    runFill: '',
    runChars: '',
    lastFlushedEnd: -1,
    bgStart: -1,
    bgLen: 0,
    bgFill: '',
  };

  for (let c = 0; c < cols; c++) {
    const px = Math.min(width - 1, Math.floor(((c + 0.5) / cols) * width));
    const off = (py * width + px) * 4;
    const lum = lumaAt(pixels, off);

    if (!config.invert && lum < 0.02) {
      flushTextRun(st);
      flushBgRun(st);
      continue;
    }

    const shaped = computeShaped(config, lum, c, r, true);
    const rgb = resolveCellRgb(input, shaped, lum, pixels[off], pixels[off + 1], pixels[off + 2]);
    if (config.ansiBg) addBgCell(st, rgb, shaped, c);

    let ch = ramp[Math.min(63, Math.floor(shaped * 63.999))];
    if (config.edgeDetection) ch = sobelEdgeGlyph(input, grid, px, py, ch);

    if (ch === ' ') {
      flushTextRun(st);
      continue;
    }
    addTextCell(st, quantizeRgbStr(rgb, 0.32 + 0.92 * shaped), ch, c);
  }

  flushTextRun(st);
  flushBgRun(st);

  if (st.tspans.length === 0) return '';
  const yPos = (r + 1) * ASCII_CHAR_H - 2;
  return `<text y="${yPos}" xml:space="preserve">${st.tspans.join('')}</text>`;
}

/**
 * ASCII HD 64: coalesced <text> rows with <tspan> colour runs, Sobel edge glyphs and an
 * optional ansiBg <rect> layer.
 */
function buildAsciiSvg(input: AsciiCaptureInput, glow: SvgGlow): string {
  const { width, height, cols, rows, config } = input;
  const svgW = cols * ASCII_CHAR_W;
  const svgH = rows * ASCII_CHAR_H;
  const bgRects: string[] = [];
  const textRows: string[] = [];
  const grid: AsciiSobelGrid = {
    stepX: Math.max(1, Math.round(width / cols)),
    stepY: Math.max(1, Math.round(height / rows)),
    edgeLimit: Math.max(0.15, config.edgeThreshold),
  };

  const safeCustomFont = config.customFontName?.trim().replace(/["'<>\\]/g, '');
  const svgFontFamily = safeCustomFont
    ? `'${safeCustomFont}', 'JetBrains Mono', 'Fira Code', monospace`
    : `'JetBrains Mono', 'Fira Code', monospace`;

  for (let r = 0; r < rows; r++) {
    const textRow = buildAsciiSvgRow(input, grid, r, bgRects);
    if (textRow) textRows.push(textRow);
  }

  const parts: string[] = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${svgW} ${svgH}" width="${svgW}" height="${svgH}"${svgBackgroundAttr(input, '#000')}>`,
    `<style>text{font-family:${svgFontFamily};font-size:13px;font-weight:700;}</style>`,
  ];
  if (glow.defs) {
    parts.push(glow.defs);
  }
  if (bgRects.length > 0) {
    parts.push(`<g shape-rendering="crispEdges">${bgRects.join('')}</g>`);
  }
  parts.push(
    `<g font-family="${svgFontFamily}" font-size="13" font-weight="700"${glow.attr}>${textRows.join('')}</g>`,
    '</svg>'
  );
  return parts.join('');
}

/** SVG frame in the active render style. */
export function buildAsciiFrameSvg(input: AsciiCaptureInput): string {
  const style = input.config.renderStyle ?? 'ascii';
  const glow = buildSvgGlow(input.config);
  if (style === 'halftone') return buildHalftoneSvg(input, glow);
  if (style === 'pixel' || style === 'atkinson') return buildTileSvg(input, glow, style === 'atkinson');
  if (style === 'braille_dots') return buildBrailleSvg(input, glow);
  return buildAsciiSvg(input, glow);
}
