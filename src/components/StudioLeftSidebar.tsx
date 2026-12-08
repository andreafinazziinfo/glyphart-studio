import { useAppStores } from '../state/appStores';
import { useStore } from '../state/createStore';
import type { ConfigState } from '../state/configStore';
import { LeftSidebar, type LeftSidebarProps } from './LeftSidebar';

const selectConfig = (s: ConfigState) => s.config;

/** Props the container reads from the stores itself. */
type StoreFedProps =
  | 'config'
  | 'sceneObjects'
  | 'onSceneObjectsChange'
  | 'modelLabel'
  | 'animationClips'
  | 'activeClipIndex';

export type StudioLeftSidebarProps = Omit<LeftSidebarProps, StoreFedProps>;

/**
 * Left panel of the Studio workspace (TD-001 step 3, ADR-008). Subscribes to the slices it shows, so
 * their updates re-render only this panel; `App` passes the handlers (they drive the engine).
 */
export function StudioLeftSidebar(props: StudioLeftSidebarProps) {
  const stores = useAppStores();
  const config = useStore(stores.config.store, selectConfig);
  const { sceneObjects, modelLabel, animationClips, activeClipIndex } = useStore(stores.scene.store);
  return (
    <LeftSidebar
      {...props}
      config={config}
      sceneObjects={sceneObjects}
      onSceneObjectsChange={stores.scene.actions.setSceneObjects}
      modelLabel={modelLabel}
      animationClips={animationClips}
      activeClipIndex={activeClipIndex}
    />
  );
}
