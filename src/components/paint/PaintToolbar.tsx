import React from 'react';
import {
  ArrowLeft,
  Brush,
  Circle,
  Eraser,
  FlipHorizontal2,
  FlipVertical2,
  Frame,
  Grid3X3,
  Minus,
  PaintBucket,
  Pipette,
  Redo2,
  Sparkles,
  Square,
  Type,
  Undo2,
  ZoomIn,
} from 'lucide-react';
import { handleRovingKeyDown } from '../ui/roving';
import { GRID_PRESETS, ZOOM_OPTIONS } from './constants';
import type { PaintTool } from './types';
import type { PaintDocument } from './usePaintDocument';
import type { BrushSettings, ViewSettings } from './usePaintSettings';
import { useI18n } from '../../i18n/i18n';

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

/** Brand chip and the canvas grid-size preset select (resizes every frame and layer). */
function GridSizeSelect({
  gridCols,
  gridRows,
  handleResizeGrid,
}: {
  gridCols: number;
  gridRows: number;
  handleResizeGrid: (cols: number, rows: number) => void;
}) {
  const { t } = useI18n();
  const currentPresetValue = `${gridCols}x${gridRows}`;
  const isCustomGridSize = !GRID_PRESETS.some((p) => p.cols === gridCols && p.rows === gridRows);
  return (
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
        aria-label={t('paint.gridSize')}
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
        title={t('paint.gridResizeHint')}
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
  );
}

function ToolButtons({ brush, setTextCursor }: { brush: BrushSettings; setTextCursor: PaintDocument['setTextCursor'] }) {
  const { t } = useI18n();
  const { tool, setTool } = brush;
  return (
    <div
      role="toolbar"
      aria-label={t('paint.tools')}
      onKeyDown={(e) => handleRovingKeyDown(e)}
      className="flex items-center gap-0.5 bg-white/[0.03] p-0.5 rounded-lg border border-white/10"
    >
      {toolItems.map((item) => {
        const active = tool === item.id;
        return (
          <button
            key={item.id}
            type="button"
            aria-pressed={active}
            aria-label={item.label}
            aria-keyshortcuts={item.shortcut}
            tabIndex={active ? 0 : -1}
            onClick={() => {
              setTool(item.id);
              if (item.id !== 'text') setTextCursor(null);
            }}
            className={`px-2 py-1 rounded-md font-mono text-[10px] flex items-center gap-1 transition-all ${
              active
                ? item.id === 'boxdraw'
                  ? 'bg-gradient-to-r from-amber-500/30 to-orange-500/30 text-amber-100 border border-amber-400/60 shadow-[0_0_12px_rgba(251,191,36,0.25)]'
                  : 'bg-gradient-to-r from-sky-500/30 to-blue-500/30 text-white border border-sky-400/50 shadow-[0_0_12px_rgba(56,189,248,0.25)]'
                : 'text-white/55 hover:text-white hover:bg-white/5 border border-transparent'
            }`}
            title={`${item.label} (${item.shortcut})`}
          >
            {item.icon}
            <span className="hidden xl:inline">{item.label}</span>
          </button>
        );
      })}
    </div>
  );
}

function BoxStyleToggle({ brush }: { brush: BrushSettings }) {
  const { t } = useI18n();
  const { boxStyle, setBoxStyle } = brush;
  return (
    <div className="flex items-center gap-0.5 bg-amber-500/10 p-0.5 rounded-lg border border-amber-400/35">
      <button
        type="button"
        aria-pressed={boxStyle === 'single'}
        onClick={() => setBoxStyle('single')}
        className={`px-2 py-0.5 rounded font-mono text-[10px] transition-colors ${
          boxStyle === 'single'
            ? 'bg-amber-500/30 text-amber-100 border border-amber-300/60'
            : 'text-amber-200/60 hover:text-amber-100 border border-transparent'
        }`}
        title={t('paint.boxSingle')}
      >
        ┌─┐ {t('paint.single')}
      </button>
      <button
        type="button"
        aria-pressed={boxStyle === 'double'}
        onClick={() => setBoxStyle('double')}
        className={`px-2 py-0.5 rounded font-mono text-[10px] transition-colors ${
          boxStyle === 'double'
            ? 'bg-amber-500/30 text-amber-100 border border-amber-300/60'
            : 'text-amber-200/60 hover:text-amber-100 border border-transparent'
        }`}
        title={t('paint.boxDouble')}
      >
        ╔═╗ {t('paint.double')}
      </button>
    </div>
  );
}

