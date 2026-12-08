import React from 'react';
import { KeyRound, Loader2, Send } from 'lucide-react';
import { useI18n } from '../../i18n/i18n';
import {
  DEFAULT_OLLAMA_ENDPOINT,
  DEFAULT_OLLAMA_MODEL,
  SESSION_KEY_APIKEY,
  SESSION_KEY_ENDPOINT,
  SESSION_KEY_MODEL,
  writeSessionValue,
} from './shared';
import type { useLlmCopilot } from './useLlmCopilot';

type LlmTabProps = ReturnType<typeof useLlmCopilot>;

/** Tab 2: BYOK / Ollama LLM form, result summary and action log. */
export const LlmTab: React.FC<LlmTabProps> = ({
  llmEndpoint,
  setLlmEndpoint,
  llmModel,
  setLlmModel,
  llmApiKey,
  setLlmApiKey,
  llmPrompt,
  setLlmPrompt,
  llmBusy,
  llmSummary,
  llmError,
  llmLogs,
  clearLlmLogs,
  handleRunLlm,
}) => {
  const { t } = useI18n();
  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3 space-y-3">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-slate-200">
            {t('copilot.endpoint')}
          </span>
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => {
                setLlmEndpoint(DEFAULT_OLLAMA_ENDPOINT);
                setLlmModel(DEFAULT_OLLAMA_MODEL);
              }}
              className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-white/10"
            >
              Ollama
            </button>
            <button
              type="button"
              onClick={() => {
                setLlmEndpoint('https://api.openai.com/v1/chat/completions');
                setLlmModel('gpt-4o-mini');
              }}
              className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-white/10"
            >
              OpenAI
            </button>
            <button
              type="button"
              onClick={() => {
                setLlmEndpoint('https://openrouter.ai/api/v1/chat/completions');
                setLlmModel('anthropic/claude-3.5-sonnet');
              }}
              className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-white/10"
            >
              OpenRouter
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <label className="block">
            <span className="text-[11px] text-slate-400">Endpoint URL</span>
            <input
              type="url"
              value={llmEndpoint}
              onChange={(e) => {
                setLlmEndpoint(e.target.value);
                writeSessionValue(SESSION_KEY_ENDPOINT, e.target.value);
              }}
              className="mt-1 w-full rounded-lg border border-white/12 bg-black/50 px-2.5 py-1.5 font-mono text-[11px] text-white focus:border-purple-400/50 focus:outline-none"
            />
          </label>

          <div className="grid grid-cols-2 gap-2">
            <label className="block">
              <span className="text-[11px] text-slate-400">Model</span>
              <input
                type="text"
                value={llmModel}
                onChange={(e) => {
                  setLlmModel(e.target.value);
                  writeSessionValue(SESSION_KEY_MODEL, e.target.value);
                }}
                className="mt-1 w-full rounded-lg border border-white/12 bg-black/50 px-2.5 py-1.5 font-mono text-[11px] text-white focus:border-purple-400/50 focus:outline-none"
              />
            </label>
            <label className="block">
              <span className="flex items-center gap-1 text-[11px] text-slate-400">
                <KeyRound className="h-3 w-3" /> API Key (session)
              </span>
              <input
                type="password"
                value={llmApiKey}
                onChange={(e) => {
                  setLlmApiKey(e.target.value);
                  writeSessionValue(SESSION_KEY_APIKEY, e.target.value);
                }}
                placeholder={t('copilot.apiKeyPlaceholder')}
                className="mt-1 w-full rounded-lg border border-white/12 bg-black/50 px-2.5 py-1.5 font-mono text-[11px] text-white placeholder-slate-600 focus:border-purple-400/50 focus:outline-none"
              />
            </label>
          </div>
        </div>

        <p className="text-[10px] text-slate-500">
          {t('copilot.keyNote1')} <code className="text-slate-300">sessionStorage</code>. {t('copilot.keyNote2')}{' '}
          <code className="text-slate-300">window.__GLYPHART__</code>.
        </p>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void handleRunLlm();
          }}
          className="space-y-2"
        >
          <textarea aria-label={t('copilot.llmPromptLabel')}
            value={llmPrompt}
            onChange={(e) => setLlmPrompt(e.target.value)}
            rows={3}
            placeholder={t('copilot.llmPlaceholder')}
            className="w-full resize-none rounded-lg border border-white/12 bg-black/50 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-purple-400/50 focus:outline-none"
          />
          <button
            type="submit"
            disabled={llmBusy || !llmPrompt.trim()}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-purple-500 to-fuchsia-500 px-3 py-2 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-40 transition"
          >
            {llmBusy ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                {t('copilot.generating')}
              </>
            ) : (
              <>
                <Send className="h-3.5 w-3.5" />
                {t('copilot.send')}
              </>
            )}
          </button>
        </form>

        {llmSummary && (
          <div className="rounded-lg border border-emerald-400/25 bg-emerald-500/10 p-2.5 text-[11px] text-emerald-200">
            {llmSummary}
          </div>
        )}
        {llmError && (
          <div className="rounded-lg border border-rose-400/30 bg-rose-500/10 p-2.5 text-[11px] text-rose-200">
            {llmError}
          </div>
        )}
      </div>

      {llmLogs.length > 0 && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
              {t('copilot.llmActions', { count: llmLogs.length })}
            </span>
            <button
              type="button"
              onClick={() => clearLlmLogs()}
              className="text-[11px] text-slate-400 hover:text-slate-200"
            >
              {t('copilot.clear')}
            </button>
          </div>
          <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
            {llmLogs.map((entry) => (
              <div
                key={entry.id}
                className="rounded-lg border border-white/10 bg-black/40 p-2 font-mono text-[11px]"
              >
                <div className="flex items-center justify-between">
                  <span className="text-purple-300 font-semibold">{entry.method}()</span>
                  <span className={entry.ok ? 'text-emerald-400 text-[10px]' : 'text-rose-400 text-[10px]'}>
                    {entry.ok ? 'OK' : 'ERR'} · {entry.durationMs ?? 0}ms
                  </span>
                </div>
                <div className="truncate text-[10px] text-slate-400">{entry.argsSummary}</div>
                {!entry.ok && <div className="text-[10px] text-rose-300">{entry.detail}</div>}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
