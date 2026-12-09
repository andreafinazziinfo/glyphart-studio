import React from 'react';
import { Code2, Layers, Plus } from 'lucide-react';
import type { StudioConfig } from '../../types/studio';
import { useI18n } from '../../i18n/i18n';
import { LayerRow } from './LayerRow';
import { LegacyOverlayPanel } from './LegacyOverlayPanel';
import { MAX_OVERLAY_LAYERS, getSceneShortName } from './constants';
import type { LayerStack } from './useLayerStack';

interface LayerStackPanelProps {
  config: StudioConfig;
  onChange: (patch: Partial<StudioConfig>) => void;
  onOpenGlslLab?: () => void;
  stack: LayerStack;
}

/** N-Layer compositor (base plus up to 5 overlay layers), the legacy overlay fallback and the GLSL lab entry point. */
export const LayerStackPanel: React.FC<LayerStackPanelProps> = ({ config, onChange, onOpenGlslLab, stack }) => {
  const { t } = useI18n();
  const {
    layers,
    hasSoloLayer,
    expandedLayerId,
    setExpandedLayerId,
    handleConvertLegacyToStack,
    handleAddLayer,
    handleUpdateLayer,
    handleToggleSolo,
    handleMoveLayer,
    handleDeleteLayer,
  } = stack;

  return (
    <>
    {/* v5.5 Full N-Layer Compositor Stack (Base + up to 5 Overlay Layers) */}
    <div className="pt-3 border-t border-white/10 space-y-2.5">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[10px] uppercase tracking-wider text-sky-300 flex items-center gap-1.5">
          <Layers className="w-3.5 h-3.5" />
          <span>N-Layer Compositor</span>
        </span>
        <span className="text-[9px] font-mono px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-200 border border-sky-400/30">
          {layers.length}/{MAX_OVERLAY_LAYERS} · BASE+5
        </span>
      </div>

      {/* Base Layer Readout */}
      <div className="px-2.5 py-1.5 rounded-lg bg-white/[0.025] border border-white/10 flex items-center justify-between gap-2 text-[10px] font-mono">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="px-1.5 py-0.5 rounded bg-white/10 text-white/80 text-[9px] shrink-0">
            BASE
          </span>
          <span className="text-white/75 truncate">{getSceneShortName(config.scene)}</span>
        </div>
        <span className="text-glyph-muted text-[9px] shrink-0">100%</span>
      </div>

      {/* N-Layer Stack List */}
      {layers.length > 0 && (
        <div className="space-y-1.5">
        {layers.map((layer, index) => (
          <LayerRow
            key={layer.id}
            layer={layer}
            index={index}
            layerCount={layers.length}
            isExpanded={expandedLayerId === layer.id}
            dimmedBySolo={hasSoloLayer && !layer.solo}
            setExpandedLayerId={setExpandedLayerId}
            handleUpdateLayer={handleUpdateLayer}
            handleToggleSolo={handleToggleSolo}
            handleMoveLayer={handleMoveLayer}
            handleDeleteLayer={handleDeleteLayer}
          />
        ))}
        </div>
      )}

      <LegacyOverlayPanel
        config={config}
        onChange={onChange}
        layerCount={layers.length}
        handleConvertLegacyToStack={handleConvertLegacyToStack}
      />

      {/* Add Layer Button (up to 5 Overlay Layers) */}
      <button
        type="button"
        disabled={layers.length >= MAX_OVERLAY_LAYERS}
        onClick={handleAddLayer}
        className="w-full py-2 px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 disabled:opacity-35 disabled:hover:bg-sky-500/15 border border-sky-400/35 text-[11px] font-mono text-sky-100 flex items-center justify-center gap-1.5 transition-colors"
      >
        <Plus className="w-3.5 h-3.5 text-sky-300" />
        <span>
          {layers.length >= MAX_OVERLAY_LAYERS
            ? t('inspector.layerLimit', { max: MAX_OVERLAY_LAYERS })
            : t('inspector.addLayer', { max: MAX_OVERLAY_LAYERS })}
        </span>
      </button>

      {onOpenGlslLab && (
        <button
          type="button"
          onClick={onOpenGlslLab}
          className="w-full py-2 px-3 rounded-xl bg-gradient-to-r from-purple-500/20 to-sky-500/20 hover:from-purple-500/30 hover:to-sky-500/30 border border-purple-400/35 text-xs font-mono text-white flex items-center justify-center gap-2 transition-colors"
        >
          <Code2 className="w-3.5 h-3.5 text-purple-300" />
          <span>
            {config.customShader.enabled
              ? t('inspector.glslActive')
              : t('inspector.openGlsl')}
          </span>
        </button>
      )}
    </div>
    </>
  );
};
