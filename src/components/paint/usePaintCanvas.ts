import { useCallback, useEffect, useMemo, useRef } from 'react';
import { renderPaintView } from './canvasRender';
import type { GridPoint, PaintCell } from './types';
import type { PaintDocument } from './usePaintDocument';
import type { BrushSettings, ViewSettings } from './usePaintSettings';

/** Transient pointer state shared by the pointer handlers and the renderer (never React state). */
export interface PaintInteraction {
  workingGridRef: React.MutableRefObject<PaintCell[][] | null>;
  previewPointsRef: React.MutableRefObject<GridPoint[]>;
  hoverCellRef: React.MutableRefObject<GridPoint | null>;
  textLineStartColRef: React.MutableRefObject<number>;
}

export function usePaintInteraction(): PaintInteraction {
  const workingGridRef = useRef<PaintCell[][] | null>(null);
  const previewPointsRef = useRef<GridPoint[]>([]);
  const hoverCellRef = useRef<GridPoint | null>(null);
  const textLineStartColRef = useRef<number>(0);
  return useMemo(
    () => ({ workingGridRef, previewPointsRef, hoverCellRef, textLineStartColRef }),
    []
  );
}

/**
 * The editor canvas: `renderCanvas` paints the current refs (frames, working grid, preview, cursors),
 * `scheduleRender` coalesces repaints into one animation frame. Nothing is drawn while Paint is inactive.
 */
export function usePaintCanvas(
  doc: PaintDocument,
  brush: BrushSettings,
  view: ViewSettings,
  interaction: PaintInteraction,
  isActive: boolean
) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const rafRef = useRef<number>(0);
  const { refs, gridCols, gridRows, playing } = doc;
  const { activeBgColor, activeChar, activeColor, boxStyle, symmetryX, symmetryY, tool } = brush;
  const { onionColorTint, onionSkin, showGrid, zoom } = view;

  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    renderPaintView(canvas, ctx, {
      cols: gridCols,
      rows: gridRows,
      zoom,
      devicePixelRatio: window.devicePixelRatio,
      showGrid,
      onionSkin,
      onionColorTint,
      playing,
      symmetryX,
      symmetryY,
      tool,
      boxStyle,
      activeChar,
      activeColor,
      activeBgColor,
      frames: refs.frames.current,
      activeFrameIdx: refs.activeFrameIdx.current,
      soloLayerId: refs.soloLayerId.current,
      activeLayerId: refs.activeLayerId.current,
      workingGrid: interaction.workingGridRef.current,
      previewPoints: interaction.previewPointsRef.current,
      textCursor: refs.textCursor.current,
      hoverCell: interaction.hoverCellRef.current,
    });
  }, [
    activeBgColor,
    activeChar,
    activeColor,
    boxStyle,
    gridCols,
    gridRows,
    interaction,
    onionColorTint,
    onionSkin,
    playing,
    refs,
    showGrid,
    symmetryX,
    symmetryY,
    tool,
    zoom,
  ]);

  const scheduleRender = useCallback(() => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      rafRef.current = 0;
      renderCanvas();
    });
  }, [renderCanvas]);

  const { frames, activeFrameIdx, resolvedActiveLayerId, effectiveSoloId, textCursor } = doc;
  useEffect(() => {
    if (!isActive) return;
    scheduleRender();
    return () => {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    };
  }, [
    isActive,
    frames,
    activeFrameIdx,
    resolvedActiveLayerId,
    effectiveSoloId,
    textCursor,
    gridCols,
    gridRows,
    zoom,
    scheduleRender,
  ]);

  return { canvasRef, scheduleRender };
}

/** Animation playback loop (paused with zero CPU while the tab is hidden). */
export function usePlaybackLoop(doc: PaintDocument, isActive: boolean) {
  const { playing, fps, frames, setActiveFrameIdx, refs } = doc;
  const frameCount = frames.length;
  useEffect(() => {
    if (!isActive || !playing || frameCount <= 1) return;
    const intervalMs = Math.max(16, Math.round(1000 / fps));
    const timer = window.setInterval(() => {
      setActiveFrameIdx((prev) => (prev + 1) % refs.frames.current.length);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isActive, playing, fps, frameCount, setActiveFrameIdx, refs]);
}
