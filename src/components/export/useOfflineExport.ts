import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useI18n } from '../../i18n/i18n';
import { gifencModule, mediabunnyModule } from '../../utils/exportCodecs';
import { logger } from '../../utils/logger';
import { registerReloadBlocker } from '../../utils/reloadGuard';
import { runOfflineTask, type OfflineExportContext } from './exportTasks';
import type { OfflineExportKind } from './types';

const log = logger.scope('export');

/** Job state of the offline exports: busy kind, progress, error, a11y announcements and cancellation. */
export function useOfflineExport() {
  const { t } = useI18n();
  const [busyKind, setBusyKind] = useState<OfflineExportKind | null>(null);
  const [progress, setProgress] = useState<number>(0);
  const [exportError, setExportError] = useState<string | null>(null);
  /** Text of the always-mounted polite live region (start / 25% steps / done / cancelled). */
  const [announcement, setAnnouncement] = useState('');
  // On-demand encoder chunk (ADR-009): shown instead of "0%" while it downloads.
  const mediabunnyStatus = useSyncExternalStore(mediabunnyModule.subscribe, mediabunnyModule.getStatus);
  const gifencStatus = useSyncExternalStore(gifencModule.subscribe, gifencModule.getStatus);
  const encoderLoading =
    ((busyKind === 'mp4' || busyKind === 'webm' || busyKind === 'wallpaperMp4') && mediabunnyStatus === 'loading') ||
    (busyKind === 'gif' && gifencStatus === 'loading');
  const abortRef = useRef<AbortController | null>(null);

  // The "Annulla" button that held focus unmounts when a job ends: keep focus inside the dialog.
  const wasBusyRef = useRef(false);
  useEffect(() => {
    if (wasBusyRef.current && busyKind === null) document.getElementById('export-tabpanel')?.focus({ preventScroll: true });
    wasBusyRef.current = busyKind !== null;
  }, [busyKind]);

  const run = async (kind: OfflineExportKind, ctx: OfflineExportContext) => {
    setExportError(null);
    setBusyKind(kind);
    setProgress(0);
    setAnnouncement(t('export.started', { kind: kind.toUpperCase() }));
    const controller = new AbortController();
    abortRef.current = controller;
    // TD-049 b: a stale-chunk reload must not kill a running export.
    const releaseReloadBlock = registerReloadBlocker('offline-export', () => true);
    try {
      await runOfflineTask(kind, ctx, setProgress, controller.signal);
      setAnnouncement(t('export.done', { kind: kind.toUpperCase() }));
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        log.error('Export failed', err);
        setExportError(err instanceof Error ? err.message : t('export.failed'));
        setAnnouncement('');
      } else {
        setAnnouncement(t('export.cancelled', { kind: kind.toUpperCase() }));
      }
    } finally {
      releaseReloadBlock();
      setBusyKind(null);
      setProgress(0);
      abortRef.current = null;
    }
  };

  const cancel = () => abortRef.current?.abort();

  // Screen readers hear progress in 25% steps, not on every frame.
  const progressBucket = Math.min(100, Math.floor(progress / 25) * 25);
  const liveText =
    busyKind && progressBucket > 0
      ? t('export.progressLive', { kind: busyKind.toUpperCase(), percent: progressBucket })
      : announcement;

  return { busyKind, progress, exportError, setExportError, encoderLoading, liveText, run, cancel };
}
