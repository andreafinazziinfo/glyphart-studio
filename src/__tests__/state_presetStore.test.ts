// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG } from '../data/presets';
import { createPresetSlice, loadStoredPresets, MAX_SAVED_PRESETS } from '../state/presetStore';
import { LEGACY_PRESETS_STORAGE_KEY, PRESETS_STORAGE_KEY } from '../utils/storageMigration';

beforeEach(() => {
  localStorage.clear();
  // Preset ids come from Date.now(): make each call distinct.
  let now = 1_000;
  vi.spyOn(Date, 'now').mockImplementation(() => (now += 1));
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('preset slice (TD-001 step 3)', () => {
  it('loads stored presets, including the legacy key, and writes them back once', () => {
    localStorage.setItem(LEGACY_PRESETS_STORAGE_KEY, JSON.stringify([{ id: 'p1', name: 'Old' }]));
    const slice = createPresetSlice();
    expect(slice.store.getState().savedPresets.map((p) => p.id)).toEqual(['p1']);
    expect(JSON.parse(localStorage.getItem(PRESETS_STORAGE_KEY)!)).toEqual([{ id: 'p1', name: 'Old' }]);
  });

  it('corrupt or non-array storage starts empty', () => {
    localStorage.setItem(PRESETS_STORAGE_KEY, '{nope');
    expect(loadStoredPresets()).toEqual([]);
    localStorage.setItem(PRESETS_STORAGE_KEY, '{"a":1}');
    expect(loadStoredPresets()).toEqual([]);
    expect(loadStoredPresets(null)).toEqual([]);
  });

  it('save prepends a copy of the config, keeps the newest 10 and persists every change', () => {
    const slice = createPresetSlice();
    const config = { ...DEFAULT_CONFIG };
    for (let i = 0; i < MAX_SAVED_PRESETS + 2; i += 1) slice.actions.save(`p${i}`, config);
    const saved = slice.store.getState().savedPresets;
    expect(saved).toHaveLength(MAX_SAVED_PRESETS);
    expect(saved[0].name).toBe(`p${MAX_SAVED_PRESETS + 1}`);
    expect(saved[0].config).toEqual(config);
    expect(saved[0].config).not.toBe(config);
    slice.actions.remove(saved[0].id);
    const stored = JSON.parse(localStorage.getItem(PRESETS_STORAGE_KEY)!) as { name: string }[];
    expect(stored).toHaveLength(MAX_SAVED_PRESETS - 1);
    expect(stored[0].name).toBe(`p${MAX_SAVED_PRESETS}`);
  });

  it('a storage that throws on write keeps presets in memory', () => {
    const throwing = {
      getItem: () => null,
      setItem: () => {
        throw new Error('QuotaExceededError');
      },
      removeItem: () => undefined,
    } as unknown as Storage;
    const slice = createPresetSlice(throwing);
    slice.actions.save('x', DEFAULT_CONFIG);
    expect(slice.store.getState().savedPresets).toHaveLength(1);
  });
});
