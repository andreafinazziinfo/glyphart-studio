import { useCallback, useEffect, useRef, useState } from 'react';
import type { AnyGlyphProjectFile } from '../types/project';
import {
  AutosaveEntry,
  clearAutosaveProject,
  loadAutosaveProject,
  saveAutosaveProject,
} from '../utils/autosaveDb';
import { logger } from '../utils/logger';

const log = logger.scope('autosave');

export interface UseAutosaveOptions {
  buildProject: () => AnyGlyphProjectFile;
  /** Change signal serialized/bumped when state edits occur (e.g. config/keyframes/sceneObjects). */
  changeKey: unknown;
  /** Debounce delay in ms before writing to IndexedDB. Defaults to 1800ms. */
  debounceMs?: number;
}

export interface UseAutosaveResult {
  recoverableEntry: AutosaveEntry | null;
  dismissRecovery: () => void;
  consumeRecovery: () => AnyGlyphProjectFile | null;
  /**
   * Applies the recoverable project through `apply` (which returns an error message or null).
   * On failure the stored entry is kept and autosave writes are suspended, so the next edit cannot
   * overwrite it, until the user dismisses it or a later restore succeeds (TD-070). Returns the error.
   */
  tryRecovery: (apply: (project: AnyGlyphProjectFile) => string | null) => string | null;
  lastSavedAt: number | null;
}

/**
 * Crash-recovery IndexedDB autosave hook.
 * Checks for an existing recovery snapshot once on mount and debounces saves on subsequent edits.
 */
export function useAutosave({
  buildProject,
  changeKey,
  debounceMs = 1800,
}: UseAutosaveOptions): UseAutosaveResult {
  const [recoverableEntry, setRecoverableEntry] = useState<AutosaveEntry | null>(null);
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null);
  const buildProjectRef = useRef(buildProject);
  const hydratedRef = useRef(false);
  const firstChangeSkippedRef = useRef(false);
  const restoreFailedRef = useRef(false);
  /** An edit whose debounce elapsed before the recovery check finished: saved right after it (TD-069). */
  const pendingSaveRef = useRef(false);

  const persistNow = useCallback(() => {
    if (restoreFailedRef.current) return;
    const proj = buildProjectRef.current();
    void saveAutosaveProject(proj).then((ok) => {
      if (ok) setLastSavedAt(Date.now());
      else log.warn('Autosave could not be persisted (IndexedDB and localStorage both failed)');
    }).catch((err: unknown) => {
      log.warn('Autosave failed', err);
    });
  }, []);

  useEffect(() => {
    buildProjectRef.current = buildProject;
  }, [buildProject]);

  // Check for an existing autosave once on mount
  useEffect(() => {
    let active = true;
    void loadAutosaveProject().then((entry) => {
      if (!active) return;
      hydratedRef.current = true;
      if (entry && entry.project) {
        setRecoverableEntry(entry);
      }
      // A debounce that fired before this point must not be lost, but a stored crash snapshot is never
      // overwritten while it is still offered for recovery.
      if (pendingSaveRef.current && !(entry && entry.project)) {
        pendingSaveRef.current = false;
        persistNow();
      }
    }).catch((err: unknown) => {
      hydratedRef.current = true;
      log.warn('Autosave recovery check failed', err);
      if (pendingSaveRef.current) {
        pendingSaveRef.current = false;
        persistNow();
      }
    });
    return () => {
      active = false;
    };
  }, [persistNow]);

  // Debounced autosave on changes (skip initial mount snapshot so we never overwrite a crash recovery entry)
  useEffect(() => {
    if (!firstChangeSkippedRef.current) {
      firstChangeSkippedRef.current = true;
      return;
    }
    const timer = window.setTimeout(() => {
      if (!hydratedRef.current) {
        pendingSaveRef.current = true;
        return;
      }
      persistNow();
    }, debounceMs);

    return () => window.clearTimeout(timer);
  }, [changeKey, debounceMs, persistNow]);

  const dismissRecovery = useCallback(() => {
    restoreFailedRef.current = false;
    setRecoverableEntry(null);
    void clearAutosaveProject();
  }, []);

  const consumeRecovery = useCallback((): AnyGlyphProjectFile | null => {
    if (!recoverableEntry) return null;
    const proj = recoverableEntry.project;
    setRecoverableEntry(null);
    return proj;
  }, [recoverableEntry]);

  const tryRecovery = useCallback(
    (apply: (project: AnyGlyphProjectFile) => string | null): string | null => {
      if (!recoverableEntry) return null;
      const error = apply(recoverableEntry.project);
      if (error) {
        restoreFailedRef.current = true;
        return error;
      }
      restoreFailedRef.current = false;
      setRecoverableEntry(null);
      return null;
    },
    [recoverableEntry]
  );

  return {
    recoverableEntry,
    dismissRecovery,
    consumeRecovery,
    tryRecovery,
    lastSavedAt,
  };
}
