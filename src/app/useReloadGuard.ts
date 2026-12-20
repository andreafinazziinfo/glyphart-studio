import { useEffect } from 'react';
import type { AppStores } from '../state/appStores';
import { registerReloadBlocker } from '../utils/reloadGuard';

/**
 * TD-049 b: while a live recording, an API export or in-memory timeline keyframes exist, the
 * automatic reload after a stale chunk is held back (the user can reload by hand). Keyframes count as
 * unsaved work: the store has no "saved" marker, so the conservative reading is "any keyframe".
 * Reads the stores at call time; nothing is subscribed.
 */
export function useReloadGuard(stores: AppStores): void {
  useEffect(() => {
    const offs = [
      registerReloadBlocker('recording', () => stores.exports.store.getState().recording),
      registerReloadBlocker('api-export', () => stores.exports.store.getState().apiExporting !== null),
      registerReloadBlocker('timeline-edits', () => stores.timeline.store.getState().keyframes.length > 0),
    ];
    return () => offs.forEach((off) => off());
  }, [stores]);
}