function SymmetryAndGridToggles({ brush, view }: { brush: BrushSettings; view: ViewSettings }) {
  const { t } = useI18n();
  const { symmetryX, setSymmetryX, symmetryY, setSymmetryY } = brush;
  const { showGrid, setShowGrid } = view;
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        aria-pressed={symmetryX}
        onClick={() => setSymmetryX((s) => !s)}
        className={`px-2 py-1 rounded-lg border font-mono text-[10px] flex items-center gap-1 transition-all ${
          symmetryX
            ? 'bg-purple-500/25 border-purple-400/60 text-purple-200 shadow-[0_0_14px_rgba(168,85,247,0.28)]'
            : 'bg-white/[0.03] border-white/10 text-white/55 hover:text-white'
        }`}
        title={t('paint.symX')}
      >
        <FlipHorizontal2 className="w-3.5 h-3.5" />
        <span className="hidden 2xl:inline">Sym X</span>
      </button>

      <button
        type="button"
        aria-pressed={symmetryY}
        onClick={() => setSymmetryY((s) => !s)}
        className={`px-2 py-1 rounded-lg border font-mono text-[10px] flex items-center gap-1 transition-all ${
          symmetryY
            ? 'bg-pink-500/25 border-pink-400/60 text-pink-200 shadow-[0_0_14px_rgba(236,72,153,0.28)]'
            : 'bg-white/[0.03] border-white/10 text-white/55 hover:text-white'
        }`}
        title={t('paint.symY')}
      >
        <FlipVertical2 className="w-3.5 h-3.5" />
        <span className="hidden 2xl:inline">Sym Y</span>
      </button>

      <button
        type="button"
        aria-pressed={showGrid}
        onClick={() => setShowGrid((g) => !g)}
        className={`p-1.5 rounded-lg border transition-colors ${
          showGrid
            ? 'bg-white/10 border-white/25 text-sky-300'
            : 'bg-white/[0.03] border-white/10 text-glyph-muted hover:text-white'
        }`}
        title={t('paint.toggleGrid')}
        aria-label={t('paint.toggleGrid')}
      >
        <Grid3X3 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

function ZoomButtons({ view }: { view: ViewSettings }) {
  const { zoom, setZoom } = view;
  return (
    <div
      className="flex items-center gap-0.5 bg-white/[0.03] p-0.5 rounded-lg border border-white/10"
      title="Zoom viewport canvas"
    >
      <ZoomIn className="w-3 h-3 text-glyph-muted ml-1 mr-0.5 hidden sm:block" />
      {ZOOM_OPTIONS.map((zOpt) => (
        <button
          key={zOpt}
          type="button"
          aria-pressed={zoom === zOpt}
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
  );
}

function UndoRedoButtons({ doc }: { doc: PaintDocument }) {
  const { t } = useI18n();
  const { canUndo, canRedo, handleUndo, handleRedo } = doc;
  return (
    <div className="flex items-center gap-1 pl-1 border-l border-white/10">
      <button
        type="button"
        disabled={!canUndo}
        onClick={handleUndo}
        className="p-1.5 rounded-lg bg-white/[0.03] border border-white/10 text-white/65 hover:text-white disabled:opacity-25 transition-colors"
        title={t('header.undoTitle')}
        aria-label={t('header.undoTitle')}
      >
        <Undo2 className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        disabled={!canRedo}
        onClick={handleRedo}
        className="p-1.5 rounded-lg bg-white/[0.03] border border-white/10 text-white/65 hover:text-white disabled:opacity-25 transition-colors"
        title={t('header.redoTitle')}
        aria-label={t('header.redoTitle')}
      >
        <Redo2 className="w-3.5 h-3.5" />
      </button>
    </div>
  );
}

export interface PaintToolbarProps {
  doc: PaintDocument;
  brush: BrushSettings;
  view: ViewSettings;
  handleResizeGrid: (cols: number, rows: number) => void;
  onBackToStudio?: () => void;
}

/** Left side of the Paint header: back, brand + grid size, tools, box style, symmetry, zoom, undo / redo. */
export function PaintToolbar({ doc, brush, view, handleResizeGrid, onBackToStudio }: PaintToolbarProps) {
  const { t } = useI18n();
  return (
    <div className="flex items-center gap-2 flex-wrap">
      {onBackToStudio && (
        <button
          type="button"
          onClick={onBackToStudio}
          className="px-2 py-1 rounded-lg bg-white/[0.04] hover:bg-white/10 border border-white/10 font-mono text-[10px] text-white/75 hover:text-white flex items-center gap-1 transition-colors"
          title={t('glsl.backToStudio')}
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          <span className="hidden md:inline">Studio</span>
        </button>
      )}

      <GridSizeSelect gridCols={doc.gridCols} gridRows={doc.gridRows} handleResizeGrid={handleResizeGrid} />

      {/* Drawing Tools */}
      <ToolButtons brush={brush} setTextCursor={doc.setTextCursor} />

      {/* Smart Box Style Selector (Single / Double) */}
      {brush.tool === 'boxdraw' && <BoxStyleToggle brush={brush} />}

      {/* Symmetry X + Symmetry Y + Grid Toggles */}
      <SymmetryAndGridToggles brush={brush} view={view} />

      {/* Viewport Zoom Controls (75%, 100%, 125%, 150%) */}
      <ZoomButtons view={view} />

      {/* Undo / Redo */}
      <UndoRedoButtons doc={doc} />
    </div>
  );
}
