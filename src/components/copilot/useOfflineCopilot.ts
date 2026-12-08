import { useCallback, useState, type MutableRefObject } from 'react';
import { t as translateNow } from '../../i18n/i18n';
import { executeAllowlistedAction } from './actionExecutor';
import { planOfflinePromptActions } from './offlinePlanner';
import { formatTimeNow, summarizeArgs, type LogEntry } from './shared';

/** Tab 1: offline instant prompt (deterministic planner + allowlisted executor). */
export function useOfflineCopilot(onNotifyRef: MutableRefObject<((msg: string) => void) | undefined>) {
  const [offlinePrompt, setOfflinePrompt] = useState('');
  const [offlineLogs, setOfflineLogs] = useState<LogEntry[]>([]);

  const appendOfflineLogs = useCallback((entries: LogEntry[]) => {
    setOfflineLogs((prev) => [...entries, ...prev].slice(0, 60));
  }, []);

  const runOfflinePrompt = useCallback(
    (promptText: string) => {
      const clean = promptText.trim();
      if (!clean) return;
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

      for (let i = 0; i < plan.length; i += 1) {
        const action = plan[i];
        const t0 = performance.now();
        const outcome = executeAllowlistedAction(api, action.method, action.args);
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

      appendOfflineLogs(newLogs.reverse());
      onNotifyRef.current?.(translateNow('copilot.offlineDone', { ok: successCount, total: plan.length }));
    },
    [appendOfflineLogs, onNotifyRef]
  );

  const clearOfflineLogs = useCallback(() => setOfflineLogs([]), []);

  return { offlinePrompt, setOfflinePrompt, offlineLogs, clearOfflineLogs, runOfflinePrompt };
}
