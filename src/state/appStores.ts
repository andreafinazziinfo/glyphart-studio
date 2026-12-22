import { createContext, useContext } from 'react';
import { createAudioSlice, type AudioSlice } from './audioStore';
import { createConfigSlice, type ConfigSlice, type InitialConfigLoad } from './configStore';
import { createDepthSlice, type DepthSlice } from './depthStore';
import { createExportSlice, type ExportSlice } from './exportStore';
import { createGallerySlice, type GallerySlice } from './galleryStore';
import { createMediaSlice, type MediaSlice } from './mediaStore';
import { createMidiSlice, type MidiSlice } from './midiStore';
import { createPresetSlice, type PresetSlice } from './presetStore';
import { createProjectScenesSlice, type ProjectScenesSlice } from './projectScenesStore';
import { createSceneSlice, type SceneSlice } from './sceneStore';
import { createSequenceSlice, type SequenceSlice } from './sequenceStore';
import { createTelemetrySlice, type TelemetrySlice } from './telemetryStore';
import { createTimelineSlice, type TimelineSlice } from './timelineStore';
import { createToastSlice, type ToastSlice } from './toastStore';
import { createUiSlice, type UiSlice } from './uiStore';

/**
 * All external stores of one `App` instance. Created once per mount (not module singletons), so
 * every mount starts from fresh state exactly as the former `useState` calls did (tests mount App
 * many times; HMR remounts it).
 */
export interface AppStores {
  ui: UiSlice;
  toast: ToastSlice;
  exports: ExportSlice;
  config: ConfigSlice;
  telemetry: TelemetrySlice;
  presets: PresetSlice;
  timeline: TimelineSlice;
  scene: SceneSlice;
  audio: AudioSlice;
  media: MediaSlice;
  midi: MidiSlice;
  gallery: GallerySlice;
  depth: DepthSlice;
  /** Multi-scene project (`.glyph` v7): scenes and shared variables. */
  projectScenes: ProjectScenesSlice;
  /** Playback of the scene sequence on the preview. */
  sequence: SequenceSlice;
}

/** `initialConfig`: config (and pending #preset shader) to start from; defaults to DEFAULT_CONFIG. */
export function createAppStores(initialConfig?: InitialConfigLoad): AppStores {
  return {
    ui: createUiSlice(),
    toast: createToastSlice(),
    exports: createExportSlice(),
    config: createConfigSlice(initialConfig),
    telemetry: createTelemetrySlice(),
    presets: createPresetSlice(),
    timeline: createTimelineSlice(),
    scene: createSceneSlice(),
    audio: createAudioSlice(),
    media: createMediaSlice(),
    midi: createMidiSlice(),
    gallery: createGallerySlice(),
    depth: createDepthSlice(),
    projectScenes: createProjectScenesSlice(),
    sequence: createSequenceSlice(),
  };
}

export const AppStoresContext = createContext<AppStores | null>(null);

/** Stores of the enclosing `App`; throws outside it so a missing provider fails loudly in tests. */
export function useAppStores(): AppStores {
  const stores = useContext(AppStoresContext);
  if (!stores) throw new Error('useAppStores must be used inside <AppStoresContext.Provider>');
  return stores;
}
