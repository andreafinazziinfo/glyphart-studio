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
  | 'sceneObjects'
  | 'onSceneObjectsChange'
  | 'modelLabel'
  | 'animationClips'
  | 'activeClipIndex'
  | 'audioMode'
  | 'audioLabel'
  | 'audioLevel'
  | 'audioLevelStore'
  | 'audioTelemetry';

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
  return (
    <LeftSidebar
      {...props}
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
    />
  );
}
