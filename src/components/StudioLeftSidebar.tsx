import { useAppStores } from '../state/appStores';
import { useStore } from '../state/createStore';
import type { AudioState } from '../state/audioStore';
import type { ConfigState } from '../state/configStore';
import { LeftSidebar, type LeftSidebarProps } from './LeftSidebar';

const selectConfig = (s: ConfigState) => s.config;
const selectAudioMode = (s: AudioState) => s.mode;
const selectAudioLabel = (s: AudioState) => s.label;
const selectAudioTelemetry = (s: AudioState) => s.telemetry;

/** Props the container reads from the stores itself. */
type StoreFedProps =
  | 'config'
  | 'depth'
  | 'sceneObjects'
  | 'onSceneObjectsChange'
  | 'modelLabel'
  | 'animationClips'
  | 'activeClipIndex'
  | 'audioMode'
  | 'audioLabel'
  | 'audioLevel'
  | 'audioLevelStore'
  | 'audioTelemetry'
  | 'webcamActive'
  | 'webcamVisionMode'
  | 'webcamSensitivity'
  | 'onChangeWebcamSensitivity'
  | 'mediaLabel'
  | 'videoInfo'
  | 'midiConnected'
  | 'midiInputs'
  | 'midiMappings'
  | 'midiLearningTarget';

export type StudioLeftSidebarProps = Omit<LeftSidebarProps, StoreFedProps>;

/**
 * Left panel of the Studio workspace (TD-001 step 3, ADR-008). Subscribes to the slices it shows, so
 * their updates re-render only this panel; `App` passes the handlers (they drive the engine).
 */
export function StudioLeftSidebar(props: StudioLeftSidebarProps) {
  const stores = useAppStores();
  const config = useStore(stores.config.store, selectConfig);
  const { sceneObjects, modelLabel, animationClips, activeClipIndex } = useStore(stores.scene.store);
  // Not the level: the meter subscribes to it on its own (audioLevelStore).
  const audioMode = useStore(stores.audio.store, selectAudioMode);
  const audioLabel = useStore(stores.audio.store, selectAudioLabel);
  const audioTelemetry = useStore(stores.audio.store, selectAudioTelemetry);
  // Media slice, including the 200 ms video position poll.
  const { webcamActive, webcamVisionMode, webcamSensitivity, mediaLabel, videoInfo } = useStore(stores.media.store);
  const midi = useStore(stores.midi.store);
  const depthState = useStore(stores.depth.store);
  const depthActions = stores.depth.actions;
  return (
    <LeftSidebar
      {...props}
      showTextReveal
      depth={{
        hasSource: depthState.hasSource,
        kind: depthState.kind,
        mapLabel: depthState.mapLabel,
        notice: depthState.notice,
        onMapFile: (file) => void depthActions.loadMapFile(file),
        onClearMap: depthActions.clearMap,
      }}
      config={config}
      sceneObjects={sceneObjects}
      onSceneObjectsChange={stores.scene.actions.setSceneObjects}
      modelLabel={modelLabel}
      animationClips={animationClips}
      activeClipIndex={activeClipIndex}
      audioMode={audioMode}
      audioLabel={audioLabel}
      audioLevelStore={stores.audio.store}
      audioTelemetry={audioTelemetry}
      webcamActive={webcamActive}
      webcamVisionMode={webcamVisionMode}
      webcamSensitivity={webcamSensitivity}
      onChangeWebcamSensitivity={stores.media.actions.setWebcamSensitivity}
      mediaLabel={mediaLabel}
      videoInfo={videoInfo}
      midiConnected={midi.connected}
      midiInputs={midi.inputs}
      midiMappings={midi.mappings}
      midiLearningTarget={midi.learningTarget}
    />
  );
}
