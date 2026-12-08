import { Check, ChevronLeft, ChevronRight, ClipboardCopy, ClipboardPaste, Copy, Layers, Pause, Play, Plus, Trash2 } from 'lucide-react';
import { FPS_OPTIONS } from './constants';
import { compositeLayersToGrid, countNonEmptyInGrid } from './grid';
import type { PaintFrame } from './types';
import type { FrameActions } from './usePaintActions';
import type { PaintDocument } from './usePaintDocument';
import type { ViewSettings } from './usePaintSettings';

/** Play / pause, fps presets and the onion-skin toggles. */
function PlaybackControls({ doc, view }: { doc: PaintDocument; view: ViewSettings }) {
  const { playing, setPlaying, frames, fps, setFps } = doc;
  const { onionSkin, setOnionSkin, onionColorTint, setOnionColorTint } = view;
  return (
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
            aria-pressed={fps === opt}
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
        aria-pressed={onionSkin}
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
        aria-pressed={onionSkin && onionColorTint}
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
  );
}

/** Copy / paste frame buttons with their short-lived feedback. */
function FrameClipboardButtons({ frameActions }: { frameActions: FrameActions }) {
  const { handleCopyFrame, handlePasteFrame, frameCopyFeedback, framePasteFeedback, copiedFrameLayers } = frameActions;
  return (
    <>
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
    </>
  );
}

/** Frame navigation, add / duplicate / copy / paste / clear layer / delete. */
function FrameActionButtons({ frameCount, frameActions }: { frameCount: number; frameActions: FrameActions }) {
  const { stepFrame, handleAddFrame, handleDuplicateFrame, handleClearLayer, handleDeleteFrame } = frameActions;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <button
        type="button"
        onClick={() => stepFrame(-1)}
        disabled={frameCount <= 1}
        className="p-1 rounded-md bg-white/[0.04] border border-white/10 text-white/65 hover:text-white disabled:opacity-30"
        title="Frame precedente"
        aria-label="Frame precedente"
      >
        <ChevronLeft className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={() => stepFrame(1)}
        disabled={frameCount <= 1}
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

      <FrameClipboardButtons frameActions={frameActions} />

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
  );
}

interface FrameChipProps {
  frame: PaintFrame;
  idx: number;
  activeFrameIdx: number;
  onionSkin: boolean;
  onionColorTint: boolean;
  gridCols: number;
  gridRows: number;
  onSelect: (idx: number) => void;
}

/** One frame of the strip: number, layer count, onion badges and a fill-density bar. */
function FrameChip({ frame, idx, activeFrameIdx, onionSkin, onionColorTint, gridCols, gridRows, onSelect }: FrameChipProps) {
  const isActive = idx === activeFrameIdx;
  const isOnionPrev = onionSkin && idx === activeFrameIdx - 1;
  const isOnionNext = onionSkin && onionColorTint && idx === activeFrameIdx + 1;
  const nonEmpty = countNonEmptyInGrid(compositeLayersToGrid(frame.layers, null, gridCols, gridRows));
  const densityNorm = Math.max(1, Math.round(gridCols * gridRows * 0.15));
  return (
    <button
      type="button"
      aria-pressed={isActive}
      onClick={() => onSelect(idx)}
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
}

/** Bottom multi-frame animation timeline dock. */
export function PaintTimelineDock({ doc, view, frameActions }: { doc: PaintDocument; view: ViewSettings; frameActions: FrameActions }) {
  const { frames, activeFrameIdx, gridCols, gridRows, setPlaying } = doc;
  const selectFromStrip = (idx: number) => {
    setPlaying(false);
    frameActions.selectFrame(idx);
  };
  return (
    <div className="shrink-0 border-t border-white/10 bg-[#05060a]/95 backdrop-blur-xl px-3 py-2 flex flex-col gap-2">
      {/* Controls Row */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {/* Playback + FPS + Onion Skin */}
        <PlaybackControls doc={doc} view={view} />

        {/* Frame Actions */}
        <FrameActionButtons frameCount={frames.length} frameActions={frameActions} />
      </div>

      {/* Visual Frame Strip */}
      <div className="flex items-center gap-1.5 overflow-x-auto studio-scroll pb-0.5">
        {frames.map((frame, idx) => (
          <FrameChip
            key={frame.id}
            frame={frame}
            idx={idx}
            activeFrameIdx={activeFrameIdx}
            onionSkin={view.onionSkin}
            onionColorTint={view.onionColorTint}
            gridCols={gridCols}
            gridRows={gridRows}
            onSelect={selectFromStrip}
          />
        ))}
      </div>
    </div>
  );
}
