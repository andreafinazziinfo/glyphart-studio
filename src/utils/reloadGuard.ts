/**
 * Registry of "do not reload the page now" conditions (TD-049 b). The automatic reload after a
 * stale lazy chunk (see `staleChunkReload.ts`) must never destroy a running export, a live
 * recording or timeline edits that exist only in memory. Owners register a predicate and drop it
 * when they unmount; the reload asks `reloadBlockedBy()` right before it acts.
 */
type Blocker = { reason: string; isActive: () => boolean };

const blockers = new Set<Blocker>();

/** Registers a condition; returns the function that removes it. Predicates must not throw. */
export function registerReloadBlocker(reason: string, isActive: () => boolean): () => void {
  const blocker: Blocker = { reason, isActive };
  blockers.add(blocker);
  return () => {
    blockers.delete(blocker);
  };
}

/** Reason of the first active blocker, or null when a reload is safe. A throwing predicate counts as active. */
export function reloadBlockedBy(): string | null {
  for (const blocker of blockers) {
    try {
      if (blocker.isActive()) return blocker.reason;
    } catch {
      return blocker.reason;
    }
  }
  return null;
}
