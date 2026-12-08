import { BLEND_MODES, SCENES } from '../../data/presets';
import type { AudioTarget, BlendModeId, SceneId } from '../../types/studio';

/** Audio routing targets; labels come from the catalogue (`inspector.audioTarget.<id>`). */
export const AUDIO_TARGETS: readonly AudioTarget[] = ['none', 'intensity', 'bloom', 'glitch', 'rgbSplit', 'scale', 'kaleidoscope'];

export const MAX_OVERLAY_LAYERS = 5;

export const COMPOSITOR_SCENES = SCENES.filter(
  (s) => s.id !== 'model_3d' && s.id !== 'media_upload'
);

export const DEFAULT_LAYER_SCENE_CYCLE: SceneId[] = [
  'kinetic_text',
  'ribbons',
  'curl_aurora',
  'topo_waves',
  'sdf_torus',
];

export function getSceneShortName(id: SceneId): string {
  return SCENES.find((s) => s.id === id)?.name ?? id;
}

export function getBlendShortName(id: BlendModeId): string {
  return BLEND_MODES.find((b) => b.id === id)?.name ?? id;
}
