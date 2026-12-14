import type { WorkspaceMode } from '../types/studio';
import { createStore, fieldSetter, type Store } from './createStore';

export type GizmoMode = 'off' | 'translate' | 'rotate' | 'scale';

/** Workspace, panels and modal visibility: pure UI state, no project data (TD-001 slice a). */
export interface UiState {
  workspaceMode: WorkspaceMode;
  /** Heavy authoring workspaces stay mounted once opened so tab switching never loses Paint/Node state. */
  nodesMounted: boolean;
  paintMounted: boolean;
  zenMode: boolean;
  leftOpen: boolean;
  rightOpen: boolean;
  showTelemetry: boolean;
  showLockscreenGuide: boolean;
  gizmoMode: GizmoMode;
  globalDragActive: boolean;
  templatesOpen: boolean;
  assetLibraryOpen: boolean;
  commandPaletteOpen: boolean;
  copilotOpen: boolean;
  exportOpen: boolean;
}

/** Side panels start docked open on desktop (>= 1024 px) and closed on phones/tablets. */
export function defaultPanelsOpen(): boolean {
  return typeof window !== 'undefined' ? window.innerWidth >= 1024 : true;
}

export function initialUiState(): UiState {
  const panelsOpen = defaultPanelsOpen();
  return {
    workspaceMode: 'studio',
    nodesMounted: false,
    paintMounted: false,
    zenMode: false,
    leftOpen: panelsOpen,
    rightOpen: panelsOpen,
    showTelemetry: true,
    showLockscreenGuide: false,
    gizmoMode: 'off',
    globalDragActive: false,
    templatesOpen: false,
    assetLibraryOpen: false,
    commandPaletteOpen: false,
    copilotOpen: false,
    exportOpen: false,
  };
}

export function createUiActions(store: Store<UiState>) {
  return {
    /** Changes workspace and marks Node Graph / Paint as mounted the first time they are opened. */
    switchWorkspace(mode: WorkspaceMode) {
      store.setState((s) => ({
        workspaceMode: mode,
        nodesMounted: s.nodesMounted || mode === 'nodes',
        paintMounted: s.paintMounted || mode === 'paint',
      }));
    },
    /** Raw setter: does NOT mount Paint/Node (used by "Send to GPU", which always goes back to studio). */
    setWorkspaceMode: fieldSetter(store, 'workspaceMode'),
    /** Used when a loaded .glyph carries Paint / Node Graph data that must be restored. */
    setNodesMounted: fieldSetter(store, 'nodesMounted'),
    setPaintMounted: fieldSetter(store, 'paintMounted'),
    setZenMode: fieldSetter(store, 'zenMode'),
    setLeftOpen: fieldSetter(store, 'leftOpen'),
    setRightOpen: fieldSetter(store, 'rightOpen'),
    setShowTelemetry: fieldSetter(store, 'showTelemetry'),
    setShowLockscreenGuide: fieldSetter(store, 'showLockscreenGuide'),
    setGizmoMode: fieldSetter(store, 'gizmoMode'),
    setGlobalDragActive: fieldSetter(store, 'globalDragActive'),
    setTemplatesOpen: fieldSetter(store, 'templatesOpen'),
    setAssetLibraryOpen: fieldSetter(store, 'assetLibraryOpen'),
    setCommandPaletteOpen: fieldSetter(store, 'commandPaletteOpen'),
    setCopilotOpen: fieldSetter(store, 'copilotOpen'),
    setExportOpen: fieldSetter(store, 'exportOpen'),
  };
}

export type UiActions = ReturnType<typeof createUiActions>;

export interface UiSlice {
  store: Store<UiState>;
  actions: UiActions;
}

export function createUiSlice(initial: UiState = initialUiState()): UiSlice {
  const store = createStore(initial);
  return { store, actions: createUiActions(store) };
}
