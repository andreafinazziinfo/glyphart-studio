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

/**
 * Returns a merge key when `patch` updates only numeric properties (continuous slider drags).
 * Discrete edits (scene switches, render style, palette, toggles) return `null` so separate user
 * actions are never swallowed into an earlier 350 ms merge window.
 */
function patchMergeKey(patch: Partial<StudioConfig>): string | null {
  const keys = Object.keys(patch);
  if (keys.length === 0) return null;
  for (const key of keys) {
    if (typeof patch[key as keyof StudioConfig] !== 'number') return null;
  }
  return keys.length === 1 ? keys[0] : keys.sort().join(',');
}

export function createConfigActions(store: Store<ConfigState>, now: () => number = () => performance.now()) {
  // History merge tracking. Not state: nothing renders it (was `lastHistoryPushRef`).
  let lastHistoryPush = 0;
  let lastMergeKey: string | null = null;
  let inSameTurn = false;

  const resetMergeWindow = () => {
    lastHistoryPush = 0;
    lastMergeKey = null;
    inSameTurn = false;
  };

  return {
    /**
     * Shallow-merges `patch` into the config. With `recordHistory` (default) the current config is
     * pushed onto the undo stack and the redo stack is cleared. Continuous numeric drags on the
     * same field(s) within `HISTORY_MERGE_MS`, as well as multiple updates in the same synchronous
     * turn (Copilot / automation batches), share one undo step. Discrete edits on separate turns
     * always record their own undo step. Always produces a new config object, even for an empty
     * patch (the engine push and autosave key depend on that).
     */
    update(patch: Partial<StudioConfig>, recordHistory = true) {
      let push = false;
      if (recordHistory) {
        const t = now();
        const key = patchMergeKey(patch);
        const dt = t - lastHistoryPush;
        const withinWindow = lastHistoryPush > 0 && dt <= HISTORY_MERGE_MS;
        const sameBatch = inSameTurn && dt <= 16;
        const sameNumericDrag = key !== null && key === lastMergeKey;
        if (!withinWindow || (!sameBatch && !sameNumericDrag)) {
          lastHistoryPush = t;
          lastMergeKey = key;
          if (!inSameTurn) {
            inSameTurn = true;
            queueMicrotask(() => {
              inSameTurn = false;
            });
          }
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
      resetMergeWindow();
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
      resetMergeWindow();
      store.setState((s) => {
        if (s.historyFuture.length === 0) return {};
        return {
          config: s.historyFuture[0],
          historyFuture: s.historyFuture.slice(1),
          historyPast: [...s.historyPast.slice(-(HISTORY_LIMIT - 1)), s.config],
        };
      });
    },
    /** Starts a fresh history: drops both stacks, leaves the config untouched (scene switch, TD-068 5). */
    clearHistory() {
      resetMergeWindow();
      store.setState({ historyPast: [], historyFuture: [] });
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
