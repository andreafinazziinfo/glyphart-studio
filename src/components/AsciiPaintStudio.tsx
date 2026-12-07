import React, {
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowLeft,
  ArrowLeftRight,
  ArrowUp,
  Brush,
  Check,
  ChevronLeft,
  ChevronRight,
  Circle,
  ClipboardCopy,
  ClipboardPaste,
  Copy,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FileCode2,
  FileTerminal,
  Film,
  FlipHorizontal2,
  FlipVertical2,
  Frame,
  Grid3X3,
  Image,
  Layers,
  Minus,
  PaintBucket,
  Pause,
  Pipette,
  Play,
  Plus,
  Redo2,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Type,
  Undo2,
  Wand2,
  ZoomIn,
} from 'lucide-react';
import { logger } from '../utils/logger';
// @ts-expect-error gifenc does not ship TypeScript declaration files
import { GIFEncoder as rawGIFEncoder, applyPalette as rawApplyPalette, quantize as rawQuantize } from 'gifenc';
import {
  buildTerminalShellScript,
  type AsciiGridFrame,
} from '../utils/ansiAndZipExporter';

type GifColor = [number, number, number] | [number, number, number, number];
type GifPalette = GifColor[];

interface GifWriteFrameOptions {
  palette?: GifPalette | null;
  first?: boolean;
  transparent?: boolean;
  transparentIndex?: number;
  delay?: number;
  repeat?: number;
  colorDepth?: number;
  dispose?: number;
}

interface GifEncoderInstance {
  writeFrame: (
    index: Uint8Array,
    width: number,
    height: number,
    opts?: GifWriteFrameOptions
  ) => void;
  finish: () => void;
  bytes: () => Uint8Array<ArrayBuffer>;
  bytesView: () => Uint8Array<ArrayBuffer>;
  reset: () => void;
}

const GIFEncoder = rawGIFEncoder as (opts?: {
  initialCapacity?: number;
  auto?: boolean;
}) => GifEncoderInstance;

const quantize = rawQuantize as (
  rgba: Uint8Array | Uint8ClampedArray,
  maxColors: number,
  options?: { format?: 'rgb565' | 'rgb444' | 'rgba4444' }
) => GifPalette;

const applyPalette = rawApplyPalette as (
  rgba: Uint8Array | Uint8ClampedArray,
  palette: GifPalette,
  format?: 'rgb565' | 'rgb444' | 'rgba4444'
) => Uint8Array;
import {
  CELL_H,
  CELL_W,
  CHAR_CATEGORIES,
  DEFAULT_COLS,
  DEFAULT_PALETTE,
  DEFAULT_ROWS,
  EXPORT_CELL_H,
  EXPORT_CELL_W,
  FPS_OPTIONS,
  GRID_PRESETS,
  ZOOM_OPTIONS,
} from './paint/constants';
import { paintSmartBoxCell } from './paint/boxDraw';
import { drawLayersToContext } from './paint/canvasRender';
import { triggerBlobDownload, triggerDownload } from './paint/download';
import { escapeXml, generateAnsi24Bit, hexToRgb } from './paint/exporters';
import { floodFillGrid } from './paint/floodFill';
import {
  cloneGrid,
  cloneLayers,
  compositeLayersToGrid,
  countNonEmptyInGrid,
  createEmptyCell,
  createEmptyGrid,
  inBounds,
  isCellEmpty,
  resizeGrid,
} from './paint/grid';
import {
  bresenhamLine,
  ellipseOutlinePoints,
  getSymmetryPoints,
  orthogonalPath,
  rectOutlinePoints,
} from './paint/shapes';
import { getMaxNumericIdSuffix, sanitizePaintSnapshot, serializePaintSnapshot } from './paint/snapshot';
import { createStarterFrame } from './paint/starterFrame';
import type {
  AsciiPaintRestoredSnapshot,
  AsciiPaintSnapshot,
  BoxDrawStyle,
  CharCategory,
  FpsOption,
  GridPoint,
  PaintCell,
  PaintFrame,
  PaintLayer,
  PaintTool,
  ZoomOption,
} from './paint/types';

export type { AsciiPaintRestoredSnapshot, AsciiPaintSnapshot } from './paint/types';

export interface AsciiPaintStudioProps {
  palette?: [string, string, string, string];
  paletteColors?: string[];
  onSendToGpu?: (canvas: HTMLCanvasElement) => void;
  onSendToEngine?: (canvas: HTMLCanvasElement) => void;
  onBackToStudio?: () => void;
  isActive?: boolean;
  initialSnapshot?: AsciiPaintSnapshot | null;
  snapshotGetterRef?: React.MutableRefObject<(() => AsciiPaintSnapshot) | null>;
  getSnapshotRef?: React.MutableRefObject<(() => AsciiPaintSnapshot) | null>;
  onSnapshotChange?: (snapshot: AsciiPaintSnapshot) => void;
  /** Lightweight dirty signal (no serialization) fired after the artwork changes; used to trigger autosave. */
  onContentChange?: () => void;
  /** Optional user-visible notice (toast) for failures such as clipboard errors. */
  onNotify?: (msg: string) => void;
  restoredSnapshot?: AsciiPaintRestoredSnapshot | null;
}

