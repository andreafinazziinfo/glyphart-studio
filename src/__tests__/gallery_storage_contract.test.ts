// @vitest-environment jsdom
// Adapter contract test (TD-005, ADR-013): the same behaviours must hold for the in-memory adapter and for the
// real IndexedDB adapter (run against `fake-indexeddb`, a dev-only dependency).
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  GALLERY_LIMITS,
  GalleryError,
  createIndexedDbStorage,
  createMemoryStorage,
  newWorkId,
  type GalleryStorage,
  type GalleryWorkMeta,
} from '../gallery/galleryStorage';

const meta = (id: string, over: Partial<GalleryWorkMeta> = {}): GalleryWorkMeta => ({
  id,
  name: `Work ${id}`,
  createdAt: 10,
  updatedAt: 20,
  thumbnail: null,
  remixOf: null,
  bytes: 3,
  scene: 'topo_waves',
  ...over,
});

const adapters: Array<[string, () => GalleryStorage]> = [
  ['memory', () => createMemoryStorage()],
  ['indexeddb', () => createIndexedDbStorage()],
];

beforeEach(() => {
  globalThis.indexedDB = new IDBFactory(); // fresh database per test
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe.each(adapters)('GalleryStorage contract: %s', (_name, make) => {
  it('starts empty', async () => {
    const s = make();
    expect(await s.list()).toEqual([]);
    expect(await s.getProjectJson('nope')).toBeNull();
  });

  it('put stores metadata and payload and list returns copies of the metadata', async () => {
    const s = make();
    await s.put(meta('a'), '{"x":1}');
    await s.put(meta('b', { name: 'B' }), '{"x":2}');
    const list = await s.list();
    expect(list.map((m) => m.id).sort()).toEqual(['a', 'b']);
    expect(list.find((m) => m.id === 'b')!.name).toBe('B');
    expect(await s.getProjectJson('a')).toBe('{"x":1}');
    expect(await s.getProjectJson('b')).toBe('{"x":2}');
    list[0].name = 'mutated';
    expect((await s.list()).some((m) => m.name === 'mutated')).toBe(false);
  });

  it('put replaces an existing work (meta and payload)', async () => {
    const s = make();
    await s.put(meta('a'), 'one');
    await s.put(meta('a', { name: 'Renamed', updatedAt: 99 }), 'two');
    const list = await s.list();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: 'Renamed', updatedAt: 99 });
    expect(await s.getProjectJson('a')).toBe('two');
  });

  it('putMeta only touches the metadata of an existing work', async () => {
    const s = make();
    await s.put(meta('a'), 'payload');
    await s.putMeta(meta('a', { name: 'Only meta' }));
    expect((await s.list())[0].name).toBe('Only meta');
    expect(await s.getProjectJson('a')).toBe('payload');
  });

  it('remove deletes metadata and payload and ignores unknown ids', async () => {
    const s = make();
    await s.put(meta('a'), 'payload');
    await s.remove('a');
    await s.remove('never-existed');
    expect(await s.list()).toEqual([]);
    expect(await s.getProjectJson('a')).toBeNull();
  });
});

describe('createMemoryStorage specifics', () => {
  it('putMeta on a missing work is a not_found error', async () => {
    await expect(createMemoryStorage().putMeta(meta('x'))).rejects.toMatchObject({ code: 'not_found' });
  });

  it('enforces the optional character quota and counts a replacement only once', async () => {
    const s = createMemoryStorage({ quotaChars: 10 });
    await s.put(meta('a'), '12345678');
    await expect(s.put(meta('b'), '123')).rejects.toMatchObject({ code: 'quota' });
    await s.put(meta('a'), '1234567890'); // replaces: 10 <= 10
    await expect(s.put(meta('a'), '12345678901')).rejects.toBeInstanceOf(GalleryError);
  });
});

