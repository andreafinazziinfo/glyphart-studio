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

const EXPORT_METHODS: ReadonlySet<string> = new Set(['exportMp4', 'exportWebmAlpha', 'exportPngSequence']);
const MAX_REMEMBERED_EXPORTS = 16;
/** Relay call id -> exportId it started: lets the relay cancel exactly the export it timed out on. */
const exportIdByRelayCall = new Map<string, string>();

function rememberExport(relayCallId: string, exportId: string): void {
  exportIdByRelayCall.set(relayCallId, exportId);
  while (exportIdByRelayCall.size > MAX_REMEMBERED_EXPORTS) {
    const oldest = exportIdByRelayCall.keys().next().value;
    if (oldest === undefined) break;
    exportIdByRelayCall.delete(oldest);
  }
}

/**
 * The relay's timeout cancel is `cancelExport({ relayCallId })`: translated to the exportId that
 * call started, or to an id that matches nothing, so it never cancels another caller's export.
 */
function targetCancel(call: RelayCall): RelayCall {
  const target = call.args[0];
  if (call.method !== 'cancelExport' || typeof target !== 'object' || target === null) return call;
  const relayCallId = (target as { relayCallId?: unknown }).relayCallId;
  const exportId = typeof relayCallId === 'string' ? exportIdByRelayCall.get(relayCallId) : undefined;
  return { ...call, args: [exportId ?? 'exp_unknown_relay_call'] };
}

async function resolveOutcome(rawCall: RelayCall, api: GlyphArtPublicApi | undefined): Promise<ActionResult> {
  const call = targetCancel(rawCall);
  const outcome: ActionResult = api
    ? executeAllowlistedAction(api, call.method, call.args)
    : { ok: false, error: 'window.__GLYPHART__ is not mounted.' };
  if (!outcome.ok) return outcome;
  if (api && EXPORT_METHODS.has(call.method)) {
    // The export starts synchronously: the running job is the one this call created.
    const started = api.getExportStatus().running?.exportId;
    if (started) rememberExport(call.id, started);
  }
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

/** WebSocket close code the relay uses for a policy violation (RFC 6455 1008), e.g. its rate limit. */
export const RELAY_POLICY_CLOSE_CODE = 1008;

/** True when the relay closed the socket because this tab exceeded its message rate (reason text is `rate limit`). */
export function isRelayRateLimitClose(event: { code?: number; reason?: string } | undefined): boolean {
  if (!event) return false;
  return event.code === RELAY_POLICY_CLOSE_CODE && /rate limit/i.test(event.reason ?? '');
}
