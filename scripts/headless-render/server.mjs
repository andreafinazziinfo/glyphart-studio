// Minimal static server for the built Studio, bound to 127.0.0.1 only (Piano v10 F6, ADR-XXX).
// Read-only GET/HEAD, no directory listing, path traversal refused (resolveStaticPath),
// symlinks served only when their target is inside the root too. It never sends redirects.
import { createReadStream, realpathSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { MIME_TYPES, resolveStaticPath } from './core.mjs';

/** Real path and stat of a regular file whose target is inside `realRoot`, or null. */
function regularFileInside(realRoot, file) {
  try {
    const real = realpathSync(file);
    if (!real.startsWith(realRoot + path.sep)) return null;
    const st = statSync(real);
    return st.isFile() ? { real, size: st.size } : null;
  } catch {
    return null;
  }
}

/**
 * Serves `root` on a random free port of 127.0.0.1.
 * @param {string} root directory of the built Studio (contains index.html)
 * @returns {Promise<{ url: string, origin: string, close: () => Promise<void> }>}
 */
export function startStaticServer(root) {
  const absRoot = realpathSync(path.resolve(root));
  const server = createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    const file = resolveStaticPath(absRoot, req.url ?? '/');
    if (!file) {
      res.writeHead(400).end();
      return;
    }
    // SPA routes without an extension fall back to index.html; missing assets are a plain 404.
    const found =
      regularFileInside(absRoot, file) ??
      (path.extname(file) ? null : regularFileInside(absRoot, path.join(absRoot, 'index.html')));
    if (!found) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[path.extname(found.real).toLowerCase()] ?? 'application/octet-stream',
      'Content-Length': found.size,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    createReadStream(found.real).pipe(res);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      const origin = `http://127.0.0.1:${port}`;
      resolve({
        url: `${origin}/`,
        origin,
        close: () =>
          new Promise((done) => {
            server.closeAllConnections?.();
            server.close(() => done());
          }),
      });
    });
  });
}
