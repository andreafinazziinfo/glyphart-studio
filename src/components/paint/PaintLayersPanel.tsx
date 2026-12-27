import { ArrowDown, ArrowDownToLine, ArrowUp, Copy, Eye, EyeOff, Layers, Plus, Trash2 } from 'lucide-react';
import { countNonEmptyInGrid } from './grid';
import type { PaintLayer } from './types';
import type { LayerActions } from './usePaintActions';
import type { PaintDocument } from './usePaintDocument';
import { useI18n } from '../../i18n/i18n';
import { PROJECT_LIMITS } from '../../utils/projectCodec';

interface LayerRowProps {
  layer: PaintLayer;
  index: number;
  isSelected: boolean;
  effectiveSoloId: string | null;
  layerActions: LayerActions;
  setActiveLayerId: (id: string) => void;
}

/** Layer name, or the inline rename input (double-click). */
function LayerName({ layer, isSelected, layerActions }: Pick<LayerRowProps, 'layer' | 'isSelected' | 'layerActions'>) {
  const { t } = useI18n();
  const { renamingLayerId, renameDraft, setRenameDraft, commitRenameLayer, cancelRenameLayer, startRenameLayer } =
    layerActions;
  const isRenaming = renamingLayerId === layer.id;
  return (
    <div
      className="flex-1 min-w-0"
      onDoubleClick={(e) => {
        e.stopPropagation();
        startRenameLayer(layer);
      }}
    >
      {isRenaming ? (
        <input aria-label={t('paint.layerRename')}
          type="text"
          value={renameDraft}
          autoFocus
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => setRenameDraft(e.target.value)}
          onBlur={commitRenameLayer}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitRenameLayer();
            if (e.key === 'Escape') cancelRenameLayer();
          }}
          className="w-full px-1 py-0.5 rounded bg-black border border-sky-400 font-mono text-[10px] text-white focus:outline-none"
        />
      ) : (
        <div
          className={`font-mono text-[10.5px] truncate ${
            isSelected ? 'text-white font-semibold' : 'text-white/75'
          }`}
          title={t('paint.doubleClickRename')}
        >
          {layer.name}
        </div>
      )}
    </div>
  );
}

function LayerRow({ layer, index, isSelected, effectiveSoloId, layerActions, setActiveLayerId }: LayerRowProps) {
  const { t } = useI18n();
  const { handleToggleLayerVisibility, handleToggleSoloLayer } = layerActions;
  const isSoloed = effectiveSoloId === layer.id;
  const isDimmedBySolo = effectiveSoloId !== null && effectiveSoloId !== layer.id;
  const cellCount = countNonEmptyInGrid(layer.grid);
  return (
    <div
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
          aria-label={layer.visible ? t('paint.hideNamed', { name: layer.name }) : t('paint.showNamed', { name: layer.name })}
          aria-pressed={layer.visible}
          className={`p-0.5 rounded transition-colors ${
            layer.visible
              ? 'text-sky-300 hover:bg-white/10'
              : 'text-glyph-muted hover:text-white/60'
          }`}
          title={
            layer.visible
              ? t('paint.hideLayer')
              : t('paint.showLayer')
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
          aria-pressed={isSoloed}
          aria-label={`Solo ${layer.name}`}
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
              ? t('paint.unsolo')
              : t('paint.solo')
          }
        >
          S
        </button>


        {/* Layer Name (Double-Click to Rename) */}
        <LayerName layer={layer} isSelected={isSelected} layerActions={layerActions} />

        {/* Layer Z-order badge */}
        <span className="font-mono text-[8.5px] text-glyph-muted">
          L{index + 1}
        </span>
      </div>

      {/* Subtle layer meta row */}
      <div className="mt-1 flex items-center justify-between font-mono text-[8.5px] text-glyph-muted pl-1">
        <span>{t('paint.cells', { count: cellCount })}</span>
        <span>{Math.round(layer.opacity * 100)}%</span>
      </div>
    </div>
  );
}

