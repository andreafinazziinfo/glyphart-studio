import {
  GLYPH_FORMAT,
  GLYPH_MULTI_FORMAT,
  LEGACY_GLYPH_FORMAT,
  type AnyGlyphProjectFile,
  type GlyphProjectFile,
} from '../types/project';
import { logger } from './logger';

const log = logger.scope('autosave');

const DB_NAME = 'glyphart_autosave_v1';
/** Legacy (GlyphForge-era) names: read-only fallbacks, never modified or deleted by the migration. */
const LEGACY_DB_NAME = 'glyphforge_autosave_v1';
const LEGACY_LOCAL_STORAGE_KEY = 'glyphforge_autosave_v1:latest';
const DB_VERSION = 1;
const STORE_NAME = 'projects';
const LATEST_KEY = 'latest';
const LOCAL_STORAGE_KEY = 'glyphart_autosave_v1:latest';

export interface AutosaveEntry {
  savedAt: number;
  /** v5 single-scene project, or v7 multi-scene (ADR-027); restored through the `.glyph` import. */
  project: AnyGlyphProjectFile;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isValidAutosaveEntry(value: unknown): value is AutosaveEntry {
  if (!isRecord(value)) return false;
  if (typeof value.savedAt !== 'number' || !Number.isFinite(value.savedAt)) {
    return false;
  }
  if (!isRecord(value.project)) return false;
  if (value.project.format === GLYPH_MULTI_FORMAT) return Array.isArray(value.project.scenes);
  return (
    (value.project.format === GLYPH_FORMAT ||
      (value.project.format as unknown) === LEGACY_GLYPH_FORMAT) &&
    isRecord(value.project.config)
  );
}

function getIndexedDb(): IDBFactory | null {
  try {
    if (typeof indexedDB !== 'undefined' && indexedDB !== null) {
      return indexedDB;
    }
  } catch (err) {
    // Accessing indexedDB can throw SecurityError (blocked storage): report as unavailable.
    log.debug('indexedDB unavailable', err);
    return null;
  }
  return null;
}

function getLocalStorage(): Storage | null {
  try {
    if (typeof localStorage !== 'undefined' && localStorage !== null) {
      return localStorage;
    }
  } catch (err) {
    // Accessing localStorage can throw SecurityError (blocked storage): report as unavailable.
    log.debug('localStorage unavailable', err);
    return null;
  }
  return null;
}

/** Normalises an entry written by an older version (legacy `format` identifier) to the current shape. */
function normalizeAutosaveEntry(entry: AutosaveEntry): AutosaveEntry {
  const format: string = entry.project.format;
  if (format === GLYPH_FORMAT || format === GLYPH_MULTI_FORMAT) return entry;
  return { ...entry, project: { ...(entry.project as GlyphProjectFile), format: GLYPH_FORMAT } };
}

function openAutosaveDb(
  factory: IDBFactory,
  dbName: string = DB_NAME,
  createIfMissing = true
): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let req: IDBOpenDBRequest;
    try {
      req = factory.open(dbName, DB_VERSION);
    } catch (err) {
      reject(err);
      return;
    }

    req.onupgradeneeded = () => {
      if (!createIfMissing) {
        // The database did not exist: do not leave an empty legacy database behind.
        try {
          req.transaction?.abort();
        } catch (err) {
          // ignore: abort of a probe-only upgrade transaction
          log.debug('abort of legacy upgrade transaction failed', err);
        }
        return;
      }
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };

    req.onsuccess = () => {
      resolve(req.result);
    };

    req.onerror = () => {
      reject(req.error ?? new Error('Failed to open IndexedDB autosave database.'));
    };

    req.onblocked = () => {
      reject(new Error('IndexedDB autosave database open was blocked.'));
    };
  });
}

async function saveToIndexedDb(entry: AutosaveEntry): Promise<boolean> {
  const factory = getIndexedDb();
  if (!factory) return false;

  let db: IDBDatabase | null = null;
  try {
    db = await openAutosaveDb(factory);
    const activeDb = db;
    await new Promise<void>((resolve, reject) => {
      const tx = activeDb.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(entry, LATEST_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write transaction failed.'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB write transaction aborted.'));
    });
    return true;
  } catch (err) {
    // Caller falls back to localStorage; only a failure of both is a real loss (logged by saveAutosaveProject).
    log.warn('IndexedDB autosave write failed', err);
    return false;
  } finally {
    if (db) {
      try {
        db.close();
      } catch (err) {
        // Ignore close errors: the connection is dropped on GC anyway
        log.debug('IndexedDB close failed', err);
      }
    }
  }
}

