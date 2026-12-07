/* GlyphArt Studio service worker (hand-written, no dependencies).
 * The build plugin in vite.config.ts replaces the two placeholders below and emits dist/sw.js.
 *  - app shell + hashed assets: precached at install, served cache-first (immutable by hash)
 *  - remote GLB/glTF models: runtime cache, cache-first, capped by entry count and bytes
 *  - updates: the new worker waits; the page asks it to activate (no auto-reload mid-work)
 */
const VERSION = '__GLYPHART_SW_VERSION__';
const PRECACHE = `glyphart-precache-${VERSION}`;
const RUNTIME = 'glyphart-runtime-v1';
const PRECACHE_URLS = __GLYPHART_PRECACHE__;
const MODEL_RE = /\.(glb|gltf|vrm)(\?|$)/i;
const MAX_MODEL_ENTRIES = 24;
const MAX_MODEL_BYTES = 80 * 1024 * 1024;

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(PRECACHE).then((cache) =>
      cache.addAll(PRECACHE_URLS.map((u) => new Request(new URL(u, self.registration.scope), { cache: 'reload' })))
    )
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys
          .filter((k) => k.startsWith('glyphart-precache-') && k !== PRECACHE)
          .map((k) => caches.delete(k))
      );
      await self.clients.claim();
    })()
  );
});

self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

async function trimModelCache(cache) {
  const keys = await cache.keys();
  let total = 0;
  const sizes = [];
  for (const req of keys) {
    const res = await cache.match(req);
    const size = res ? (await res.clone().blob()).size : 0;
    sizes.push([req, size]);
    total += size;
  }
  // keys() is in insertion order: evict oldest first
  while (sizes.length > 0 && (sizes.length > MAX_MODEL_ENTRIES || total > MAX_MODEL_BYTES)) {
    const [req, size] = sizes.shift();
    total -= size;
    await cache.delete(req);
  }
}

async function modelStrategy(request) {
  const cache = await caches.open(RUNTIME);
  const hit = await cache.match(request);
  if (hit) return hit;
  const res = await fetch(request);
  // cache only complete, readable responses (no opaque, no partial/range)
  if (res.status === 200 && res.type !== 'opaque') {
    await cache.put(request, res.clone());
    await trimModelCache(cache);
  }
  return res;
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);

  if (url.origin !== self.location.origin) {
    if (MODEL_RE.test(url.pathname)) event.respondWith(modelStrategy(request));
    return;
  }

  if (request.mode === 'navigate') {
    event.respondWith(
      caches
        .open(PRECACHE)
        .then((c) => c.match(new URL('./index.html', self.registration.scope).href, { ignoreVary: true }))
        .then((shell) => shell || fetch(request))
    );
    return;
  }

  event.respondWith(
    caches.open(PRECACHE).then((c) => c.match(request, { ignoreSearch: true, ignoreVary: true })).then((hit) => hit || fetch(request))
  );
});
