/**
 * 2D-canvas rendering of Paint layers: the shared cell compositor (`drawLayersToContext`, used by the
 * editor view and every raster export) and the editor view itself (`renderPaintView`), split into one
 * function per overlay. Every function only issues context calls: no React, no state.
 */
import { CELL_H, CELL_W } from './constants';
import { getEffectiveLayers, inBounds, isCellEmpty } from './grid';
import { getSymmetryPoints } from './shapes';
import type { BoxDrawStyle, GridPoint, PaintCell, PaintFrame, PaintLayer, PaintTool } from './types';

export const PAINT_FONT_STACK =
  'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';

interface CellDraws {
  bgDraws: { color: string; alpha: number }[];
  glyphDraws: { char: string; color: string; alpha: number }[];
}

/** Resolves one cell's stack bottom-to-top, pruning layers occluded by opaque higher layers. */
function resolveCellStack(
  activeLayers: PaintLayer[],
  r: number,
  c: number,
  baseAlpha: number,
  workingLayerId: string | null | undefined,
  workingGrid: PaintCell[][] | null | undefined,
  tintColor: string | null | undefined
): CellDraws {
  const bgDraws: CellDraws['bgDraws'] = [];
  const glyphDraws: CellDraws['glyphDraws'] = [];

  for (let li = 0; li < activeLayers.length; li++) {
    const layer = activeLayers[li];
    const srcGrid =
      workingGrid && workingLayerId === layer.id ? workingGrid : layer.grid;
    const cell = srcGrid[r]?.[c];
    if (!cell || isCellEmpty(cell)) continue;

    const alpha = layer.opacity * baseAlpha;
    const opaque = layer.opacity >= 0.99;
    const hasBg = cell.bg !== '';
    const hasChar = cell.char !== '' && cell.char !== ' ';

    if (hasBg) {
      if (opaque) {
        bgDraws.length = 0;
        glyphDraws.length = 0;
      }
      bgDraws.push({ color: tintColor ?? cell.bg, alpha: tintColor ? alpha * 0.45 : alpha });
    }
    if (hasChar) {
      if (opaque) {
        glyphDraws.length = 0;
      }
      glyphDraws.push({ char: cell.char, color: tintColor ?? cell.color, alpha });
    }
  }
  return { bgDraws, glyphDraws };
}

/** Pass 1 background rectangles, pass 2 foreground glyphs, for one cell. */
function paintCellDraws(
  ctx: CanvasRenderingContext2D,
  { bgDraws, glyphDraws }: CellDraws,
  x: number,
  y: number,
  cellW: number,
  cellH: number,
  withGlow: boolean
): void {
  if (bgDraws.length > 0) {
    if (withGlow) ctx.shadowBlur = 0;
    for (const bg of bgDraws) {
      ctx.globalAlpha = bg.alpha;
      ctx.fillStyle = bg.color;
      ctx.fillRect(x, y, cellW, cellH);
    }
  }

  if (glyphDraws.length > 0) {
    const cx = x + cellW / 2;
    const cy = y + cellH / 2 + 0.5;
    for (const gl of glyphDraws) {
      ctx.globalAlpha = gl.alpha;
      if (withGlow) {
        ctx.shadowColor = gl.color;
        ctx.shadowBlur = 10;
      }
      ctx.fillStyle = gl.color;
      ctx.fillText(gl.char, cx, cy);
    }
  }
}

export function drawLayersToContext(
  ctx: CanvasRenderingContext2D,
  layers: PaintLayer[],
  soloLayerId: string | null,
  baseAlpha: number,
  cols: number,
  rows: number,
  cellW: number,
  cellH: number,
  padX: number,
  padY: number,
  withGlow: boolean,
  workingLayerId?: string | null,
  workingGrid?: PaintCell[][] | null,
  tintColor?: string | null
): void {
  const activeLayers = getEffectiveLayers(layers, soloLayerId);
  if (activeLayers.length === 0) return;

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const draws = resolveCellStack(activeLayers, r, c, baseAlpha, workingLayerId, workingGrid, tintColor);
      paintCellDraws(ctx, draws, padX + c * cellW, padY + r * cellH, cellW, cellH, withGlow);
    }
  }
  ctx.globalAlpha = 1;
  if (withGlow) ctx.shadowBlur = 0;
}

/** Everything the editor view needs for one paint of the main canvas. */
export interface PaintViewState {
  cols: number;
  rows: number;
  zoom: number;
  devicePixelRatio: number;
  showGrid: boolean;
  onionSkin: boolean;
  onionColorTint: boolean;
  playing: boolean;
  symmetryX: boolean;
  symmetryY: boolean;
  tool: PaintTool;
  boxStyle: BoxDrawStyle;
  activeChar: string;
  activeColor: string;
  activeBgColor: string;
  frames: PaintFrame[];
  activeFrameIdx: number;
  soloLayerId: string | null;
  activeLayerId: string;
  workingGrid: PaintCell[][] | null;
  previewPoints: GridPoint[];
  textCursor: GridPoint | null;
  hoverCell: GridPoint | null;
}

