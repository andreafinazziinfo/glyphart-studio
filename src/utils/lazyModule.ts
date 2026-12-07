/**
 * Cache + state machine around a dynamic `import()`.
 * - One in-flight promise is shared by every caller.
 * - A failed import is not cached: the next `load()` retries (e.g. after a flaky network).
 * - `subscribe` / `getStatus` are shaped for React's `useSyncExternalStore`.
 */
export type LazyStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface LazyModule<T> {
  /** Resolved value, or null while not loaded (synchronous check for hot paths). */
  get(): T | null;
  load(): Promise<T>;
  getStatus(): LazyStatus;
  subscribe(listener: () => void): () => void;
}

export function createLazyModule<T>(importer: () => Promise<T>): LazyModule<T> {
  let value: T | null = null;
  let pending: Promise<T> | null = null;
  let status: LazyStatus = 'idle';
  const listeners = new Set<() => void>();

  const setStatus = (next: LazyStatus) => {
    if (status === next) return;
    status = next;
    for (const listener of [...listeners]) listener();
  };

  return {
    get: () => value,
    getStatus: () => status,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    load() {
      if (value !== null) return Promise.resolve(value);
      if (pending) return pending;
      setStatus('loading');
      pending = importer().then(
        (loaded) => {
          value = loaded;
          pending = null;
          setStatus('ready');
          return loaded;
        },
        (err: unknown) => {
          pending = null;
          setStatus('error');
          throw err;
        }
      );
      return pending;
    },
  };
}
