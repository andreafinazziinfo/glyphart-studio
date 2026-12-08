import { useCallback, useRef, useState } from 'react';
import { paintSmartBoxCell } from './boxDraw';
import { floodFillGrid } from './floodFill';
import { cloneGrid, compositeLayersToGrid, createEmptyCell, inBounds } from './grid';
import {
  bresenhamLine,
  ellipseOutlinePoints,
  getSymmetryPoints,
  orthogonalPath,
  rectOutlinePoints,
} from './shapes';
import type { GridPoint, PaintCell, PaintFrame, PaintTool } from './types';
import type { PaintInteraction } from './usePaintCanvas';
import type { PaintDocument } from './usePaintDocument';
import type { BrushSettings } from './usePaintSettings';
import { t } from '../../i18n/i18n';

const SHAPE_TOOLS: ReadonlySet<PaintTool> = new Set(['line', 'rect', 'circle']);
const SHAPE_OUTLINE: Partial<Record<PaintTool, (x0: number, y0: number, x1: number, y1: number) => GridPoint[]>> = {
  line: bresenhamLine,
  rect: rectOutlinePoints,
  circle: ellipseOutlinePoints,
};

/** Maps a pointer position on the (CSS-scaled) canvas to a grid cell, or null outside the grid. */
function cellFromPointer(
  canvas: HTMLCanvasElement | null,
  e: React.PointerEvent<HTMLCanvasElement>,
  cols: number,
  rows: number
): GridPoint | null {
  if (!canvas) return null;
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return null;
  const col = Math.floor(((e.clientX - rect.left) / rect.width) * cols);
  const row = Math.floor(((e.clientY - rect.top) / rect.height) * rows);
  if (!inBounds(col, row, cols, rows)) return null;
  return { col, row };
}

const sameCell = (a: GridPoint | null, b: GridPoint | null) =>
  a === b || (a !== null && b !== null && a.col === b.col && a.row === b.row);

/**
 * Pointer painting: brush / eraser / smart box strokes on a working copy of the active layer, shape
 * previews, flood fill, eyedropper and text cursor placement. One undo step per stroke.
 */
