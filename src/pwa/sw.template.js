/* GlyphArt Studio service worker (hand-written, no dependencies).
 * The build plugin in vite.config.ts replaces the two placeholders below and emits dist/sw.js.
 *  - index.html (navigations): network-first, falls back to the precached shell when offline
 *  - hashed assets + static files: precached at install, served cache-first (immutable by hash)
 *  - cross-origin requests (user GLB URLs, Ollama/OpenAI endpoints, ...) and non-GET: never
 *    intercepted, never cached; ws:// relay traffic does not go through fetch events at all
 *  - updates: the new worker waits; the page asks it to activate (no auto-reload mid-work)
 * Everything is resolved against self.registration.scope, so it works under /glyphart-studio/.
 */
const VERSION = '__GLYPHART_SW_VERSION__';
const PRECACHE = `glyphart-precache-${VERSION}`;
const PRECACHE_URLS = __GLYPHART_PRECACHE__;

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

const SHELL_URL = () => new URL('./index.html', self.registration.scope).href;

// Reads go through caches.match({ cacheName }), never caches.open(): opening a cache CREATES it, so a
// page still controlled by an unregistered worker (`?sw=off`) would re-create the precache it just
// deleted on its next same-origin fetch (e.g. a lazy chunk loaded on idle).
async function networkFirstShell(request) {
  try {
    return await fetch(request);
  } catch (err) {
    const shell = await caches.match(SHELL_URL(), { cacheName: PRECACHE, ignoreVary: true });
    if (shell) return shell;
    throw err;
  }
}

async function cacheFirst(request) {
  const hit = await caches.match(request, { cacheName: PRECACHE, ignoreSearch: true, ignoreVary: true });
  return hit || fetch(request);
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || request.headers.has('range')) return;
  const url = new URL(request.url);
  // same-origin only: user model URLs and AI endpoints must never be touched by the worker
  if (url.origin !== self.location.origin) return;
  if (!url.href.startsWith(self.registration.scope)) return;

  if (request.mode === 'navigate') {
    event.respondWith(networkFirstShell(request));
    return;
  }
  event.respondWith(cacheFirst(request));
});
