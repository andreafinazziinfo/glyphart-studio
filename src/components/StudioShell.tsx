import type { ReactNode } from 'react';
import { t } from '../i18n/i18n';
import { useAppStores } from '../state/appStores';
import type { ConfigState } from '../state/configStore';
import { useStore } from '../state/createStore';
import type { UiState } from '../state/uiStore';
import { ApiExportBanner, AutosaveRecovery, PendingShaderBanner, type AutosaveRecoveryProps } from './AppBanners';
import { StudioHeader } from './StudioHeader';
import { ToastViewport } from './ToastViewport';
import { GlobalDropOverlay } from './ViewportOverlays';

const selectPlaying = (s: ConfigState) => s.config.playing;
const selectAspectRatio = (s: ConfigState) => s.config.aspectRatio;
const selectSplitView = (s: ConfigState) => s.config.splitView;
const selectCanUndo = (s: ConfigState) => s.historyPast.length > 0;
const selectCanRedo = (s: ConfigState) => s.historyFuture.length > 0;
const selectZenMode = (s: UiState) => s.zenMode;
const selectGlobalDragActive = (s: UiState) => s.globalDragActive;

export interface StudioShellProps {
  /** Global drag & drop: the first dropped file. */
  onDropFile: (file: File) => void;
  onEnablePendingShader: () => void;
  onDismissPendingShader: () => void;
  autosave: AutosaveRecoveryProps;
  onToggleRecord: () => void;
  onSaveGlyphProject: () => void;
  children: ReactNode;
}

/** Top toolbar fed by selectors: play/aspect/split and undo availability, nothing else of the config. */
function StudioHeaderContainer({ onToggleRecord, onSaveGlyphProject }: Pick<StudioShellProps, 'onToggleRecord' | 'onSaveGlyphProject'>) {
  const stores = useAppStores();
  const { update, undo, redo } = stores.config.actions;
  const zenMode = useStore(stores.ui.store, selectZenMode);
  const playing = useStore(stores.config.store, selectPlaying);
  const aspectRatio = useStore(stores.config.store, selectAspectRatio);
  const splitView = useStore(stores.config.store, selectSplitView);
  const canUndo = useStore(stores.config.store, selectCanUndo);
  const canRedo = useStore(stores.config.store, selectCanRedo);
  if (zenMode) return null;
  return (
    <StudioHeader
      playing={playing}
      aspectRatio={aspectRatio}
      splitView={splitView}
      onUpdateConfig={update}
      canUndo={canUndo}
      canRedo={canRedo}
      onUndo={undo}
      onRedo={redo}
      onToggleRecord={onToggleRecord}
      onSaveGlyphProject={onSaveGlyphProject}
    />
  );
}

/**
 * Outer frame of the studio (TD-001, Piano v9 M2): the global drop zone, skip link, drop overlay,
 * toasts, the pending-shader and autosave banners and the top toolbar. Each piece subscribes to the
 * fields it shows, so `App` does not re-render for them.
 */
export function StudioShell({
  onDropFile,
  onEnablePendingShader,
  onDismissPendingShader,
  autosave,
  onToggleRecord,
  onSaveGlyphProject,
  children,
}: StudioShellProps) {
  const stores = useAppStores();
  const { setGlobalDragActive } = stores.ui.actions;
  const globalDragActive = useStore(stores.ui.store, selectGlobalDragActive);
  return (
    <div
      className="w-screen h-screen bg-black text-white flex flex-col overflow-hidden select-none relative"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          if (!stores.ui.store.getState().globalDragActive) setGlobalDragActive(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setGlobalDragActive(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setGlobalDragActive(false);
        const file = e.dataTransfer.files?.[0];
        if (file) onDropFile(file);
      }}
    >
      {/* Skip link (first tab stop) */}
      <a
        href="#main-content"
        onClick={(e) => {
          e.preventDefault();
          (document.getElementById('main-content')?.offsetParent
            ? document.getElementById('main-content')
            : document.getElementById('workspace-root'))?.focus();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:px-3 focus:py-2 focus:rounded-lg focus:bg-white focus:text-black focus:text-xs focus:font-semibold"
      >
        {t('app.skipLink')}
      </a>

      {/* Global Drag & Drop Overlay */}
      {globalDragActive && <GlobalDropOverlay />}

      {/* Toast Notification Banner */}
      <ToastViewport />

      {/* Subtle indicator while an API/MCP export is running (TD-057) */}
      <ApiExportBanner />

      <PendingShaderBanner onEnable={onEnablePendingShader} onIgnore={onDismissPendingShader} />

      {/* IndexedDB Crash-Recovery Autosave Banner */}
      <AutosaveRecovery {...autosave} />

      {/* TOP TOOLBAR — responsive: secondary actions collapse into the overflow menu below 900 px */}
      <StudioHeaderContainer onToggleRecord={onToggleRecord} onSaveGlyphProject={onSaveGlyphProject} />

      {children}
    </div>
  );
}
