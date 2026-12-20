// src/pwa/sw.template.js: behaviour of the hand-written worker, evaluated (via `?raw` + `new Function`) against a fake worker scope (Piano v10 Q8).
// The template is plain JS outside the coverage perimeter (`src/**/*.{ts,tsx}`); this test pins its logic.
import template from '../pwa/sw.template.js?raw';
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Handler = (event: Record<string, unknown>) => void;
const SCOPE = 'https://example.com/app/';

function load() {
  const src = template
    .replace('__GLYPHART_SW_VERSION__', 'v1')
    .replace('__GLYPHART_PRECACHE__', JSON.stringify(['index.html', 'assets/a.js']));
  const handlers = new Map<string, Handler>();
  const cache = { addAll: vi.fn(async (_reqs: unknown[]) => undefined) };
  const caches = {
    open: vi.fn(async () => cache),
    keys: vi.fn(async () => ['glyphart-precache-v0', 'glyphart-precache-v1', 'unrelated']),
    delete: vi.fn(async () => true),
    match: vi.fn(async () => undefined as unknown),
  };
  const self = {
    addEventListener: (n: string, h: Handler) => handlers.set(n, h),
    registration: { scope: SCOPE },
    location: { origin: 'https://example.com' },
    clients: { claim: vi.fn(async () => undefined) },
    skipWaiting: vi.fn(),
  };
  const fetchMock = vi.fn(async (_req: unknown) => 'network' as unknown);
  class FakeRequest {
    constructor(public url: URL, public init: unknown) {}
  }
  new Function('self', 'caches', 'fetch', 'URL', 'Request', src)(self, caches, fetchMock, URL, FakeRequest);
  return { handlers, cache, caches, self, fetchMock };
}

const req = (url: string, over: Record<string, unknown> = {}) => ({
  url,
  method: 'GET',
  mode: 'same-origin',
  headers: { has: () => false },
  ...over,
});

function fire(h: Handler, request: unknown) {
  let p: Promise<unknown> | undefined;
  let called = false;
  h({ request, respondWith: (x: Promise<unknown>) => ((called = true), (p = x)) });
  return { called, p };
}

let sw: ReturnType<typeof load>;
beforeEach(() => {
  sw = load();
});

describe('service worker template', () => {
  it('precaches the shell and assets at install, resolved against the scope', async () => {
    let work: Promise<unknown> | undefined;
    sw.handlers.get('install')!({ waitUntil: (p: Promise<unknown>) => (work = p) });
    await work;
    expect(sw.caches.open).toHaveBeenCalledWith('glyphart-precache-v1');
    const list = sw.cache.addAll.mock.calls[0]![0] as unknown as { url: URL }[];
    expect(list.map((r) => r.url.href)).toEqual([`${SCOPE}index.html`, `${SCOPE}assets/a.js`]);
  });

  it('activate drops old glyphart precaches only and claims clients', async () => {
    let work: Promise<unknown> | undefined;
    sw.handlers.get('activate')!({ waitUntil: (p: Promise<unknown>) => (work = p) });
    await work;
    expect(sw.caches.delete).toHaveBeenCalledTimes(1);
    expect(sw.caches.delete).toHaveBeenCalledWith('glyphart-precache-v0');
    expect(sw.self.clients.claim).toHaveBeenCalled();
  });

  it('skipWaiting only on the SKIP_WAITING message', () => {
    const h = sw.handlers.get('message')!;
    h({ data: { type: 'other' } });
    h({ data: null });
    expect(sw.self.skipWaiting).not.toHaveBeenCalled();
    h({ data: { type: 'SKIP_WAITING' } });
    expect(sw.self.skipWaiting).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['non-GET', req(`${SCOPE}a`, { method: 'POST' })],
    ['range request', req(`${SCOPE}a`, { headers: { has: () => true } })],
    ['cross-origin', req('https://other.com/app/a')],
    ['outside the scope', req('https://example.com/other/a')],
  ])('never intercepts %s requests', (_n, r) => {
    expect(fire(sw.handlers.get('fetch')!, r).called).toBe(false);
  });

  it('navigations are network-first', async () => {
    const { called, p } = fire(sw.handlers.get('fetch')!, req(`${SCOPE}`, { mode: 'navigate' }));
    expect(called).toBe(true);
    expect(await p).toBe('network');
  });

  it('navigations fall back to the precached shell offline, or rethrow without one', async () => {
    sw.fetchMock.mockRejectedValue(new Error('offline'));
    sw.caches.match.mockResolvedValueOnce('shell');
    const a = fire(sw.handlers.get('fetch')!, req(SCOPE, { mode: 'navigate' }));
    expect(await a.p).toBe('shell');
    expect(sw.caches.match).toHaveBeenCalledWith(`${SCOPE}index.html`, expect.objectContaining({ cacheName: 'glyphart-precache-v1' }));
    sw.caches.match.mockResolvedValueOnce(undefined);
    const b = fire(sw.handlers.get('fetch')!, req(SCOPE, { mode: 'navigate' }));
    await expect(b.p).rejects.toThrow('offline');
  });

  it('assets are cache-first, falling back to the network', async () => {
    sw.caches.match.mockResolvedValueOnce('cached');
    expect(await fire(sw.handlers.get('fetch')!, req(`${SCOPE}assets/a.js`)).p).toBe('cached');
    sw.caches.match.mockResolvedValueOnce(undefined);
    expect(await fire(sw.handlers.get('fetch')!, req(`${SCOPE}assets/b.js`)).p).toBe('network');
  });
});
