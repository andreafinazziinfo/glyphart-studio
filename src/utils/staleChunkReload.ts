import { logger } from './logger';
import { reloadBlockedBy } from './reloadGuard';

const log = logger.scope('window');

/** sessionStorage key holding the time of the last automatic reload (loop guard). */
export const CHUNK_RELOAD_STORAGE_KEY = 'glyphart:chunkReloadAt';
/** One automatic reload per tab session window: a chunk that is still missing after it is a real fault. */
export const CHUNK_RELOAD_WINDOW_MS = 10 * 60 * 1000;

const CHUNK_ERROR_PATTERNS = [
  /Failed to fetch dynamically imported module/i, // Chromium
  /error loading dynamically imported module/i, // Firefox
  /Importing a module script failed/i, // Safari
  /Unable to preload CSS/i, // Vite CSS preload helper
];

/** True when `reason` looks like a lazy chunk (dynamic import / preload) that could not be loaded. */
export function isChunkLoadError(reason: unknown): boolean {
  const message =
    reason instanceof Error ? reason.message : typeof reason === 'string' ? reason : '';
  return CHUNK_ERROR_PATTERNS.some((re) => re.test(message));
}

export interface StaleChunkReloadOptions {
  target?: Pick<Window, 'addEventListener' | 'removeEventListener'>;
  /** Defaults to `sessionStorage`; when unavailable no reload happens (the loop guard cannot be kept). */
  storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  reload?: () => void;
  now?: () => number;
}

function defaultStorage(): Pick<Storage, 'getItem' | 'setItem'> | null {
  try {
    return globalThis.sessionStorage ?? null;
  } catch {
    return null;
  }
}

/**
 * Reloads the page once when a lazy chunk fails after a deploy (the old HTML references hashed files
 * that no longer exist). Skipped when a blocker is active (export, recording, unsaved timeline) or when
 * a reload already happened in this tab session window. Returns a function that removes the listeners.
 */
export function installStaleChunkReload(options: StaleChunkReloadOptions = {}): () => void {
  const target = options.target ?? window;
  const storage = options.storage === undefined ? defaultStorage() : options.storage;
  const reload = options.reload ?? (() => window.location.reload());
  const now = options.now ?? Date.now;

  /** Returns true when the page is being reloaded. */
  const tryReload = (reason: string): boolean => {
    if (!storage) {
      log.warn('Stale chunk detected but sessionStorage is unavailable: no automatic reload', reason);
      return false;
    }
    const blocked = reloadBlockedBy();
    if (blocked) {
      log.warn(`Stale chunk detected; automatic reload deferred (${blocked})`, reason);
      return false;
    }
    let last: number;
    try {
      last = Number(storage.getItem(CHUNK_RELOAD_STORAGE_KEY)) || 0;
    } catch {
      last = 0;
    }
    if (last > 0 && now() - last < CHUNK_RELOAD_WINDOW_MS) {
      log.error('Stale chunk persists after an automatic reload: giving up', reason);
      return false;
    }
    try {
      storage.setItem(CHUNK_RELOAD_STORAGE_KEY, String(now()));
    } catch {
      log.warn('Loop guard could not be stored: no automatic reload', reason);
      return false;
    }
    log.warn('Stale chunk after a deploy: reloading once', reason);
    reload();
    return true;
  };

  const onPreloadError = (event: Event) => {
    const payload = (event as Event & { payload?: unknown }).payload;
    const reason = payload instanceof Error ? payload.message : 'vite:preloadError';
    // preventDefault stops Vite from re-throwing the error into the caller: only when we reload.
    if (tryReload(reason)) event.preventDefault();
  };
  const onRejection = (event: Event) => {
    const reason = (event as PromiseRejectionEvent).reason;
    if (isChunkLoadError(reason)) tryReload(reason instanceof Error ? reason.message : String(reason));
  };

  target.addEventListener('vite:preloadError', onPreloadError);
  target.addEventListener('unhandledrejection', onRejection);
  return () => {
    target.removeEventListener('vite:preloadError', onPreloadError);
    target.removeEventListener('unhandledrejection', onRejection);
  };
}