export function usePaintPointer(
  doc: PaintDocument,
  brush: BrushSettings,
  interaction: PaintInteraction,
  canvasRef: React.MutableRefObject<HTMLCanvasElement | null>,
  scheduleRender: () => void
) {
  const { refs, playing, setPlaying, setTextCursor, pushUndoSnapshot, commitActiveLayerGrid } = doc;
  const { tool, activeChar, activeColor, activeBgColor, symmetryX, symmetryY, boxStyle } = brush;
  const { workingGridRef, previewPointsRef, hoverCellRef, textLineStartColRef } = interaction;
  const [hoverCell, setHoverCell] = useState<GridPoint | null>(null);
  const isDrawingRef = useRef<boolean>(false);
  const dragStartRef = useRef<GridPoint | null>(null);
  const lastCellRef = useRef<GridPoint | null>(null);

  const getCell = (e: React.PointerEvent<HTMLCanvasElement>) =>
    cellFromPointer(canvasRef.current, e, refs.gridCols.current, refs.gridRows.current);

  const applyBrushPoint = useCallback(
    (grid: PaintCell[][], col: number, row: number, erase: boolean) => {
      const rows = grid.length;
      const cols = grid[0]?.length ?? 0;
      const value: PaintCell = erase
        ? createEmptyCell()
        : { char: activeChar, color: activeColor, bg: activeBgColor };
      for (const t of getSymmetryPoints({ col, row }, cols, rows, symmetryX, symmetryY)) {
        if (inBounds(t.col, t.row, cols, rows)) {
          grid[t.row][t.col] = { ...value };
        }
      }
    },
    [activeBgColor, activeChar, activeColor, symmetryX, symmetryY]
  );

  const applySmartBoxPoint = useCallback(
    (grid: PaintCell[][], col: number, row: number) => {
      const rows = grid.length;
      const cols = grid[0]?.length ?? 0;
      for (const t of getSymmetryPoints({ col, row }, cols, rows, symmetryX, symmetryY)) {
        paintSmartBoxCell(grid, t.col, t.row, boxStyle, activeColor, activeBgColor);
      }
    },
    [activeBgColor, activeColor, boxStyle, symmetryX, symmetryY]
  );

  /** Color/Glyph Picker samples from the composited visible stack. */
  const pickAt = (curFrame: PaintFrame, pt: GridPoint) => {
    const composited = compositeLayersToGrid(
      curFrame.layers,
      refs.soloLayerId.current,
      refs.gridCols.current,
      refs.gridRows.current
    );
    brush.applyPickedCell(composited[pt.row][pt.col]);
  };

  const fillAt = (clone: PaintCell[][], pt: GridPoint) => {
    const replacement: PaintCell = { char: activeChar, color: activeColor, bg: activeBgColor };
    const targets = getSymmetryPoints(pt, refs.gridCols.current, refs.gridRows.current, symmetryX, symmetryY);
    for (const t of targets) {
      floodFillGrid(clone, t.col, t.row, replacement);
    }
    commitActiveLayerGrid(clone);
  };

  /** First cell of a brush / eraser / box stroke, or the anchor of a shape. */
  const beginStroke = (clone: PaintCell[][], pt: GridPoint) => {
    isDrawingRef.current = true;
    dragStartRef.current = pt;
    lastCellRef.current = pt;
    workingGridRef.current = clone;

    if (tool === 'brush' || tool === 'eraser') {
      applyBrushPoint(clone, pt.col, pt.row, tool === 'eraser');
      scheduleRender();
    } else if (tool === 'boxdraw') {
      applySmartBoxPoint(clone, pt.col, pt.row);
      scheduleRender();
    } else if (SHAPE_TOOLS.has(tool)) {
      previewPointsRef.current = [pt];
      scheduleRender();
    }
  };

  /**
   * Starts the active tool at `pt` (shared by pointer and keyboard input). `capture` runs right before a
   * stroke starts, so the pointer path can capture the pointer; the keyboard path passes nothing.
   */
  const startInteraction = (pt: GridPoint, capture?: () => void) => {
    const curFrame = refs.frames.current[refs.activeFrameIdx.current];
    if (!curFrame) return;

    if (tool === 'picker') {
      pickAt(curFrame, pt);
      return;
    }
    // Text tool places cursor for direct keyboard typing
    if (tool === 'text') {
      textLineStartColRef.current = pt.col;
      setTextCursor(pt);
      return;
    }

    const targetLayer = curFrame.layers.find((l) => l.id === refs.activeLayerId.current);
    if (!targetLayer) return;

    capture?.();
    pushUndoSnapshot(curFrame.layers);
    const clone = cloneGrid(targetLayer.grid);

    if (tool === 'fill') {
      fillAt(clone, pt);
      return;
    }
    beginStroke(clone, pt);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    if (playing) setPlaying(false);

    const pt = getCell(e);
    if (!pt) return;
    const target = e.currentTarget;
    startInteraction(pt, () => target.setPointerCapture(e.pointerId));
  };

  /** Extends a freehand stroke from the last cell (Bresenham for brush/eraser, 4-connected for boxes). */
  const continueStroke = (working: PaintCell[][], pt: GridPoint) => {
    const from = lastCellRef.current ?? pt;
    if (tool === 'boxdraw') {
      for (const op of orthogonalPath(from.col, from.row, pt.col, pt.row)) {
        applySmartBoxPoint(working, op.col, op.row);
      }
    } else {
      for (const lp of bresenhamLine(from.col, from.row, pt.col, pt.row)) {
        applyBrushPoint(working, lp.col, lp.row, tool === 'eraser');
      }
    }
    lastCellRef.current = pt;
    scheduleRender();
  };

  /** Extends the running stroke / shape preview to `pt` (shared by pointer and keyboard input). */
  const moveStrokeTo = (pt: GridPoint) => {
    const working = workingGridRef.current;
    if (!working) return;

    if (tool === 'brush' || tool === 'eraser' || tool === 'boxdraw') {
      continueStroke(working, pt);
      return;
    }
    const outline = SHAPE_OUTLINE[tool];
    const start = dragStartRef.current;
    if (outline && start) {
      previewPointsRef.current = outline(start.col, start.row, pt.col, pt.row);
      scheduleRender();
    }
  };

  const setHover = (pt: GridPoint | null) => {
    if (sameCell(pt, hoverCellRef.current)) return;
    hoverCellRef.current = pt;
    setHoverCell(pt);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCell(e);
    setHover(pt);
    if (!isDrawingRef.current || !pt) {
      scheduleRender();
      return;
    }
    moveStrokeTo(pt);
  };

  const finishStroke = useCallback(() => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;

    const working = workingGridRef.current;
    const preview = previewPointsRef.current;

    if (working) {
      if (SHAPE_TOOLS.has(tool) && preview.length > 0) {
        for (const pt of preview) {
          applyBrushPoint(working, pt.col, pt.row, false);
        }
      }
      commitActiveLayerGrid(working);
    }

    workingGridRef.current = null;
    previewPointsRef.current = [];
    dragStartRef.current = null;
    lastCellRef.current = null;
  }, [applyBrushPoint, commitActiveLayerGrid, previewPointsRef, tool, workingGridRef]);

  const handlePointerLeave = () => {
    hoverCellRef.current = null;
    setHoverCell(null);
    scheduleRender();
  };

  const [keyboardStatus, setKeyboardStatus] = useState('');

  /**
   * Keyboard drawing mode (WCAG 2.1.1): the focused canvas owns a cursor cell. Arrows move it (Shift = 5
   * cells), Space / Enter lowers the pen (starts the active tool) or lifts it (commits the stroke or shape),
   * Escape lifts the pen. Single-shot tools (fill, picker, text) act immediately on Space / Enter.
   * With a text cursor placed, arrows and typing belong to the text editor in `usePaintKeyboard`.
   */
  const handleCanvasKeyDown = (e: React.KeyboardEvent<HTMLCanvasElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (tool === 'text' && refs.textCursor.current) return;
    const cols = refs.gridCols.current;
    const rows = refs.gridRows.current;
    const cursor = hoverCellRef.current ?? { col: Math.floor(cols / 2), row: Math.floor(rows / 2) };
    const step = e.shiftKey ? 5 : 1;
    const delta: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const move = delta[e.key];
    if (move) {
      e.preventDefault();
      const next = {
        col: Math.min(cols - 1, Math.max(0, cursor.col + move[0])),
        row: Math.min(rows - 1, Math.max(0, cursor.row + move[1])),
      };
      setHover(next);
      if (isDrawingRef.current) moveStrokeTo(next);
      else scheduleRender();
      setKeyboardStatus(
        isDrawingRef.current
          ? t('paint.cellPenDown', { col: next.col + 1, row: next.row + 1 })
          : t('paint.cell', { col: next.col + 1, row: next.row + 1 })
      );
      return;
    }
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      if (playing) setPlaying(false);
      if (isDrawingRef.current) {
        finishStroke();
        setKeyboardStatus(t('paint.cellPenUp', { col: cursor.col + 1, row: cursor.row + 1 }));
        return;
      }
      setHover(cursor);
      startInteraction(cursor);
      setKeyboardStatus(
        isDrawingRef.current
          ? t('paint.cellPenDown', { col: cursor.col + 1, row: cursor.row + 1 })
          : t('paint.cellAction', { col: cursor.col + 1, row: cursor.row + 1 })
      );
      return;
    }
    if (e.key === 'Escape' && isDrawingRef.current) {
      e.preventDefault();
      e.stopPropagation();
      finishStroke();
      setKeyboardStatus(t('paint.penUp'));
    }
  };

  const handleCanvasFocus = () => {
    if (hoverCellRef.current) return;
    const cursor = { col: Math.floor(refs.gridCols.current / 2), row: Math.floor(refs.gridRows.current / 2) };
    setHover(cursor);
    scheduleRender();
    setKeyboardStatus(t('paint.cell', { col: cursor.col + 1, row: cursor.row + 1 }));
  };

  const handleCanvasBlur = () => {
    finishStroke();
    hoverCellRef.current = null;
    setHoverCell(null);
    scheduleRender();
  };

  return {
    hoverCell,
    setHoverCell,
    handlePointerDown,
    handlePointerMove,
    finishStroke,
    handlePointerLeave,
    handleCanvasKeyDown,
    handleCanvasFocus,
    handleCanvasBlur,
    keyboardStatus,
  };
}
export type PaintPointer = ReturnType<typeof usePaintPointer>;