async function loadFromIndexedDb(legacy = false): Promise<AutosaveEntry | null> {
  const factory = getIndexedDb();
  if (!factory) return null;

  let db: IDBDatabase | null = null;
  try {
    db = legacy
      ? await openAutosaveDb(factory, LEGACY_DB_NAME, false)
      : await openAutosaveDb(factory);
    const activeDb = db;
    const raw = await new Promise<unknown>((resolve, reject) => {
      const tx = activeDb.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(LATEST_KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB read request failed.'));
    });
    return isValidAutosaveEntry(raw) ? normalizeAutosaveEntry(raw) : null;
  } catch (err) {
    // A missing legacy DB is expected; for the current DB it is worth a warning.
    if (legacy) log.debug('No legacy autosave database', err);
    else log.warn('IndexedDB autosave read failed', err);
    return null;
  } finally {
    if (db) {
      try {
        db.close();
      } catch (err) {
        // Ignore close errors: the connection is dropped on GC anyway
        log.debug('IndexedDB close failed', err);
      }
    }
  }
}

async function clearFromIndexedDb(): Promise<void> {
  const factory = getIndexedDb();
  if (!factory) return;

  let db: IDBDatabase | null = null;
  try {
    db = await openAutosaveDb(factory);
    const activeDb = db;
    await new Promise<void>((resolve, reject) => {
      const tx = activeDb.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(LATEST_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB delete transaction failed.'));
      tx.onabort = () => reject(tx.error ?? new Error('IndexedDB delete transaction aborted.'));
    });
  } catch (err) {
    // Ignore IDB clear errors in restricted environments
    log.debug('IndexedDB autosave clear failed', err);
  } finally {
    if (db) {
      try {
        db.close();
      } catch (err) {
        // Ignore close errors: the connection is dropped on GC anyway
        log.debug('IndexedDB close failed', err);
      }
    }
  }
}

function saveToLocalStorage(entry: AutosaveEntry): boolean {
  const storage = getLocalStorage();
  if (!storage) return false;
  try {
    storage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(entry));
    return true;
  } catch (err) {
    // Quota exceeded or storage blocked: autosave could not be persisted.
    log.warn('localStorage autosave write failed', err);
    return false;
  }
}

function loadFromLocalStorage(key: string = LOCAL_STORAGE_KEY): AutosaveEntry | null {
  const storage = getLocalStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(key);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isValidAutosaveEntry(parsed) ? normalizeAutosaveEntry(parsed) : null;
  } catch (err) {
    // Corrupt JSON or blocked storage: treated as "no autosave".
    log.warn('localStorage autosave read failed', err);
    return null;
  }
}

function clearFromLocalStorage(): void {
  const storage = getLocalStorage();
  if (!storage) return;
  try {
    storage.removeItem(LOCAL_STORAGE_KEY);
  } catch (err) {
    // Ignore storage removal errors
    log.debug('localStorage autosave clear failed', err);
  }
}

/**
 * Persists the latest GlyphProjectFile snapshot to IndexedDB (`glyphart_autosave_v1` / `projects` / `'latest'`),
 * automatically falling back to `localStorage` when IndexedDB is unavailable or fails.
 */
export async function saveAutosaveProject(project: AnyGlyphProjectFile): Promise<boolean> {
  const entry: AutosaveEntry = {
    savedAt: Date.now(),
    project,
  };

  const savedInIdb = await saveToIndexedDb(entry);
  if (savedInIdb) {
    return true;
  }

  return saveToLocalStorage(entry);
}

/**
 * Loads the latest crash-recovery autosave entry from IndexedDB, falling back to `localStorage`.
 * Safely returns `null` in non-browser/SSR environments or when no valid entry exists.
 */
export async function loadAutosaveProject(): Promise<AutosaveEntry | null> {
  const idbEntry = await loadFromIndexedDb();
  if (idbEntry) {
    return idbEntry;
  }

  const lsEntry = loadFromLocalStorage();
  if (lsEntry) {
    return lsEntry;
  }

  // One-time migration path: fall back to data written by pre-rename versions (left untouched);
  // the next autosave writes it under the new names.
  return (await loadFromIndexedDb(true)) ?? loadFromLocalStorage(LEGACY_LOCAL_STORAGE_KEY);
}

/**
 * Clears any saved crash-recovery project from both IndexedDB and `localStorage`.
 */
export async function clearAutosaveProject(): Promise<void> {
  await clearFromIndexedDb();
  clearFromLocalStorage();
}
