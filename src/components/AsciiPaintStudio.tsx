import React, { useMemo } from 'react';
import { PaintCanvasView } from './paint/PaintCanvasView';
import { PaintColorBar } from './paint/PaintColorBar';
import { PaintExportBar } from './paint/PaintExportBar';
import { PaintImportButton } from './paint/PaintImportButton';
import { PaintLayersPanel } from './paint/PaintLayersPanel';
import { PaintTimelineDock } from './paint/PaintTimelineDock';
import { PaintToolbar } from './paint/PaintToolbar';
import { CELL_H, CELL_W, DEFAULT_PALETTE } from './paint/constants';
import { compositeLayersToGrid, countNonEmptyInGrid } from './paint/grid';
import type { AsciiPaintRestoredSnapshot, AsciiPaintSnapshot } from './paint/types';
import { useFrameActions, useLayerActions } from './paint/usePaintActions';
import { usePaintCanvas, usePaintInteraction, usePlaybackLoop } from './paint/usePaintCanvas';
import { usePaintDocument } from './paint/usePaintDocument';
import { usePaintExports } from './paint/usePaintExports';
import { usePaintImport } from './paint/usePaintImport';
import { usePaintKeyboard } from './paint/usePaintKeyboard';
import { usePaintPointer } from './paint/usePaintPointer';
import { useBrushSettings, useViewSettings } from './paint/usePaintSettings';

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

/** The 4-colour palette: `palette` when complete, else the legacy `paletteColors` padded with defaults. */
function resolvePalette(
  palette: [string, string, string, string] | undefined,
  paletteColors: string[] | undefined
): [string, string, string, string] {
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
}

/**
 * ASCII Paint Pro: multi-layer, multi-frame ASCII editor (lazy chunk, mounted once and kept alive by App).
 *
 * State and behaviour live in `./paint/` (TD-002): the document / history hook, brush and view settings,
 * canvas renderer, pointer and keyboard input, layer / frame actions and exports; pure algorithms
 * (rasterization, flood fill, box drawing, compositing, codecs) are plain modules with unit tests.
 * This component only wires them to the presentational panels.
 */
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
  const resolvedPalette = useMemo(() => resolvePalette(palette, paletteColors), [palette, paletteColors]);

  const doc = usePaintDocument({
    palette: resolvedPalette,
    isActive,
    initialSnapshot,
    restoredSnapshot,
    snapshotGetterRef,
    getSnapshotRef,
    onSnapshotChange,
    onContentChange,
  });
  const brush = useBrushSettings(resolvedPalette);
  const view = useViewSettings();
  const interaction = usePaintInteraction();
  const { canvasRef, scheduleRender } = usePaintCanvas(doc, brush, view, interaction, isActive);
  usePlaybackLoop(doc, isActive);
  const pointer = usePaintPointer(doc, brush, interaction, canvasRef, scheduleRender);
  usePaintKeyboard(doc, brush, interaction, isActive);
  const layerActions = useLayerActions(doc);
  const frameActions = useFrameActions(doc, pointer.setHoverCell);
  const exports = usePaintExports(doc, onSendToGpu ?? onSendToEngine, onNotify);
  const importer = usePaintImport(doc, onNotify);

  const { activeFrame, effectiveSoloId, gridCols, gridRows } = doc;
  const filledCount = useMemo(
    () => countNonEmptyInGrid(compositeLayersToGrid(activeFrame.layers, effectiveSoloId, gridCols, gridRows)),
    [activeFrame.layers, effectiveSoloId, gridCols, gridRows]
  );
  const displayW = Math.round(gridCols * CELL_W * (view.zoom / 100));
  const displayH = Math.round(gridRows * CELL_H * (view.zoom / 100));

  return (
    <div
      className="w-full h-full bg-black text-white flex flex-col overflow-hidden select-none"
      onDragOver={importer.handleDragOver}
      onDrop={importer.handleDrop}
    >
      {/* Top Studio Header Bar */}
      <div className="shrink-0 px-3 py-2 border-b border-white/10 bg-[#05060a]/95 backdrop-blur-xl flex flex-wrap items-center justify-between gap-2">
        {/* Left: Brand & Tools */}
        <PaintToolbar
          doc={doc}
          brush={brush}
          view={view}
          handleResizeGrid={frameActions.handleResizeGrid}
          onBackToStudio={onBackToStudio}
        />

        {/* Right: Single-Frame + Multi-Frame Animation Exports & Send to GPU */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <PaintImportButton importer={importer} />
          <PaintExportBar exports={exports} frameCount={doc.frames.length} fps={doc.fps} />
        </div>
      </div>

      {/* Character Picker + Dual FG/BG Color Swatches Bar */}
      <PaintColorBar brush={brush} palette={resolvedPalette} />

      {/* Main Studio Body: Canvas Viewport + Layer Manager Panel */}
      <div className="flex-1 min-h-0 flex overflow-hidden">
        <PaintCanvasView
          doc={doc}
          brush={brush}
          view={view}
          pointer={pointer}
          canvasRef={canvasRef}
          filledCount={filledCount}
          displayW={displayW}
          displayH={displayH}
        />
        <PaintLayersPanel doc={doc} layerActions={layerActions} />
      </div>

      {/* Bottom Multi-Frame Animation Timeline Dock */}
      <PaintTimelineDock doc={doc} view={view} frameActions={frameActions} />
    </div>
  );
};
