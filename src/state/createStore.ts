import { useCallback, useSyncExternalStore } from 'react';

/**
 * Minimal external store (TD-001, ADR-008).
 *
 * - State is an immutable object: every effective `setState` produces a new object, so the
 *   object itself is a valid `useSyncExternalStore` snapshot.
 * - A patch whose fields are all `Object.is`-equal to the current ones is a no-op (no new
 *   object, no notification), mirroring React's `useState` bail-out.
 * - No middleware, no devtools, no dependency: React's `useSyncExternalStore` is enough.
 */
export type Listener = () => void;
export type StatePatch<T> = Partial<T> | ((prev: T) => Partial<T>);

export interface Store<T extends object> {
  getState(): T;
  setState(patch: StatePatch<T>): void;
  subscribe(listener: Listener): () => void;
}

/** Read side of a store: enough to subscribe a component (`useStore`) without being able to write. */
export type ReadableStore<T extends object> = Pick<Store<T>, 'getState' | 'subscribe'>;

/** Same shape as React's `Dispatch<SetStateAction<V>>`, so `useState` setters can be swapped 1:1. */
export type FieldSetter<V> = (value: V | ((prev: V) => V)) => void;

export function createStore<T extends object>(initialState: T): Store<T> {
  let state = initialState;
  const listeners = new Set<Listener>();

  return {
    getState: () => state,
    setState(patch) {
      const partial = typeof patch === 'function' ? patch(state) : patch;
      let changed = false;
      for (const key of Object.keys(partial) as (keyof T)[]) {
        if (!Object.is(state[key], partial[key])) {
          changed = true;
          break;
        }
      }
      if (!changed) return;
      state = { ...state, ...partial };
      // Copy so a listener that unsubscribes (or subscribes) while notifying does not skip others.
      for (const listener of [...listeners]) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

/** A stable setter for one field, accepting a value or an updater like a `useState` setter. */
export function fieldSetter<T extends object, K extends keyof T>(store: Store<T>, key: K): FieldSetter<T[K]> {
  return (value) => {
    store.setState((prev) => {
      const next = typeof value === 'function' ? (value as (p: T[K]) => T[K])(prev[key]) : value;
      return { [key]: next } as unknown as Partial<T>;
    });
  };
}

const identity = <T,>(value: T) => value;

/**
 * Subscribes a component to a store. Without a selector the whole state object is returned (the
 * component re-renders on every change, like a set of `useState` calls in the same component).
 * A selector must return a primitive or a reference already held by the state: returning a fresh
 * object on every call would re-render forever (`useSyncExternalStore` compares with `Object.is`).
 */
export function useStore<T extends object>(store: ReadableStore<T>): T;
export function useStore<T extends object, S>(store: ReadableStore<T>, selector: (state: T) => S): S;
export function useStore<T extends object, S>(store: ReadableStore<T>, selector: (state: T) => S = identity as (state: T) => S): S {
  const getSnapshot = useCallback(() => selector(store.getState()), [store, selector]);
  return useSyncExternalStore(store.subscribe, getSnapshot, getSnapshot);
}