function drawBackdrop(ctx: CanvasRenderingContext2D, v: PaintViewState, cw: number, ch: number): void {
  // Base dark backdrop
  ctx.fillStyle = '#030407';
  ctx.fillRect(0, 0, cw, ch);

  // Subtle grid lines
  if (v.showGrid) {
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let c = 1; c < v.cols; c++) {
      const x = c * CELL_W + 0.5;
      ctx.moveTo(x, 0);
      ctx.lineTo(x, ch);
    }
    for (let r = 1; r < v.rows; r++) {
      const y = r * CELL_H + 0.5;
      ctx.moveTo(0, y);
      ctx.lineTo(cw, y);
    }
    ctx.stroke();
  }

  // Monospace font setup
  ctx.font = `700 15px ${PAINT_FONT_STACK}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
}

function drawOnionFrame(
  ctx: CanvasRenderingContext2D,
  v: PaintViewState,
  frame: PaintFrame | undefined,
  baseAlpha: number,
  tint: string | null
): void {
  if (!frame) return;
  ctx.save();
  drawLayersToContext(ctx, frame.layers, null, baseAlpha, v.cols, v.rows, CELL_W, CELL_H, 0, 0, false, null, null, tint);
  ctx.restore();
}

/** Onion-skinning: previous frame (sky tint, or classic 28%) and next frame (purple tint). */
function drawOnionSkins(ctx: CanvasRenderingContext2D, v: PaintViewState): void {
  if (!v.onionSkin || v.playing) return;
  const idx = v.activeFrameIdx;
  if (idx > 0) {
    drawOnionFrame(ctx, v, v.frames[idx - 1], v.onionColorTint ? 1 : 0.28, v.onionColorTint ? 'rgba(56, 189, 248, 0.35)' : null);
  }
  if (v.onionColorTint && idx < v.frames.length - 1) {
    drawOnionFrame(ctx, v, v.frames[idx + 1], 1, 'rgba(192, 132, 252, 0.28)');
  }
}

/** Current frame composited bottom-to-top (visibility, opacity, solo and the live working grid). */
function drawCurrentFrame(ctx: CanvasRenderingContext2D, v: PaintViewState): void {
  const curFrame = v.frames[v.activeFrameIdx];
  if (!curFrame) return;
  ctx.save();
  drawLayersToContext(
    ctx,
    curFrame.layers,
    v.soloLayerId,
    1,
    v.cols,
    v.rows,
    CELL_W,
    CELL_H,
    0,
    0,
    false,
    v.activeLayerId,
    v.workingGrid
  );
  ctx.restore();
}

/** Line / Rect / Circle preview while dragging. */
function drawShapePreview(ctx: CanvasRenderingContext2D, v: PaintViewState): void {
  if (v.previewPoints.length === 0) return;
  ctx.save();
  for (const pt of v.previewPoints) {
    const targets = getSymmetryPoints(pt, v.cols, v.rows, v.symmetryX, v.symmetryY);
    for (const t of targets) {
      if (!inBounds(t.col, t.row, v.cols, v.rows)) continue;
      const px = t.col * CELL_W;
      const py = t.row * CELL_H;
      if (v.activeBgColor) {
        ctx.fillStyle = v.activeBgColor;
        ctx.globalAlpha = 0.78;
        ctx.fillRect(px, py, CELL_W, CELL_H);
      } else {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
        ctx.globalAlpha = 1;
        ctx.fillRect(px, py, CELL_W, CELL_H);
      }
      ctx.fillStyle = v.activeColor;
      ctx.globalAlpha = 0.94;
      ctx.fillText(v.activeChar, px + CELL_W / 2, py + CELL_H / 2 + 0.5);
      ctx.globalAlpha = 1;
    }
  }
  ctx.restore();
}

function drawGuide(
  ctx: CanvasRenderingContext2D,
  color: string,
  from: [number, number],
  to: [number, number]
): void {
  ctx.save();
  ctx.strokeStyle = color;
  ctx.lineWidth = 1;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(from[0], from[1]);
  ctx.lineTo(to[0], to[1]);
  ctx.stroke();
  ctx.restore();
}

/** Dashed centre axes for Symmetry X (purple) and Symmetry Y (pink). */
function drawSymmetryGuides(ctx: CanvasRenderingContext2D, v: PaintViewState, cw: number, ch: number): void {
  if (v.symmetryX) {
    const midX = (v.cols / 2) * CELL_W;
    drawGuide(ctx, 'rgba(168, 85, 247, 0.55)', [midX + 0.5, 0], [midX + 0.5, ch]);
  }
  if (v.symmetryY) {
    const midY = (v.rows / 2) * CELL_H;
    drawGuide(ctx, 'rgba(236, 72, 153, 0.55)', [0, midY + 0.5], [cw, midY + 0.5]);
  }
}

/** Text mode active cursor highlight. */
function drawTextCursor(ctx: CanvasRenderingContext2D, v: PaintViewState): void {
  const tCur = v.textCursor;
  if (v.tool !== 'text' || !tCur || v.playing || !inBounds(tCur.col, tCur.row, v.cols, v.rows)) return;
  const x = tCur.col * CELL_W;
  const y = tCur.row * CELL_H;
  ctx.save();
  ctx.fillStyle = 'rgba(56, 189, 248, 0.25)';
  ctx.fillRect(x, y, CELL_W, CELL_H);
  ctx.strokeStyle = '#38bdf8';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x + 0.75, y + 0.75, CELL_W - 1.5, CELL_H - 1.5);
  ctx.restore();
}

const HOVER_FILL: Partial<Record<PaintTool, string>> = {
  eraser: 'rgba(239, 68, 68, 0.2)',
  boxdraw: 'rgba(251, 191, 36, 0.2)',
  picker: 'rgba(52, 211, 153, 0.2)',
};
const HOVER_STROKE: Partial<Record<PaintTool, string>> = {
  eraser: 'rgba(248, 113, 113, 0.85)',
  boxdraw: 'rgba(251, 191, 36, 0.9)',
  picker: 'rgba(52, 211, 153, 0.9)',
};
const BG_PREVIEW_TOOLS: ReadonlySet<PaintTool> = new Set(['brush', 'boxdraw', 'line', 'rect', 'circle']);
const GLYPH_PREVIEW_TOOLS: ReadonlySet<PaintTool> = new Set(['brush', 'line', 'rect', 'circle']);

/** Cell background of the hover cursor: the active BG for painting tools, else a per-tool tint. */
function drawHoverFill(ctx: CanvasRenderingContext2D, v: PaintViewState, x: number, y: number, idx: number): void {
  if (v.activeBgColor && BG_PREVIEW_TOOLS.has(v.tool)) {
    ctx.globalAlpha = 0.45;
    ctx.fillStyle = v.activeBgColor;
    ctx.fillRect(x, y, CELL_W, CELL_H);
    ctx.globalAlpha = 1;
    return;
  }
  ctx.fillStyle =
    HOVER_FILL[v.tool] ?? (idx === 0 ? 'rgba(56, 189, 248, 0.2)' : 'rgba(168, 85, 247, 0.18)');
  ctx.fillRect(x, y, CELL_W, CELL_H);
}

/** Ghost glyph of the hover cursor (active char, or the box junction for Smart Box). */
function drawHoverGlyph(ctx: CanvasRenderingContext2D, v: PaintViewState, x: number, y: number): void {
  if (GLYPH_PREVIEW_TOOLS.has(v.tool)) {
    ctx.globalAlpha = 0.6;
    ctx.fillStyle = v.activeColor;
    ctx.fillText(v.activeChar, x + CELL_W / 2, y + CELL_H / 2 + 0.5);
    ctx.globalAlpha = 1;
  } else if (v.tool === 'boxdraw') {
    ctx.globalAlpha = 0.7;
    ctx.fillStyle = v.activeColor;
    ctx.fillText(v.boxStyle === 'double' ? '╬' : '┼', x + CELL_W / 2, y + CELL_H / 2 + 0.5);
    ctx.globalAlpha = 1;
  }
}

/** Hover cursor, mirrored on the symmetry axes for painting tools. */
function drawHoverCursor(ctx: CanvasRenderingContext2D, v: PaintViewState): void {
  const hov = v.hoverCell;
  if (!hov || v.playing || !inBounds(hov.col, hov.row, v.cols, v.rows)) return;
  const mirrorPreview = (v.symmetryX || v.symmetryY) && v.tool !== 'picker' && v.tool !== 'text';
  const cursorTargets = mirrorPreview
    ? getSymmetryPoints(hov, v.cols, v.rows, v.symmetryX, v.symmetryY)
    : [hov];

  ctx.save();
  cursorTargets.forEach((pt, idx) => {
    const x = pt.col * CELL_W;
    const y = pt.row * CELL_H;
    drawHoverFill(ctx, v, x, y, idx);
    ctx.strokeStyle =
      HOVER_STROKE[v.tool] ?? (idx === 0 ? 'rgba(56, 189, 248, 0.9)' : 'rgba(192, 132, 252, 0.75)');
    ctx.lineWidth = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, CELL_W - 1, CELL_H - 1);
    drawHoverGlyph(ctx, v, x, y);
  });
  ctx.restore();
}

/** Paints the editor view (high-DPI crisp monospace rendering with multi-layer FG+BG and overlays). */
export function renderPaintView(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D, v: PaintViewState): void {
  const cw = v.cols * CELL_W;
  const ch = v.rows * CELL_H;
  const dpr = Math.min(Math.max(v.devicePixelRatio || 1, v.zoom / 100), 2);
  const targetW = Math.round(cw * dpr);
  const targetH = Math.round(ch * dpr);
  if (canvas.width !== targetW || canvas.height !== targetH) {
    canvas.width = targetW;
    canvas.height = targetH;
  }

  ctx.save();
  ctx.scale(dpr, dpr);
  drawBackdrop(ctx, v, cw, ch);
  drawOnionSkins(ctx, v);
  drawCurrentFrame(ctx, v);
  drawShapePreview(ctx, v);
  drawSymmetryGuides(ctx, v, cw, ch);
  drawTextCursor(ctx, v);
  drawHoverCursor(ctx, v);
  ctx.restore();
}
