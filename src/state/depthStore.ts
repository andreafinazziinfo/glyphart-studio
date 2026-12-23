import { decodeImageFile } from '../depth/loadDepthImage';
import { domRasterizer } from '../depth/domRasterizer';
import { DepthSession, type DepthImageSource } from '../depth/depthSession';
import type { DepthKind, DepthNotice } from '../depth/types';
import { createStore, type Store } from './createStore';

/**
 * Depth + parallax for the uploaded image (Piano v10 F7, ADR-008 slice). The pixel data lives in the
 * `session` (not state: nothing renders it); the store holds what the panel and the live hook react to.
 */
export interface DepthState {
  /** Bumped whenever the source image or the depth map changes, so effects re-prepare. */
  revision: number;
  hasSource: boolean;
  kind: DepthKind;
  /** File name of the loaded depth map, null for the heuristic. */
  mapLabel: string | null;
  notice: DepthNotice;
}

export function initialDepthState(): DepthState {
  return { revision: 0, hasSource: false, kind: 'none', mapLabel: null, notice: null };
}

export function createDepthActions(store: Store<DepthState>, session: DepthSession) {
  const bump = (patch: Partial<DepthState>) =>
    store.setState((prev) => ({
      revision: prev.revision + 1,
      hasSource: session.hasSource(),
      kind: session.kind(),
      ...patch,
    }));
  const mapLoaded = (source: DepthImageSource, width: number, height: number, label: string) => {
    const res = session.setDepthMap(source, width, height);
    if (res === 'ok') bump({ mapLabel: label, notice: null });
    else store.setState({ notice: res });
    return res;
  };
  return {
    /** A new image became the media source (replaces the previous one and drops its depth map). */
    sourceLoaded(source: DepthImageSource, width: number, height: number) {
      session.setSource(source, width, height);
      bump({ mapLabel: null, notice: null });
    },
    /** The media source is gone, or is not a still image (video, webcam, paint frame). */
    sourceCleared() {
      if (!session.hasSource() && store.getState().revision === 0) return; // never used: stay silent
      session.clearSource();
      bump({ mapLabel: null, notice: null });
    },
    /** A decoded depth map image; the result is reflected in `notice`. */
    mapLoaded,
    /** Decodes a depth map file and applies it; every failure becomes a notice, never an exception. */
    async loadMapFile(file: File) {
      const decoded = await decodeImageFile(file);
      if (decoded === null || decoded === 'too-large') {
        const notice = decoded === null ? ('decode' as const) : ('too-large' as const);
        store.setState({ notice });
        return notice;
      }
      const res = mapLoaded(decoded.image, decoded.width, decoded.height, file.name);
      if (res !== 'ok') decoded.image.close(); // refused: the session did not take ownership
      return res;
    },
    mapFailed(notice: Exclude<DepthNotice, null>) {
      store.setState({ notice });
    },
    clearMap() {
      session.clearDepthMap();
      bump({ mapLabel: null, notice: null });
    },
    dismissNotice() {
      store.setState({ notice: null });
    },
  };
}

export type DepthActions = ReturnType<typeof createDepthActions>;

export interface DepthSlice {
  store: Store<DepthState>;
  actions: DepthActions;
  session: DepthSession;
}

export function createDepthSlice(session: DepthSession = new DepthSession(domRasterizer)): DepthSlice {
  const store = createStore(initialDepthState());
  return { store, actions: createDepthActions(store, session), session };
}
