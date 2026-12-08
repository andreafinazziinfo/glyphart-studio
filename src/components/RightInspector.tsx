import React, { useId, useRef, useState } from 'react';
import { handleRovingKeyDown } from './ui/roving';
import {
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Code2,
  Eye,
  EyeOff,
  Layers,
  Palette,
  Plus,
  RotateCcw,
  Sliders,
  Sparkles,
  Terminal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ASCII_FONTS,
  ASCII_RAMPS,
  BLEND_MODES,
  DEFAULT_CONFIG,
  PALETTE_PRESETS,
  RENDER_STYLES,
  SCENES,
} from '../data/presets';
import {
  AsciiFontId,
  AsciiRampId,
  AudioTarget,
  BlendModeId,
  CompositorLayer,
  InspectorTab,
  RenderStyleId,
  SceneId,
  StudioConfig,
} from '../types/studio';
import { useI18n } from '../i18n/i18n';
import { dataText } from '../i18n/dataText';

interface RightInspectorProps {
  config: StudioConfig;
  onChange: (patch: Partial<StudioConfig>) => void;
  onReset: () => void;
  onUploadCustomFont?: (file: File) => void;
  onClearCustomFont?: () => void;
  onOpenGlslLab?: () => void;
}

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  defaultValue?: number;
  display?: string;
  onChange: (val: number) => void;
}

const SliderRow: React.FC<SliderRowProps> = ({
  label,
  value,
  min,
  max,
  step,
  defaultValue,
  display,
  onChange,
}) => {
  const { t } = useI18n();
  const inputId = useId();
  const canReset = defaultValue !== undefined;
  const isModified = canReset && Math.abs(value - defaultValue) > step * 0.25;

  return (
    <div className="space-y-1.5 group">
      <div className="flex items-center justify-between text-[11px] gap-2">
        <label
          htmlFor={inputId}
          onDoubleClick={() => {
            if (canReset) onChange(defaultValue);
          }}
          title={
            canReset
              ? t('inspector.resetHint', { value: defaultValue.toFixed(step < 1 ? 2 : 0) })
              : undefined
          }
          className={`inline-flex items-center gap-1.5 select-none transition-colors ${
            canReset
              ? 'text-white/75 hover:text-sky-200 cursor-pointer'
              : 'text-white/70'
          }`}
        >
          <span>{label}</span>
          {isModified && (
            <span
              className="w-1.5 h-1.5 rounded-full bg-sky-400/80 shrink-0"
              aria-hidden="true"
            />
          )}
          {canReset && (
            <span
              aria-hidden="true"
              className="opacity-0 group-hover:opacity-100 text-[9px] font-mono text-sky-300/75 transition-opacity"
            >
              ↺ 2×
            </span>
          )}
        </label>
        <span className="font-mono text-sky-300 tabular-nums shrink-0">
          {display ?? value.toFixed(step < 1 ? 2 : 0)}
        </span>
      </div>
      <input
        id={inputId}
        type="range"
        aria-valuetext={display ?? value.toFixed(step < 1 ? 2 : 0)}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="studio-slider"
      />
    </div>
  );
};

