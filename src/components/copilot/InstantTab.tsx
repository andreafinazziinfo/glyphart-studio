import React from 'react';
import { AlertCircle, CheckCircle2, Play, RotateCcw, Trash2 } from 'lucide-react';
import { useI18n } from '../../i18n/i18n';
import { QUICK_PROMPTS, type LogEntry } from './shared';

interface InstantTabProps {
  offlinePrompt: string;
  setOfflinePrompt: (value: string) => void;
  offlineLogs: LogEntry[];
  clearOfflineLogs: () => void;
  /** Resolves when every planned action finished (exports run to completion). */
  runOfflinePrompt: (prompt: string) => Promise<void> | void;
  offlineBusy?: boolean;
}

/** Tab 1: offline instant prompt, quick chips and execution log. */
export const InstantTab: React.FC<InstantTabProps> = ({
  offlinePrompt,
  setOfflinePrompt,
  offlineLogs,
  clearOfflineLogs,
  runOfflinePrompt,
  offlineBusy = false,
}) => {
  const { t } = useI18n();
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
        <div className="flex items-center justify-between mb-1.5">
          <span className="text-xs font-medium text-slate-200">
            {t('copilot.offlineTitle')}
          </span>
          <span className="text-[10px] font-mono text-emerald-300">IT / EN</span>
        </div>
        <p className="text-[11px] text-slate-400 mb-3">
          {t('copilot.offlineDesc')}
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void runOfflinePrompt(offlinePrompt);
          }}
          className="space-y-2"
        >
          <textarea aria-label={t('copilot.offlinePromptLabel')}
            value={offlinePrompt}
            onChange={(e) => setOfflinePrompt(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && !e.shiftKey) {
                e.preventDefault();
                void runOfflinePrompt(offlinePrompt);
              }
            }}
            rows={3}
            placeholder={t('copilot.offlinePlaceholder')}
            className="w-full resize-none rounded-lg border border-white/12 bg-black/50 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-400/50 focus:outline-none"
          />
          <div className="flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={() => {
                setOfflinePrompt('reset');
                void runOfflinePrompt('reset');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:bg-white/10 transition"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Reset
            </button>
            <button
              type="submit"
              disabled={!offlinePrompt.trim() || offlineBusy}
              className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-500 to-purple-500 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:brightness-110 disabled:opacity-40 transition"
            >
              <Play className="h-3.5 w-3.5" />
              {t('copilot.run')}
            </button>
          </div>
        </form>
      </div>

      {/* Quick Prompt Chips */}
      <div className="space-y-2">
        <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
          {t('copilot.quickTitle')}
        </div>
        <div className="flex flex-wrap gap-1.5">
          {QUICK_PROMPTS.map((chip) => (
            <button
              key={chip.id}
              type="button"
              onClick={() => {
                setOfflinePrompt(t(chip.prompt));
                void runOfflinePrompt(t(chip.prompt));
              }}
              className="rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[11px] text-slate-200 hover:border-sky-400/40 hover:bg-sky-500/15 hover:text-sky-100 transition"
            >
              {t(chip.label)}
            </button>
          ))}
        </div>
      </div>

      {/* Execution Log */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
            Execution Log ({offlineLogs.length})
          </span>
          {offlineLogs.length > 0 && (
            <button
              type="button"
              onClick={() => clearOfflineLogs()}
              className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200"
            >
              <Trash2 className="h-3 w-3" /> {t('copilot.clear')}
            </button>
          )}
        </div>
        {offlineLogs.length === 0 ? (
          <div className="rounded-lg border border-dashed border-white/10 p-4 text-center text-[11px] text-slate-500">
            {t('copilot.noActionsYet')}
          </div>
        ) : (
          <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
            {offlineLogs.map((entry) => (
              <div
                key={entry.id}
                className="rounded-lg border border-white/10 bg-black/40 p-2 font-mono text-[11px]"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="flex items-center gap-1.5 font-semibold text-sky-300">
                    {entry.ok ? (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                    ) : (
                      <AlertCircle className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                    )}
                    {entry.method}()
                  </span>
                  <span className="text-[10px] text-slate-500">
                    {entry.time}
                    {entry.durationMs !== undefined ? ` · ${entry.durationMs}ms` : ''}
                  </span>
                </div>
                <div className="mt-0.5 truncate text-[10px] text-slate-400">
                  {entry.argsSummary}
                </div>
                <div className="mt-0.5 text-[10px] text-slate-300">{entry.detail}</div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
