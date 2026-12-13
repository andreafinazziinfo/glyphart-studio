import { useCallback, useEffect, useRef, useState } from 'react';
import {
  describeCommunityError,
  fetchCommunityIndex,
  type CommunityWork,
  type FetchLike,
} from '../../gallery/communityGallery';
import { logger } from '../../utils/logger';

const log = logger.scope('gallery');

export type CommunityState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; works: CommunityWork[] }
  | { status: 'error'; message: string };

/**
 * Community index of the gallery modal. Nothing is fetched until `load()` is called (the user opens
 * the Community tab): opening the gallery stays offline. A pending request is aborted on unmount.
 */
export function useCommunityGallery(fetchImpl?: FetchLike) {
  const [state, setState] = useState<CommunityState>({ status: 'idle' });
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => () => controllerRef.current?.abort(), []);

  const load = useCallback(async () => {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setState({ status: 'loading' });
    try {
      const works = await fetchCommunityIndex({ fetchImpl, signal: controller.signal });
      if (!controller.signal.aborted) setState({ status: 'ready', works });
    } catch (err) {
      if (controller.signal.aborted) return;
      log.warn('Community gallery index failed', err);
      setState({ status: 'error', message: describeCommunityError(err) });
    }
  }, [fetchImpl]);

  return { state, load };
}
