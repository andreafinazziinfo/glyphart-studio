import type { GlyphArtPublicApi } from '../utils/aiAutomationApi';

/**
 * Ready signal of the automation API (TD-051). Since #46 `window.__GLYPHART__` and the postMessage
 * bridge are installed a few ms after mount, when their on-demand chunk has loaded. This module is
 * in the main bundle and runs before the first render, so clients get:
 * - `window.__GLYPHART_READY__`: a Promise resolved with the API once it is installed;
 * - a `glyphart:ready` DOM event on `window` (`detail: { version, methods }`);
 * - a `{ type: 'glyphart:ready', version, methods }` postMessage to `window.parent` / `window.opener`,
 *   sent only to the origins allowed to call the bridge (same origin + opted-in origins);
 * - early `glyphart:call` messages are buffered (up to 32) and answered once the bridge is installed,
 *   so a parent that calls immediately no longer loses the call.
 */

export const READY_MESSAGE_TYPE = 'glyphart:ready';
export const MAX_BUFFERED_RPC_MESSAGES = 32;

export interface AutomationReadyInfo {
  version: string;
  methods: readonly string[];
}

interface ReadyWindow {
  __GLYPHART_READY__?: Promise<GlyphArtPublicApi>;
  addEventListener: Window['addEventListener'];
  removeEventListener: Window['removeEventListener'];
}

let resolveReady: ((api: GlyphArtPublicApi) => void) | null = null;
let buffered: MessageEvent[] = [];
let bufferListener: ((event: MessageEvent) => void) | null = null;
let preparedFor: ReadyWindow | null = null;

function isRpcCall(data: unknown): boolean {
  if (typeof data !== 'object' || data === null) return false;
  const type = (data as { type?: unknown }).type;
  return type === 'glyphart:call' || type === 'glyphforge:call';
}

/** Same key as `aiAutomationApi.ts` (opt-in postMessage origins); read here to filter before buffering. */
const RPC_ORIGINS_STORAGE_KEY = 'glyphart.rpcAllowedOrigins';

function storedAllowedOrigins(): string[] {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(RPC_ORIGINS_STORAGE_KEY) : null;
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const out: string[] = [];
    for (const o of parsed) {
      try {
        if (typeof o === 'string') out.push(new URL(o).origin);
      } catch {
        // invalid entry: ignored, like the bridge does
      }
    }
    return out;
  } catch {
    return [];
  }
}

/** Only callers the bridge would answer may take a buffer slot (no opaque or foreign origins). */
function mayBuffer(origin: string): boolean {
  if (!origin || origin === 'null') return false;
  const self = typeof window !== 'undefined' ? window.location?.origin : '';
  return (Boolean(self) && self !== 'null' && origin === self) || storedAllowedOrigins().includes(origin);
}

/** Overflow: tell the caller instead of leaving it waiting for an answer that never comes. */
function rejectOverflow(event: MessageEvent): void {
  const data = event.data as { type?: string; id?: unknown };
  const source = event.source as { postMessage?: (m: unknown, o: string) => void } | null;
  if (typeof data.id !== 'string' || !source || typeof source.postMessage !== 'function') return;
  try {
    source.postMessage(
      {
        type: data.type === 'glyphforge:call' ? 'glyphforge:result' : 'glyphart:result',
        id: data.id,
        ok: false,
        error: `[RPC_NOT_READY] The automation API is still loading and ${MAX_BUFFERED_RPC_MESSAGES} calls are already queued: wait for glyphart:ready and send it again.`,
      },
      event.origin,
    );
  } catch {
    // closed source window
  }
}

function startBuffering(win: ReadyWindow): void {
  if (bufferListener) return;
  bufferListener = (event: MessageEvent) => {
    if (!isRpcCall(event.data) || !mayBuffer(typeof event.origin === 'string' ? event.origin : '')) return;
    if (buffered.length >= MAX_BUFFERED_RPC_MESSAGES) {
      rejectOverflow(event);
      return;
    }
    buffered.push(event);
  };
  win.addEventListener('message', bufferListener);
}

