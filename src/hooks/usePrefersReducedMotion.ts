import { useEffect, useRef, useSyncExternalStore } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';

function subscribe(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {};
  const mql = window.matchMedia(QUERY);
  mql.addEventListener('change', onChange);
  return () => mql.removeEventListener('change', onChange);
}

function getSnapshot(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' && window.matchMedia(QUERY).matches;
}

/** True while the OS / browser asks for reduced motion. Updates live when the setting changes. */
export function usePrefersReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}

/**
 * Calls `pause` when reduced motion is requested (on mount and whenever the setting turns on), so the
 * animated canvas does not autoplay. The canvas stays under user control: the play button and the Space
 * shortcut still start it, and nothing forces it to pause again until the setting is toggled.
 */
export function usePauseOnReducedMotion(pause: () => void): void {
  const reduced = usePrefersReducedMotion();
  const pauseRef = useRef(pause);
  useEffect(() => {
    pauseRef.current = pause;
  });
  useEffect(() => {
    if (reduced) pauseRef.current();
  }, [reduced]);
}
