import type { GlyphArtPublicApi } from '../../utils/aiAutomationApi';
import { executeAllowlistedAction, isPendingOutcome, settleOutcome } from './actionExecutor';
import { DEFAULT_OLLAMA_MODEL, formatTimeNow, log, summarizeArgs, type LogEntry } from './shared';

type Capabilities = ReturnType<GlyphArtPublicApi['listCapabilities']>;

/** System prompt that pins the LLM to the allowlisted RPC surface of the running studio. */
export function buildLlmSystemPrompt(caps: Capabilities): string {
  return [
    'You are the GlyphArt Studio AI Studio Director.',
    'Translate the user creative instruction into a JSON object with this exact shape:',
    '{ "summary": "short description", "actions": [ { "method": "<allowedMethod>", "args": [...] } ] }',
    'Return ONLY valid JSON. Use ONLY these allowlisted methods:',
    JSON.stringify(caps.methods),
    'Available scenes:',
    JSON.stringify(caps.scenes.map((s) => s.id)),
    'Available renderStyles:',
    JSON.stringify(caps.renderStyles.map((r) => r.id)),
    'Available 3D sculptures (for selectSculpture):',
    JSON.stringify(caps.sculptures.map((s) => s.id)),
    'Available palettes:',
    JSON.stringify(caps.palettes.map((p) => ({ id: p.id, colors: p.colors }))),
    'Sample template IDs (for applyTemplate):',
    JSON.stringify(caps.templates.slice(0, 20).map((t) => t.id)),
  ].join('\n');
}

export interface LlmRequest {
  endpoint: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
  prompt: string;
}

/** Calls the chat-completions endpoint and returns the assistant message text ('' when absent). */
export async function requestLlmContent(req: LlmRequest): Promise<string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (req.apiKey.trim()) {
    headers.Authorization = `Bearer ${req.apiKey.trim()}`;
  }

  const response = await fetch(req.endpoint, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: req.model.trim() || DEFAULT_OLLAMA_MODEL,
      temperature: 0.2,
      messages: [
        { role: 'system', content: req.systemPrompt },
        { role: 'user', content: req.prompt },
      ],
    }),
  });

  if (!response.ok) {
    // Body is only used to enrich the error message; the HTTP status error below is thrown regardless.
    const errText = await response.text().catch((e: unknown) => {
      log.debug('Could not read LLM error body', e);
      return '';
    });
    throw new Error(`HTTP ${response.status}: ${errText.slice(0, 180) || response.statusText}`);
  }

  const payload: unknown = await response.json();
  return (
    (payload as { choices?: { message?: { content?: string } }[] })?.choices?.[0]?.message?.content ?? ''
  );
}

/**
 * Runs the actions an LLM proposed through the allowlist, one after the other, waiting for async methods
 * (exports, `setDepthMap`) so each log entry carries the real outcome; newest log entry first.
 * Never rejects: a failing action is a log entry with `ok: false`.
 */
export async function executeLlmActions(
  api: GlyphArtPublicApi,
  actions: unknown[]
): Promise<{ logs: LogEntry[]; okCount: number }> {
  const logs: LogEntry[] = [];
  let okCount = 0;

  for (let i = 0; i < actions.length; i += 1) {
    const rawAction = actions[i] as { method?: unknown; args?: unknown };
    const method = typeof rawAction?.method === 'string' ? rawAction.method : '';
    const args = Array.isArray(rawAction?.args) ? rawAction.args : [];
    const t0 = performance.now();
    let outcome = executeAllowlistedAction(api, method, args);
    // Only a pending (async) action is awaited: synchronous ones stay in one tick, as one undo step.
    if (isPendingOutcome(outcome)) outcome = await settleOutcome(outcome, method);
    const dt = Math.round(performance.now() - t0);
    if (outcome.ok) okCount += 1;
    logs.push({
      id: `llm_${Date.now()}_${i}`,
      time: formatTimeNow(),
      source: 'llm',
      method: method || 'invalid',
      argsSummary: summarizeArgs(args),
      ok: outcome.ok,
      detail: outcome.ok ? 'OK' : outcome.error ?? 'Blocked',
      durationMs: dt,
    });
  }

  return { logs: logs.reverse(), okCount };
}