export const AsciiPaintStudio: React.FC<AsciiPaintStudioProps> = ({
  palette,
  paletteColors,
  onSendToGpu,
  onSendToEngine,
  onBackToStudio,
  isActive = true,
  initialSnapshot,
  snapshotGetterRef,
  getSnapshotRef,
  onSnapshotChange,
  onContentChange,
  onNotify,
  restoredSnapshot,
}) => {
  const resolvedPalette = useMemo<[string, string, string, string]>(() => {
    if (palette && palette.length === 4) return palette;
    if (paletteColors && paletteColors.length > 0) {
      return [
        paletteColors[0] ?? DEFAULT_PALETTE[0],
        paletteColors[1] ?? DEFAULT_PALETTE[1],
        paletteColors[2] ?? DEFAULT_PALETTE[2],
        paletteColors[3] ?? DEFAULT_PALETTE[3],
      ];
    }
    return DEFAULT_PALETTE;
  }, [palette, paletteColors]);

  const sendToGpuCallback = onSendToGpu ?? onSendToEngine;

  const [gridCols, setGridCols] = useState<number>(() => {
    const hydrated = sanitizePaintSnapshot(
      initialSnapshot ?? restoredSnapshot?.data
    );
    return hydrated ? hydrated.cols : DEFAULT_COLS;
  });
  const [gridRows, setGridRows] = useState<number>(() => {
    const hydrated = sanitizePaintSnapshot(
      initialSnapshot ?? restoredSnapshot?.data
    );
    return hydrated ? hydrated.rows : DEFAULT_ROWS;
  });
  const [zoom, setZoom] = useState<ZoomOption>(100);

  const [frames, setFrames] = useState<PaintFrame[]>(() => {
    const hydrated = sanitizePaintSnapshot(
      initialSnapshot ?? restoredSnapshot?.data
    );
    return hydrated ? hydrated.frames : [createStarterFrame(resolvedPalette)];
  });
  const [activeFrameIdx, setActiveFrameIdx] = useState<number>(() => {
    const hydrated = sanitizePaintSnapshot(
      initialSnapshot ?? restoredSnapshot?.data
    );
    return hydrated ? hydrated.activeFrameIdx : 0;
  });
  const [activeLayerId, setActiveLayerId] = useState<string>(() => {
    const hydrated = sanitizePaintSnapshot(
      initialSnapshot ?? restoredSnapshot?.data
    );
    return hydrated ? hydrated.activeLayerId : 'layer_2';
  });
  const [soloLayerId, setSoloLayerId] = useState<string | null>(null);
  const [renamingLayerId, setRenamingLayerId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState<string>('');

  const [tool, setTool] = useState<PaintTool>('brush');
  const [boxStyle, setBoxStyle] = useState<BoxDrawStyle>('single');
  const [symmetryX, setSymmetryX] = useState<boolean>(true);
  const [symmetryY, setSymmetryY] = useState<boolean>(false);
  const [showGrid, setShowGrid] = useState<boolean>(true);
  const [onionSkin, setOnionSkin] = useState<boolean>(true);
  const [onionColorTint, setOnionColorTint] = useState<boolean>(true);

  const [charCategory, setCharCategory] = useState<CharCategory>('symbols');
  const [activeChar, setActiveChar] = useState<string>('#');
  const [customChar, setCustomChar] = useState<string>('#');
  const [activeColor, setActiveColor] = useState<string>(
    resolvedPalette[1] || '#38bdf8'
  );
  const [activeBgColor, setActiveBgColor] = useState<string>(''); // '' = transparent

  const [playing, setPlaying] = useState<boolean>(false);
  const [fps, setFps] = useState<FpsOption>(() => {
    const hydrated = sanitizePaintSnapshot(
      initialSnapshot ?? restoredSnapshot?.data
    );
    return hydrated ? hydrated.fps : 8;
  });
  const [gpuFeedback, setGpuFeedback] = useState<boolean>(false);
  const [copyFeedback, setCopyFeedback] = useState<boolean>(false);
  const [ansiFeedback, setAnsiFeedback] = useState<boolean>(false);
  const [gifExporting, setGifExporting] = useState<boolean>(false);
  const [gifFeedback, setGifFeedback] = useState<boolean>(false);
  const [sheetFeedback, setSheetFeedback] = useState<boolean>(false);
  const [shFeedback, setShFeedback] = useState<boolean>(false);
  const [copiedFrameLayers, setCopiedFrameLayers] = useState<PaintLayer[] | null>(
    null
  );
  const [frameCopyFeedback, setFrameCopyFeedback] = useState<boolean>(false);
  const [framePasteFeedback, setFramePasteFeedback] = useState<boolean>(false);
  const [hoverCell, setHoverCell] = useState<GridPoint | null>(null);
  const [textCursor, setTextCursor] = useState<GridPoint | null>(null);

  // Undo / Redo stacks (store layer stack snapshots of the active frame)
  const [undoStack, setUndoStack] = useState<PaintLayer[][]>([]);
  const [redoStack, setRedoStack] = useState<PaintLayer[][]>([]);

  // Pause animation playback immediately when leaving the Paint tab
  const [prevIsActive, setPrevIsActive] = useState<boolean>(isActive);
  if (prevIsActive !== isActive) {
    setPrevIsActive(isActive);
    if (!isActive && playing) {
      setPlaying(false);
    }
  }

  // Re-hydrate frames/layers cleanly when a .glyph project snapshot is restored without unmounting
  const [appliedRestoreVersion, setAppliedRestoreVersion] = useState<number | null>(
    () => (restoredSnapshot ? restoredSnapshot.version : null)
  );
  if (restoredSnapshot && restoredSnapshot.version !== appliedRestoreVersion) {
    setAppliedRestoreVersion(restoredSnapshot.version);
    const hydrated = sanitizePaintSnapshot(restoredSnapshot.data);
    if (hydrated) {
      setGridCols(hydrated.cols);
      setGridRows(hydrated.rows);
      setFrames(hydrated.frames);
      setActiveFrameIdx(hydrated.activeFrameIdx);
      setActiveLayerId(hydrated.activeLayerId);
      setFps(hydrated.fps);
      setPlaying(false);
      setSoloLayerId(null);
      setTextCursor(null);
      setUndoStack([]);
      setRedoStack([]);
    }
  }

  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Monotonic ID counter incremented ONLY in event handlers
  const idCounterRef = useRef<number>(10);
  const makeId = useCallback((prefix: string): string => {
    idCounterRef.current += 1;
    return `${prefix}_${idCounterRef.current}`;
  }, []);

  // Mutable refs for 60fps pointer painting without React re-render overhead per cell
  const framesRef = useRef<PaintFrame[]>(frames);
  const activeFrameIdxRef = useRef<number>(activeFrameIdx);
  const activeLayerIdRef = useRef<string>(activeLayerId);
  const soloLayerIdRef = useRef<string | null>(soloLayerId);
  const fpsRef = useRef<FpsOption>(fps);
  const gridColsRef = useRef<number>(gridCols);
  const gridRowsRef = useRef<number>(gridRows);
  const onSnapshotChangeRef = useRef(onSnapshotChange);
  const workingGridRef = useRef<PaintCell[][] | null>(null);
  const previewPointsRef = useRef<GridPoint[]>([]);
  const hoverCellRef = useRef<GridPoint | null>(null);
  const textCursorRef = useRef<GridPoint | null>(textCursor);
  const textLineStartColRef = useRef<number>(0);
  const isDrawingRef = useRef<boolean>(false);
  const dragStartRef = useRef<GridPoint | null>(null);
  const lastCellRef = useRef<GridPoint | null>(null);
  const rafRef = useRef<number>(0);

  const canvasW = gridCols * CELL_W;
  const canvasH = gridRows * CELL_H;
  const displayW = Math.round(canvasW * (zoom / 100));
  const displayH = Math.round(canvasH * (zoom / 100));

  const activeFrame = frames[activeFrameIdx] ?? frames[0];
  const prevFrame = activeFrameIdx > 0 ? frames[activeFrameIdx - 1] : null;
  const nextFrame =
    activeFrameIdx < frames.length - 1 ? frames[activeFrameIdx + 1] : null;

  const resolvedActiveLayerId = useMemo(() => {
    if (activeFrame.layers.some((l) => l.id === activeLayerId)) {
      return activeLayerId;
    }
    return activeFrame.layers[activeFrame.layers.length - 1]?.id ?? '';
  }, [activeFrame.layers, activeLayerId]);

  const activeLayer = useMemo(
    () =>
      activeFrame.layers.find((l) => l.id === resolvedActiveLayerId) ??
      activeFrame.layers[0],
    [activeFrame.layers, resolvedActiveLayerId]
  );

  const effectiveSoloId = useMemo(() => {
    if (soloLayerId && activeFrame.layers.some((l) => l.id === soloLayerId)) {
      return soloLayerId;
    }
    return null;
  }, [activeFrame.layers, soloLayerId]);

  useEffect(() => {
    framesRef.current = frames;
    activeFrameIdxRef.current = activeFrameIdx;
    activeLayerIdRef.current = resolvedActiveLayerId;
    soloLayerIdRef.current = effectiveSoloId;
    textCursorRef.current = textCursor;
    fpsRef.current = fps;
    gridColsRef.current = gridCols;
    gridRowsRef.current = gridRows;
    const maxSuffix = getMaxNumericIdSuffix(frames);
    if (maxSuffix > idCounterRef.current) {
      idCounterRef.current = maxSuffix;
    }
  }, [
    frames,
    activeFrameIdx,
    resolvedActiveLayerId,
    effectiveSoloId,
    textCursor,
    fps,
    gridCols,
    gridRows,
  ]);

  useEffect(() => {
    onSnapshotChangeRef.current = onSnapshotChange;
  }, [onSnapshotChange]);

  const onContentChangeRef = useRef(onContentChange);
  const contentChangeSkippedRef = useRef(false);
  useEffect(() => {
    onContentChangeRef.current = onContentChange;
  }, [onContentChange]);

  useEffect(() => {
    if (onSnapshotChangeRef.current) {
      onSnapshotChangeRef.current(
        serializePaintSnapshot(frames, fps, activeFrameIdx, gridCols, gridRows)
      );
    }
    // Skip the initial mount: only real edits mark the project dirty.
    if (!contentChangeSkippedRef.current) {
      contentChangeSkippedRef.current = true;
      return;
    }
    onContentChangeRef.current?.();
  }, [frames, fps, activeFrameIdx, gridCols, gridRows]);

  const getSnapshot = useCallback(
    (): AsciiPaintSnapshot =>
      serializePaintSnapshot(
        framesRef.current,
        fpsRef.current,
        activeFrameIdxRef.current,
        gridColsRef.current,
        gridRowsRef.current
      ),
    []
  );

  useImperativeHandle(snapshotGetterRef, () => getSnapshot, [getSnapshot]);
  useImperativeHandle(getSnapshotRef, () => getSnapshot, [getSnapshot]);

  const filledCount = useMemo(() => {
    const composited = compositeLayersToGrid(
      activeFrame.layers,
      effectiveSoloId,
      gridCols,
      gridRows
    );
    return countNonEmptyInGrid(composited);
  }, [activeFrame.layers, effectiveSoloId, gridCols, gridRows]);

  // Core 2D canvas renderer (high-DPI crisp monospace rendering with multi-layer FG+BG)
  const renderCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const cols = gridCols;
    const rows = gridRows;
    const cw = cols * CELL_W;
    const ch = rows * CELL_H;
    const dpr = Math.min(Math.max(window.devicePixelRatio || 1, zoom / 100), 2);
    const targetW = Math.round(cw * dpr);
    const targetH = Math.round(ch * dpr);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }

    ctx.save();
    ctx.scale(dpr, dpr);

    // Base dark backdrop
    ctx.fillStyle = '#030407';
    ctx.fillRect(0, 0, cw, ch);

    // Subtle grid lines
    if (showGrid) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let c = 1; c < cols; c++) {
        const x = c * CELL_W + 0.5;
        ctx.moveTo(x, 0);
        ctx.lineTo(x, ch);
      }
      for (let r = 1; r < rows; r++) {
        const y = r * CELL_H + 0.5;
        ctx.moveTo(0, y);
        ctx.lineTo(cw, y);
      }
      ctx.stroke();
    }

    // Monospace font setup
    ctx.font =
      '700 15px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    const curFrames = framesRef.current;
    const curIdx = activeFrameIdxRef.current;
    const curFrame = curFrames[curIdx];

    // Onion-skinning: Prev (cyan/sky tint) + Next (purple/magenta tint) or classic 28% prev
    if (onionSkin && !playing) {
      if (curIdx > 0) {
        const prev = curFrames[curIdx - 1];
        if (prev) {
          ctx.save();
          drawLayersToContext(
            ctx,
            prev.layers,
            null,
            onionColorTint ? 1 : 0.28,
            cols,
            rows,
            CELL_W,
            CELL_H,
            0,
            0,
            false,
            null,
            null,
            onionColorTint ? 'rgba(56, 189, 248, 0.35)' : null
          );
          ctx.restore();
        }
      }
      if (onionColorTint && curIdx < curFrames.length - 1) {
        const next = curFrames[curIdx + 1];
        if (next) {
          ctx.save();
          drawLayersToContext(
            ctx,
            next.layers,
            null,
            1,
            cols,
            rows,
            CELL_W,
            CELL_H,
            0,
            0,
            false,
            null,
            null,
            'rgba(192, 132, 252, 0.28)'
          );
          ctx.restore();
        }
      }
    }

    // Current frame composited layers (bottom-to-top, honoring visibility, opacity, solo, and live workingGrid)
    if (curFrame) {
      ctx.save();
      drawLayersToContext(
        ctx,
        curFrame.layers,
        soloLayerIdRef.current,
        1,
        cols,
        rows,
        CELL_W,
        CELL_H,
        0,
        0,
        false,
        activeLayerIdRef.current,
        workingGridRef.current
      );
      ctx.restore();
    }

    // Shape preview (Line / Rect / Circle)
    const previewPts = previewPointsRef.current;
    if (previewPts.length > 0) {
      ctx.save();
      for (const pt of previewPts) {
        const targets = getSymmetryPoints(pt, cols, rows, symmetryX, symmetryY);
        for (const t of targets) {
          if (!inBounds(t.col, t.row, cols, rows)) continue;
          const px = t.col * CELL_W;
          const py = t.row * CELL_H;
          if (activeBgColor) {
            ctx.fillStyle = activeBgColor;
            ctx.globalAlpha = 0.78;
            ctx.fillRect(px, py, CELL_W, CELL_H);
          } else {
            ctx.fillStyle = 'rgba(56, 189, 248, 0.18)';
            ctx.globalAlpha = 1;
            ctx.fillRect(px, py, CELL_W, CELL_H);
          }
          ctx.fillStyle = activeColor;
          ctx.globalAlpha = 0.94;
          ctx.fillText(activeChar, px + CELL_W / 2, py + CELL_H / 2 + 0.5);
          ctx.globalAlpha = 1;
        }
      }
      ctx.restore();
    }

    // Symmetry X center axis guide
    if (symmetryX) {
      const midX = (cols / 2) * CELL_W;
      ctx.save();
      ctx.strokeStyle = 'rgba(168, 85, 247, 0.55)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(midX + 0.5, 0);
      ctx.lineTo(midX + 0.5, ch);
      ctx.stroke();
      ctx.restore();
    }

    // Symmetry Y center axis guide
    if (symmetryY) {
      const midY = (rows / 2) * CELL_H;
      ctx.save();
      ctx.strokeStyle = 'rgba(236, 72, 153, 0.55)';
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(0, midY + 0.5);
      ctx.lineTo(cw, midY + 0.5);
      ctx.stroke();
      ctx.restore();
    }

    // Text mode active cursor highlight
    const tCur = textCursorRef.current;
    if (
      tool === 'text' &&
      tCur &&
      !playing &&
      inBounds(tCur.col, tCur.row, cols, rows)
    ) {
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

    // Hover cursor indicator
    const hov = hoverCellRef.current;
    if (hov && !playing && inBounds(hov.col, hov.row, cols, rows)) {
      const mirrorPreview =
        (symmetryX || symmetryY) && tool !== 'picker' && tool !== 'text';
      const cursorTargets = mirrorPreview
        ? getSymmetryPoints(hov, cols, rows, symmetryX, symmetryY)
        : [hov];

      ctx.save();
      cursorTargets.forEach((pt, idx) => {
        const x = pt.col * CELL_W;
        const y = pt.row * CELL_H;

        if (
          activeBgColor &&
          (tool === 'brush' ||
            tool === 'boxdraw' ||
            tool === 'line' ||
            tool === 'rect' ||
            tool === 'circle')
        ) {
          ctx.globalAlpha = 0.45;
          ctx.fillStyle = activeBgColor;
          ctx.fillRect(x, y, CELL_W, CELL_H);
          ctx.globalAlpha = 1;
        } else {
          ctx.fillStyle =
            tool === 'eraser'
              ? 'rgba(239, 68, 68, 0.2)'
              : tool === 'boxdraw'
                ? 'rgba(251, 191, 36, 0.2)'
                : tool === 'picker'
                  ? 'rgba(52, 211, 153, 0.2)'
                  : idx === 0
                    ? 'rgba(56, 189, 248, 0.2)'
                    : 'rgba(168, 85, 247, 0.18)';
          ctx.fillRect(x, y, CELL_W, CELL_H);
        }

        ctx.strokeStyle =
          tool === 'eraser'
            ? 'rgba(248, 113, 113, 0.85)'
            : tool === 'boxdraw'
              ? 'rgba(251, 191, 36, 0.9)'
              : tool === 'picker'
                ? 'rgba(52, 211, 153, 0.9)'
                : idx === 0
                  ? 'rgba(56, 189, 248, 0.9)'
                  : 'rgba(192, 132, 252, 0.75)';
        ctx.lineWidth = 1;
        ctx.strokeRect(x + 0.5, y + 0.5, CELL_W - 1, CELL_H - 1);

        if (
          tool === 'brush' ||
          tool === 'line' ||
          tool === 'rect' ||
          tool === 'circle'
        ) {
          ctx.globalAlpha = 0.6;
          ctx.fillStyle = activeColor;
          ctx.fillText(activeChar, x + CELL_W / 2, y + CELL_H / 2 + 0.5);
          ctx.globalAlpha = 1;
        } else if (tool === 'boxdraw') {
          ctx.globalAlpha = 0.7;
          ctx.fillStyle = activeColor;
          ctx.fillText(
            boxStyle === 'double' ? '╬' : '┼',
            x + CELL_W / 2,
            y + CELL_H / 2 + 0.5
          );
          ctx.globalAlpha = 1;
        }
      });
      ctx.restore();
    }

    ctx.restore();
  }, [
    activeBgColor,
    activeChar,
    activeColor,
    boxStyle,
    gridCols,
    gridRows,
    onionColorTint,
    onionSkin,
    playing,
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

  // Animation playback loop (paused with zero CPU while tab is hidden)
  useEffect(() => {
    if (!isActive || !playing || frames.length <= 1) return;
    const intervalMs = Math.max(16, Math.round(1000 / fps));
    const timer = window.setInterval(() => {
      setActiveFrameIdx((prev) => (prev + 1) % framesRef.current.length);
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isActive, playing, fps, frames.length]);

  const getCellFromPointer = (
    e: React.PointerEvent<HTMLCanvasElement>
  ): GridPoint | null => {
    const canvas = canvasRef.current;
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;
    const cols = gridColsRef.current;
    const rows = gridRowsRef.current;
    const normX = (e.clientX - rect.left) / rect.width;
    const normY = (e.clientY - rect.top) / rect.height;
    const col = Math.floor(normX * cols);
    const row = Math.floor(normY * rows);
    if (!inBounds(col, row, cols, rows)) return null;
    return { col, row };
  };

  const pushUndoSnapshot = useCallback((layers: PaintLayer[]) => {
    setUndoStack((prev) => [...prev.slice(-29), cloneLayers(layers)]);
    setRedoStack([]);
  }, []);

  const commitActiveLayerGrid = useCallback((nextGrid: PaintCell[][]) => {
    const targetFrameIdx = activeFrameIdxRef.current;
    const targetLayerId = activeLayerIdRef.current;
    setFrames((prev) =>
      prev.map((frame, fi) =>
        fi === targetFrameIdx
          ? {
              ...frame,
              layers: frame.layers.map((layer) =>
                layer.id === targetLayerId ? { ...layer, grid: nextGrid } : layer
              ),
            }
          : frame
      )
    );
  }, []);

  const commitFrameLayers = useCallback((nextLayers: PaintLayer[]) => {
    const targetFrameIdx = activeFrameIdxRef.current;
    setFrames((prev) =>
      prev.map((frame, fi) =>
        fi === targetFrameIdx ? { ...frame, layers: nextLayers } : frame
      )
    );
  }, []);

  const applyBrushPoint = useCallback(
    (grid: PaintCell[][], col: number, row: number, erase: boolean) => {
      const rows = grid.length;
      const cols = grid[0]?.length ?? 0;
      const value: PaintCell = erase
        ? createEmptyCell()
        : { char: activeChar, color: activeColor, bg: activeBgColor };

      const targets = getSymmetryPoints(
        { col, row },
        cols,
        rows,
        symmetryX,
        symmetryY
      );
      for (const t of targets) {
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
      const targets = getSymmetryPoints(
        { col, row },
        cols,
        rows,
        symmetryX,
        symmetryY
      );
      for (const t of targets) {
        paintSmartBoxCell(
          grid,
          t.col,
          t.row,
          boxStyle,
          activeColor,
          activeBgColor
        );
      }
    },
    [activeBgColor, activeColor, boxStyle, symmetryX, symmetryY]
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (e.button !== 0) return;
    if (playing) setPlaying(false);

    const pt = getCellFromPointer(e);
    if (!pt) return;

    const curFrame = framesRef.current[activeFrameIdxRef.current];
    if (!curFrame) return;

    const cols = gridColsRef.current;
    const rows = gridRowsRef.current;

    // Color/Glyph Picker samples from the composited visible stack
    if (tool === 'picker') {
      const composited = compositeLayersToGrid(
        curFrame.layers,
        soloLayerIdRef.current,
        cols,
        rows
      );
      const picked = composited[pt.row][pt.col];
      if (picked.char && picked.char !== ' ') {
        setActiveChar(picked.char);
        setCustomChar(picked.char);
      }
      if (picked.color) {
        setActiveColor(picked.color);
      }
      setActiveBgColor(picked.bg);
      return;
    }

    // Text tool places cursor for direct keyboard typing
    if (tool === 'text') {
      textLineStartColRef.current = pt.col;
      setTextCursor(pt);
      return;
    }

    const targetLayer = curFrame.layers.find(
      (l) => l.id === activeLayerIdRef.current
    );
    if (!targetLayer) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    pushUndoSnapshot(curFrame.layers);
    const clone = cloneGrid(targetLayer.grid);

    if (tool === 'fill') {
      const replacement: PaintCell = {
        char: activeChar,
        color: activeColor,
        bg: activeBgColor,
      };
      const targets = getSymmetryPoints(pt, cols, rows, symmetryX, symmetryY);
      for (const t of targets) {
        floodFillGrid(clone, t.col, t.row, replacement);
      }
      commitActiveLayerGrid(clone);
      return;
    }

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
    } else if (tool === 'line' || tool === 'rect' || tool === 'circle') {
      previewPointsRef.current = [pt];
      scheduleRender();
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const pt = getCellFromPointer(e);
    const prevHover = hoverCellRef.current;
    if (
      (pt === null && prevHover !== null) ||
      (pt !== null &&
        (prevHover === null ||
          prevHover.col !== pt.col ||
          prevHover.row !== pt.row))
    ) {
      hoverCellRef.current = pt;
      setHoverCell(pt);
    }

    if (!isDrawingRef.current || !pt) {
      scheduleRender();
      return;
    }

    const working = workingGridRef.current;
    if (!working) return;

    if (tool === 'brush' || tool === 'eraser') {
      const from = lastCellRef.current ?? pt;
      const linePts = bresenhamLine(from.col, from.row, pt.col, pt.row);
      for (const lp of linePts) {
        applyBrushPoint(working, lp.col, lp.row, tool === 'eraser');
      }
      lastCellRef.current = pt;
      scheduleRender();
    } else if (tool === 'boxdraw') {
      const from = lastCellRef.current ?? pt;
      const orthoPts = orthogonalPath(from.col, from.row, pt.col, pt.row);
      for (const op of orthoPts) {
        applySmartBoxPoint(working, op.col, op.row);
      }
      lastCellRef.current = pt;
      scheduleRender();
    } else if (tool === 'line' && dragStartRef.current) {
      previewPointsRef.current = bresenhamLine(
        dragStartRef.current.col,
        dragStartRef.current.row,
        pt.col,
        pt.row
      );
      scheduleRender();
    } else if (tool === 'rect' && dragStartRef.current) {
      previewPointsRef.current = rectOutlinePoints(
        dragStartRef.current.col,
        dragStartRef.current.row,
        pt.col,
        pt.row
      );
      scheduleRender();
    } else if (tool === 'circle' && dragStartRef.current) {
      previewPointsRef.current = ellipseOutlinePoints(
        dragStartRef.current.col,
        dragStartRef.current.row,
        pt.col,
        pt.row
      );
      scheduleRender();
    }
  };

  const finishStroke = useCallback(() => {
    if (!isDrawingRef.current) return;
    isDrawingRef.current = false;

    const working = workingGridRef.current;
    const preview = previewPointsRef.current;

    if (working) {
      if (
        (tool === 'line' || tool === 'rect' || tool === 'circle') &&
        preview.length > 0
      ) {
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
  }, [applyBrushPoint, commitActiveLayerGrid, tool]);

  const handlePointerLeave = () => {
    hoverCellRef.current = null;
    setHoverCell(null);
    scheduleRender();
  };

  // Undo & Redo handlers (operate on full layer stack of active frame)
  const handleUndo = useCallback(() => {
    if (undoStack.length === 0) return;
    const prevLayers = undoStack[undoStack.length - 1];
    const currentLayers = framesRef.current[activeFrameIdxRef.current]?.layers;
    if (currentLayers) {
      setRedoStack((r) => [...r.slice(-29), cloneLayers(currentLayers)]);
    }
    setUndoStack((u) => u.slice(0, -1));
    commitFrameLayers(prevLayers);
  }, [commitFrameLayers, undoStack]);

  const handleRedo = useCallback(() => {
    if (redoStack.length === 0) return;
    const nextLayers = redoStack[redoStack.length - 1];
    const currentLayers = framesRef.current[activeFrameIdxRef.current]?.layers;
    if (currentLayers) {
      setUndoStack((u) => [...u.slice(-29), cloneLayers(currentLayers)]);
    }
    setRedoStack((r) => r.slice(0, -1));
    commitFrameLayers(nextLayers);
  }, [commitFrameLayers, redoStack]);

  // Keyboard shortcuts: Undo/Redo, Text Mode typing, and single-key Tool selection
  useEffect(() => {
    if (!isActive) return;

    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement ||
        (e.target instanceof HTMLElement && e.target.isContentEditable)
      ) {
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      const cols = gridColsRef.current;
      const rows = gridRowsRef.current;

      // Direct typing in Text mode
      if (tool === 'text' && textCursorRef.current) {
        const cur = textCursorRef.current;
        if (e.key === 'Escape') {
          e.preventDefault();
          setTextCursor(null);
          return;
        }
        if (e.key === 'ArrowLeft') {
          e.preventDefault();
          setTextCursor({ col: Math.max(0, cur.col - 1), row: cur.row });
          return;
        }
        if (e.key === 'ArrowRight') {
          e.preventDefault();
          setTextCursor({ col: Math.min(cols - 1, cur.col + 1), row: cur.row });
          return;
        }
        if (e.key === 'ArrowUp') {
          e.preventDefault();
          setTextCursor({ col: cur.col, row: Math.max(0, cur.row - 1) });
          return;
        }
        if (e.key === 'ArrowDown') {
          e.preventDefault();
          setTextCursor({ col: cur.col, row: Math.min(rows - 1, cur.row + 1) });
          return;
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          setTextCursor({
            col: Math.min(cols - 1, textLineStartColRef.current),
            row: Math.min(rows - 1, cur.row + 1),
          });
          return;
        }
        if (e.key === 'Backspace') {
          e.preventDefault();
          const curFrame = framesRef.current[activeFrameIdxRef.current];
          const layer = curFrame?.layers.find(
            (l) => l.id === activeLayerIdRef.current
          );
          if (!curFrame || !layer) return;
          const prevCol = Math.max(0, cur.col - 1);
          pushUndoSnapshot(curFrame.layers);
          const nextGrid = cloneGrid(layer.grid);
          if (inBounds(prevCol, cur.row, cols, rows)) {
            nextGrid[cur.row][prevCol] = createEmptyCell();
          }
          commitActiveLayerGrid(nextGrid);
          setTextCursor({ col: prevCol, row: cur.row });
          return;
        }
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          const curFrame = framesRef.current[activeFrameIdxRef.current];
          const layer = curFrame?.layers.find(
            (l) => l.id === activeLayerIdRef.current
          );
          if (!curFrame || !layer) return;
          pushUndoSnapshot(curFrame.layers);
          const nextGrid = cloneGrid(layer.grid);
          if (inBounds(cur.col, cur.row, cols, rows)) {
            nextGrid[cur.row][cur.col] = {
              char: e.key === ' ' ? '' : e.key,
              color: activeColor,
              bg: activeBgColor,
            };
          }
          commitActiveLayerGrid(nextGrid);
          const nextCol = cur.col + 1;
          if (nextCol < cols) {
            setTextCursor({ col: nextCol, row: cur.row });
          } else if (cur.row + 1 < rows) {
            setTextCursor({
              col: Math.min(cols - 1, textLineStartColRef.current),
              row: cur.row + 1,
            });
          }
          return;
        }
      }

      // Tool hotkeys when not typing text
      if (!e.ctrlKey && !e.metaKey && !e.altKey) {
        const key = e.key.toLowerCase();
        if (key === 'b') setTool('brush');
        else if (key === 'x') setTool('boxdraw');
        else if (key === 'l') setTool('line');
        else if (key === 'r') setTool('rect');
        else if (key === 'c') setTool('circle');
        else if (key === 'g') setTool('fill');
        else if (key === 'i') setTool('picker');
        else if (key === 't') setTool('text');
        else if (key === 'e') setTool('eraser');
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isActive,
    activeBgColor,
    activeColor,
    commitActiveLayerGrid,
    handleRedo,
    handleUndo,
    pushUndoSnapshot,
    tool,
  ]);

  // --- Canvas Grid Resize Handler ---
  const handleResizeGrid = (nextCols: number, nextRows: number) => {
    if (nextCols === gridCols && nextRows === gridRows) return;
    setPlaying(false);
    setFrames((prev) =>
      prev.map((frame) => ({
        ...frame,
        layers: frame.layers.map((layer) => ({
          ...layer,
          grid: resizeGrid(layer.grid, nextCols, nextRows),
        })),
      }))
    );
    setGridCols(nextCols);
    setGridRows(nextRows);
    setTextCursor(null);
    setHoverCell(null);
    setUndoStack([]);
    setRedoStack([]);
  };

  // --- Layer Management Handlers ---
  const handleAddLayer = () => {
    const curFrame = frames[activeFrameIdx];
    if (!curFrame) return;
    pushUndoSnapshot(curFrame.layers);
    const newId = makeId('layer');
    const newLayer: PaintLayer = {
      id: newId,
      name: `Livello ${curFrame.layers.length + 1}`,
      visible: true,
      opacity: 1,
      grid: createEmptyGrid(gridCols, gridRows),
    };
    const activeIdx = curFrame.layers.findIndex(
      (l) => l.id === resolvedActiveLayerId
    );
    const insertIdx = activeIdx >= 0 ? activeIdx + 1 : curFrame.layers.length;
    const nextLayers = [
      ...curFrame.layers.slice(0, insertIdx),
      newLayer,
      ...curFrame.layers.slice(insertIdx),
    ];
    commitFrameLayers(nextLayers);
    setActiveLayerId(newId);
    if (effectiveSoloId) setSoloLayerId(null);
  };

  const handleDuplicateLayer = () => {
    const curFrame = frames[activeFrameIdx];
    if (!curFrame || !activeLayer) return;
    pushUndoSnapshot(curFrame.layers);
    const newId = makeId('layer');
    const dupLayer: PaintLayer = {
      id: newId,
      name: `${activeLayer.name} copia`,
      visible: activeLayer.visible,
      opacity: activeLayer.opacity,
      grid: cloneGrid(activeLayer.grid),
    };
    const activeIdx = curFrame.layers.findIndex((l) => l.id === activeLayer.id);
    const insertIdx = activeIdx >= 0 ? activeIdx + 1 : curFrame.layers.length;
    const nextLayers = [
      ...curFrame.layers.slice(0, insertIdx),
      dupLayer,
      ...curFrame.layers.slice(insertIdx),
    ];
    commitFrameLayers(nextLayers);
    setActiveLayerId(newId);
  };

  const handleMergeDownLayer = () => {
    const curFrame = frames[activeFrameIdx];
    if (!curFrame) return;
    const idx = curFrame.layers.findIndex((l) => l.id === resolvedActiveLayerId);
    if (idx <= 0) return;

    const lower = curFrame.layers[idx - 1];
    const upper = curFrame.layers[idx];
    pushUndoSnapshot(curFrame.layers);

    const mergedGrid = resizeGrid(lower.grid, gridCols, gridRows);
    const maxR = Math.min(gridRows, upper.grid.length);
    for (let r = 0; r < maxR; r++) {
      const upperRow = upper.grid[r];
      if (!upperRow) continue;
      const maxC = Math.min(gridCols, upperRow.length);
      for (let c = 0; c < maxC; c++) {
        const cell = upperRow[c];
        if (isCellEmpty(cell)) continue;
        const hasChar = cell.char !== '' && cell.char !== ' ';
        const hasBg = cell.bg !== '';

        if (hasBg) {
          mergedGrid[r][c].bg = cell.bg;
          if (!hasChar) {
            mergedGrid[r][c].char = '';
            mergedGrid[r][c].color = '';
          }
        }
        if (hasChar) {
          mergedGrid[r][c].char = cell.char;
          mergedGrid[r][c].color = cell.color;
        }
      }
    }

    const mergedLayer: PaintLayer = {
      ...lower,
      grid: mergedGrid,
    };

    const nextLayers = [
      ...curFrame.layers.slice(0, idx - 1),
      mergedLayer,
      ...curFrame.layers.slice(idx + 1),
    ];
    commitFrameLayers(nextLayers);
    setActiveLayerId(lower.id);
    if (soloLayerId === upper.id) {
      setSoloLayerId(lower.id);
    }
  };

  const handleDeleteLayer = (layerId: string) => {
    const curFrame = frames[activeFrameIdx];
    if (!curFrame || curFrame.layers.length <= 1) return;
    pushUndoSnapshot(curFrame.layers);
    const idx = curFrame.layers.findIndex((l) => l.id === layerId);
    const nextLayers = curFrame.layers.filter((l) => l.id !== layerId);
    commitFrameLayers(nextLayers);
    if (resolvedActiveLayerId === layerId) {
      const fallback = nextLayers[Math.max(0, idx - 1)] ?? nextLayers[0];
      if (fallback) setActiveLayerId(fallback.id);
    }
    if (soloLayerId === layerId) {
      setSoloLayerId(null);
    }
  };

  const handleMoveLayer = (layerId: string, delta: 1 | -1) => {
    const curFrame = frames[activeFrameIdx];
    if (!curFrame) return;
    const idx = curFrame.layers.findIndex((l) => l.id === layerId);
    const targetIdx = idx + delta;
    if (idx < 0 || targetIdx < 0 || targetIdx >= curFrame.layers.length) return;
    pushUndoSnapshot(curFrame.layers);
    const nextLayers = curFrame.layers.slice();
    const [moved] = nextLayers.splice(idx, 1);
    nextLayers.splice(targetIdx, 0, moved);
    commitFrameLayers(nextLayers);
  };

  const handleToggleLayerVisibility = (layerId: string) => {
    const curFrame = frames[activeFrameIdx];
    if (!curFrame) return;
    const nextLayers = curFrame.layers.map((l) =>
      l.id === layerId ? { ...l, visible: !l.visible } : l
    );
    commitFrameLayers(nextLayers);
  };

  const handleToggleSoloLayer = (layerId: string) => {
    setSoloLayerId((prev) => (prev === layerId ? null : layerId));
  };

  const handleLayerOpacityChange = (layerId: string, opacity: number) => {
    const curFrame = frames[activeFrameIdx];
    if (!curFrame) return;
    const clamped = Math.max(0.1, Math.min(1, opacity));
    const nextLayers = curFrame.layers.map((l) =>
      l.id === layerId ? { ...l, opacity: clamped } : l
    );
    commitFrameLayers(nextLayers);
  };

  const startRenameLayer = (layer: PaintLayer) => {
    setRenamingLayerId(layer.id);
    setRenameDraft(layer.name);
  };

  const commitRenameLayer = () => {
    if (!renamingLayerId) return;
    const trimmed = renameDraft.trim();
    if (trimmed) {
      const curFrame = frames[activeFrameIdx];
      if (curFrame) {
        const nextLayers = curFrame.layers.map((l) =>
          l.id === renamingLayerId ? { ...l, name: trimmed } : l
        );
        commitFrameLayers(nextLayers);
      }
    }
    setRenamingLayerId(null);
  };

  // --- Frame Management Handlers ---
  const selectFrame = (idx: number, preferredLayerId?: string) => {
    setActiveFrameIdx(idx);
    setUndoStack([]);
    setRedoStack([]);
    setSoloLayerId(null);
    setTextCursor(null);
    if (preferredLayerId) {
      setActiveLayerId(preferredLayerId);
    } else {
      const target = framesRef.current[idx];
      if (target && target.layers.length > 0) {
        setActiveLayerId(target.layers[target.layers.length - 1].id);
      }
    }
  };

  const handleAddFrame = () => {
    setPlaying(false);
    const newLayerId = makeId('layer');
    const newFrame: PaintFrame = {
      id: makeId('frame'),
      layers: [
        {
          id: newLayerId,
          name: 'Livello 1',
          visible: true,
          opacity: 1,
          grid: createEmptyGrid(gridCols, gridRows),
        },
      ],
    };
    const insertIdx = activeFrameIdx + 1;
    setFrames((prev) => [
      ...prev.slice(0, insertIdx),
      newFrame,
      ...prev.slice(insertIdx),
    ]);
    selectFrame(insertIdx, newLayerId);
  };

  const handleDuplicateFrame = () => {
    setPlaying(false);
    const current = frames[activeFrameIdx];
    if (!current) return;
    const clonedLayers = current.layers.map((l) => ({
      ...l,
      id: makeId('layer'),
      grid: cloneGrid(l.grid),
    }));
    const activeLayerPos = Math.max(
      0,
      current.layers.findIndex((l) => l.id === resolvedActiveLayerId)
    );
    const dup: PaintFrame = {
      id: makeId('frame'),
      layers: clonedLayers,
    };
    const insertIdx = activeFrameIdx + 1;
    setFrames((prev) => [
      ...prev.slice(0, insertIdx),
      dup,
      ...prev.slice(insertIdx),
    ]);
    selectFrame(insertIdx, clonedLayers[activeLayerPos]?.id ?? clonedLayers[0].id);
  };

  const handleCopyFrame = () => {
    const current = frames[activeFrameIdx];
    if (!current) return;
    setCopiedFrameLayers(cloneLayers(current.layers));
    setFrameCopyFeedback(true);
    window.setTimeout(() => setFrameCopyFeedback(false), 1200);
  };

  const handlePasteFrame = () => {
    if (!copiedFrameLayers || copiedFrameLayers.length === 0) return;
    const current = frames[activeFrameIdx];
    if (!current) return;
    setPlaying(false);
    pushUndoSnapshot(current.layers);
    const pastedLayers: PaintLayer[] = copiedFrameLayers.map((layer) => ({
      ...layer,
      id: makeId('layer'),
      grid: resizeGrid(layer.grid, gridCols, gridRows),
    }));
    setFrames((prev) =>
      prev.map((frame, idx) =>
        idx === activeFrameIdx ? { ...frame, layers: pastedLayers } : frame
      )
    );
    setSoloLayerId(null);
    setTextCursor(null);
    setActiveLayerId(
      pastedLayers[pastedLayers.length - 1]?.id ?? pastedLayers[0].id
    );
    setFramePasteFeedback(true);
    window.setTimeout(() => setFramePasteFeedback(false), 1200);
  };

  const handleClearLayer = () => {
    const current = frames[activeFrameIdx];
    if (!current) return;
    pushUndoSnapshot(current.layers);
    commitActiveLayerGrid(createEmptyGrid(gridCols, gridRows));
  };

  const handleDeleteFrame = () => {
    setPlaying(false);
    if (frames.length <= 1) {
      handleClearLayer();
      return;
    }
    const nextIdx = Math.max(0, activeFrameIdx - 1);
    const remaining = frames.filter((_, i) => i !== activeFrameIdx);
    const targetLayerId =
      remaining[nextIdx]?.layers[remaining[nextIdx].layers.length - 1]?.id;
    setFrames(remaining);
    selectFrame(nextIdx, targetLayerId);
  };

  // --- Exports (single-frame & multi-frame animation) ---
  const buildCompositedPlainText = (): string => {
    const grid = compositeLayersToGrid(
      activeFrame.layers,
      effectiveSoloId,
      gridCols,
      gridRows
    );
    const lines: string[] = [];
    for (let r = 0; r < gridRows; r++) {
      let line = '';
      for (let c = 0; c < gridCols; c++) {
        const ch = grid[r][c].char;
        line += ch && ch !== '' ? ch : ' ';
      }
      lines.push(line);
    }
    return lines.join('\n');
  };

  const handleCopyText = () => {
    const text = buildCompositedPlainText();
    const confirmCopied = () => {
      setCopyFeedback(true);
      window.setTimeout(() => setCopyFeedback(false), 1600);
    };
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(confirmCopied, (err: unknown) => {
        logger.scope('paint').warn('Copying paint text to clipboard failed', err);
        onNotify?.('Copia negli appunti non riuscita: usa "Scarica .txt" in alternativa.');
      });
    } else {
      onNotify?.('Appunti non disponibili in questo browser: usa "Scarica .txt".');
    }
  };

  const handleDownloadTxt = () => {
    triggerDownload(
      buildCompositedPlainText(),
      `glyphart-paint-frame-${activeFrameIdx + 1}.txt`,
      'text/plain;charset=utf-8'
    );
  };

  const handleDownloadAnsi = () => {
    const grid = compositeLayersToGrid(
      activeFrame.layers,
      effectiveSoloId,
      gridCols,
      gridRows
    );
    const ansi = generateAnsi24Bit(grid);
    triggerDownload(ansi, 'glyphart_paint.ans', 'text/plain;charset=utf-8');
    setAnsiFeedback(true);
    window.setTimeout(() => setAnsiFeedback(false), 1600);
  };

  const handleDownloadSvg = () => {
    const grid = compositeLayersToGrid(
      activeFrame.layers,
      effectiveSoloId,
      gridCols,
      gridRows
    );
    const cw = CELL_W;
    const ch = CELL_H;
    const pad = 16;
    const width = gridCols * cw + pad * 2;
    const height = gridRows * ch + pad * 2;

    const bgRects: string[] = [];
    const textEls: string[] = [];
    for (let r = 0; r < gridRows; r++) {
      for (let c = 0; c < gridCols; c++) {
        const cell = grid[r][c];
        if (isCellEmpty(cell)) continue;
        const rx = pad + c * cw;
        const ry = pad + r * ch;
        if (cell.bg) {
          bgRects.push(
            `  <rect x="${rx}" y="${ry}" width="${cw}" height="${ch}" fill="${escapeXml(cell.bg)}" />`
          );
        }
        if (cell.char && cell.char !== ' ') {
          const tx = rx + cw / 2;
          const ty = ry + ch * 0.72;
          textEls.push(
            `  <text x="${tx}" y="${ty}" fill="${escapeXml(cell.color)}">${escapeXml(cell.char)}</text>`
          );
        }
      }
    }

    const svg = [
      `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
      `  <rect width="100%" height="100%" fill="#000000" />`,
      ...bgRects,
      `  <g font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="16" font-weight="700" text-anchor="middle">`,
      ...textEls,
      `  </g>`,
      `</svg>`,
    ].join('\n');

    triggerDownload(
      svg,
      `glyphart-paint-frame-${activeFrameIdx + 1}.svg`,
      'image/svg+xml;charset=utf-8'
    );
  };

  const handleDownloadAnimatedGif = async () => {
    if (gifExporting || frames.length === 0) return;
    setGifExporting(true);
    try {
      // Yield one tick so button feedback updates before encoding
      await new Promise((resolve) => window.setTimeout(resolve, 0));

      const frameW = gridCols * EXPORT_CELL_W;
      const frameH = gridRows * EXPORT_CELL_H;
      const offscreen = document.createElement('canvas');
      offscreen.width = frameW;
      offscreen.height = frameH;
      const ctx = offscreen.getContext('2d', { willReadFrequently: true });
      if (!ctx) return;

      const gif = GIFEncoder();
      const delayMs = Math.round(1000 / fps);

      for (let i = 0; i < frames.length; i++) {
        ctx.fillStyle = '#030407';
        ctx.fillRect(0, 0, frameW, frameH);

        ctx.font =
          '700 16px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        drawLayersToContext(
          ctx,
          frames[i].layers,
          null,
          1,
          gridCols,
          gridRows,
          EXPORT_CELL_W,
          EXPORT_CELL_H,
          0,
          0,
          false
        );

        const { data } = ctx.getImageData(0, 0, frameW, frameH);
        const gifPalette = quantize(data, 256);
        const index = applyPalette(data, gifPalette);

        gif.writeFrame(index, frameW, frameH, {
          palette: gifPalette,
          delay: delayMs,
          repeat: 0,
        });
      }

      gif.finish();
      const bytes = gif.bytes();
      triggerBlobDownload(
        new Blob([bytes], { type: 'image/gif' }),
        'glyphart_paint_anim.gif'
      );

      setGifFeedback(true);
      window.setTimeout(() => setGifFeedback(false), 1800);
    } finally {
      setGifExporting(false);
    }
  };

  const handleDownloadSpritesheetPng = () => {
    if (frames.length === 0) return;

    const frameW = gridCols * EXPORT_CELL_W;
    const frameH = gridRows * EXPORT_CELL_H;
    const totalW = frames.length * frameW;

    const offscreen = document.createElement('canvas');
    offscreen.width = totalW;
    offscreen.height = frameH;
    const ctx = offscreen.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#030407';
    ctx.fillRect(0, 0, totalW, frameH);

    ctx.font =
      '700 16px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    for (let i = 0; i < frames.length; i++) {
      drawLayersToContext(
        ctx,
        frames[i].layers,
        null,
        1,
        gridCols,
        gridRows,
        EXPORT_CELL_W,
        EXPORT_CELL_H,
        i * frameW,
        0,
        false
      );
    }

    offscreen.toBlob((blob) => {
      if (!blob) return;
      triggerBlobDownload(blob, 'glyphart_paint_spritesheet.png');
      setSheetFeedback(true);
      window.setTimeout(() => setSheetFeedback(false), 1800);
    }, 'image/png');
  };

  const handleDownloadTerminalSh = () => {
    if (frames.length === 0) return;

    const gridFrames: AsciiGridFrame[] = frames.map((frame) => {
      const composited = compositeLayersToGrid(
        frame.layers,
        null,
        gridCols,
        gridRows
      );
      const total = gridCols * gridRows;
      const chars: string[] = new Array<string>(total);
      const colors: [number, number, number][] = new Array<
        [number, number, number]
      >(total);
      const bgColors: ([number, number, number] | null)[] = new Array<
        [number, number, number] | null
      >(total);

      for (let r = 0; r < gridRows; r++) {
        for (let c = 0; c < gridCols; c++) {
          const idx = r * gridCols + c;
          const cell = composited[r][c];
          const hasChar = cell.char !== '' && cell.char !== ' ';
          chars[idx] = hasChar ? cell.char : ' ';
          const fgRgb = hasChar && cell.color ? hexToRgb(cell.color) : null;
          colors[idx] = fgRgb ?? [248, 250, 252];
          bgColors[idx] = cell.bg ? hexToRgb(cell.bg) : null;
        }
      }

      return {
        cols: gridCols,
        rows: gridRows,
        chars,
        colors,
        bgColors,
      };
    });

    const script = buildTerminalShellScript(gridFrames, fps, true);
    triggerDownload(
      script,
      'glyphart_paint_anim.sh',
      'text/x-shellscript;charset=utf-8'
    );
    setShFeedback(true);
    window.setTimeout(() => setShFeedback(false), 1800);
  };

  const handleSendToGpu = () => {
    if (!sendToGpuCallback) return;

    // Render high-res offscreen canvas (1440 x 720) with multi-layer compositing + FG & BG colors
    const outW = 1440;
    const outH = 720;
    const offscreen = document.createElement('canvas');
    offscreen.width = outW;
    offscreen.height = outH;
    const ctx = offscreen.getContext('2d');
    if (!ctx) return;

    ctx.fillStyle = '#000000';
    ctx.fillRect(0, 0, outW, outH);

    const padX = 36;
    const padY = 30;
    const cellW = (outW - padX * 2) / gridCols;
    const cellH = (outH - padY * 2) / gridRows;

    ctx.font = `700 ${Math.max(8, Math.round(Math.min(cellH * 0.88, cellW * 1.45)))}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    drawLayersToContext(
      ctx,
      activeFrame.layers,
      effectiveSoloId,
      1,
      gridCols,
      gridRows,
      cellW,
      cellH,
      padX,
      padY,
      true
    );

    sendToGpuCallback(offscreen);
    setGpuFeedback(true);
    window.setTimeout(() => setGpuFeedback(false), 1800);
  };

  const handleCustomCharInput = (value: string) => {
    if (!value) {
      setCustomChar('');
      return;
    }
    const chars = Array.from(value);
    const last = chars[chars.length - 1];
    setCustomChar(last);
    setActiveChar(last);
  };

  const handleSwapFgBg = () => {
    if (!activeBgColor) {
      setActiveBgColor(activeColor);
      return;
    }
    const prevFg = activeColor;
    setActiveColor(activeBgColor);
    setActiveBgColor(prevFg);
  };

  const toolItems: {
    id: PaintTool;
    label: string;
    shortcut: string;
    icon: React.ReactNode;
  }[] = [
    { id: 'brush', label: 'Brush', shortcut: 'B', icon: <Brush className="w-3.5 h-3.5" /> },
    { id: 'boxdraw', label: 'Smart Box', shortcut: 'X', icon: <Frame className="w-3.5 h-3.5" /> },
    { id: 'line', label: 'Line', shortcut: 'L', icon: <Minus className="w-3.5 h-3.5 -rotate-45" /> },
    { id: 'rect', label: 'Rect', shortcut: 'R', icon: <Square className="w-3.5 h-3.5" /> },
    { id: 'circle', label: 'Circle', shortcut: 'C', icon: <Circle className="w-3.5 h-3.5" /> },
    { id: 'fill', label: 'Fill', shortcut: 'G', icon: <PaintBucket className="w-3.5 h-3.5" /> },
    { id: 'picker', label: 'Picker', shortcut: 'I', icon: <Pipette className="w-3.5 h-3.5" /> },
    { id: 'text', label: 'Text', shortcut: 'T', icon: <Type className="w-3.5 h-3.5" /> },
    { id: 'eraser', label: 'Eraser', shortcut: 'E', icon: <Eraser className="w-3.5 h-3.5" /> },
  ];

  // Visual top-to-bottom order for the Layer Manager UI (highest index at top)
  const displayLayers = useMemo(
    () =>
      activeFrame.layers
        .map((layer, index) => ({ layer, index }))
        .reverse(),
    [activeFrame.layers]
  );

  const activeLayerIndex = activeFrame.layers.findIndex(
    (l) => l.id === resolvedActiveLayerId
  );

  const currentPresetValue = `${gridCols}x${gridRows}`;
  const isCustomGridSize = !GRID_PRESETS.some(
    (p) => p.cols === gridCols && p.rows === gridRows
  );

  return (
    <div className="w-full h-full bg-black text-white flex flex-col overflow-hidden select-none">
      {/* Top Studio Header Bar */}
      <div className="shrink-0 px-3 py-2 border-b border-white/10 bg-[#05060a]/95 backdrop-blur-xl flex flex-wrap items-center justify-between gap-2">
        {/* Left: Brand & Tools */}
        <div className="flex items-center gap-2 flex-wrap">
          {onBackToStudio && (
            <button
              type="button"
              onClick={onBackToStudio}
              className="px-2 py-1 rounded-lg bg-white/[0.04] hover:bg-white/10 border border-white/10 font-mono text-[10px] text-white/75 hover:text-white flex items-center gap-1 transition-colors"
              title="Torna allo Studio"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span className="hidden md:inline">Studio</span>
            </button>
          )}

          <div className="flex items-center gap-1.5 pr-2 border-r border-white/10">
            <Sparkles className="w-3.5 h-3.5 text-sky-400" />
            <span className="font-mono text-[11px] font-semibold uppercase tracking-widest text-white">
              ASCII Paint Pro
            </span>
            <span className="font-mono text-[9px] px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-400/35">
              v6.0
            </span>

            {/* Resizable Canvas Grid Size Preset Dropdown */}
            <select
              aria-label="Dimensione griglia canvas"
              value={currentPresetValue}
              onChange={(e) => {
                const [cStr, rStr] = e.target.value.split('x');
                const nextCols = Number(cStr);
                const nextRows = Number(rStr);
                if (
                  Number.isFinite(nextCols) &&
                  Number.isFinite(nextRows) &&
                  nextCols > 0 &&
                  nextRows > 0
                ) {
                  handleResizeGrid(nextCols, nextRows);
                }
              }}
              className="px-1.5 py-0.5 rounded bg-sky-500/15 hover:bg-sky-500/25 text-sky-200 border border-sky-400/35 font-mono text-[9.5px] focus:outline-none focus:border-sky-300 cursor-pointer transition-colors"
              title="Ridimensiona griglia canvas su tutti i frame e livelli"
            >
              {isCustomGridSize && (
                <option value={currentPresetValue} className="bg-[#090d16] text-white">
                  {gridCols}×{gridRows}
                </option>
              )}
              {GRID_PRESETS.map((preset) => (
                <option
                  key={preset.label}
                  value={`${preset.cols}x${preset.rows}`}
                  className="bg-[#090d16] text-white"
                >
                  {preset.label}
                </option>
              ))}
            </select>
          </div>

          {/* Drawing Tools */}
          <div className="flex items-center gap-0.5 bg-white/[0.03] p-0.5 rounded-lg border border-white/10">
            {toolItems.map((t) => {
              const active = tool === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTool(t.id);
                    if (t.id !== 'text') setTextCursor(null);
                  }}
                  className={`px-2 py-1 rounded-md font-mono text-[10px] flex items-center gap-1 transition-all ${
                    active
                      ? t.id === 'boxdraw'
                        ? 'bg-gradient-to-r from-amber-500/30 to-orange-500/30 text-amber-100 border border-amber-400/60 shadow-[0_0_12px_rgba(251,191,36,0.25)]'
                        : 'bg-gradient-to-r from-sky-500/30 to-blue-500/30 text-white border border-sky-400/50 shadow-[0_0_12px_rgba(56,189,248,0.25)]'
                      : 'text-white/55 hover:text-white hover:bg-white/5 border border-transparent'
                  }`}
                  title={`${t.label} (${t.shortcut})`}
                >
                  {t.icon}
                  <span className="hidden xl:inline">{t.label}</span>
                </button>
              );
            })}
          </div>

          {/* Smart Box Style Selector (Single / Double) */}
          {tool === 'boxdraw' && (
            <div className="flex items-center gap-0.5 bg-amber-500/10 p-0.5 rounded-lg border border-amber-400/35">
              <button
                type="button"
                onClick={() => setBoxStyle('single')}
                className={`px-2 py-0.5 rounded font-mono text-[10px] transition-colors ${
                  boxStyle === 'single'
                    ? 'bg-amber-500/30 text-amber-100 border border-amber-300/60'
                    : 'text-amber-200/60 hover:text-amber-100 border border-transparent'
                }`}
                title="Cornice Singola (┌ ─ ┐ │ └ ┘ ┼)"
              >
                ┌─┐ Singola
              </button>
              <button
                type="button"
                onClick={() => setBoxStyle('double')}
                className={`px-2 py-0.5 rounded font-mono text-[10px] transition-colors ${
                  boxStyle === 'double'
                    ? 'bg-amber-500/30 text-amber-100 border border-amber-300/60'
                    : 'text-amber-200/60 hover:text-amber-100 border border-transparent'
                }`}
                title="Cornice Doppia (╔ ═ ╗ ║ ╚ ╝ ╬)"
              >
                ╔═╗ Doppia
              </button>
            </div>
          )}

          {/* Symmetry X + Symmetry Y + Grid Toggles */}
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setSymmetryX((s) => !s)}
              className={`px-2 py-1 rounded-lg border font-mono text-[10px] flex items-center gap-1 transition-all ${
                symmetryX
                  ? 'bg-purple-500/25 border-purple-400/60 text-purple-200 shadow-[0_0_14px_rgba(168,85,247,0.28)]'
                  : 'bg-white/[0.03] border-white/10 text-white/55 hover:text-white'
              }`}
              title="Specchia disegno lungo l'asse X centrale (Symmetry X)"
            >
              <FlipHorizontal2 className="w-3.5 h-3.5" />
              <span className="hidden 2xl:inline">Sym X</span>
            </button>

            <button
              type="button"
              onClick={() => setSymmetryY((s) => !s)}
              className={`px-2 py-1 rounded-lg border font-mono text-[10px] flex items-center gap-1 transition-all ${
                symmetryY
                  ? 'bg-pink-500/25 border-pink-400/60 text-pink-200 shadow-[0_0_14px_rgba(236,72,153,0.28)]'
                  : 'bg-white/[0.03] border-white/10 text-white/55 hover:text-white'
              }`}
              title="Specchia disegno lungo l'asse Y centrale (Symmetry Y)"
            >
              <FlipVertical2 className="w-3.5 h-3.5" />
              <span className="hidden 2xl:inline">Sym Y</span>
            </button>

            <button
              type="button"
              onClick={() => setShowGrid((g) => !g)}
              className={`p-1.5 rounded-lg border transition-colors ${
                showGrid
                  ? 'bg-white/10 border-white/25 text-sky-300'
                  : 'bg-white/[0.03] border-white/10 text-glyph-muted hover:text-white'
              }`}
              title="Mostra/Nascondi griglia"
              aria-label="Mostra/Nascondi griglia"
            >
              <Grid3X3 className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Viewport Zoom Controls (75%, 100%, 125%, 150%) */}
          <div
            className="flex items-center gap-0.5 bg-white/[0.03] p-0.5 rounded-lg border border-white/10"
            title="Zoom viewport canvas"
          >
            <ZoomIn className="w-3 h-3 text-glyph-muted ml-1 mr-0.5 hidden sm:block" />
            {ZOOM_OPTIONS.map((zOpt) => (
              <button
                key={zOpt}
                type="button"
                onClick={() => setZoom(zOpt)}
                className={`px-1.5 py-0.5 rounded font-mono text-[9.5px] transition-colors ${
                  zoom === zOpt
                    ? 'bg-sky-500/25 text-sky-200 border border-sky-400/45'
                    : 'text-glyph-muted hover:text-white border border-transparent'
                }`}
                title={`Zoom ${zOpt}%`}
              >
                {zOpt}%
              </button>
            ))}
          </div>

          {/* Undo / Redo */}
          <div className="flex items-center gap-1 pl-1 border-l border-white/10">
            <button
              type="button"
              disabled={undoStack.length === 0}
              onClick={handleUndo}
              className="p-1.5 rounded-lg bg-white/[0.03] border border-white/10 text-white/65 hover:text-white disabled:opacity-25 transition-colors"
              title="Annulla (Ctrl+Z)"
              aria-label="Annulla (Ctrl+Z)"
            >
              <Undo2 className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              disabled={redoStack.length === 0}
              onClick={handleRedo}
              className="p-1.5 rounded-lg bg-white/[0.03] border border-white/10 text-white/65 hover:text-white disabled:opacity-25 transition-colors"
              title="Ripeti (Ctrl+Shift+Z)"
              aria-label="Ripeti (Ctrl+Shift+Z)"
            >
              <Redo2 className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Right: Single-Frame + Multi-Frame Animation Exports & Send to GPU */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={handleCopyText}
            className={`px-2 py-1.5 rounded-lg border font-mono text-[10px] flex items-center gap-1 transition-colors ${
              copyFeedback
                ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
                : 'bg-white/[0.04] hover:bg-white/10 border-white/10 text-white/80 hover:text-white'
            }`}
            title="Copia frame composito come testo negli appunti"
          >
            {copyFeedback ? (
              <Check className="w-3 h-3 text-emerald-300" />
            ) : (
              <Copy className="w-3 h-3 text-white/70" />
            )}
            <span className="hidden sm:inline">{copyFeedback ? 'Copiato' : 'Copia'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadTxt}
            className="px-2 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/10 border border-white/10 font-mono text-[10px] text-white/80 hover:text-white flex items-center gap-1 transition-colors"
            title="Scarica frame composito come testo .txt"
          >
            <Download className="w-3 h-3 text-sky-300" />
            <span>.TXT</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadSvg}
            className="px-2 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/10 border border-white/10 font-mono text-[10px] text-white/80 hover:text-white flex items-center gap-1 transition-colors"
            title="Scarica frame composito come vettoriale .svg con FG+BG"
          >
            <FileCode2 className="w-3 h-3 text-purple-300" />
            <span>.SVG</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadAnsi}
            className={`px-2 py-1.5 rounded-lg border font-mono text-[10px] font-medium flex items-center gap-1 transition-all ${
              ansiFeedback
                ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200'
                : 'bg-emerald-500/12 hover:bg-emerald-500/22 border-emerald-400/35 text-emerald-200'
            }`}
            title="Esporta frame composito in formato 24-bit TrueColor ANSI (glyphart_paint.ans)"
          >
            <Terminal className="w-3 h-3 text-emerald-300" />
            <span>{ansiFeedback ? 'Scaricato!' : '.ANS'}</span>
          </button>

          <div className="h-4 w-px bg-white/10 hidden sm:block" />

          {/* Multi-Frame Animation Exports */}
          <button
            type="button"
            disabled={gifExporting}
            onClick={() => {
              void handleDownloadAnimatedGif();
            }}
            className={`px-2 py-1.5 rounded-lg border font-mono text-[10px] font-medium flex items-center gap-1 transition-all disabled:opacity-50 ${
              gifFeedback
                ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200'
                : 'bg-fuchsia-500/15 hover:bg-fuchsia-500/25 border-fuchsia-400/40 text-fuchsia-200'
            }`}
            title={`Esporta GIF Animata (${frames.length} frame @ ${fps} FPS — glyphart_paint_anim.gif)`}
          >
            <Film className="w-3 h-3 text-fuchsia-300" />
            <span>
              {gifExporting
                ? 'Encoding...'
                : gifFeedback
                  ? 'GIF Salvata!'
                  : 'GIF Animata'}
            </span>
          </button>

          <button
            type="button"
            onClick={handleDownloadSpritesheetPng}
            className={`px-2 py-1.5 rounded-lg border font-mono text-[10px] font-medium flex items-center gap-1 transition-all ${
              sheetFeedback
                ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200'
                : 'bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-400/40 text-cyan-200'
            }`}
            title={`Esporta Spritesheet PNG orizzontale (${frames.length} frame — glyphart_paint_spritesheet.png)`}
          >
            <Image className="w-3 h-3 text-cyan-300" />
            <span>{sheetFeedback ? 'PNG Salvato!' : 'Spritesheet'}</span>
          </button>

          <button
            type="button"
            onClick={handleDownloadTerminalSh}
            className={`px-2 py-1.5 rounded-lg border font-mono text-[10px] font-medium flex items-center gap-1 transition-all ${
              shFeedback
                ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200'
                : 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/40 text-amber-200'
            }`}
            title={`Esporta Terminale Animato Bash TrueColor (${frames.length} frame @ ${fps} FPS — glyphart_paint_anim.sh)`}
          >
            <FileTerminal className="w-3 h-3 text-amber-300" />
            <span>{shFeedback ? '.SH Salvato!' : 'Anim .SH'}</span>
          </button>

          <button
            type="button"
            onClick={handleSendToGpu}
            disabled={!sendToGpuCallback}
            className={`px-3 py-1.5 rounded-lg border font-mono text-[10px] font-semibold flex items-center gap-1.5 transition-all disabled:opacity-40 ${
              gpuFeedback
                ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200 shadow-[0_0_18px_rgba(16,185,129,0.3)]'
                : 'bg-gradient-to-r from-blue-600/80 via-sky-500/80 to-purple-600/80 hover:from-blue-500 hover:via-sky-400 hover:to-purple-500 border-sky-300/50 text-white shadow-[0_0_20px_rgba(56,189,248,0.28)]'
            }`}
            title="Invia composizione multi-livello (FG + BG) al Motore GPU per Bloom, Trails, Glitch e Onde 3D"
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span>{gpuFeedback ? 'Inviato al GPU!' : 'Invia al Motore GPU'}</span>
          </button>
        </div>
      </div>

      {/* Character Picker + Dual FG/BG Color Swatches Bar */}
      <div className="shrink-0 px-3 py-1.5 border-b border-white/10 bg-[#070910] flex flex-wrap items-center justify-between gap-2">
        {/* Character Picker */}
        <div className="flex items-center gap-2 min-w-0 flex-1 overflow-x-auto studio-scroll">
          <div className="flex items-center gap-1 shrink-0">
            {(Object.keys(CHAR_CATEGORIES) as CharCategory[]).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCharCategory(cat)}
                className={`px-2 py-0.5 rounded font-mono text-[9.5px] uppercase tracking-wider transition-colors ${
                  charCategory === cat
                    ? 'bg-sky-500/20 text-sky-200 border border-sky-400/40'
                    : 'text-glyph-muted hover:text-white/80 border border-transparent'
                }`}
              >
                {CHAR_CATEGORIES[cat].label}
              </button>
            ))}
          </div>

          <div className="h-4 w-px bg-white/10 shrink-0" />

          <div className="flex items-center gap-0.5 shrink-0">
            {CHAR_CATEGORIES[charCategory].chars.map((ch, i) => {
              const selected = activeChar === ch;
              return (
                <button
                  key={`${charCategory}-${i}-${ch}`}
                  type="button"
                  onClick={() => {
                    setActiveChar(ch);
                    setCustomChar(ch);
                    if (tool === 'eraser' || tool === 'picker') setTool('brush');
                  }}
                  className={`w-6 h-6 rounded font-mono text-xs font-bold flex items-center justify-center transition-all ${
                    selected
                      ? 'bg-sky-500/30 text-white border border-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.4)] scale-105'
                      : 'bg-white/[0.03] text-white/70 hover:text-white hover:bg-white/10 border border-white/[0.06]'
                  }`}
                  style={
                    selected
                      ? {
                          color: activeColor,
                          backgroundColor: activeBgColor || undefined,
                        }
                      : undefined
                  }
                  title={`Carattere "${ch}"`}
                >
                  {ch}
                </button>
              );
            })}
          </div>

          {/* Custom Single-Char Input + Live Cell Preview */}
          <div className="flex items-center gap-1.5 pl-2 border-l border-white/10 shrink-0">
            <span className="font-mono text-[9.5px] uppercase text-glyph-muted">
              Char
            </span>
            <input
              type="text"
              value={customChar}
              onChange={(e) => handleCustomCharInput(e.target.value)}
              aria-label="Carattere personalizzato"
              placeholder="@"
              className="w-7 h-6 text-center rounded border border-white/20 focus:border-sky-400 font-mono text-xs font-bold focus:outline-none"
              style={{
                color: activeColor,
                backgroundColor: activeBgColor || '#000000',
              }}
              title="Digita qualsiasi singolo carattere"
            />
          </div>
        </div>

        {/* Dual FG + BG Color Controls (REXPaint style) */}
        <div className="flex items-center gap-2 shrink-0 pl-2 border-l border-white/10 flex-wrap">
          {/* FG Swatches */}
          <div className="flex items-center gap-1">
            <span className="font-mono text-[9px] font-semibold uppercase text-sky-300/90 mr-0.5">
              FG
            </span>
            {resolvedPalette.map((hex, idx) => {
              const selected = activeColor.toLowerCase() === hex.toLowerCase();
              return (
                <button
                  key={`fg-swatch-${idx}-${hex}`}
                  type="button"
                  onClick={() => {
                    setActiveColor(hex);
                    if (tool === 'eraser' || tool === 'picker') setTool('brush');
                  }}
                  className={`w-4 h-4 rounded-full transition-transform ${
                    selected
                      ? 'ring-2 ring-white ring-offset-1 ring-offset-black scale-110'
                      : 'ring-1 ring-white/25 hover:scale-110'
                  }`}
                  style={{ backgroundColor: hex }}
                  title={`FG Palette ${idx + 1}: ${hex}`}
                  aria-label={`Colore testo palette ${idx + 1}: ${hex}`}
                />
              );
            })}
            <label
              className="relative flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/[0.04] border border-white/15 hover:border-sky-400/50 cursor-pointer transition-colors"
              title="Colore testo (FG) personalizzato"
            >
              <span
                className="w-3 h-3 rounded-sm border border-white/30"
                style={{ backgroundColor: activeColor }}
              />
              <span className="font-mono text-[9px] text-white/75 uppercase hidden 2xl:inline">
                {activeColor}
              </span>
              <input
                type="color"
                value={activeColor}
                onChange={(e) => {
                  setActiveColor(e.target.value);
                  if (tool === 'eraser' || tool === 'picker') setTool('brush');
                }}
                className="sr-only"
              />
            </label>
          </div>

          {/* Swap FG/BG */}
          <button
            type="button"
            onClick={handleSwapFgBg}
            className="p-1 rounded bg-white/[0.04] hover:bg-white/10 border border-white/10 text-white/60 hover:text-white transition-colors"
            title="Scambia colori FG e BG"
          >
            <ArrowLeftRight className="w-3 h-3" />
          </button>

          {/* BG Swatches + Transparent */}
          <div className="flex items-center gap-1">
            <span className="font-mono text-[9px] font-semibold uppercase text-purple-300/90 mr-0.5">
              BG
            </span>

            {/* Transparent / None BG Swatch */}
            <button
              type="button"
              onClick={() => setActiveBgColor('')}
              className={`relative w-5 h-5 rounded-sm overflow-hidden transition-transform flex items-center justify-center ${
                activeBgColor === ''
                  ? 'ring-2 ring-white ring-offset-1 ring-offset-black scale-110'
                  : 'ring-1 ring-white/25 hover:scale-110'
              }`}
              style={{
                backgroundImage:
                  'linear-gradient(45deg, #27272a 25%, #09090b 25%, #09090b 50%, #27272a 50%, #27272a 75%, #09090b 75%, #09090b 100%)',
                backgroundSize: '8px 8px',
              }}
              title="BG Trasparente / Nessuno"
              aria-label="BG Trasparente / Nessuno"
            >
              <span className="block w-6 h-[1.5px] bg-red-400 -rotate-45" />
            </button>

            {resolvedPalette.map((hex, idx) => {
              const selected =
                activeBgColor !== '' &&
                activeBgColor.toLowerCase() === hex.toLowerCase();
              return (
                <button
                  key={`bg-swatch-${idx}-${hex}`}
                  type="button"
                  onClick={() => {
                    setActiveBgColor(hex);
                    if (tool === 'eraser' || tool === 'picker') setTool('brush');
                  }}
                  className={`w-4 h-4 rounded-sm transition-transform ${
                    selected
                      ? 'ring-2 ring-white ring-offset-1 ring-offset-black scale-110'
                      : 'ring-1 ring-white/25 hover:scale-110'
                  }`}
                  style={{ backgroundColor: hex }}
                  title={`BG Palette ${idx + 1}: ${hex}`}
                  aria-label={`Colore sfondo palette ${idx + 1}: ${hex}`}
                />
              );
            })}

            <label
              className="relative flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/[0.04] border border-white/15 hover:border-purple-400/50 cursor-pointer transition-colors"
              title="Colore sfondo cella (BG) personalizzato"
            >
              <span
                className="w-3 h-3 rounded-sm border border-white/30"
                style={
                  activeBgColor
                    ? { backgroundColor: activeBgColor }
                    : {
                        backgroundImage:
                          'linear-gradient(45deg, #27272a 25%, #09090b 25%, #09090b 50%, #27272a 50%, #27272a 75%, #09090b 75%, #09090b 100%)',
                        backgroundSize: '6px 6px',
                      }
                }
              />
              <span className="font-mono text-[9px] text-white/75 uppercase hidden 2xl:inline">
                {activeBgColor || 'TRANSP'}
              </span>
              <input aria-label="Colore sfondo cella (BG)"
                type="color"
                value={activeBgColor || '#091124'}
                onChange={(e) => {
                  setActiveBgColor(e.target.value);
                  if (tool === 'eraser' || tool === 'picker') setTool('brush');
                }}
                className="sr-only"
              />
            </label>
          </div>
        </div>
      </div>

      {/* Main Studio Body: Canvas Viewport + Layer Manager Panel */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        {/* Interactive HTML5 Canvas Viewport */}
        <div className="flex-1 min-w-0 min-h-0 relative bg-[radial-gradient(circle_at_50%_40%,rgba(56,189,248,0.08),rgba(0,0,0,1)_70%)] overflow-hidden">
          {/* Floating HUD Status Chip (pinned top-left so it stays visible while zoomed/scrolled) */}
          <div className="pointer-events-none absolute top-2.5 left-3 z-10 flex flex-wrap items-center gap-2 px-2 py-1 rounded-md bg-black/80 border border-white/10 backdrop-blur-md font-mono text-[9.5px] text-white/70">
            <span>
              F{activeFrameIdx + 1}/{frames.length}
            </span>
            <span className="text-glyph-muted">•</span>
            <span className="text-white/90 truncate max-w-[110px]">
              {activeLayer?.name}
            </span>
            {effectiveSoloId && (
              <span className="px-1 rounded bg-amber-500/25 text-amber-300 border border-amber-400/50 text-[8.5px] font-bold">
                SOLO
              </span>
            )}
            <span className="text-glyph-muted">•</span>
            <span>
              {gridCols}×{gridRows}
            </span>
            <span className="text-glyph-muted">•</span>
            <span className="text-sky-200/90">{zoom}%</span>
            <span className="text-glyph-muted">•</span>
            <span>{filledCount} celle</span>
            {hoverCell && (
              <>
                <span className="text-glyph-muted">•</span>
                <span className="text-sky-300">
                  X:{hoverCell.col + 1} Y:{hoverCell.row + 1}
                </span>
              </>
            )}
            {tool === 'boxdraw' && (
              <>
                <span className="text-glyph-muted">•</span>
                <span className="text-amber-300">
                  BOX:{boxStyle === 'double' ? 'DOPPIA' : 'SINGOLA'}
                </span>
              </>
            )}
            {tool === 'text' && (
              <>
                <span className="text-glyph-muted">•</span>
                <span className="text-sky-300">
                  {textCursor ? 'DIGITA TESTO (ESC ESCE)' : 'CLICCA PER SCRIVERE'}
                </span>
              </>
            )}
            {symmetryX && (
              <>
                <span className="text-glyph-muted">•</span>
                <span className="text-purple-300">SYM-X</span>
              </>
            )}
            {symmetryY && (
              <>
                <span className="text-glyph-muted">•</span>
                <span className="text-pink-300">SYM-Y</span>
              </>
            )}
            {onionSkin && (prevFrame || (onionColorTint && nextFrame)) && !playing && (
              <>
                <span className="text-glyph-muted">•</span>
                {onionColorTint ? (
                  <span className="inline-flex items-center gap-1">
                    <span className="text-white/55">ONION</span>
                    {prevFrame && <span className="text-sky-400">PREV</span>}
                    {prevFrame && nextFrame && (
                      <span className="text-glyph-muted">/</span>
                    )}
                    {nextFrame && <span className="text-purple-400">NEXT</span>}
                  </span>
                ) : (
                  <span className="text-sky-300/80">ONION 28%</span>
                )}
              </>
            )}
          </div>

          <div className="w-full h-full overflow-auto studio-scroll" tabIndex={0} role="region" aria-label="Area di disegno Paint (scorrevole)">
            <div className="min-w-full min-h-full flex items-center justify-center p-4 pt-10">
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={finishStroke}
                onPointerCancel={finishStroke}
                onPointerLeave={handlePointerLeave}
                className="shrink-0 rounded-xl border border-white/15 shadow-[0_0_50px_rgba(37,99,235,0.16)] cursor-crosshair touch-none"
                style={{
                  width: `${displayW}px`,
                  height: `${displayH}px`,
                  imageRendering: 'crisp-edges',
                }}
              />
            </div>
          </div>
        </div>

        {/* Multi-Layer Stack Manager Panel (ASCII Motion / Photoshop style) */}
        <aside aria-label="Pannello livelli e frame" className="w-56 lg:w-60 shrink-0 border-l border-white/10 bg-[#05060a]/95 backdrop-blur-xl flex flex-col overflow-hidden">
          <div className="shrink-0 px-2.5 py-2 border-b border-white/10 flex items-center justify-between">
            <div className="flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-sky-400" />
              <span className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-white">
                Livelli
              </span>
              <span className="font-mono text-[9px] px-1.5 py-0.2 rounded bg-white/10 text-white/70">
                {activeFrame.layers.length}
              </span>
            </div>

            <button
              type="button"
              onClick={handleAddLayer}
              className="px-1.5 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/40 font-mono text-[9.5px] text-sky-100 flex items-center gap-1 transition-colors"
              title="Aggiungi nuovo livello"
            >
              <Plus className="w-3 h-3" />
              <span>Nuovo</span>
            </button>
          </div>

          {/* Layer Stack List (Topmost rendered first) */}
          <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-2 flex flex-col gap-1.5">
            {displayLayers.map(({ layer, index }) => {
              const isSelected = layer.id === resolvedActiveLayerId;
              const isSoloed = effectiveSoloId === layer.id;
              const isDimmedBySolo =
                effectiveSoloId !== null && effectiveSoloId !== layer.id;
              const isRenaming = renamingLayerId === layer.id;
              const cellCount = countNonEmptyInGrid(layer.grid);

              return (
                <div
                  key={layer.id}
                  onClick={() => setActiveLayerId(layer.id)}
                  className={`group rounded-lg border px-2 py-1.5 cursor-pointer transition-all ${
                    isSelected
                      ? 'bg-gradient-to-r from-sky-500/20 to-purple-500/15 border-sky-400/65 shadow-[0_0_12px_rgba(56,189,248,0.18)]'
                      : 'bg-white/[0.03] border-white/10 hover:border-white/25'
                  } ${isDimmedBySolo ? 'opacity-45' : ''}`}
                >
                  <div className="flex items-center gap-1.5">
                    {/* Visibility Eye Toggle */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleLayerVisibility(layer.id);
                      }}
                      aria-label={layer.visible ? `Nascondi ${layer.name}` : `Mostra ${layer.name}`}
                      aria-pressed={layer.visible}
                      className={`p-0.5 rounded transition-colors ${
                        layer.visible
                          ? 'text-sky-300 hover:bg-white/10'
                          : 'text-glyph-muted hover:text-white/60'
                      }`}
                      title={
                        layer.visible
                          ? 'Nascondi livello'
                          : 'Mostra livello'
                      }
                    >
                      {layer.visible ? (
                        <Eye className="w-3.5 h-3.5" />
                      ) : (
                        <EyeOff className="w-3.5 h-3.5" />
                      )}
                    </button>

                    {/* Solo (S) Toggle */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleToggleSoloLayer(layer.id);
                      }}
                      className={`w-4 h-4 rounded font-mono text-[9px] font-bold flex items-center justify-center border transition-all ${
                        isSoloed
                          ? 'bg-amber-500/35 border-amber-300 text-amber-100 shadow-[0_0_8px_rgba(251,191,36,0.45)]'
                          : 'bg-white/[0.04] border-white/15 text-glyph-muted hover:text-amber-200 hover:border-amber-400/50'
                      }`}
                      title={
                        isSoloed
                          ? 'Disattiva Solo (mostra tutti i livelli visibili)'
                          : 'Solo (S): mostra solo questo livello'
                      }
                    >
                      S
                    </button>

                    {/* Layer Name (Double-Click to Rename) */}
                    <div
                      className="flex-1 min-w-0"
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        startRenameLayer(layer);
                      }}
                    >
                      {isRenaming ? (
                        <input aria-label="Nuovo nome del livello"
                          type="text"
                          value={renameDraft}
                          autoFocus
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => setRenameDraft(e.target.value)}
                          onBlur={commitRenameLayer}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRenameLayer();
                            if (e.key === 'Escape') setRenamingLayerId(null);
                          }}
                          className="w-full px-1 py-0.5 rounded bg-black border border-sky-400 font-mono text-[10px] text-white focus:outline-none"
                        />
                      ) : (
                        <div
                          className={`font-mono text-[10.5px] truncate ${
                            isSelected ? 'text-white font-semibold' : 'text-white/75'
                          }`}
                          title="Doppio clic per rinominare"
                        >
                          {layer.name}
                        </div>
                      )}
                    </div>

                    {/* Layer Z-order badge */}
                    <span className="font-mono text-[8.5px] text-glyph-muted">
                      L{index + 1}
                    </span>
                  </div>

                  {/* Subtle layer meta row */}
                  <div className="mt-1 flex items-center justify-between font-mono text-[8.5px] text-glyph-muted pl-1">
                    <span>{cellCount} celle</span>
                    <span>{Math.round(layer.opacity * 100)}%</span>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Active Layer Opacity & Actions Footer */}
          {activeLayer && (
            <div className="shrink-0 p-2.5 border-t border-white/10 bg-black/40 flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono text-[9px] uppercase text-glyph-muted">
                  Opacità
                </span>
                <input
                  type="range"
                  aria-label="Opacità livello attivo"
                  min={10}
                  max={100}
                  step={5}
                  value={Math.round(activeLayer.opacity * 100)}
                  onChange={(e) =>
                    handleLayerOpacityChange(
                      activeLayer.id,
                      Number(e.target.value) / 100
                    )
                  }
                  className="flex-1 accent-sky-400 h-1 cursor-pointer"
                />
                <span className="font-mono text-[9.5px] text-sky-300 w-7 text-right">
                  {Math.round(activeLayer.opacity * 100)}%
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1">
                <button
                  type="button"
                  disabled={activeLayerIndex >= activeFrame.layers.length - 1}
                  onClick={() => handleMoveLayer(activeLayer.id, 1)}
                  className="py-1 rounded bg-white/[0.04] hover:bg-white/10 border border-white/10 text-white/75 hover:text-white disabled:opacity-25 flex items-center justify-center transition-colors"
                  title="Sposta livello su (più in primo piano)"
                  aria-label="Sposta livello su (più in primo piano)"
                >
                  <ArrowUp className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={activeLayerIndex <= 0}
                  onClick={() => handleMoveLayer(activeLayer.id, -1)}
                  className="py-1 rounded bg-white/[0.04] hover:bg-white/10 border border-white/10 text-white/75 hover:text-white disabled:opacity-25 flex items-center justify-center transition-colors"
                  title="Sposta livello giù (più sullo sfondo)"
                  aria-label="Sposta livello giù (più sullo sfondo)"
                >
                  <ArrowDown className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={handleDuplicateLayer}
                  className="py-1 rounded bg-white/[0.04] hover:bg-white/10 border border-white/10 text-purple-300 hover:text-purple-200 flex items-center justify-center transition-colors"
                  title="Duplica livello attivo"
                  aria-label="Duplica livello attivo"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={activeFrame.layers.length <= 1}
                  onClick={() => handleDeleteLayer(activeLayer.id)}
                  className="py-1 rounded bg-red-500/10 hover:bg-red-500/25 border border-red-400/25 text-red-300 disabled:opacity-25 flex items-center justify-center transition-colors"
                  title="Elimina livello attivo (almeno 1 richiesto)"
                  aria-label="Elimina livello attivo (almeno 1 richiesto)"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                disabled={activeLayerIndex <= 0}
                onClick={handleMergeDownLayer}
                className="w-full py-1 px-2 rounded bg-amber-500/10 hover:bg-amber-500/20 border border-amber-400/30 font-mono text-[9.5px] text-amber-200 disabled:opacity-30 flex items-center justify-center gap-1.5 transition-colors"
                title="Unisci Sotto: appiattisci il livello attivo su quello sottostante"
              >
                <ArrowDownToLine className="w-3 h-3" />
                <span>Unisci Sotto</span>
              </button>
            </div>
          )}
        </aside>
      </div>

      {/* Bottom Multi-Frame Animation Timeline Dock */}
      <div className="shrink-0 border-t border-white/10 bg-[#05060a]/95 backdrop-blur-xl px-3 py-2 flex flex-col gap-2">
        {/* Controls Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          {/* Playback + FPS + Onion Skin */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setPlaying((p) => !p)}
              disabled={frames.length <= 1}
              className={`px-2.5 py-1 rounded-lg border font-mono text-[10px] flex items-center gap-1.5 transition-all disabled:opacity-35 ${
                playing
                  ? 'bg-sky-500/25 border-sky-400/60 text-white shadow-[0_0_12px_rgba(56,189,248,0.3)]'
                  : 'bg-white/[0.05] border-white/15 text-white/80 hover:text-white'
              }`}
              title={
                frames.length <= 1
                  ? 'Aggiungi almeno 2 frame per riprodurre'
                  : 'Riproduci animazione'
              }
            >
              {playing ? (
                <Pause className="w-3 h-3 fill-current" />
              ) : (
                <Play className="w-3 h-3 fill-current" />
              )}
              <span>{playing ? 'Pausa' : 'Play'}</span>
            </button>

            <div className="flex items-center gap-0.5 bg-white/[0.03] p-0.5 rounded-lg border border-white/10">
              {FPS_OPTIONS.map((opt) => (
                <button
                  key={opt}
                  type="button"
                  onClick={() => setFps(opt)}
                  className={`px-1.5 py-0.5 rounded font-mono text-[9.5px] transition-colors ${
                    fps === opt
                      ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40'
                      : 'text-glyph-muted hover:text-white border border-transparent'
                  }`}
                >
                  {opt}
                </button>
              ))}
              <span className="px-1 font-mono text-[9px] text-glyph-muted">
                FPS
              </span>
            </div>

            <button
              type="button"
              onClick={() => setOnionSkin((o) => !o)}
              className={`px-2 py-1 rounded-lg border font-mono text-[10px] flex items-center gap-1.5 transition-all ${
                onionSkin
                  ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                  : 'bg-white/[0.03] border-white/10 text-glyph-muted hover:text-white'
              }`}
              title="Attiva/disattiva Onion-Skin tra frame adiacenti"
            >
              <Layers className="w-3 h-3" />
              <span>Onion-Skin</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (!onionSkin) setOnionSkin(true);
                setOnionColorTint((c) => !c);
              }}
              className={`px-2 py-1 rounded-lg border font-mono text-[10px] flex items-center gap-1.5 transition-all ${
                onionSkin && onionColorTint
                  ? 'bg-gradient-to-r from-sky-500/20 to-purple-500/20 border-purple-400/50 text-sky-100'
                  : 'bg-white/[0.03] border-white/10 text-glyph-muted hover:text-white'
              }`}
              title="Prev/Next Color: frame precedente in Ciano (35%) e successivo in Viola (28%)"
            >
              <span className="inline-flex items-center gap-0.5">
                <span className="w-1.5 h-1.5 rounded-full bg-sky-400" />
                <span className="w-1.5 h-1.5 rounded-full bg-purple-400" />
              </span>
              <span>Prev/Next Color</span>
            </button>
          </div>

          {/* Frame Actions */}
          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() =>
                selectFrame(
                  (activeFrameIdx - 1 + frames.length) % frames.length
                )
              }
              disabled={frames.length <= 1}
              className="p-1 rounded-md bg-white/[0.04] border border-white/10 text-white/65 hover:text-white disabled:opacity-30"
              title="Frame precedente"
              aria-label="Frame precedente"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={() =>
                selectFrame((activeFrameIdx + 1) % frames.length)
              }
              disabled={frames.length <= 1}
              className="p-1 rounded-md bg-white/[0.04] border border-white/10 text-white/65 hover:text-white disabled:opacity-30"
              title="Frame successivo"
              aria-label="Frame successivo"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={handleAddFrame}
              className="px-2 py-1 rounded-md bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 font-mono text-[10px] text-sky-100 flex items-center gap-1 transition-colors"
            >
              <Plus className="w-3 h-3" />
              <span>Add</span>
            </button>

            <button
              type="button"
              onClick={handleDuplicateFrame}
              className="px-2 py-1 rounded-md bg-white/[0.05] hover:bg-white/10 border border-white/10 font-mono text-[10px] text-white/80 flex items-center gap-1 transition-colors"
              title="Duplica frame corrente (inclusi tutti i livelli)"
            >
              <Copy className="w-3 h-3 text-purple-300" />
              <span>Duplicate</span>
            </button>

            <button
              type="button"
              onClick={handleCopyFrame}
              className={`px-2 py-1 rounded-md border font-mono text-[10px] flex items-center gap-1 transition-colors ${
                frameCopyFeedback
                  ? 'bg-sky-500/25 border-sky-400/60 text-sky-100'
                  : 'bg-white/[0.05] hover:bg-white/10 border-white/10 text-white/80'
              }`}
              title="Copia tutti i livelli e le celle del frame attivo negli appunti interni"
            >
              {frameCopyFeedback ? (
                <Check className="w-3 h-3 text-sky-300" />
              ) : (
                <ClipboardCopy className="w-3 h-3 text-sky-300" />
              )}
              <span>{frameCopyFeedback ? 'Copied' : 'Copy Frame'}</span>
            </button>

            <button
              type="button"
              onClick={handlePasteFrame}
              disabled={!copiedFrameLayers}
              className={`px-2 py-1 rounded-md border font-mono text-[10px] flex items-center gap-1 transition-colors disabled:opacity-35 ${
                framePasteFeedback
                  ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-100'
                  : 'bg-white/[0.05] hover:bg-white/10 border-white/10 text-white/80'
              }`}
              title={
                copiedFrameLayers
                  ? 'Incolla il frame copiato sul frame attivo (supporta Undo)'
                  : 'Copia prima un frame con Copy Frame'
              }
            >
              {framePasteFeedback ? (
                <Check className="w-3 h-3 text-emerald-300" />
              ) : (
                <ClipboardPaste className="w-3 h-3 text-purple-300" />
              )}
              <span>{framePasteFeedback ? 'Pasted' : 'Paste Frame'}</span>
            </button>

            <button
              type="button"
              onClick={handleClearLayer}
              className="px-2 py-1 rounded-md bg-white/[0.04] hover:bg-white/10 border border-white/10 font-mono text-[10px] text-white/65 hover:text-white transition-colors"
              title="Pulisci tutte le celle del livello attivo"
            >
              Clear Layer
            </button>

            <button
              type="button"
              onClick={handleDeleteFrame}
              className="px-2 py-1 rounded-md bg-red-500/10 hover:bg-red-500/25 border border-red-400/25 font-mono text-[10px] text-red-300 flex items-center gap-1 transition-colors"
              title="Elimina frame corrente"
            >
              <Trash2 className="w-3 h-3" />
              <span className="hidden sm:inline">Delete</span>
            </button>
          </div>
        </div>

        {/* Visual Frame Strip */}
        <div className="flex items-center gap-1.5 overflow-x-auto studio-scroll pb-0.5">
          {frames.map((frame, idx) => {
            const isActive = idx === activeFrameIdx;
            const isOnionPrev = onionSkin && idx === activeFrameIdx - 1;
            const isOnionNext =
              onionSkin && onionColorTint && idx === activeFrameIdx + 1;
            const nonEmpty = countNonEmptyInGrid(
              compositeLayersToGrid(frame.layers, null, gridCols, gridRows)
            );
            const densityNorm = Math.max(1, Math.round(gridCols * gridRows * 0.15));

            return (
              <button
                key={frame.id}
                type="button"
                onClick={() => {
                  setPlaying(false);
                  selectFrame(idx);
                }}
                className={`shrink-0 w-24 px-2 py-1 rounded-lg border text-left transition-all ${
                  isActive
                    ? 'bg-gradient-to-br from-sky-500/20 to-purple-500/20 border-sky-400/70 shadow-[0_0_12px_rgba(56,189,248,0.22)]'
                    : isOnionPrev
                      ? 'bg-sky-500/10 border-sky-400/45 text-white/75'
                      : isOnionNext
                        ? 'bg-purple-500/10 border-purple-400/45 text-white/75'
                        : 'bg-white/[0.03] border-white/10 hover:border-white/25 text-white/60'
                }`}
              >
                <div className="flex items-center justify-between font-mono text-[9.5px]">
                  <span
                    className={
                      isActive ? 'text-white font-semibold' : 'text-white/70'
                    }
                  >
                    #{idx + 1}
                  </span>
                  <div className="flex items-center gap-1">
                    <span className="text-[8px] text-glyph-muted">
                      {frame.layers.length}L
                    </span>
                    {isOnionPrev && (
                      <span className="text-[8px] uppercase text-sky-300">
                        {onionColorTint ? 'prev' : 'onion'}
                      </span>
                    )}
                    {isOnionNext && (
                      <span className="text-[8px] uppercase text-purple-300">
                        next
                      </span>
                    )}
                  </div>
                </div>
                <div className="mt-1 h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-sky-400 to-purple-400"
                    style={{
                      width: `${Math.min(100, Math.round((nonEmpty / densityNorm) * 100))}%`,
                    }}
                  />
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
};
