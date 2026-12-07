import { vi } from 'vitest';

/** Class whose every method is a vi.fn() returning `undefined` unless overridden in `impl`. */
export function createAutoMockClass(impl: Record<string, (...args: never[]) => unknown> = {}) {
  const instances: Record<string, ReturnType<typeof vi.fn>>[] = [];
  class AutoMock {
    constructor(...args: unknown[]) {
      const store: Record<string, ReturnType<typeof vi.fn>> = {};
      const proxy = new Proxy(this as unknown as Record<string | symbol, unknown>, {
        get(target, prop) {
          if (prop === '__args') return args;
          if (typeof prop === 'symbol' || prop === 'then') return target[prop];
          if (prop in target) return target[prop];
          if (!store[prop]) store[prop] = vi.fn(impl[prop] ?? (() => undefined));
          return store[prop];
        },
        set(target, prop, value) {
          target[prop] = value;
          return true;
        },
      });
      instances.push(store);
      return proxy;
    }
  }
  return { AutoMock, instances };
}

export const FAKE_GRID = {
  cols: 8,
  rows: 4,
  chars: Array.from({ length: 32 }, (_, i) => (i % 3 === 0 ? '#' : ' ')),
  colors: Array.from({ length: 32 }, () => [255, 255, 255] as [number, number, number]),
  bgColors: Array.from({ length: 32 }, () => [0, 0, 0] as [number, number, number]),
};
