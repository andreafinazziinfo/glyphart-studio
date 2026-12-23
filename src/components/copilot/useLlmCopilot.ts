import { useCallback, useState, type MutableRefObject } from 'react';
import { t as translateNow } from '../../i18n/i18n';
import { isLlmEndpointAllowedByCsp, LLM_ORIGINS } from '../../security/cspPolicy';
import { extractJsonObjectFromLlm } from './llmJson';
import { buildLlmSystemPrompt, executeLlmActions, requestLlmContent } from './llmClient';
import {
  DEFAULT_OLLAMA_ENDPOINT,
  DEFAULT_OLLAMA_MODEL,
  SESSION_KEY_ENDPOINT,
  SESSION_KEY_MODEL,
  log,
  purgeLegacyApiKey,
  readSessionValue,
  writeSessionValue,
  type LogEntry,
} from './shared';

/** Tab 2: BYOK / Ollama LLM (endpoint and model live in sessionStorage; the API key is memory-only and never persisted). */
export function useLlmCopilot(onNotifyRef: MutableRefObject<((msg: string) => void) | undefined>) {
  const [llmEndpoint, setLlmEndpoint] = useState<string>(() =>
    readSessionValue(SESSION_KEY_ENDPOINT, DEFAULT_OLLAMA_ENDPOINT)
  );
  const [llmModel, setLlmModel] = useState<string>(() =>
    readSessionValue(SESSION_KEY_MODEL, DEFAULT_OLLAMA_MODEL)
  );
  const [llmApiKey, setLlmApiKey] = useState<string>(() => {
    purgeLegacyApiKey();
    return '';
  });
  const [llmPrompt, setLlmPrompt] = useState('');
  const [llmBusy, setLlmBusy] = useState(false);
  const [llmSummary, setLlmSummary] = useState<string | null>(null);
  const [llmError, setLlmError] = useState<string | null>(null);
  const [llmLogs, setLlmLogs] = useState<LogEntry[]>([]);

  const appendLlmLogs = useCallback((entries: LogEntry[]) => {
    setLlmLogs((prev) => [...entries, ...prev].slice(0, 60));
  }, []);

  const handleRunLlm = useCallback(async () => {
    const cleanPrompt = llmPrompt.trim();
    if (!cleanPrompt || llmBusy) return;

    const api = typeof window !== 'undefined' ? window.__GLYPHART__ : undefined;
    if (!api) {
      setLlmError(translateNow('copilot.apiMissing'));
      return;
    }

    const endpoint = llmEndpoint.trim();
    if (!/^https?:\/\//i.test(endpoint)) {
      setLlmError(translateNow('copilot.badEndpoint'));
      return;
    }
    if (!isLlmEndpointAllowedByCsp(endpoint)) {
      // The browser would block it (CSP connect-src) with an opaque network error: explain instead.
      setLlmError(
        translateNow('copilot.endpointBlocked', {
          host: (() => {
            try {
              return new URL(endpoint).host;
            } catch {
              return endpoint;
            }
          })(),
          hosts: LLM_ORIGINS.map((o) => new URL(o).host).join(', '),
        })
      );
      return;
    }

    writeSessionValue(SESSION_KEY_ENDPOINT, endpoint);
    writeSessionValue(SESSION_KEY_MODEL, llmModel.trim());

    setLlmBusy(true);
    setLlmError(null);
    setLlmSummary(null);

    try {
      const content = await requestLlmContent({
        endpoint,
        apiKey: llmApiKey,
        model: llmModel,
        systemPrompt: buildLlmSystemPrompt(api.listCapabilities()),
        prompt: cleanPrompt,
      });

      const parsed = extractJsonObjectFromLlm(content);
      if (!parsed || !Array.isArray(parsed.actions)) {
        throw new Error(translateNow('copilot.noActions'));
      }

      setLlmSummary(
        typeof parsed.summary === 'string' && parsed.summary.trim()
          ? parsed.summary.trim()
          : translateNow('copilot.llmDone')
      );

      const { logs, okCount } = await executeLlmActions(api, parsed.actions);
      appendLlmLogs(logs);
      onNotifyRef.current?.(translateNow('copilot.llmDoneCount', { ok: okCount, total: parsed.actions.length }));
    } catch (err) {
      log.warn('LLM Copilot request failed', err);
      const msg = err instanceof Error ? err.message : String(err);
      setLlmError(msg);
      onNotifyRef.current?.(translateNow('copilot.llmError', { error: msg }));
    } finally {
      setLlmBusy(false);
    }
  }, [llmPrompt, llmBusy, llmEndpoint, llmModel, llmApiKey, appendLlmLogs, onNotifyRef]);

  const clearLlmLogs = useCallback(() => setLlmLogs([]), []);

  return {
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
  };
}
