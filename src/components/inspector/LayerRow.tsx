import React from 'react';
import { ChevronDown, ChevronRight, ChevronUp, Eye, EyeOff, Trash2 } from 'lucide-react';
import { BLEND_MODES, SCENES } from '../../data/presets';
import type { BlendModeId, CompositorLayer, SceneId } from '../../types/studio';
import { useI18n } from '../../i18n/i18n';
import { dataText } from '../../i18n/dataText';
import { SliderRow } from './controls';
import { COMPOSITOR_SCENES, getBlendShortName, getSceneShortName } from './constants';

interface LayerRowProps {
  layer: CompositorLayer;
  index: number;
  layerCount: number;
  isExpanded: boolean;
  dimmedBySolo: boolean;
  setExpandedLayerId: (id: string | null) => void;
  handleUpdateLayer: (id: string, patch: Partial<CompositorLayer>) => void;
  handleToggleSolo: (id: string) => void;
  handleMoveLayer: (index: number, delta: -1 | 1) => void;
  handleDeleteLayer: (id: string) => void;
}

/** One entry of the N-layer compositor list: compact header row plus the expandable controls. */
export const LayerRow: React.FC<LayerRowProps> = ({
  layer,
  index,
  layerCount,
  isExpanded,
  dimmedBySolo,
  setExpandedLayerId,
  handleUpdateLayer,
  handleToggleSolo,
  handleMoveLayer,
  handleDeleteLayer,
}) => {
  const { t } = useI18n();
  const availableScenes = COMPOSITOR_SCENES.some((s) => s.id === layer.scene)
    ? COMPOSITOR_SCENES
    : SCENES;

  return (
      <div
        key={layer.id}
        className={`rounded-xl border transition-colors ${
          layer.solo
            ? 'bg-amber-500/[0.07] border-amber-400/40'
            : layer.enabled && !dimmedBySolo
              ? 'bg-sky-500/[0.05] border-sky-400/25'
              : 'bg-white/[0.02] border-white/10 opacity-60'
        }`}
      >
        {/* Compact Layer Row */}
        <div className="px-2 py-1.5 flex items-center gap-1">
          <button
            type="button"
            onClick={() =>
              setExpandedLayerId(isExpanded ? null : layer.id)
            }
            className="p-0.5 text-white/55 hover:text-white shrink-0"
            title={isExpanded ? t('inspector.collapse') : t('inspector.expand')}
            aria-label={isExpanded ? t('inspector.collapse') : t('inspector.expand')}
          >
            {isExpanded ? (
              <ChevronDown className="w-3.5 h-3.5" />
            ) : (
              <ChevronRight className="w-3.5 h-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={() =>
              setExpandedLayerId(isExpanded ? null : layer.id)
            }
            className="flex-1 min-w-0 text-left"
          >
            <div className="text-[11px] font-medium text-white/90 truncate flex items-center gap-1">
              <span className="font-mono text-[9px] text-sky-300/80">
                L{index + 1}
              </span>
              <span className="truncate">
                {getSceneShortName(layer.scene)}
              </span>
            </div>
            <div className="text-[9px] font-mono text-glyph-muted truncate">
              {getBlendShortName(layer.blendMode)} ·{' '}
              {Math.round(layer.opacity * 100)}%
              {dimmedBySolo ? ' · MUTED' : ''}
            </div>
          </button>

          {/* Eye Visibility Toggle */}
          <button
            type="button"
            onClick={() =>
              handleUpdateLayer(layer.id, { enabled: !layer.enabled })
            }
            title={layer.enabled ? t('inspector.hideLayer') : t('inspector.showLayer')}
            aria-label={layer.enabled ? t('inspector.hideLayer') : t('inspector.showLayer')}
            className={`p-1 rounded-md border transition-colors shrink-0 ${
              layer.enabled
                ? 'bg-sky-500/20 border-sky-400/40 text-sky-200'
                : 'bg-white/[0.03] border-white/10 text-glyph-muted hover:text-white/70'
            }`}
          >
            {layer.enabled ? (
              <Eye className="w-3 h-3" />
            ) : (
              <EyeOff className="w-3 h-3" />
            )}
          </button>

          {/* Solo (S) Toggle */}
          <button
            type="button"
            aria-pressed={layer.solo}
            aria-label={t('inspector.soloLayer')}
            onClick={() => handleToggleSolo(layer.id)}
            title={layer.solo ? t('inspector.unsolo') : t('inspector.soloThis')}
            className={`w-5 h-5 rounded-md border font-mono text-[10px] font-bold flex items-center justify-center transition-colors shrink-0 ${
              layer.solo
                ? 'bg-amber-400/30 border-amber-300/70 text-amber-100'
                : 'bg-white/[0.03] border-white/10 text-glyph-muted hover:text-amber-200'
            }`}
          >
            S
          </button>

          {/* Reorder Up / Down */}
          <div className="flex flex-col shrink-0">
            <button
              type="button"
              disabled={index === 0}
              onClick={() => handleMoveLayer(index, -1)}
              title={t('inspector.moveUp')}
              aria-label={t('inspector.moveUp')}
              className="p-0.5 text-white/55 hover:text-white disabled:opacity-25 leading-none"
            >
              <ChevronUp className="w-2.5 h-2.5" />
            </button>
            <button
              type="button"
              disabled={index === layerCount - 1}
              onClick={() => handleMoveLayer(index, 1)}
              title={t('inspector.moveDown')}
              aria-label={t('inspector.moveDown')}
              className="p-0.5 text-white/55 hover:text-white disabled:opacity-25 leading-none"
            >
              <ChevronDown className="w-2.5 h-2.5" />
            </button>
          </div>

          {/* Delete Layer */}
          <button
            type="button"
            onClick={() => handleDeleteLayer(layer.id)}
            title={t('inspector.deleteLayer')}
            aria-label={t('inspector.deleteLayer')}
            className="p-1 rounded-md text-glyph-muted hover:text-red-300 hover:bg-red-500/15 transition-colors shrink-0"
          >
            <Trash2 className="w-3 h-3" />
          </button>
        </div>

        {/* Expandable Per-Layer Controls */}
        {isExpanded && (
          <div className="px-2.5 pb-2.5 pt-2 border-t border-white/10 space-y-2.5">
            <div className="space-y-1">
              <label
                htmlFor={`layer-src-${layer.id}`}
                className="text-[10px] font-mono text-white/60"
              >
                {t('inspector.layerSourceN', { n: index + 1 })}
              </label>
              <select
                id={`layer-src-${layer.id}`}
                value={layer.scene}
                onChange={(e) =>
                  handleUpdateLayer(layer.id, {
                    scene: e.target.value as SceneId,
                    name: `Layer ${index + 1} · ${getSceneShortName(
                      e.target.value as SceneId
                    )}`,
                  })
                }
                className="w-full bg-black border border-white/15 rounded-lg px-2 py-1.5 text-[11px] font-mono text-sky-200 focus:outline-none"
              >
                {availableScenes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {dataText('scene', s.id, 'name', s.name)}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <span
                id={`layer-blend-${layer.id}`}
                className="block text-[10px] font-mono text-white/60"
              >
                Blend Mode
              </span>
              <div
                role="group"
                aria-labelledby={`layer-blend-${layer.id}`}
                className="grid grid-cols-3 gap-1"
              >
                {BLEND_MODES.map((bm) => (
                  <button
                    key={bm.id}
                    type="button"
                    aria-pressed={layer.blendMode === bm.id}
                    onClick={() =>
                      handleUpdateLayer(layer.id, {
                        blendMode: bm.id as BlendModeId,
                      })
                    }
                    className={`py-1 px-1.5 rounded-md text-[10px] font-mono border transition-colors ${
                      layer.blendMode === bm.id
                        ? 'bg-sky-500/25 border-sky-400/60 text-white'
                        : 'bg-black/60 border-white/10 text-white/60 hover:text-white'
                    }`}
                  >
                    {bm.name}
                  </button>
                ))}
              </div>
            </div>

            <SliderRow
              label={t('inspector.opacity')}
              value={layer.opacity}
              min={0.05}
              max={1}
              step={0.05}
              defaultValue={0.65}
              display={`${Math.round(layer.opacity * 100)}%`}
              onChange={(opacity) =>
                handleUpdateLayer(layer.id, { opacity })
              }
            />
            <SliderRow
              label={t('inspector.scale')}
              value={layer.scale}
              min={0.4}
              max={2.5}
              step={0.05}
              defaultValue={1.0}
              display={`${layer.scale.toFixed(2)}x`}
              onChange={(scale) => handleUpdateLayer(layer.id, { scale })}
            />
            <SliderRow
              label={t('inspector.speedShort')}
              value={layer.speed}
              min={0.1}
              max={3.0}
              step={0.05}
              defaultValue={1.0}
              display={`${layer.speed.toFixed(2)}x`}
              onChange={(speed) => handleUpdateLayer(layer.id, { speed })}
            />
          </div>
        )}
      </div>
  );
};
