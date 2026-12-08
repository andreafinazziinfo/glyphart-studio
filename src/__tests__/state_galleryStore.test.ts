import { describe, expect, it, vi } from 'vitest';
import { createGallerySlice, initialGalleryState } from '../state/galleryStore';

describe('gallery slice (ADR-008)', () => {
  it('starts closed with no remix attribution', () => {
    expect(initialGalleryState()).toEqual({ open: false, remixOf: null });
  });

  it('open accepts values and updaters, remixOf is replaceable and notifies once per change', () => {
    const slice = createGallerySlice();
    const listener = vi.fn();
    slice.store.subscribe(listener);
    slice.actions.setOpen(true);
    slice.actions.setOpen((v) => !v);
    expect(slice.store.getState().open).toBe(false);
    const remix = { source: 'gallery' as const, id: 'a', name: 'A' };
    slice.actions.setRemixOf(remix);
    slice.actions.setRemixOf(remix);
    expect(slice.store.getState().remixOf).toBe(remix);
    slice.actions.setRemixOf(null);
    expect(listener).toHaveBeenCalledTimes(4);
  });
});
