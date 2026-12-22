import { useMemo } from 'react';
import { useAutosave } from '../hooks/useAutosave';
import { formatDate, t, useI18n } from '../i18n/i18n';
import { useAppStores } from '../state/appStores';
import type { ConfigState } from '../state/configStore';
import { useStore } from '../state/createStore';
import type { ExportState } from '../state/exportStore';
import type { SceneState } from '../state/sceneStore';
import type { TimelineState } from '../state/timelineStore';
import type { UiState } from '../state/uiStore';
import type { AnyGlyphProjectFile } from '../types/project';
import { buildAutosaveChangeKey } from '../utils/autosaveScope';

const selectConfig = (s: ConfigState) => s.config;
const selectPendingShaderCode = (s: ConfigState) => s.pendingShaderCode;
const selectApiExporting = (s: ExportState) => s.apiExporting;
const selectKeyframes = (s: TimelineState) => s.keyframes;
const selectDuration = (s: TimelineState) => s.duration;
const selectSceneObjects = (s: SceneState) => s.sceneObjects;
const selectZenMode = (s: UiState) => s.zenMode;

/** Subtle, zero-overhead-when-idle status banner while an API/MCP export is running (TD-057). */
export function ApiExportBanner() {
  const stores = useAppStores();
  const { t: tr } = useI18n();
  const apiExporting = useStore(stores.exports.store, selectApiExporting);
  if (!apiExporting?.active) return null;
  const formatLabel = (apiExporting.format ?? 'export').toUpperCase();
  const pct = Math.max(0, Math.min(100, Math.round(apiExporting.progress)));
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="api-export-banner"
      className="fixed top-14 right-4 z-40 max-w-xs rounded-xl bg-[#090d18]/95 backdrop-blur-md border border-sky-400/35 shadow-[0_12px_36px_rgba(0,0,0,0.75)] px-3 py-2 flex items-center gap-3"
    >
      <div className="min-w-0 flex-1">
        <div className="text-[11px] font-semibold text-sky-200 flex items-center gap-1.5">
          <span className="w-2 h-2 rounded-full bg-sky-400 animate-pulse shrink-0" aria-hidden="true" />
          <span className="truncate">
            {apiExporting.aborting
              ? tr('app.apiExportAborting')
              : tr('app.apiExportRunning', { format: formatLabel, pct })}
          </span>
        </div>
        <div
          className="mt-1 h-1 w-full rounded-full bg-white/10 overflow-hidden"
          role="progressbar"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={tr('app.apiExportProgress')}
        >
          <div className="h-full bg-sky-400 transition-[width] duration-150" style={{ width: `${pct}%` }} />
        </div>
      </div>
      {!apiExporting.aborting && (
        <button
          type="button"
          onClick={() => stores.exports.cancelApiExport()}
          className="px-2 py-1 rounded-lg bg-white/5 hover:bg-rose-500/25 border border-white/10 hover:border-rose-400/40 text-[10px] font-mono text-white/75 hover:text-rose-200 transition-colors shrink-0"
        >
          {tr('app.apiExportCancel')}
        </button>
      )}
    </div>
  );
}

export interface PendingShaderBannerProps {
  onEnable: () => void;
  onIgnore: () => void;
}

/** Untrusted #preset= link carried a custom GLSL shader: opt-in only. */
export function PendingShaderBanner({ onEnable, onIgnore }: PendingShaderBannerProps) {
  const stores = useAppStores();
  const pendingShaderCode = useStore(stores.config.store, selectPendingShaderCode);
  if (!pendingShaderCode) return null;
  return (
    <div
      role="alert"
      data-testid="pending-shader-banner"
      className="fixed bottom-20 right-4 z-40 max-w-sm rounded-xl bg-[#090d18]/95 border border-amber-400/40 shadow-[0_12px_36px_rgba(0,0,0,0.75)] px-3.5 py-2.5 flex items-center gap-3"
    >
      <div className="min-w-0 flex-1">
        <div className="text-xs font-semibold text-amber-200">{t('app.pendingShaderTitle')}</div>
        <div className="text-[10px] font-mono text-white/60">
          {t('app.pendingShaderBody', { count: pendingShaderCode.length })}
        </div>
      </div>
      <button
        type="button"
        onClick={onEnable}
        className="px-2.5 py-1 rounded-lg bg-amber-500/25 hover:bg-amber-500/40 border border-amber-400/45 text-[11px] font-mono text-amber-100"
      >
        {t('app.enable')}
      </button>
      <button
        type="button"
        onClick={onIgnore}
        className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-mono text-white/60"
      >
        {t('app.ignore')}
      </button>
    </div>
  );
}

export interface AutosaveRecoveryProps {
  buildProject: () => AnyGlyphProjectFile;
  /** Paint and Node Graph own their data: their edits arrive as revision counters. */
  paintRevision: number;
  nodeGraphRevision: number;
  /** Returns an error message when the project could not be applied (the autosave is then kept). */
  onRestore: (project: AnyGlyphProjectFile) => string | null;
}

/**
 * Crash-recovery IndexedDB autosave and its banner (TD-001, Piano v9 M2). It subscribes to the
 * slices that make up the change key, so a config edit re-renders this component, not `App`.
 */
export function AutosaveRecovery({ buildProject, paintRevision, nodeGraphRevision, onRestore }: AutosaveRecoveryProps) {
  const stores = useAppStores();
  const { locale } = useI18n();
  const config = useStore(stores.config.store, selectConfig);
  const keyframes = useStore(stores.timeline.store, selectKeyframes);
  const timelineDuration = useStore(stores.timeline.store, selectDuration);
  const sceneObjects = useStore(stores.scene.store, selectSceneObjects);
  const projectScenes = useStore(stores.projectScenes.store);
  const zenMode = useStore(stores.ui.store, selectZenMode);
  const changeKey = useMemo(
    () =>
      buildAutosaveChangeKey({
        config,
        keyframes,
        timelineDuration,
        sceneObjects,
        paintRevision,
        nodeGraphRevision,
        projectScenes,
      }),
    [config, keyframes, timelineDuration, sceneObjects, paintRevision, nodeGraphRevision, projectScenes]
  );
  const { recoverableEntry, dismissRecovery, tryRecovery } = useAutosave({ buildProject, changeKey });

  if (!recoverableEntry || zenMode) return null;
  const restore = () => {
    tryRecovery(onRestore);
  };
  return (
    <div role="status" className="fixed bottom-4 right-4 z-40 max-w-sm rounded-xl bg-[#090d18]/95 border border-purple-400/40 shadow-[0_12px_36px_rgba(0,0,0,0.75)] px-3.5 py-2.5 flex items-center gap-3">
      <div className="min-w-0 flex-1">
        <div className="text-xs font-semibold text-purple-200">{t('app.previousSession')}</div>
        <div className="text-[10px] font-mono text-white/60 truncate">
          {t('app.autosaveAt', { time: formatDate(recoverableEntry.savedAt, { timeStyle: 'medium' }, locale) })}
        </div>
      </div>
      <button
        type="button"
        onClick={restore}
        className="px-2.5 py-1 rounded-lg bg-purple-500/25 hover:bg-purple-500/40 border border-purple-400/45 text-[11px] font-mono text-purple-100"
      >
        {t('app.restore')}
      </button>
      <button
        type="button"
        onClick={dismissRecovery}
        className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-mono text-white/60"
      >
        {t('app.ignore')}
      </button>
    </div>
  );
}