interface ToggleRowProps {
  label: string;
  hint?: string;
  badge?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

const ToggleRow: React.FC<ToggleRowProps> = ({ label, hint, badge, checked, onChange }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="w-full flex items-center justify-between gap-3 py-2 px-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.07] transition-colors text-left"
  >
    <div className="min-w-0">
      <div className="text-xs text-white/90 font-medium flex items-center gap-1.5">
        <span className="truncate">{label}</span>
        {badge && (
          <span className="px-1 py-0.5 rounded bg-amber-500/15 border border-amber-400/30 font-mono text-[8px] uppercase text-amber-200 shrink-0">
            {badge}
          </span>
        )}
      </div>
      {hint && <div className="text-[10px] text-glyph-muted truncate">{hint}</div>}
    </div>
    <div
      className={`w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 ${
        checked ? 'bg-sky-500' : 'bg-white/15'
      }`}
    >
      <div
        className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-4' : 'translate-x-0'
        }`}
      />
    </div>
  </button>
);

/** Audio routing targets; labels come from the catalogue (`inspector.audioTarget.<id>`). */
const AUDIO_TARGETS: readonly AudioTarget[] = ['none', 'intensity', 'bloom', 'glitch', 'rgbSplit', 'scale', 'kaleidoscope'];

const MAX_OVERLAY_LAYERS = 5;

const COMPOSITOR_SCENES = SCENES.filter(
  (s) => s.id !== 'model_3d' && s.id !== 'media_upload'
);

const DEFAULT_LAYER_SCENE_CYCLE: SceneId[] = [
  'kinetic_text',
  'ribbons',
  'curl_aurora',
  'topo_waves',
  'sdf_torus',
];

function getSceneShortName(id: SceneId): string {
  return SCENES.find((s) => s.id === id)?.name ?? id;
}

function getBlendShortName(id: BlendModeId): string {
  return BLEND_MODES.find((b) => b.id === id)?.name ?? id;
}

export const RightInspector: React.FC<RightInspectorProps> = ({
  config,
  onChange,
  onReset,
  onUploadCustomFont,
  onClearCustomFont,
  onOpenGlslLab,
}) => {
  const { t } = useI18n();
  const [tab, setTab] = useState<InspectorTab>('ascii');
  const [expandedLayerId, setExpandedLayerId] = useState<string | null>(null);
  const fontInputRef = useRef<HTMLInputElement | null>(null);

  const tabs: { id: InspectorTab; label: string; icon: React.ReactNode }[] = [
    { id: 'scene', label: t('inspector.tabScene'), icon: <Sliders className="w-3.5 h-3.5" /> },
    { id: 'ascii', label: t('inspector.tabStyle'), icon: <Terminal className="w-3.5 h-3.5" /> },
    { id: 'color', label: t('inspector.tabColor'), icon: <Palette className="w-3.5 h-3.5" /> },
    { id: 'fx', label: 'VFX', icon: <Sparkles className="w-3.5 h-3.5" /> },
  ];

  const handleColorStop = (index: 0 | 1 | 2 | 3, value: string) => {
    const next: [string, string, string, string] = [...config.colors];
    next[index] = value;
    onChange({ colors: next, paletteId: 'custom', colorMode: 'palette' });
  };

  // N-Layer Stack helpers (syncs legacy config.overlay so HUD/exporters stay consistent)
  const layers = config.layers ?? [];
  const hasSoloLayer = layers.some((l) => Boolean(l.solo));

  const commitLayers = (nextLayers: CompositorLayer[]) => {
    const soloed = nextLayers.filter((l) => l.solo && l.enabled);
    const active = soloed.length > 0 ? soloed : nextLayers.filter((l) => l.enabled);
    const primary = active[0];
    onChange({
      layers: nextLayers,
      overlay: primary
        ? {
            enabled: true,
            scene: primary.scene,
            opacity: primary.opacity,
            blendMode: primary.blendMode,
            scale: primary.scale,
            speed: primary.speed,
          }
        : {
            ...config.overlay,
            enabled: false,
          },
    });
  };

  const makeLayerFromLegacyOverlay = (): CompositorLayer => ({
    id: `layer_${Date.now()}_0`,
    name: `Layer 1 · ${getSceneShortName(config.overlay.scene)}`,
    enabled: true,
    solo: false,
    scene: config.overlay.scene,
    opacity: config.overlay.opacity,
    blendMode: config.overlay.blendMode,
    scale: config.overlay.scale,
    speed: config.overlay.speed,
  });

  const handleConvertLegacyToStack = () => {
    const seeded = makeLayerFromLegacyOverlay();
    commitLayers([seeded]);
    setExpandedLayerId(seeded.id);
  };

  const handleAddLayer = () => {
    if (layers.length >= MAX_OVERLAY_LAYERS) return;
    const baseList: CompositorLayer[] =
      layers.length === 0 && config.overlay.enabled ? [makeLayerFromLegacyOverlay()] : [...layers];
    if (baseList.length >= MAX_OVERLAY_LAYERS) {
      commitLayers(baseList);
      setExpandedLayerId(baseList[baseList.length - 1].id);
      return;
    }

    const usedScenes = new Set<SceneId>([config.scene, ...baseList.map((l) => l.scene)]);
    const nextScene =
      DEFAULT_LAYER_SCENE_CYCLE.find((s) => !usedScenes.has(s)) ??
      DEFAULT_LAYER_SCENE_CYCLE[baseList.length % DEFAULT_LAYER_SCENE_CYCLE.length];

    const newLayer: CompositorLayer = {
      id: `layer_${Date.now()}_${baseList.length + 1}`,
      name: `Layer ${baseList.length + 1}`,
      enabled: true,
      solo: false,
      scene: nextScene,
      opacity: 0.65,
      blendMode: baseList.length === 0 ? 'screen' : 'add',
      scale: 1.0,
      speed: 1.0,
    };

    const nextLayers = [...baseList, newLayer];
    commitLayers(nextLayers);
    setExpandedLayerId(newLayer.id);
  };

  const handleUpdateLayer = (id: string, patch: Partial<CompositorLayer>) => {
    const nextLayers = layers.map((l) => (l.id === id ? { ...l, ...patch } : l));
    commitLayers(nextLayers);
  };

  const handleToggleSolo = (id: string) => {
    const nextLayers = layers.map((l) => {
      if (l.id !== id) return l;
      const nextSolo = !l.solo;
      return { ...l, solo: nextSolo, enabled: nextSolo ? true : l.enabled };
    });
    commitLayers(nextLayers);
  };

  const handleMoveLayer = (index: number, delta: -1 | 1) => {
    const target = index + delta;
    if (target < 0 || target >= layers.length) return;
    const nextLayers = [...layers];
    const [moved] = nextLayers.splice(index, 1);
    nextLayers.splice(target, 0, moved);
    commitLayers(nextLayers);
  };

  const handleDeleteLayer = (id: string) => {
    const nextLayers = layers.filter((l) => l.id !== id);
    if (expandedLayerId === id) setExpandedLayerId(null);
    commitLayers(nextLayers);
  };

  const isAsciiStyle = config.renderStyle === 'ascii';
  const activeStyleMeta = RENDER_STYLES.find((st) => st.id === config.renderStyle);

  return (
    <aside aria-label={t('inspector.aside')} className="w-72 shrink-0 border-l border-white/10 bg-[#05060a]/95 backdrop-blur-xl flex flex-col h-full overflow-hidden">
      <div
        role="tablist"
        aria-label={t('inspector.sections')}
        onKeyDown={(e) => handleRovingKeyDown(e, { selector: '[role="tab"]', activate: true })}
        className="p-2 border-b border-white/10 grid grid-cols-4 gap-1"
      >
        {tabs.map((t) => {
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              role="tab"
              id={`inspector-tab-${t.id}`}
              aria-selected={active}
              aria-controls="inspector-tabpanel"
              tabIndex={active ? 0 : -1}
              onClick={() => setTab(t.id)}
              className={`py-2 rounded-lg flex flex-col items-center justify-center gap-1 text-[10px] font-mono transition-all ${
                active
                  ? 'bg-sky-500/20 text-white border border-sky-400/40'
                  : 'text-glyph-muted hover:text-white/85 hover:bg-white/5 border border-transparent'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      <div
        role="tabpanel"
        id="inspector-tabpanel"
        aria-labelledby={`inspector-tab-${tab}`}
        className="flex-1 overflow-y-auto studio-scroll p-4 space-y-4"
      >
        {tab === 'scene' && (
          <>
            <SliderRow
              label={t('inspector.speed')}
              value={config.speed}
              min={0.1}
              max={2.5}
              step={0.05}
              defaultValue={DEFAULT_CONFIG.speed}
              display={`${config.speed.toFixed(2)}x`}
              onChange={(speed) => onChange({ speed })}
            />
            <SliderRow
              label={t('inspector.amplitude')}
              value={config.intensity}
              min={0.3}
              max={2.0}
              step={0.05}
              defaultValue={DEFAULT_CONFIG.intensity}
              onChange={(intensity) => onChange({ intensity })}
            />
            <SliderRow
              label={t('inspector.scale3d')}
              value={config.scale}
              min={0.5}
              max={2.0}
              step={0.05}
              defaultValue={DEFAULT_CONFIG.scale}
              onChange={(scale) => onChange({ scale })}
            />
            <ToggleRow
              label={t('inspector.orbit')}
              hint={t('inspector.orbitHint')}
              checked={config.interactive}
              onChange={(interactive) => onChange({ interactive })}
            />
            <ToggleRow
              label={t('inspector.loop')}
              hint={t('inspector.loopHint')}
              checked={config.seamlessLoop}
              onChange={(seamlessLoop) => onChange({ seamlessLoop })}
            />
            {config.seamlessLoop && (
              <SliderRow
                label={t('inspector.loopDuration')}
                value={config.loopDuration}
                min={2}
                max={16}
                step={0.5}
                defaultValue={DEFAULT_CONFIG.loopDuration}
                display={`${config.loopDuration.toFixed(1)}s`}
                onChange={(loopDuration) => onChange({ loopDuration })}
              />
            )}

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
                  {layers.map((layer, index) => {
                    const isExpanded = expandedLayerId === layer.id;
                    const dimmedBySolo = hasSoloLayer && !layer.solo;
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
                              disabled={index === layers.length - 1}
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
                  })}
                </div>
              )}

              {/* Legacy 2-Layer Overlay (shown seamlessly when layers.length === 0) */}
              {layers.length === 0 && (
                <>
                  <ToggleRow
                    label={t('inspector.overlayEnable')}
                    hint={t('inspector.overlayHint')}
                    checked={config.overlay.enabled}
                    onChange={(enabled) =>
                      onChange({ overlay: { ...config.overlay, enabled } })
                    }
                  />
                  {config.overlay.enabled && (
                    <div className="space-y-2.5 p-2.5 rounded-xl bg-sky-500/[0.05] border border-sky-400/20">
                      <button
                        type="button"
                        onClick={handleConvertLegacyToStack}
                        className="w-full py-1.5 px-2.5 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/40 text-[10px] font-mono text-purple-100 flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <Layers className="w-3 h-3 text-purple-300" />
                        <span>{t('inspector.convertStack')}</span>
                      </button>

                      <div className="space-y-1">
                        <label
                          htmlFor="overlay-src"
                          className="text-[10px] font-mono text-white/60"
                        >
                          {t('inspector.layer2Source')}
                        </label>
                        <select
                          id="overlay-src"
                          value={config.overlay.scene}
                          onChange={(e) =>
                            onChange({
                              overlay: { ...config.overlay, scene: e.target.value as SceneId },
                            })
                          }
                          className="w-full bg-black border border-white/15 rounded-lg px-2 py-1.5 text-[11px] font-mono text-sky-200 focus:outline-none"
                        >
                          {COMPOSITOR_SCENES.map((s) => (
                            <option key={s.id} value={s.id}>
                              {dataText('scene', s.id, 'name', s.name)}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="space-y-1">
                        <span id="overlay-blend" className="block text-[10px] font-mono text-white/60">
                          Blend Mode
                        </span>
                        <div role="group" aria-labelledby="overlay-blend" className="grid grid-cols-3 gap-1">
                          {BLEND_MODES.map((bm) => (
                            <button
                              key={bm.id}
                              type="button"
                              aria-pressed={config.overlay.blendMode === bm.id}
                              onClick={() =>
                                onChange({
                                  overlay: {
                                    ...config.overlay,
                                    blendMode: bm.id as BlendModeId,
                                  },
                                })
                              }
                              className={`py-1 px-1.5 rounded-md text-[10px] font-mono border transition-colors ${
                                config.overlay.blendMode === bm.id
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
                        label={t('inspector.layer2Opacity')}
                        value={config.overlay.opacity}
                        min={0.05}
                        max={1}
                        step={0.05}
                        defaultValue={DEFAULT_CONFIG.overlay.opacity}
                        display={`${Math.round(config.overlay.opacity * 100)}%`}
                        onChange={(opacity) =>
                          onChange({ overlay: { ...config.overlay, opacity } })
                        }
                      />
                      <SliderRow
                        label={t('inspector.layer2Scale')}
                        value={config.overlay.scale}
                        min={0.4}
                        max={2.4}
                        step={0.05}
                        defaultValue={DEFAULT_CONFIG.overlay.scale}
                        display={`${config.overlay.scale.toFixed(2)}x`}
                        onChange={(scale) =>
                          onChange({ overlay: { ...config.overlay, scale } })
                        }
                      />
                      <SliderRow
                        label={t('inspector.layer2Speed')}
                        value={config.overlay.speed}
                        min={0.1}
                        max={2.5}
                        step={0.05}
                        defaultValue={DEFAULT_CONFIG.overlay.speed}
                        display={`${config.overlay.speed.toFixed(2)}x`}
                        onChange={(speed) =>
                          onChange({ overlay: { ...config.overlay, speed } })
                        }
                      />
                    </div>
                  )}
                </>
              )}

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

            {/* No-Code Geometry Modifiers */}
            <div className="pt-3 border-t border-white/10 space-y-3">
              <div className="font-mono text-[10px] uppercase tracking-wider text-sky-300">
                {t('inspector.modifiers')}
              </div>
              <SliderRow
                label="Wave Warp"
                value={config.waveWarp}
                min={0}
                max={1}
                step={0.04}
                defaultValue={DEFAULT_CONFIG.waveWarp}
                display={`${Math.round(config.waveWarp * 100)}%`}
                onChange={(waveWarp) => onChange({ waveWarp })}
              />
              <SliderRow
                label={t('inspector.kaleidoscope')}
                value={config.kaleidoscope}
                min={0}
                max={10}
                step={1}
                defaultValue={DEFAULT_CONFIG.kaleidoscope}
                display={config.kaleidoscope < 2 ? 'Off' : `${config.kaleidoscope}x`}
                onChange={(kaleidoscope) => onChange({ kaleidoscope })}
              />
              <SliderRow
                label={t('inspector.twist')}
                value={config.twist}
                min={-2}
                max={2}
                step={0.05}
                defaultValue={DEFAULT_CONFIG.twist}
                onChange={(twist) => onChange({ twist })}
              />
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  aria-pressed={config.mirrorX}
                  onClick={() => onChange({ mirrorX: !config.mirrorX })}
                  className={`py-1.5 rounded-lg border text-[11px] font-mono ${
                    config.mirrorX
                      ? 'bg-sky-500/20 border-sky-400/50 text-white'
                      : 'bg-white/[0.03] border-white/10 text-white/60'
                  }`}
                >
                  {t('inspector.mirrorX')}
                </button>
                <button
                  type="button"
                  aria-pressed={config.mirrorY}
                  onClick={() => onChange({ mirrorY: !config.mirrorY })}
                  className={`py-1.5 rounded-lg border text-[11px] font-mono ${
                    config.mirrorY
                      ? 'bg-purple-500/20 border-purple-400/50 text-white'
                      : 'bg-white/[0.03] border-white/10 text-white/60'
                  }`}
                >
                  {t('inspector.mirrorY')}
                </button>
              </div>
            </div>

            {/* Audio FFT Routing Matrix */}
            <div className="pt-3 border-t border-white/10 space-y-2.5">
              <div className="font-mono text-[10px] uppercase tracking-wider text-purple-300">
                Audio FFT Routing Matrix
              </div>
              <SliderRow
                label={t('inspector.audioSensitivity')}
                value={config.audioGain}
                min={0.3}
                max={3.0}
                step={0.1}
                defaultValue={DEFAULT_CONFIG.audioGain}
                display={`${config.audioGain.toFixed(1)}x`}
                onChange={(audioGain) => onChange({ audioGain })}
              />
              {(['bass', 'mid', 'treble'] as const).map((band) => (
                <div key={band} className="flex items-center justify-between gap-2 text-[11px]">
                  <span className="font-mono uppercase text-white/65">{band}</span>
                  <select
                    aria-label={t('inspector.audioDestination', { band })}
                    value={config.audioRouting[band]}
                    onChange={(e) =>
                      onChange({
                        audioRouting: {
                          ...config.audioRouting,
                          [band]: e.target.value as AudioTarget,
                        },
                      })
                    }
                    className="bg-black border border-white/15 rounded-lg px-2 py-1 text-[11px] font-mono text-sky-200 focus:outline-none"
                  >
                    {AUDIO_TARGETS.map((target) => (
                      <option key={target} value={target}>
                        {t(`inspector.audioTarget.${target}`)}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </>
        )}

        {tab === 'ascii' && (
          <>
            {/* v4.0 Multi-Style Engine Selector */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-white/75 font-medium">{t('inspector.styleEngine')}</span>
                <span className="font-mono text-[9px] text-sky-300">{t('inspector.fiveStyles')}</span>
              </div>
              <div className="grid grid-cols-1 gap-1.5">
                {RENDER_STYLES.map((st) => {
                  const active = config.renderStyle === st.id;
                  return (
                    <button
                      key={st.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() => onChange({ renderStyle: st.id as RenderStyleId })}
                      className={`px-2.5 py-2 rounded-xl text-left border transition-all flex items-center justify-between gap-2 ${
                        active
                          ? 'bg-sky-500/20 border-sky-400/55 text-white shadow-[0_0_16px_rgba(56,189,248,0.12)]'
                          : 'bg-white/[0.025] border-white/10 text-white/65 hover:text-white hover:border-white/20'
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="text-[11px] font-semibold truncate">{st.name}</div>
                        <div className="text-[9px] text-glyph-muted truncate">{dataText('renderStyle', st.id, 'desc', st.desc)}</div>
                      </div>
                      <span
                        className={`px-1.5 py-0.5 rounded font-mono text-[9px] shrink-0 ${
                          active ? 'bg-sky-400/25 text-sky-200' : 'bg-white/5 text-glyph-muted'
                        }`}
                      >
                        {st.tag}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <SliderRow
              label={t('inspector.cellSize')}
              value={config.cellSize}
              min={6}
              max={18}
              step={1}
              defaultValue={DEFAULT_CONFIG.cellSize}
              display={`${config.cellSize}px`}
              onChange={(cellSize) => onChange({ cellSize })}
            />

            {!isAsciiStyle && (
              <div className="px-2.5 py-2 rounded-xl bg-amber-500/[0.07] border border-amber-400/25 text-[10px] text-amber-100/85 flex items-center justify-between gap-2">
                <span className="leading-snug">
                  {t('inspector.nonAsciiBefore')} <strong className="font-mono">{activeStyleMeta?.name}</strong>{' '}
                  {t('inspector.nonAsciiAfter')}
                </span>
                <button
                  type="button"
                  onClick={() => onChange({ renderStyle: 'ascii' })}
                  className="px-1.5 py-0.5 rounded bg-amber-400/20 hover:bg-amber-400/35 border border-amber-300/40 font-mono text-[9px] text-amber-100 shrink-0"
                >
                  ASCII
                </button>
              </div>
            )}

            {/* ASCII-specific section: Font Selector + Ramp (dimmed when renderStyle !== 'ascii') */}
            <div
              className={`space-y-4 transition-opacity ${
                isAsciiStyle ? 'opacity-100' : 'opacity-45 hover:opacity-80'
              }`}
            >
              {/* Font Selector + Custom Font Upload (.ttf / .otf / .woff2) */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-[11px] gap-1.5">
                  <span className="text-white/70 flex items-center gap-1.5 min-w-0">
                    <span className="truncate">{t('inspector.font')}</span>
                    {!isAsciiStyle && (
                      <span className="px-1 py-0.5 rounded bg-amber-500/15 border border-amber-400/30 font-mono text-[8px] uppercase text-amber-200 shrink-0">
                        {t('inspector.asciiOnly')}
                      </span>
                    )}
                  </span>
                  {config.customFontName && onClearCustomFont && (
                    <button
                      type="button"
                      onClick={onClearCustomFont}
                      className="text-[10px] font-mono text-purple-300 hover:text-white flex items-center gap-0.5 shrink-0"
                    >
                      <X className="w-3 h-3" />
                      <span>{t('inspector.resetCustom')}</span>
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(Object.keys(ASCII_FONTS) as AsciiFontId[]).map((fid) => (
                    <button
                      key={fid}
                      type="button"
                      aria-pressed={config.fontId === fid && !config.customFontName}
                      onClick={() => onChange({ fontId: fid, customFontName: null })}
                      className={`px-2 py-1.5 rounded-lg text-[11px] border transition-colors ${
                        config.fontId === fid && !config.customFontName
                          ? 'bg-sky-500/20 border-sky-400/50 text-white'
                          : 'bg-white/[0.03] border-white/10 text-white/60 hover:text-white'
                      }`}
                    >
                      {ASCII_FONTS[fid].name}
                    </button>
                  ))}
                </div>
                {onUploadCustomFont && (
                  <div>
                    <input
                      ref={fontInputRef}
                      type="file"
                      accept=".ttf,.otf,.woff,.woff2"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) onUploadCustomFont(f);
                        e.target.value = '';
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => fontInputRef.current?.click()}
                      className={`w-full mt-1 py-2 px-2.5 rounded-lg border text-[11px] font-mono flex items-center justify-center gap-1.5 transition-colors ${
                        config.customFontName
                          ? 'bg-purple-500/20 border-purple-400/55 text-purple-100'
                          : 'bg-white/[0.03] hover:bg-white/[0.07] border-dashed border-white/20 text-white/75'
                      }`}
                    >
                      <Upload className="w-3.5 h-3.5 text-purple-300" />
                      <span className="truncate">
                        {config.customFontName
                          ? t('inspector.customFont', { name: config.customFontName })
                          : t('inspector.loadFont')}
                      </span>
                    </button>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-[11px] gap-1.5">
                  <span className="text-white/70 flex items-center gap-1.5 min-w-0">
                    <span className="truncate">{t('inspector.charset')}</span>
                    {!isAsciiStyle && (
                      <span className="px-1 py-0.5 rounded bg-amber-500/15 border border-amber-400/30 font-mono text-[8px] uppercase text-amber-200 shrink-0">
                        {t('inspector.asciiOnly')}
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-[9px] text-sky-300/80 shrink-0">
                    A-Z · 0-9 · @#
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(Object.keys(ASCII_RAMPS) as Exclude<AsciiRampId, 'custom'>[]).map((key) => {
                    const active = config.rampId === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-pressed={active}
                        onClick={() => onChange({ rampId: key })}
                        className={`px-2.5 py-2 rounded-lg text-left border transition-colors ${
                          active
                            ? 'bg-sky-500/20 border-sky-400/50 text-white'
                            : 'bg-white/[0.03] border-white/10 text-white/65 hover:text-white'
                        }`}
                      >
                        <div className="text-[11px] font-medium truncate">
                          {dataText('ramp', key, 'name', ASCII_RAMPS[key].name)}
                        </div>
                        <div className="font-mono text-[9px] text-sky-300/75 truncate mt-0.5">
                          {ASCII_RAMPS[key].preview}
                        </div>
                      </button>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => onChange({ rampId: 'custom' })}
                    className={`col-span-2 px-2.5 py-2 rounded-lg text-left border transition-colors ${
                      config.rampId === 'custom'
                        ? 'bg-purple-500/20 border-purple-400/50 text-white'
                        : 'bg-white/[0.03] border-white/10 text-white/65 hover:text-white'
                    }`}
                  >
                    <div className="text-[11px] font-medium">{t('inspector.customRamp')}</div>
                    <div className="font-mono text-[9px] text-purple-300/80 truncate mt-0.5">
                      {t('inspector.customRampHint')}
                    </div>
                  </button>
                </div>

                {config.rampId === 'custom' && (
                  <input aria-label={t('inspector.customRampLabel')}
                    type="text"
                    value={config.customRamp}
                    onChange={(e) => onChange({ customRamp: e.target.value })}
                    placeholder={t('inspector.customRampPlaceholder')}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-purple-400/40 font-mono text-xs text-white focus:outline-none"
                  />
                )}
              </div>
            </div>

            <div className="pt-2 border-t border-white/10 space-y-2.5">
              <div
                className={`space-y-2.5 transition-opacity ${
                  isAsciiStyle ? 'opacity-100' : 'opacity-45 hover:opacity-80'
                }`}
              >
                <ToggleRow
                  label="Sobel Edge Detection"
                  hint={t('inspector.sobelHint')}
                  badge={!isAsciiStyle ? t('inspector.asciiOnly') : undefined}
                  checked={config.edgeDetection}
                  onChange={(edgeDetection) => onChange({ edgeDetection })}
                />
                {config.edgeDetection && (
                  <SliderRow
                    label={t('inspector.edgeThreshold')}
                    value={config.edgeThreshold}
                    min={0.08}
                    max={0.65}
                    step={0.02}
                    defaultValue={DEFAULT_CONFIG.edgeThreshold}
                    onChange={(edgeThreshold) => onChange({ edgeThreshold })}
                  />
                )}
              </div>
              <ToggleRow
                label="ANSI Dual-Color BG"
                hint={t('inspector.ansiHint')}
                checked={config.ansiBg}
                onChange={(ansiBg) => onChange({ ansiBg })}
              />
              <SliderRow
                label={t('inspector.antiFlicker')}
                value={config.temporalSmooth}
                min={0}
                max={0.85}
                step={0.05}
                defaultValue={DEFAULT_CONFIG.temporalSmooth}
                display={`${Math.round(config.temporalSmooth * 100)}%`}
                onChange={(temporalSmooth) => onChange({ temporalSmooth })}
              />
              <div
                className={`transition-opacity ${
                  config.renderStyle === 'atkinson' ? 'opacity-50 hover:opacity-85' : 'opacity-100'
                }`}
              >
                <ToggleRow
                  label="Bayer Dithering 4x4"
                  hint={
                    config.renderStyle === 'atkinson'
                      ? t('inspector.ditherAtkinson')
                      : t('inspector.ditherHint')
                  }
                  badge={config.renderStyle === 'atkinson' ? 'Auto' : undefined}
                  checked={config.dithering}
                  onChange={(dithering) => onChange({ dithering })}
                />
              </div>
              <ToggleRow
                label={t('inspector.invert')}
                checked={config.invert}
                onChange={(invert) => onChange({ invert })}
              />
            </div>
          </>
        )}

        {tab === 'color' && (
          <>
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-white/[0.04] border border-white/10">
              <button
                type="button"
                aria-pressed={config.colorMode === 'palette'}
                onClick={() => onChange({ colorMode: 'palette' })}
                className={`py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  config.colorMode === 'palette'
                    ? 'bg-sky-500/25 text-white border border-sky-400/40'
                    : 'text-white/55 hover:text-white'
                }`}
              >
                Palette 4-Stop
              </button>
              <button
                type="button"
                aria-pressed={config.colorMode === 'source'}
                onClick={() => onChange({ colorMode: 'source' })}
                className={`py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  config.colorMode === 'source'
                    ? 'bg-purple-500/25 text-white border border-purple-400/40'
                    : 'text-white/55 hover:text-white'
                }`}
              >
                {t('inspector.originalColor')}
              </button>
            </div>

            <div className="space-y-2">
              <div className="text-[11px] text-white/70">{t('inspector.palettes')}</div>
              <div className="space-y-1.5">
                {PALETTE_PRESETS.map((p) => {
                  const active = config.paletteId === p.id && config.colorMode === 'palette';
                  return (
                    <button
                      key={p.id}
                      type="button"
                      aria-pressed={active}
                      onClick={() =>
                        onChange({
                          paletteId: p.id,
                          colors: [...p.colors],
                          colorMode: 'palette',
                        })
                      }
                      className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border transition-all ${
                        active
                          ? 'bg-white/[0.08] border-sky-400/50 text-white'
                          : 'bg-white/[0.02] border-white/[0.07] text-white/70 hover:border-white/20'
                      }`}
                    >
                      <span className="text-xs font-medium">{dataText('palette', p.id, 'name', p.name)}</span>
                      <div className="flex items-center gap-1">
                        {p.colors.map((hex, i) => (
                          <span
                            key={i}
                            className="w-3.5 h-3.5 rounded-full border border-white/25"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2 pt-2 border-t border-white/10">
              <div className="text-[11px] text-white/70">{t('inspector.customStops')}</div>
              <div className="grid grid-cols-4 gap-2">
                {([t('inspector.stopShadow'), t('inspector.stopMid1'), t('inspector.stopMid2'), t('inspector.stopLight')] as const).map((label, idx) => (
                  <label
                    key={label}
                    className="flex flex-col items-center gap-1.5 p-2 rounded-xl bg-white/[0.03] border border-white/10 cursor-pointer hover:border-sky-400/40"
                  >
                    <input
                      type="color"
                      value={config.colors[idx]}
                      onChange={(e) => handleColorStop(idx as 0 | 1 | 2 | 3, e.target.value)}
                      className="w-7 h-7 rounded cursor-pointer bg-transparent border-0"
                    />
                    <span className="text-[9px] font-mono text-white/60">{label}</span>
                  </label>
                ))}
              </div>
            </div>

            <div className="space-y-4 pt-2 border-t border-white/10">
              <SliderRow
                label={t('inspector.contrast')}
                value={config.contrast}
                min={0.6}
                max={2.0}
                step={0.04}
                defaultValue={DEFAULT_CONFIG.contrast}
                onChange={(contrast) => onChange({ contrast })}
              />
              <SliderRow
                label={t('inspector.brightness')}
                value={config.brightness}
                min={-0.3}
                max={0.4}
                step={0.02}
                defaultValue={DEFAULT_CONFIG.brightness}
                onChange={(brightness) => onChange({ brightness })}
              />
            </div>
          </>
        )}

        {tab === 'fx' && (
          <>
            <div className="font-mono text-[10px] uppercase tracking-wider text-sky-300">
              Pro VFX Stack (Multi-Pass GPU)
            </div>
            <SliderRow
              label="Unreal Bloom (Multi-Pass)"
              value={config.bloom}
              min={0}
              max={1}
              step={0.04}
              defaultValue={DEFAULT_CONFIG.bloom}
              display={`${Math.round(config.bloom * 100)}%`}
              onChange={(bloom) => onChange({ bloom })}
            />
            <SliderRow
              label="Motion Trails / Afterimage"
              value={config.trails}
              min={0}
              max={0.92}
              step={0.02}
              defaultValue={DEFAULT_CONFIG.trails}
              display={`${Math.round(config.trails * 100)}%`}
              onChange={(trails) => onChange({ trails })}
            />
            <SliderRow
              label="Chromatic Aberration (RGB)"
              value={config.rgbSplit}
              min={0}
              max={1}
              step={0.04}
              defaultValue={DEFAULT_CONFIG.rgbSplit}
              display={`${Math.round(config.rgbSplit * 100)}%`}
              onChange={(rgbSplit) => onChange({ rgbSplit })}
            />
            <SliderRow
              label="ASCII Glitch / Row-Tear"
              value={config.glitch}
              min={0}
              max={1}
              step={0.04}
              defaultValue={DEFAULT_CONFIG.glitch}
              display={`${Math.round(config.glitch * 100)}%`}
              onChange={(glitch) => onChange({ glitch })}
            />
            <SliderRow
              label="GPU 3D Particle Field"
              value={config.particles}
              min={0}
              max={1}
              step={0.05}
              defaultValue={DEFAULT_CONFIG.particles}
              display={`${Math.round(config.particles * 100)}%`}
              onChange={(particles) => onChange({ particles })}
            />

            <div className="pt-2 border-t border-white/10 space-y-3">
              <SliderRow
                label="Surface Glow"
                value={config.glow}
                min={0}
                max={1}
                step={0.04}
                defaultValue={DEFAULT_CONFIG.glow}
                display={`${Math.round(config.glow * 100)}%`}
                onChange={(glow) => onChange({ glow })}
              />
              <SliderRow
                label="CRT Scanlines"
                value={config.scanlines}
                min={0}
                max={0.6}
                step={0.02}
                defaultValue={DEFAULT_CONFIG.scanlines}
                display={`${Math.round((config.scanlines / 0.6) * 100)}%`}
                onChange={(scanlines) => onChange({ scanlines })}
              />
              <SliderRow
                label={t('inspector.vignette')}
                value={config.vignette}
                min={0}
                max={0.8}
                step={0.04}
                defaultValue={DEFAULT_CONFIG.vignette}
                display={`${Math.round((config.vignette / 0.8) * 100)}%`}
                onChange={(vignette) => onChange({ vignette })}
              />
              <ToggleRow
                label={t('inspector.splitView')}
                hint={t('inspector.splitHint')}
                checked={config.splitView}
                onChange={(splitView) => onChange({ splitView })}
              />
              {config.splitView && (
                <SliderRow
                  label={t('inspector.splitPosition')}
                  value={config.splitPos}
                  min={0.05}
                  max={0.95}
                  step={0.01}
                  defaultValue={DEFAULT_CONFIG.splitPos}
                  display={`${Math.round(config.splitPos * 100)}%`}
                  onChange={(splitPos) => onChange({ splitPos })}
                />
              )}
            </div>
          </>
        )}
      </div>

      <div className="p-3 border-t border-white/10">
        <button
          type="button"
          onClick={onReset}
          disabled={JSON.stringify(config) === JSON.stringify(DEFAULT_CONFIG)}
          className="w-full py-2 px-3 rounded-xl bg-white/[0.04] hover:bg-white/[0.08] disabled:opacity-35 border border-white/10 text-xs font-mono text-white/75 flex items-center justify-center gap-2 transition-colors"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          <span>{t('inspector.resetDefault')}</span>
        </button>
      </div>
    </aside>
  );
};

