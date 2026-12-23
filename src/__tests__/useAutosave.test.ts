// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AutosaveEntry } from '../utils/autosaveDb';

const db = vi.hoisted(() => ({
  load: vi.fn(),
  save: vi.fn(),
  clear: vi.fn(),
}));
vi.mock('../utils/autosaveDb', () => ({
  loadAutosaveProject: db.load,
  saveAutosaveProject: db.save,
  clearAutosaveProject: db.clear,
}));

import { useAutosave } from '../hooks/useAutosave';

const project = { version: 5 } as never;

describe('useAutosave (TD-069)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    db.load.mockReset();
    db.save.mockReset().mockResolvedValue(true);
    db.clear.mockReset();
  });
  afterEach(() => vi.useRealTimers());

  function mount(changeKey: number) {
    return renderHook(({ k }) => useAutosave({ buildProject: () => project, changeKey: k, debounceMs: 100 }), {
      initialProps: { k: changeKey },
    });
  }

  it('saves an edit whose debounce elapsed before the recovery check finished', async () => {
    let resolveLoad: (e: AutosaveEntry | null) => void = () => {};
    db.load.mockReturnValue(new Promise<AutosaveEntry | null>((r) => { resolveLoad = r; }));
    const { rerender } = mount(0);
    rerender({ k: 1 });
    await act(async () => { await vi.advanceTimersByTimeAsync(150); });
    expect(db.save).not.toHaveBeenCalled(); // not hydrated yet: nothing may overwrite a crash snapshot

    await act(async () => { resolveLoad(null); await Promise.resolve(); });
    expect(db.save).toHaveBeenCalledTimes(1);
  });

  it('does not overwrite a stored crash snapshot that is still offered for recovery', async () => {
    let resolveLoad: (e: AutosaveEntry | null) => void = () => {};
    db.load.mockReturnValue(new Promise<AutosaveEntry | null>((r) => { resolveLoad = r; }));
    const { rerender, result } = mount(0);
    rerender({ k: 1 });
    await act(async () => { await vi.advanceTimersByTimeAsync(150); });
    await act(async () => { resolveLoad({ project, savedAt: 1 } as unknown as AutosaveEntry); await Promise.resolve(); });
    expect(result.current.recoverableEntry).not.toBeNull();
    expect(db.save).not.toHaveBeenCalled();
  });

  it('saves normally once hydrated', async () => {
    db.load.mockResolvedValue(null);
    const { rerender } = mount(0);
    await act(async () => { await Promise.resolve(); });
    rerender({ k: 1 });
    await act(async () => { await vi.advanceTimersByTimeAsync(150); });
    expect(db.save).toHaveBeenCalledTimes(1);
  });
});
