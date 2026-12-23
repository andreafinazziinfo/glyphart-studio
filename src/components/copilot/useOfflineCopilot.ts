import { useCallback, useRef, useState, type MutableRefObject } from 'react';
import { t as translateNow } from '../../i18n/i18n';
import { executeAllowlistedAction, isPendingOutcome, settleOutcome } from './actionExecutor';
import { planOfflinePromptActions } from './offlinePlanner';
import { formatTimeNow, summarizeArgs, type LogEntry } from './shared';

/** Tab 1: offline instant prompt (deterministic planner + allowlisted executor). */
export function useOfflineCopilot(onNotifyRef: MutableRefObject<((msg: string) => void) | undefined>) {
  const [offlinePrompt, setOfflinePrompt] = useState('');
  const [offlineLogs, setOfflineLogs] = useState<LogEntry[]>([]);
  const [offlineBusy, setOfflineBusy] = useState(false);
  const busyRef = useRef(false);

  const appendOfflineLogs = useCallback((entries: LogEntry[]) => {
    setOfflineLogs((prev) => [...entries, ...prev].slice(0, 60));
  }, []);

  const runOfflinePrompt = useCallback(
    async (promptText: string): Promise<void> => {
      const clean = promptText.trim();
      if (!clean || busyRef.current) return;
      const api = typeof window !== 'undefined' ? window.__GLYPHART__ : undefined;
      if (!api) {
        const msg = translateNow('copilot.apiMissingSession');
        appendOfflineLogs([
          {
            id: `off_${Date.now()}`,
            time: formatTimeNow(),
            source: 'offline',
            method: 'error',
            argsSummary: clean,
            ok: false,
            detail: msg,
          },
        ]);
        onNotifyRef.current?.(msg);
        return;
      }

      const plan = planOfflinePromptActions(clean);
      const newLogs: LogEntry[] = [];
      let successCount = 0;

      // Async actions (exports, setDepthMap) are awaited one after the other; synchronous ones stay in one tick.
      busyRef.current = true;
      setOfflineBusy(true);
      try {
        for (let i = 0; i < plan.length; i += 1) {
          const action = plan[i];
          const t0 = performance.now();
          let outcome = executeAllowlistedAction(api, action.method, action.args);
          // Only a pending (async) action is awaited: synchronous ones stay in one tick, as one undo step.
          if (isPendingOutcome(outcome)) outcome = await settleOutcome(outcome, action.method);
          const dt = Math.round(performance.now() - t0);
          if (outcome.ok) successCount += 1;
          newLogs.push({
            id: `off_${Date.now()}_${i}`,
            time: formatTimeNow(),
            source: 'offline',
            method: action.method,
            argsSummary: summarizeArgs(action.args),
            ok: outcome.ok,
            detail: outcome.ok ? action.note ?? 'Executed' : outcome.error ?? 'Failed',
            durationMs: dt,
          });
        }
      } finally {
        busyRef.current = false;
        setOfflineBusy(false);
      }

      appendOfflineLogs(newLogs.reverse());
      onNotifyRef.current?.(translateNow('copilot.offlineDone', { ok: successCount, total: plan.length }));
    },
    [appendOfflineLogs, onNotifyRef]
  );

  const clearOfflineLogs = useCallback(() => setOfflineLogs([]), []);

  return { offlinePrompt, setOfflinePrompt, offlineLogs, offlineBusy, clearOfflineLogs, runOfflinePrompt };
}
