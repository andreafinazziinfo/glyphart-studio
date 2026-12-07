/**
 * One-time localStorage migration helpers for the GlyphForge/Plety -> GlyphArt rename (ADR-006).
 * Legacy keys are only ever READ: they are never modified or deleted, so a downgrade keeps working.
 */

import { logger } from './logger';

const log = logger.scope('storage');

/** Current key for the saved presets list. */
export const PRESETS_STORAGE_KEY = 'glyphart_presets_v1';
/** Legacy key written by versions <= 6.x (Plety ASCII Hub). */
export const LEGACY_PRESETS_STORAGE_KEY = 'plety_ascii_hub_presets_v3';

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

/**
 * Reads `key`; if it is missing, reads `legacyKey`, copies the value to `key` (best effort) and returns it.
 * The legacy entry is left untouched. Returns `null` when neither key holds a value.
 */
export function readWithLegacyFallback(
  storage: StorageLike,
  key: string,
  legacyKey: string
): string | null {
  const current = storage.getItem(key);
  if (current !== null) return current;
  const legacy = storage.getItem(legacyKey);
  if (legacy === null) return null;
  try {
    storage.setItem(key, legacy);
  } catch (err) {
    // Quota / privacy mode: the legacy value is still returned for this session.
    log.debug('Could not copy legacy storage value to new key', err);
  }
  return legacy;
}