/** Opacity slider and the reorder / duplicate / delete / merge-down actions of the active layer. */
function ActiveLayerFooter({ doc, layerActions }: { doc: PaintDocument; layerActions: LayerActions }) {
  const { t } = useI18n();
  const { activeLayer, activeFrame, resolvedActiveLayerId } = doc;
  const { handleLayerOpacityChange, handleMoveLayer, handleDuplicateLayer, handleDeleteLayer, handleMergeDownLayer } =
    layerActions;
  const activeLayerIndex = activeFrame.layers.findIndex((l) => l.id === resolvedActiveLayerId);
  return (
    <div className="shrink-0 p-2.5 border-t border-white/10 bg-black/40 flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <span className="font-mono text-[9px] uppercase text-glyph-muted">
          {t('paint.opacity')}
        </span>
        <input
          type="range"
          aria-label={t('paint.opacityActive')}
          aria-valuetext={`${Math.round(activeLayer.opacity * 100)}%`}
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
          title={t('paint.layerUp')}
          aria-label={t('paint.layerUp')}
        >
          <ArrowUp className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={activeLayerIndex <= 0}
          onClick={() => handleMoveLayer(activeLayer.id, -1)}
          className="py-1 rounded bg-white/[0.04] hover:bg-white/10 border border-white/10 text-white/75 hover:text-white disabled:opacity-25 flex items-center justify-center transition-colors"
          title={t('paint.layerDown')}
          aria-label={t('paint.layerDown')}
        >
          <ArrowDown className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={activeFrame.layers.length >= PROJECT_LIMITS.MAX_PAINT_LAYERS}
          onClick={handleDuplicateLayer}
          className="py-1 rounded bg-white/[0.04] hover:bg-white/10 border border-white/10 text-purple-300 hover:text-purple-200 disabled:opacity-25 flex items-center justify-center transition-colors"
          title={t('paint.layerDuplicate')}
          aria-label={t('paint.layerDuplicate')}
        >
          <Copy className="w-3.5 h-3.5" />
        </button>
        <button
          type="button"
          disabled={activeFrame.layers.length <= 1}
          onClick={() => handleDeleteLayer(activeLayer.id)}
          className="py-1 rounded bg-red-500/10 hover:bg-red-500/25 border border-red-400/25 text-red-300 disabled:opacity-25 flex items-center justify-center transition-colors"
          title={t('paint.layerDelete')}
          aria-label={t('paint.layerDelete')}
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      <button
        type="button"
        disabled={activeLayerIndex <= 0}
        onClick={handleMergeDownLayer}
        className="w-full py-1 px-2 rounded bg-amber-500/10 hover:bg-amber-500/20 border border-amber-400/30 font-mono text-[9.5px] text-amber-200 disabled:opacity-30 flex items-center justify-center gap-1.5 transition-colors"
        title={t('paint.mergeDownHint')}
      >
        <ArrowDownToLine className="w-3 h-3" />
        <span>{t('paint.mergeDown')}</span>
      </button>
    </div>
  );
}

/** Multi-layer stack manager (ASCII Motion / Photoshop style), topmost layer first. */
export function PaintLayersPanel({ doc, layerActions }: { doc: PaintDocument; layerActions: LayerActions }) {
  const { t } = useI18n();
  const { activeFrame, activeLayer, resolvedActiveLayerId, effectiveSoloId, setActiveLayerId } = doc;
  // Visual top-to-bottom order for the Layer Manager UI (highest index at top)
  const layerCapReached = activeFrame.layers.length >= PROJECT_LIMITS.MAX_PAINT_LAYERS;
  const displayLayers = activeFrame.layers.map((layer, index) => ({ layer, index })).reverse();
  return (
    <aside aria-label={t('paint.panel')} className="w-56 lg:w-60 shrink-0 border-l border-white/10 bg-[#05060a]/95 backdrop-blur-xl flex flex-col overflow-hidden">
      <div className="shrink-0 px-2.5 py-2 border-b border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <Layers className="w-3.5 h-3.5 text-sky-400" />
          <span className="font-mono text-[10.5px] font-semibold uppercase tracking-wider text-white">
            {t('paint.layers')}
          </span>
          <span className="font-mono text-[9px] px-1.5 py-0.2 rounded bg-white/10 text-white/70">
            {activeFrame.layers.length}
          </span>
        </div>

        <button
          type="button"
          disabled={layerCapReached}
          onClick={layerActions.handleAddLayer}
          className="px-1.5 py-0.5 rounded bg-sky-500/20 hover:bg-sky-500/35 border border-sky-400/40 font-mono text-[9.5px] text-sky-100 disabled:opacity-30 flex items-center gap-1 transition-colors"
          title={layerCapReached ? t('paint.layerCap', { max: String(PROJECT_LIMITS.MAX_PAINT_LAYERS) }) : t('paint.addLayer')}
        >
          <Plus className="w-3 h-3" />
          <span>{t('paint.new')}</span>
        </button>
      </div>

      {/* Layer Stack List (Topmost rendered first) */}
      <div className="flex-1 min-h-0 overflow-y-auto studio-scroll p-2 flex flex-col gap-1.5">
        {displayLayers.map(({ layer, index }) => (
          <LayerRow
            key={layer.id}
            layer={layer}
            index={index}
            isSelected={layer.id === resolvedActiveLayerId}
            effectiveSoloId={effectiveSoloId}
            layerActions={layerActions}
            setActiveLayerId={setActiveLayerId}
          />
        ))}
      </div>

      {/* Active Layer Opacity & Actions Footer */}
      {activeLayer && <ActiveLayerFooter doc={doc} layerActions={layerActions} />}
    </aside>
  );
}
