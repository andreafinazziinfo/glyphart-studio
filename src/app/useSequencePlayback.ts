import { useCallback, useEffect, useRef } from 'react';
import { t } from '../i18n/i18n';
import { logger } from '../utils/logger';
import { ExportBusyError, type ExportActions } from './useExportActions';
import type { StudioRuntime } from './useStudioRuntime';

const log = logger.scope('app');

/** Play / stop of the scene sequence (Project tab). The player is a chunk loaded on first use. */
export function useSequencePlayback(runtime: StudioRuntime, { runExclusive }: Pick<ExportActions, 'runExclusive'>): () => void {
  const running = useRef<AbortController | null>(null);
  useEffect(() => () => running.current?.abort(), []);

  return useCallback(() => {
    if (running.current) {
      running.current.abort();
      return;
    }
    const controller = new AbortController();
    running.current = controller;
    const { sequence } = runtime.stores;
    sequence.setLoading();
    void import('./sequencePlayback')
      .then(({ playSequence }) => (controller.signal.aborted ? undefined : playSequence(runtime, runExclusive, controller.signal)))
      .catch((err: unknown) => {
        log.error('Sequence playback failed', err);
        runtime.showToast(err instanceof ExportBusyError ? err.message : t('sequence.playFailed'), 6000, 'error');
      })
      .finally(() => {
        running.current = null;
        sequence.reset();
      });
  }, [runtime, runExclusive]);
}