describe('createIndexedDbStorage specifics', () => {
  it('sanitizes corrupt rows on list and drops oversized or non-string payloads', async () => {
    const s = createIndexedDbStorage();
    await s.put(meta('good'), 'ok');
    // Write hostile records straight into the database (devtools / another tab).
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('glyphart_gallery_v1', 1);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(['works', 'projects'], 'readwrite');
      tx.objectStore('works').put({ id: '../evil', name: 'x' });
      tx.objectStore('works').put({ id: 'weird', name: 42, createdAt: -5, thumbnail: 'javascript:alert(1)', scene: '<b>x</b>' });
      tx.objectStore('projects').put({ not: 'a string' }, 'weird');
      tx.objectStore('projects').put('x'.repeat(GALLERY_LIMITS.MAX_PROJECT_CHARS + 1), 'huge');
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
    const list = await s.list();
    expect(list.map((m) => m.id).sort()).toEqual(['good', 'weird']);
    const weird = list.find((m) => m.id === 'weird')!;
    expect(weird.thumbnail).toBeNull();
    expect(weird.createdAt).toBe(0);
    expect(weird.scene).toBe('bxb');
    expect(await s.getProjectJson('weird')).toBeNull();
    expect(await s.getProjectJson('huge')).toBeNull();
  });

  it('reports unavailable when IndexedDB does not exist', async () => {
    const real = globalThis.indexedDB;
    // @ts-expect-error simulate a browser without IndexedDB
    globalThis.indexedDB = undefined;
    try {
      await expect(createIndexedDbStorage().list()).rejects.toMatchObject({ code: 'unavailable' });
    } finally {
      globalThis.indexedDB = real;
    }
  });

  it('maps quota errors and generic failures to GalleryError codes', async () => {
    const quota = Object.assign(new Error('full'), { name: 'QuotaExceededError' });
    globalThis.indexedDB = { open: () => { throw quota; } } as unknown as IDBFactory;
    await expect(createIndexedDbStorage().put(meta('a'), 'x')).rejects.toMatchObject({ code: 'quota' });
    globalThis.indexedDB = { open: () => { throw new Error('boom'); } } as unknown as IDBFactory;
    await expect(createIndexedDbStorage().list()).rejects.toMatchObject({ code: 'io' });
  });

  it('turns a blocked or failing open into an io error', async () => {
    globalThis.indexedDB = {
      open: () => {
        const req: Record<string, unknown> = {};
        queueMicrotask(() => (req.onblocked as () => void)());
        return req;
      },
    } as unknown as IDBFactory;
    await expect(createIndexedDbStorage().list()).rejects.toMatchObject({ code: 'io' });
    globalThis.indexedDB = {
      open: () => {
        const req: Record<string, unknown> = { error: null };
        queueMicrotask(() => (req.onerror as () => void)());
        return req;
      },
    } as unknown as IDBFactory;
    await expect(createIndexedDbStorage().list()).rejects.toMatchObject({ code: 'io' });
  });

  it('treats a throwing indexedDB getter as unavailable', async () => {
    const real = Object.getOwnPropertyDescriptor(globalThis, 'indexedDB')!;
    Object.defineProperty(globalThis, 'indexedDB', {
      configurable: true,
      get() {
        throw new DOMException('denied', 'SecurityError');
      },
    });
    try {
      await expect(createIndexedDbStorage().list()).rejects.toMatchObject({ code: 'unavailable' });
    } finally {
      Object.defineProperty(globalThis, 'indexedDB', real);
    }
  });
});

describe('newWorkId', () => {
  it('uses crypto.randomUUID and falls back to a time-based id', () => {
    expect(newWorkId()).toMatch(/^[0-9a-f-]{36}$/);
    vi.spyOn(globalThis.crypto, 'randomUUID').mockImplementation(() => {
      throw new Error('nope');
    });
    expect(newWorkId()).toMatch(/^w[0-9a-z]+$/);
  });
});
