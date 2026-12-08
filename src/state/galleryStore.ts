import type { RemixAttribution } from '../types/project';
import { createStore, fieldSetter, type Store } from './createStore';

/**
 * Gallery view state (ADR-008 slice): modal visibility and the remix attribution of the project
 * currently loaded in the studio. The works themselves live in IndexedDB and are only read by the
 * lazy gallery chunk, never held here.
 */
export interface GalleryState {
  open: boolean;
  /** Attribution carried by the current project, written into every .glyph / gallery save. */
  remixOf: RemixAttribution | null;
}

export function initialGalleryState(): GalleryState {
  return { open: false, remixOf: null };
}

export function createGalleryActions(store: Store<GalleryState>) {
  return {
    setOpen: fieldSetter(store, 'open'),
    setRemixOf: fieldSetter(store, 'remixOf'),
  };
}

export type GalleryActions = ReturnType<typeof createGalleryActions>;

export interface GallerySlice {
  store: Store<GalleryState>;
  actions: GalleryActions;
}

export function createGallerySlice(initial: GalleryState = initialGalleryState()): GallerySlice {
  const store = createStore(initial);
  return { store, actions: createGalleryActions(store) };
}
