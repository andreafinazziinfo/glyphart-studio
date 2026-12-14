// Resolvable stand-in for the optional peer `vue` (aliased in vitest.config.ts).
// Supports setup lifecycle hooks (`onMounted`, `watch`) so tests can drive reactivity without installing Vue.
export interface StubRef<T = unknown> {
  value: T;
}

export interface StubVNode {
  type: unknown;
  props: Record<string, unknown> | null;
  children?: unknown;
}

interface WatchEntry {
  source: () => unknown;
  cb: (value: unknown, oldValue: unknown) => void;
  last: unknown;
  deep: boolean;
}

interface ActiveInstance {
  mounted: Array<() => void>;
  watchers: WatchEntry[];
}

let activeInstance: ActiveInstance | null = null;

export function ref<T>(value?: T): StubRef<T | undefined> {
  return { value };
}

export function h(type: string | object, props?: Record<string, unknown> | null, children?: unknown): StubVNode {
  return { type, props: props ?? null, children };
}

export function onMounted(fn: () => void): void {
  activeInstance?.mounted.push(fn);
}

export function watch<T>(
  source: (() => T) | StubRef<T>,
  cb: (value: T, oldValue: T | undefined) => void,
  options?: { deep?: boolean; immediate?: boolean }
): () => void {
  const getter = typeof source === 'function' ? source : () => source.value;
  const initial = getter();
  const entry: WatchEntry = {
    source: getter,
    cb: cb as (v: unknown, o: unknown) => void,
    last: options?.deep && initial && typeof initial === 'object' ? JSON.stringify(initial) : initial,
    deep: Boolean(options?.deep),
  };
  activeInstance?.watchers.push(entry);
  if (options?.immediate) cb(initial, undefined);
  return () => {
    if (!activeInstance) return;
    const idx = activeInstance.watchers.indexOf(entry);
    if (idx >= 0) activeInstance.watchers.splice(idx, 1);
  };
}

export function defineComponent<T>(options: T): T {
  return options;
}

/** Test harness helper (used only by packages/player/test/vue.test.ts). */
export function __createStubContext(): {
  instance: ActiveInstance;
  runSetup<R>(fn: () => R): R;
  triggerMounted(): void;
  flushWatchers(): void;
} {
  const instance: ActiveInstance = { mounted: [], watchers: [] };
  return {
    instance,
    runSetup<R>(fn: () => R): R {
      const prev = activeInstance;
      activeInstance = instance;
      try {
        return fn();
      } finally {
        activeInstance = prev;
      }
    },
    triggerMounted(): void {
      for (const cb of instance.mounted) cb();
    },
    flushWatchers(): void {
      for (const w of instance.watchers) {
        const next = w.source();
        const sig = w.deep && next && typeof next === 'object' ? JSON.stringify(next) : next;
        if (sig !== w.last) {
          const prev = w.last;
          w.last = sig;
          w.cb(next, prev);
        }
      }
    },
  };
}
