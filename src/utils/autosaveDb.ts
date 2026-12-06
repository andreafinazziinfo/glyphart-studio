import type { GlyphProjectFile } from '../types/project';

const DB_NAME = 'glyphforge_autosave_v1';
const DB_VERSION = 1;
const STORE_NAME = 'projects';
const LATEST_KEY = 'latest';
const LOCAL_STORAGE_KEY = 'glyphforge_autosave_v1:latest';

export interface AutosaveEntry {
  savedAt: number;
  project: GlyphProjectFile;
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
  return (
    value.project.format === 'glyphforge-project' &&
    isRecord(value.project.config)
  );
}

function getIndexedDb(): IDBFactory | null {
  try {
    if (typeof indexedDB !== 'undefined' && indexedDB !== null) {
      return indexedDB;
    }
  } catch {
    return null;
  }
  return null;
}

function getLocalStorage(): Storage | null {
  try {
    if (typeof localStorage !== 'undefined' && localStorage !== null) {
      return localStorage;
    }
  } catch {
    return null;
  }
  return null;
}

function openAutosaveDb(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let req: IDBOpenDBRequest;
    try {
      req = factory.open(DB_NAME, DB_VERSION);
    } catch (err) {
      reject(err);
      return;
    }

    req.onupgradeneeded = () => {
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
  } catch {
    return false;
  } finally {
    if (db) {
      try {
        db.close();
      } catch {
        // Ignore close errors
      }
    }
  }
}

async function loadFromIndexedDb(): Promise<AutosaveEntry | null> {
  const factory = getIndexedDb();
  if (!factory) return null;

  let db: IDBDatabase | null = null;
  try {
    db = await openAutosaveDb(factory);
    const activeDb = db;
    const raw = await new Promise<unknown>((resolve, reject) => {
      const tx = activeDb.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(LATEST_KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB read request failed.'));
    });
    return isValidAutosaveEntry(raw) ? raw : null;
  } catch {
    return null;
  } finally {
    if (db) {
      try {
        db.close();
      } catch {
        // Ignore close errors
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
  } catch {
    // Ignore IDB clear errors in restricted environments
  } finally {
    if (db) {
      try {
        db.close();
      } catch {
        // Ignore close errors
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
  } catch {
    return false;
  }
}

function loadFromLocalStorage(): AutosaveEntry | null {
  const storage = getLocalStorage();
  if (!storage) return null;
  try {
    const raw = storage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isValidAutosaveEntry(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

function clearFromLocalStorage(): void {
  const storage = getLocalStorage();
  if (!storage) return;
  try {
    storage.removeItem(LOCAL_STORAGE_KEY);
  } catch {
    // Ignore storage removal errors
  }
}

/**
 * Persists the latest GlyphProjectFile snapshot to IndexedDB (`glyphforge_autosave_v1` / `projects` / `'latest'`),
 * automatically falling back to `localStorage` when IndexedDB is unavailable or fails.
 */
export async function saveAutosaveProject(project: GlyphProjectFile): Promise<boolean> {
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

  return loadFromLocalStorage();
}

/**
 * Clears any saved crash-recovery project from both IndexedDB and `localStorage`.
 */
export async function clearAutosaveProject(): Promise<void> {
  await clearFromIndexedDb();
  clearFromLocalStorage();
}
