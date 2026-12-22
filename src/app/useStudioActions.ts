import { useShaderActions } from './useShaderActions';
import { useProjectIO } from './useProjectIO';
import { useProjectScenesActions } from './useProjectScenesActions';
import { useMediaActions } from './useMediaActions';
import { useSceneAssetActions } from './useSceneAssetActions';
import { useMidiActions } from './useMidiActions';
import { useExportActions } from './useExportActions';
import { useTimelineActions } from './useTimelineActions';
import { useSequencePlayback } from './useSequencePlayback';
import { useKeyboardShortcuts } from './useKeyboardShortcuts';
import { useStudioAutomation } from './useStudioAutomation';
import type { StudioRuntime } from './useStudioRuntime';

/**
 * Wires the per-domain action hooks of the studio (Piano v10 Q7: moved verbatim out of `App`, which
 * keeps only the layout). The hooks are called in the same order as before, so their effects (global
 * shortcuts, automation bridge) are registered in the same order.
 */
export function useStudioActions(runtime: StudioRuntime) {
  const { stores } = runtime;
  const shader = useShaderActions(runtime);
  const project = useProjectIO(runtime, shader);
  const media = useMediaActions(runtime);
  const midi = useMidiActions(runtime);
  const assets = useSceneAssetActions(runtime, {
    loadGlyphFile: project.loadGlyphFile,
    audioFile: media.sidebar.onAudioFile,
    mediaFile: media.sidebar.onMediaFile,
  });
  const exports = useExportActions(runtime);
  const timeline = useTimelineActions(runtime);
  const { undo, redo } = stores.config.actions;
  useKeyboardShortcuts(stores, {
    save: project.saveGlyphProject,
    undo,
    redo,
    updateConfig: runtime.updateConfig,
  });
  useStudioAutomation(runtime, { shader, project, assets, exports });
  const scenes = useProjectScenesActions(runtime, shader, project);
  const toggleSequence = useSequencePlayback(runtime, exports);
  return { shader, project, media, midi, assets, exports, timeline, scenes, toggleSequence };
}
