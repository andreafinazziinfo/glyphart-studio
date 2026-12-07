import { DEFAULT_CONFIG } from '../data/presets';
import type { StudioConfig } from '../types/studio';
import { createStore, fieldSetter, type Store } from './createStore';

/**
 * Studio config + undo/redo history (TD-001 step 2, ADR-008). Formerly four `useState` in `App`;
 * `App.updateConfig` is now a facade over `actions.update` with the same signature and behaviour.
 */
export interface ConfigState {
  config: StudioConfig;
  /** Oldest first; the last entry is what `undo` restores. */
  historyPast: StudioConfig[];
  /** Nearest first; the first entry is what `redo` restores. */
  historyFuture: StudioConfig[];
  /** Custom GLSL carried by an untrusted `#preset=` link: compiled only after an explicit click. */
  pendingShaderCode: string | null;
}

/** Max entries kept in each history stack. */
export const HISTORY_LIMIT = 30;
/** Recorded updates closer than this (ms) to the previous history push share one undo step. */
export const HISTORY_MERGE_MS = 350;

export interface InitialConfigLoad {
  config: StudioConfig;
  pendingShaderCode: string | null;
}

export function initialConfigState(load: InitialConfigLoad = { config: DEFAULT_CONFIG, pendingShaderCode: null }): ConfigState {
  return { config: load.config, historyPast: [], historyFuture: [], pendingShaderCode: load.pendingShaderCode };
}

export function createConfigActions(store: Store<ConfigState>, now: () => number = () => performance.now()) {
  // Time of the last history push. Not state: nothing renders it (was `lastHistoryPushRef`).
  let lastHistoryPush = 0;

  return {
    /**
     * Shallow-merges `patch` into the config. With `recordHistory` (default) the current config is
     * pushed onto the undo stack and the redo stack is cleared, at most once per
     * `HISTORY_MERGE_MS` (a slider drag is one undo step). Always produces a new config object,
     * even for an empty patch (the engine push and autosave key depend on that).
     */
    update(patch: Partial<StudioConfig>, recordHistory = true) {
      let push = false;
      if (recordHistory) {
        const t = now();
        if (t - lastHistoryPush > HISTORY_MERGE_MS) {
          lastHistoryPush = t;
          push = true;
        }
      }
      store.setState((s) => ({
        config: { ...s.config, ...patch },
        ...(push
          ? { historyPast: [...s.historyPast.slice(-(HISTORY_LIMIT - 1)), s.config], historyFuture: [] }
          : {}),
      }));
    },
    /** Restores the previous config; the current one goes to the front of the redo stack. */
    undo() {
      store.setState((s) => {
        if (s.historyPast.length === 0) return {};
        return {
          config: s.historyPast[s.historyPast.length - 1],
          historyPast: s.historyPast.slice(0, -1),
          historyFuture: [s.config, ...s.historyFuture.slice(0, HISTORY_LIMIT - 1)],
        };
      });
    },
    /** Re-applies the next config; the current one goes back onto the undo stack. */
    redo() {
      store.setState((s) => {
        if (s.historyFuture.length === 0) return {};
        return {
          config: s.historyFuture[0],
          historyFuture: s.historyFuture.slice(1),
          historyPast: [...s.historyPast.slice(-(HISTORY_LIMIT - 1)), s.config],
        };
      });
    },
    /** Raw config setter, never recorded in history (per-frame sources: webcam mocap, MIDI). */
    setConfig: fieldSetter(store, 'config'),
    setPendingShaderCode: fieldSetter(store, 'pendingShaderCode'),
  };
}

export type ConfigActions = ReturnType<typeof createConfigActions>;

export interface ConfigSlice {
  store: Store<ConfigState>;
  actions: ConfigActions;
}

export function createConfigSlice(load?: InitialConfigLoad, now?: () => number): ConfigSlice {
  const store = createStore(initialConfigState(load));
  return { store, actions: createConfigActions(store, now) };
}