function newPendingPromise(win: ReadyWindow): void {
  const promise = new Promise<GlyphArtPublicApi>((resolve) => {
    resolveReady = resolve;
  });
  // Never an unhandled rejection: it only ever resolves.
  win.__GLYPHART_READY__ = promise;
}

/**
 * Creates `window.__GLYPHART_READY__` and starts buffering early RPC calls. Idempotent; called from
 * `main.tsx` before the first render and again by `useAiBridge` (tests render `App` directly).
 */
export function prepareAutomationReady(
  win: ReadyWindow | undefined = typeof window !== 'undefined' ? window : undefined,
): void {
  if (!win || preparedFor === win) return;
  preparedFor = win;
  newPendingPromise(win);
  startBuffering(win);
}

/** Stops buffering and hands over the calls received before the bridge was installed. */
export function takeBufferedRpcMessages(
  win: ReadyWindow | undefined = typeof window !== 'undefined' ? window : undefined,
): MessageEvent[] {
  if (win && bufferListener) win.removeEventListener('message', bufferListener);
  bufferListener = null;
  const out = buffered;
  buffered = [];
  return out;
}

interface PostTarget {
  postMessage(message: unknown, targetOrigin: string): void;
}

function embedders(win: Window): PostTarget[] {
  const out: PostTarget[] = [];
  try {
    if (win.parent && win.parent !== win) out.push(win.parent);
  } catch {
    // cross-origin parent access can throw in exotic embeddings: no ready message then
  }
  try {
    if (win.opener && win.opener !== win) out.push(win.opener as PostTarget);
  } catch {
    // severed opener
  }
  return out;
}

/**
 * Resolves `window.__GLYPHART_READY__`, fires the `glyphart:ready` DOM event and posts the ready
 * message to the embedding page / opener for each allowed origin (a mismatching targetOrigin is
 * dropped by the browser, so other origins learn nothing).
 */
export function signalAutomationReady(api: GlyphArtPublicApi, allowedOrigins: readonly string[]): void {
  if (typeof window === 'undefined') return;
  prepareAutomationReady(window);
  const info: AutomationReadyInfo = {
    version: api.version,
    methods: api.listCapabilities().methods,
  };
  resolveReady?.(api);
  resolveReady = null;
  try {
    window.dispatchEvent(
      new CustomEvent<AutomationReadyInfo>(READY_MESSAGE_TYPE, {
        detail: info,
      }),
    );
  } catch {
    // CustomEvent unavailable (very old engines): the Promise and the postMessage still work
  }
  const origins = Array.from(new Set(allowedOrigins.filter((o) => o && o !== 'null')));
  const message = {
    type: READY_MESSAGE_TYPE,
    version: info.version,
    methods: [...info.methods],
  };
  for (const target of embedders(window)) {
    for (const origin of origins) {
      try {
        target.postMessage(message, origin);
      } catch {
        // a closed opener or an invalid origin string: skip it
      }
    }
  }
}

/** On uninstall: a fresh pending Promise and buffering again, for a later re-install (StrictMode, HMR). */
export function resetAutomationReady(): void {
  if (typeof window === 'undefined') return;
  preparedFor = window;
  // Still pending (never installed): keep the Promise that clients already await.
  if (!resolveReady) newPendingPromise(window);
  startBuffering(window);
}

/**
 * Resolves with the API as soon as it is installed, or null after `timeoutMs`. Used by the relay
 * client, which can receive a call while the bridge chunk is still loading.
 */
export async function waitForAutomationApi(timeoutMs: number): Promise<GlyphArtPublicApi | null> {
  if (typeof window === 'undefined') return null;
  if (window.__GLYPHART__) return window.__GLYPHART__;
  const ready = window.__GLYPHART_READY__;
  if (!ready) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<null>((resolve) => {
    timer = setTimeout(() => resolve(null), timeoutMs);
  });
  try {
    return await Promise.race([ready, timeout]);
  } finally {
    clearTimeout(timer);
  }
}

/** Test helper: forgets module state. */
export function __resetAutomationReadyForTests(): void {
  if (preparedFor && bufferListener) preparedFor.removeEventListener('message', bufferListener);
  resolveReady = null;
  buffered = [];
  bufferListener = null;
  preparedFor = null;
}
