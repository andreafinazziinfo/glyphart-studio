import { waitForAutomationApi } from '../../app/automationReady';
import type { GlyphArtPublicApi } from '../../utils/aiAutomationApi';
import { executeAllowlistedAction, type ActionResult } from './actionExecutor';
import { formatTimeNow, log, summarizeArgs, type LogEntry } from './shared';

/** The relay only ever accepts loopback endpoints (SECURITY.md): never a remote host. */
const LOOPBACK_WS_URL = /^ws:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/.*)?$/i;
/** Per-start secret printed by live-relay.mjs. */
const RELAY_TOKEN_PATTERN = /^[A-Za-z0-9._~-]{16,256}$/;

export const isLoopbackRelayUrl = (url: string): boolean => LOOPBACK_WS_URL.test(url);
export const isValidRelayToken = (token: string): boolean => RELAY_TOKEN_PATTERN.test(token);

/** Parses a relay frame; null for non-string, non-JSON or non-object payloads. */
export function parseRelayFrame(data: unknown): Record<string, unknown> | null {
  if (typeof data !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(data);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    return parsed as Record<string, unknown>;
  } catch (err) {
    // Malformed frame from the relay: ignore it (relay may be a different protocol version).
    log.debug('Ignoring non-JSON relay message', err);
    return null;
  }
}

export function isWelcomeFrame(msg: Record<string, unknown>): msg is { clientId: string } & Record<string, unknown> {
  return (msg.type === 'glyphart:welcome' || msg.type === 'glyphforge:welcome') && typeof msg.clientId === 'string';
}

export interface RelayCall {
  type: string;
  id: string;
  method: string;
  args: unknown[];
}

/** Narrows a frame to an RPC call (current `glyphart:` and legacy `glyphforge:` prefixes). */
export function asRelayCall(msg: Record<string, unknown>): RelayCall | null {
  if (
    (msg.type === 'glyphforge:call' || msg.type === 'glyphart:call') &&
    typeof msg.id === 'string' &&
    typeof msg.method === 'string'
  ) {
    return { type: msg.type, id: msg.id, method: msg.method, args: Array.isArray(msg.args) ? msg.args : [] };
  }
  return null;
}

export function helloFrame(): string {
  return JSON.stringify({
    type: 'glyphart:hello',
    clientInfo: {
      app: 'GlyphArt Studio',
      version: '6.0.0',
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'browser',
    },
  });
}

async function resolveOutcome(call: RelayCall, api: GlyphArtPublicApi | undefined): Promise<ActionResult> {
  const outcome: ActionResult = api
    ? executeAllowlistedAction(api, call.method, call.args)
    : { ok: false, error: 'window.__GLYPHART__ is not mounted.' };
  if (!outcome.ok) return outcome;
  try {
    // Captures wait for on-demand assets (3D engine chunk, ADR-007) and return a Promise.
    return { ok: true, result: await outcome.result };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : String(err) };
  }
}

/** How long a relay call waits for the lazily installed API (TD-051) before failing as "not mounted". */
export const RELAY_API_READY_TIMEOUT_MS = 10_000;

/** Executes one relay call through the allowlist, answers on the socket and returns the log entry. */
export async function answerRelayCall(call: RelayCall, ws: WebSocket): Promise<LogEntry> {
  const t0 = performance.now();
  // A call can arrive while the API chunk is still loading (auto-reconnect right after a reload).
  const api = (await waitForAutomationApi(RELAY_API_READY_TIMEOUT_MS)) ?? undefined;
  const outcome = await resolveOutcome(call, api);
  const dt = Math.round(performance.now() - t0);

  try {
    ws.send(
      JSON.stringify({
        type: call.type === 'glyphforge:call' ? 'glyphforge:result' : 'glyphart:result',
        id: call.id,
        ok: outcome.ok,
        ...(outcome.ok ? { result: outcome.result } : { error: outcome.error }),
      })
    );
  } catch (err) {
    log.warn('Relay reply could not be sent', err);
  }

  return {
    id: `rel_${call.id}`,
    time: formatTimeNow(),
    source: 'relay',
    method: call.method,
    argsSummary: summarizeArgs(call.args),
    ok: outcome.ok,
    detail: outcome.ok ? 'Replied to MCP' : outcome.error ?? 'Error',
    durationMs: dt,
  };
}
