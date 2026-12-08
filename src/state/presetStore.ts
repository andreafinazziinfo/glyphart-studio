import type { SavedPreset, StudioConfig } from '../types/studio';
import { logger } from '../utils/logger';
import {
  LEGACY_PRESETS_STORAGE_KEY,
  PRESETS_STORAGE_KEY,
  readWithLegacyFallback,
} from '../utils/storageMigration';
import { createStore, type Store } from './createStore';

const log = logger.scope('app');

/** User presets saved from the timeline dock, persisted in localStorage (TD-001 step 3, ADR-008). */
export interface PresetState {
  savedPresets: SavedPreset[];
}

/** Most recent presets kept (the new one plus the previous 9). */
export const MAX_SAVED_PRESETS = 10;

/** `localStorage`, or null where it is missing or access throws (sandboxed iframes, some private modes). */
function defaultStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export function loadStoredPresets(storage: Storage | null = defaultStorage()): SavedPreset[] {
  if (!storage) return [];
  try {
    const raw = readWithLegacyFallback(storage, PRESETS_STORAGE_KEY, LEGACY_PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as SavedPreset[]) : [];
  } catch (err) {
    // Corrupt or unreadable stored presets: start with an empty list (safe, user presets are re-creatable).
    log.warn('Could not read stored presets', err);
    return [];
  }
}

function persistPresets(presets: SavedPreset[], storage: Storage | null) {
  if (!storage) return;
  try {
    storage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(presets));
  } catch (err) {
    // Storage full or unavailable (private mode): presets stay in memory for this session only.
    log.debug('Could not persist presets', err);
  }
}

export interface PresetSlice {
  store: Store<PresetState>;
  actions: {
    /** Saves a copy of `config` as the newest preset. */
    save(name: string, config: StudioConfig): void;
    remove(id: string): void;
  };
}

/**
 * Loads the stored presets, writes them back once (as the former mount effect did) and persists
 * every later change.
 */
export function createPresetSlice(storage: Storage | null = defaultStorage()): PresetSlice {
  const store = createStore<PresetState>({ savedPresets: loadStoredPresets(storage) });
  persistPresets(store.getState().savedPresets, storage);
  store.subscribe(() => persistPresets(store.getState().savedPresets, storage));
  return {
    store,
    actions: {
      save(name, config) {
        store.setState((s) => ({
          savedPresets: [
            { id: `${Date.now()}`, name, createdAt: Date.now(), config: { ...config } },
            ...s.savedPresets.slice(0, MAX_SAVED_PRESETS - 1),
          ],
        }));
      },
      remove(id) {
        store.setState((s) => ({ savedPresets: s.savedPresets.filter((p) => p.id !== id) }));
      },
    },
  };
}
