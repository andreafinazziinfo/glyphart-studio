// Minimal static server for the built Studio, bound to 127.0.0.1 only (Piano v10 F6, ADR-XXX).
// Read-only GET/HEAD, no directory listing, path traversal refused (resolveStaticPath).
import { createReadStream, statSync } from 'node:fs';
import { createServer } from 'node:http';
import path from 'node:path';
import { MIME_TYPES, resolveStaticPath } from './core.mjs';

/**
 * Serves `root` on a random free port of 127.0.0.1.
 * @param {string} root directory of the built Studio (contains index.html)
 * @returns {Promise<{ url: string, origin: string, close: () => Promise<void> }>}
 */
export function startStaticServer(root) {
  const absRoot = path.resolve(root);
  const server = createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    let file = resolveStaticPath(absRoot, req.url ?? '/');
    if (!file) {
      res.writeHead(400).end();
      return;
    }
    let st;
    try {
      st = statSync(file);
    } catch {
      st = null;
    }
    if (!st || !st.isFile()) {
      // SPA routes without an extension fall back to index.html; missing assets are a plain 404.
      if (path.extname(file)) {
        res.writeHead(404).end();
        return;
      }
      file = path.join(absRoot, 'index.html');
      try {
        st = statSync(file);
      } catch {
        res.writeHead(404).end();
        return;
      }
    }
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[path.extname(file).toLowerCase()] ?? 'application/octet-stream',
      'Content-Length': st.size,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    createReadStream(file).pipe(res);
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
