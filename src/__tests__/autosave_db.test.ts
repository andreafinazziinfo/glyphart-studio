// @vitest-environment jsdom
// Characterization tests for the crash-recovery autosave (TD-005): IndexedDB first, localStorage fallback,
// legacy (GlyphForge-era) fallbacks, validation of whatever storage returns.
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG } from '../data/presets';
import { GLYPH_FORMAT, GLYPH_PROJECT_VERSION, type GlyphProjectFile } from '../types/project';
import { clearAutosaveProject, loadAutosaveProject, saveAutosaveProject } from '../utils/autosaveDb';

const project = (name = 'p'): GlyphProjectFile => ({
  format: GLYPH_FORMAT,
  version: GLYPH_PROJECT_VERSION,
  name,
  savedAt: 1,
  config: { ...DEFAULT_CONFIG },
  timeline: { duration: 8, keyframes: [] },
  sceneObjects: [],
  paint: null,
  nodeGraph: null,
});

const LS_KEY = 'glyphart_autosave_v1:latest';
const LEGACY_LS_KEY = 'glyphforge_autosave_v1:latest';

function openRaw(name: string): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(name, 1);
    req.onupgradeneeded = () => req.result.createObjectStore('projects');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function putRaw(dbName: string, value: unknown): Promise<void> {
  const db = await openRaw(dbName);
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('projects', 'readwrite');
    tx.objectStore('projects').put(value, 'latest');
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  db.close();
}

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory();
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe('autosave round trip', () => {
  it('returns null when nothing was saved', async () => {
    expect(await loadAutosaveProject()).toBeNull();
  });

  it('saves to IndexedDB and loads it back with a timestamp', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(12345);
    expect(await saveAutosaveProject(project('mine'))).toBe(true);
    expect(localStorage.getItem(LS_KEY)).toBeNull(); // IndexedDB succeeded: no duplicate in localStorage
    const loaded = await loadAutosaveProject();
    expect(loaded?.savedAt).toBe(12345);
    expect(loaded?.project.name).toBe('mine');
  });

  it('the latest save wins and clear removes it from both stores', async () => {
    await saveAutosaveProject(project('one'));
    await saveAutosaveProject(project('two'));
    expect((await loadAutosaveProject())?.project.name).toBe('two');
    localStorage.setItem(LS_KEY, JSON.stringify({ savedAt: 1, project: project('ls') }));
    await clearAutosaveProject();
    expect(localStorage.getItem(LS_KEY)).toBeNull();
    expect(await loadAutosaveProject()).toBeNull();
  });
});

describe('fallbacks', () => {
  it('falls back to localStorage when IndexedDB is missing and loads from it', async () => {
    const real = globalThis.indexedDB;
    // @ts-expect-error simulate a browser without IndexedDB
    globalThis.indexedDB = undefined;
    try {
      expect(await saveAutosaveProject(project('ls'))).toBe(true);
      expect(JSON.parse(localStorage.getItem(LS_KEY)!).project.name).toBe('ls');
      expect((await loadAutosaveProject())?.project.name).toBe('ls');
      await clearAutosaveProject();
      expect(localStorage.getItem(LS_KEY)).toBeNull();
    } finally {
      globalThis.indexedDB = real;
    }
  });

  it('falls back to localStorage when the IndexedDB write fails', async () => {
    globalThis.indexedDB = {
      open: () => {
        throw new Error('idb broken');
      },
    } as unknown as IDBFactory;
    expect(await saveAutosaveProject(project('x'))).toBe(true);
    expect(localStorage.getItem(LS_KEY)).not.toBeNull();
    expect((await loadAutosaveProject())?.project.name).toBe('x');
    await clearAutosaveProject(); // swallowed IDB failure
  });

  it('reports false when both stores fail', async () => {
    const real = globalThis.indexedDB;
    // @ts-expect-error simulate a browser without IndexedDB
    globalThis.indexedDB = undefined;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('full', 'QuotaExceededError');
    });
    try {
      expect(await saveAutosaveProject(project())).toBe(false);
    } finally {
      globalThis.indexedDB = real;
    }
  });

  it('survives a throwing localStorage getter and removeItem failures', async () => {
    const real = globalThis.indexedDB;
    // @ts-expect-error simulate a browser without IndexedDB
    globalThis.indexedDB = undefined;
    vi.spyOn(Storage.prototype, 'removeItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    try {
      await expect(clearAutosaveProject()).resolves.toBeUndefined();
    } finally {
      globalThis.indexedDB = real;
    }
    vi.restoreAllMocks();
    const desc = Object.getOwnPropertyDescriptor(window, 'localStorage')!;
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new DOMException('denied', 'SecurityError');
      },
    });
    try {
      expect(await loadAutosaveProject()).toBeNull();
      expect(await saveAutosaveProject(project())).toBe(true); // IndexedDB still works
    } finally {
      Object.defineProperty(window, 'localStorage', desc);
    }
  });
});

describe('validation and legacy data', () => {
  it('ignores invalid IndexedDB entries and corrupt localStorage JSON', async () => {
    await putRaw('glyphart_autosave_v1', { savedAt: 'yesterday', project: {} });
    expect(await loadAutosaveProject()).toBeNull();
    await putRaw('glyphart_autosave_v1', { savedAt: Number.NaN, project: project() });
    expect(await loadAutosaveProject()).toBeNull();
    await putRaw('glyphart_autosave_v1', { savedAt: 1, project: { format: 'other', config: {} } });
    expect(await loadAutosaveProject()).toBeNull();
    await putRaw('glyphart_autosave_v1', { savedAt: 1, project: { format: GLYPH_FORMAT, config: [] } });
    expect(await loadAutosaveProject()).toBeNull();
    await putRaw('glyphart_autosave_v1', 'not an object');
    expect(await loadAutosaveProject()).toBeNull();
    localStorage.setItem(LS_KEY, '{broken');
    expect(await loadAutosaveProject()).toBeNull();
  });

  it('reads and normalizes the legacy GlyphForge IndexedDB entry without creating it when absent', async () => {
    expect(await loadAutosaveProject()).toBeNull();
    const legacyAfterProbe = await indexedDB.databases();
    expect(legacyAfterProbe.map((d) => d.name)).not.toContain('glyphforge_autosave_v1');

    await putRaw('glyphforge_autosave_v1', { savedAt: 7, project: { ...project('old'), format: 'glyphforge-project' } });
    const loaded = await loadAutosaveProject();
    expect(loaded?.project.name).toBe('old');
    expect(loaded?.project.format).toBe(GLYPH_FORMAT);
  });

  it('reads the legacy localStorage key', async () => {
    localStorage.setItem(LEGACY_LS_KEY, JSON.stringify({ savedAt: 3, project: { ...project('legacy-ls'), format: 'glyphforge-project' } }));
    const loaded = await loadAutosaveProject();
    expect(loaded?.project.name).toBe('legacy-ls');
    expect(loaded?.project.format).toBe(GLYPH_FORMAT);
  });

  it('prefers the current entry over legacy ones', async () => {
    await putRaw('glyphforge_autosave_v1', { savedAt: 1, project: { ...project('legacy'), format: 'glyphforge-project' } });
    localStorage.setItem(LEGACY_LS_KEY, JSON.stringify({ savedAt: 1, project: project('legacy-ls') }));
    await saveAutosaveProject(project('current'));
    expect((await loadAutosaveProject())?.project.name).toBe('current');
  });
});
