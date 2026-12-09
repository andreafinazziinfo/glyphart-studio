import { useState } from 'react';
import type { CompositorLayer, SceneId, StudioConfig } from '../../types/studio';
import {
  DEFAULT_LAYER_SCENE_CYCLE,
  MAX_OVERLAY_LAYERS,
  getSceneShortName,
} from './constants';

/** N-layer compositor state and handlers; every change also syncs the legacy `config.overlay`. */
export function useLayerStack(config: StudioConfig, onChange: (patch: Partial<StudioConfig>) => void) {
  const [expandedLayerId, setExpandedLayerId] = useState<string | null>(null);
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

  return {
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
  };
}

export type LayerStack = ReturnType<typeof useLayerStack>;
