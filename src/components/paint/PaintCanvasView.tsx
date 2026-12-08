import type { GridPoint } from './types';
import type { PaintDocument } from './usePaintDocument';
import type { PaintPointer } from './usePaintPointer';
import type { BrushSettings, ViewSettings } from './usePaintSettings';
import { useI18n } from '../../i18n/i18n';

const Sep = () => <span className="text-glyph-muted">•</span>;

/** Onion-skin badge of the HUD: which neighbours are ghosted. */
function OnionBadge({ doc, view }: { doc: PaintDocument; view: ViewSettings }) {
  const { prevFrame, nextFrame } = doc;
  if (!view.onionColorTint) return <span className="text-sky-300/80">ONION 28%</span>;
  return (
    <span className="inline-flex items-center gap-1">
      <span className="text-white/55">ONION</span>
      {prevFrame && <span className="text-sky-400">PREV</span>}
      {prevFrame && nextFrame && (
        <span className="text-glyph-muted">/</span>
      )}
      {nextFrame && <span className="text-purple-400">NEXT</span>}
    </span>
  );
}

/** Tool / mode chips of the HUD (box style, text mode, symmetry, onion skin). */
function ModeChips({ doc, brush, view }: { doc: PaintDocument; brush: BrushSettings; view: ViewSettings }) {
  const { t } = useI18n();
  const { tool, boxStyle, symmetryX, symmetryY } = brush;
  const { textCursor, prevFrame, nextFrame, playing } = doc;
  const { onionSkin, onionColorTint } = view;
  return (
    <>
      {tool === 'boxdraw' && (
        <>
          <Sep />
          <span className="text-amber-300">
            BOX:{boxStyle === 'double' ? t('paint.doubleUpper') : t('paint.singleUpper')}
          </span>
        </>
      )}
      {tool === 'text' && (
        <>
          <Sep />
          <span className="text-sky-300">
            {textCursor ? t('paint.typing') : t('paint.clickToType')}
          </span>
        </>
      )}
      {symmetryX && (
        <>
          <Sep />
          <span className="text-purple-300">SYM-X</span>
        </>
      )}
      {symmetryY && (
        <>
          <Sep />
          <span className="text-pink-300">SYM-Y</span>
        </>
      )}
      {onionSkin && (prevFrame || (onionColorTint && nextFrame)) && !playing && (
        <>
          <Sep />
          <OnionBadge doc={doc} view={view} />
        </>
      )}
    </>
  );
}

/** Floating HUD status chip (pinned top-left so it stays visible while zoomed/scrolled). */
function PaintHud({
  doc,
  brush,
  view,
  filledCount,
  hoverCell,
}: {
  doc: PaintDocument;
  brush: BrushSettings;
  view: ViewSettings;
  filledCount: number;
  hoverCell: GridPoint | null;
}) {
  const { t } = useI18n();
  const { activeFrameIdx, frames, activeLayer, effectiveSoloId, gridCols, gridRows } = doc;
  const { zoom } = view;
  return (
    <div className="pointer-events-none absolute top-2.5 left-3 z-10 flex flex-wrap items-center gap-2 px-2 py-1 rounded-md bg-black/80 border border-white/10 backdrop-blur-md font-mono text-[9.5px] text-white/70">
      <span>
        F{activeFrameIdx + 1}/{frames.length}
      </span>
      <Sep />
      <span className="text-white/90 truncate max-w-[110px]">
        {activeLayer?.name}
      </span>
      {effectiveSoloId && (
        <span className="px-1 rounded bg-amber-500/25 text-amber-300 border border-amber-400/50 text-[8.5px] font-bold">
          SOLO
        </span>
      )}
      <Sep />
      <span>
        {gridCols}×{gridRows}
      </span>
      <Sep />
      <span className="text-sky-200/90">{zoom}%</span>
      <Sep />
      <span>{t('paint.cells', { count: filledCount })}</span>
      {hoverCell && (
        <>
          <Sep />
          <span className="text-sky-300">
            X:{hoverCell.col + 1} Y:{hoverCell.row + 1}
          </span>
        </>
      )}
      <ModeChips doc={doc} brush={brush} view={view} />
    </div>
  );
}

export interface PaintCanvasViewProps {
  doc: PaintDocument;
  brush: BrushSettings;
  view: ViewSettings;
  pointer: PaintPointer;
  canvasRef: React.MutableRefObject<HTMLCanvasElement | null>;
  filledCount: number;
  displayW: number;
  displayH: number;
}

/** Interactive canvas viewport with its HUD. */
export function PaintCanvasView({ doc, brush, view, pointer, canvasRef, filledCount, displayW, displayH }: PaintCanvasViewProps) {
  const { t } = useI18n();
  const { handlePointerDown, handlePointerMove, finishStroke, handlePointerLeave } = pointer;
  const { gridCols, gridRows } = doc;
  return (
    <div className="flex-1 min-w-0 min-h-0 relative bg-[radial-gradient(circle_at_50%_40%,rgba(56,189,248,0.08),rgba(0,0,0,1)_70%)] overflow-hidden">
      <PaintHud doc={doc} brush={brush} view={view} filledCount={filledCount} hoverCell={pointer.hoverCell} />
      <div role="status" aria-live="polite" className="sr-only">
        {pointer.keyboardStatus}
      </div>

      <div className="w-full h-full overflow-auto studio-scroll" tabIndex={0} role="region" aria-label={t('paint.scrollArea')}>
        <div className="min-w-full min-h-full flex items-center justify-center p-4 pt-10">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={finishStroke}
            onPointerCancel={finishStroke}
            onPointerLeave={handlePointerLeave}
            tabIndex={0}
            role="application"
            aria-label={t('paint.canvasLabel', { cols: gridCols, rows: gridRows })}
            onKeyDown={pointer.handleCanvasKeyDown}
            onFocus={pointer.handleCanvasFocus}
            onBlur={pointer.handleCanvasBlur}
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
  );
}
