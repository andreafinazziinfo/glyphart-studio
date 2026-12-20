// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearLogEntries } from '../utils/logger';
import { registerReloadBlocker, reloadBlockedBy } from '../utils/reloadGuard';
import {
  CHUNK_RELOAD_STORAGE_KEY,
  CHUNK_RELOAD_WINDOW_MS,
  installStaleChunkReload,
  isChunkLoadError,
} from '../utils/staleChunkReload';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
}

function preloadError(message = 'Failed to fetch dynamically imported module') {
  const ev = new Event('vite:preloadError', { cancelable: true }) as Event & { payload: Error };
  ev.payload = new Error(message);
  window.dispatchEvent(ev);
  return ev;
}

describe('isChunkLoadError', () => {
  it('recognises the three browser wordings and Vite CSS preload', () => {
    expect(isChunkLoadError(new TypeError('Failed to fetch dynamically imported module: https://x/a.js'))).toBe(true);
    expect(isChunkLoadError(new Error('error loading dynamically imported module: https://x/a.js'))).toBe(true);
    expect(isChunkLoadError(new Error('Importing a module script failed.'))).toBe(true);
    expect(isChunkLoadError(new Error('Unable to preload CSS for /assets/a.css'))).toBe(true);
  });
  it('does not match ordinary errors or non-errors', () => {
    expect(isChunkLoadError(new Error('boom'))).toBe(false);
    expect(isChunkLoadError(undefined)).toBe(false);
    expect(isChunkLoadError({ message: 'Failed to fetch dynamically imported module' })).toBe(false);
  });
});

describe('installStaleChunkReload (TD-049 b)', () => {
  let off: () => void = () => {};
  beforeEach(() => {
    clearLogEntries();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'error').mockImplementation(() => {});
  });
  afterEach(() => {
    off();
    vi.restoreAllMocks();
  });

  it('reloads once on vite:preloadError, swallows the error and records the loop guard', () => {
    const reload = vi.fn();
    const storage = memoryStorage();
    off = installStaleChunkReload({ storage, reload, now: () => 1_000_000 });
    const ev = preloadError();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(ev.defaultPrevented).toBe(true);
    expect(storage.getItem(CHUNK_RELOAD_STORAGE_KEY)).toBe('1000000');
  });

  it('does not reload a second time inside the window (no reload loop) and lets the error propagate', () => {
    const reload = vi.fn();
    const storage = memoryStorage({ [CHUNK_RELOAD_STORAGE_KEY]: '1000000' });
    off = installStaleChunkReload({ storage, reload, now: () => 1_000_000 + CHUNK_RELOAD_WINDOW_MS - 1 });
    const ev = preloadError();
    expect(reload).not.toHaveBeenCalled();
    expect(ev.defaultPrevented).toBe(false);
  });

  it('may reload again after the window (a later deploy in a long session)', () => {
    const reload = vi.fn();
    const storage = memoryStorage({ [CHUNK_RELOAD_STORAGE_KEY]: '1000000' });
    off = installStaleChunkReload({ storage, reload, now: () => 1_000_000 + CHUNK_RELOAD_WINDOW_MS + 1 });
    preloadError();
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it('never reloads while an export / recording / unsaved edit blocker is active, and does not set the guard', () => {
    const reload = vi.fn();
    const storage = memoryStorage();
    let busy = true;
    const release = registerReloadBlocker('offline-export', () => busy);
    off = installStaleChunkReload({ storage, reload });
    const ev = preloadError();
    expect(reload).not.toHaveBeenCalled();
    expect(ev.defaultPrevented).toBe(false);
    expect(storage.getItem(CHUNK_RELOAD_STORAGE_KEY)).toBeNull();
    busy = false;
    preloadError();
    expect(reload).toHaveBeenCalledTimes(1);
    release();
  });

  it('does not reload when sessionStorage is unavailable (the loop guard cannot be kept)', () => {
    const reload = vi.fn();
    off = installStaleChunkReload({ storage: null, reload });
    preloadError();
    expect(reload).not.toHaveBeenCalled();
  });

  it('also reacts to an unhandled dynamic-import rejection, but not to other rejections', () => {
    const reload = vi.fn();
    off = installStaleChunkReload({ storage: memoryStorage(), reload });
    const other = new Event('unhandledrejection') as Event & { reason: unknown };
    other.reason = new Error('boom');
    window.dispatchEvent(other);
    expect(reload).not.toHaveBeenCalled();
    const chunk = new Event('unhandledrejection') as Event & { reason: unknown };
    chunk.reason = new TypeError('Failed to fetch dynamically imported module: https://x/a.js');
    window.dispatchEvent(chunk);
    expect(reload).toHaveBeenCalledTimes(1);
  });
});

describe('reloadGuard', () => {
  it('reports the first active blocker, treats a throwing predicate as active, and unregisters', () => {
    expect(reloadBlockedBy()).toBeNull();
    const a = registerReloadBlocker('a', () => false);
    const b = registerReloadBlocker('b', () => {
      throw new Error('x');
    });
    expect(reloadBlockedBy()).toBe('b');
    b();
    expect(reloadBlockedBy()).toBeNull();
    a();
  });
});
