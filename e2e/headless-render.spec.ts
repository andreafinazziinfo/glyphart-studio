import { execFile } from 'node:child_process';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import { expect, test } from '@playwright/test';

/**
 * Headless render CLI (Piano v10 F6, TD-056): `scripts/glyphart-render.mjs` renders the example
 * .glyph twice in fresh browsers against the built Studio (dist/, served on 127.0.0.1 by the CLI
 * itself) and the per-frame RGBA hashes must match. Container bytes are not compared: video
 * encoders are free to differ between runs. Needs `npm run build` first (like every E2E spec).
 */
test.setTimeout(240_000);

const run = promisify(execFile);
const CLI = path.resolve('scripts/glyphart-render.mjs');
const EXAMPLE = path.resolve('examples/headless/ribbons-loop.glyph');

interface FrameHashes {
  format: string;
  frames: { name: string; width: number; height: number; sha256: string }[];
  combined: string;
}

async function cli(args: string[]): Promise<{ code: number; stdout: string; stderr: string }> {
  try {
    const { stdout, stderr } = await run(process.execPath, [CLI, ...args], { timeout: 200_000, maxBuffer: 8 * 1024 * 1024 });
    return { code: 0, stdout, stderr };
  } catch (err) {
    const e = err as { code?: number; stdout?: string; stderr?: string };
    return { code: typeof e.code === 'number' ? e.code : -1, stdout: e.stdout ?? '', stderr: e.stderr ?? '' };
  }
}

test.describe('glyphart-render (headless CLI)', () => {
  test('two renders of the example give identical frame hashes (WebM alpha)', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'glyphart-render-e2e-'));
    const runs: FrameHashes[] = [];
    for (const name of ['a', 'b']) {
      const out = path.join(dir, `${name}.webm`);
      const hashes = path.join(dir, `${name}.json`);
      const res = await cli(['render', EXAMPLE, '-o', out, '--duration', '1', '--fps', '6', '--frame-hashes', hashes]);
      expect(res.code, res.stderr).toBe(0);
      const summary = JSON.parse(res.stdout.trim().split('\n').pop() ?? '{}');
      expect(summary).toMatchObject({ ok: true, format: 'webm-alpha', mimeType: 'video/webm', frames: 6, blockedRequests: 0 });
      const buf = readFileSync(out);
      expect(buf.length).toBe(summary.bytes);
      expect(buf.readUInt32BE(0)).toBe(0x1a45dfa3); // EBML header
      expect(buf.includes(Buffer.from([0x53, 0xc0, 0x81, 0x01]))).toBe(true); // AlphaMode = 1
      runs.push(JSON.parse(readFileSync(hashes, 'utf8')) as FrameHashes);
    }
    const [a, b] = runs;
    expect(a.frames).toHaveLength(6);
    // The scene moves: the frames are not all the same picture.
    expect(new Set(a.frames.map((f) => f.sha256)).size).toBeGreaterThan(1);
    expect(b.frames.map((f) => f.sha256)).toEqual(a.frames.map((f) => f.sha256));
    expect(b.combined).toBe(a.combined);
  });

  test('a file the Studio import refuses exits with 2 and renders nothing', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'glyphart-render-e2e-'));
    const bad = path.join(dir, 'bad.glyph');
    writeFileSync(bad, '{ not json');
    const res = await cli([bad, '-o', path.join(dir, 'x.webm'), '--duration', '0.5', '--fps', '2']);
    expect(res.code).toBe(2);
    expect(res.stderr).toMatch(/refused the \.glyph file/);
  });

  test('mp4: renders where the browser has H.264, otherwise exits 3 with the --channel chrome hint', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'glyphart-render-e2e-'));
    const out = path.join(dir, 'x.mp4');
    const res = await cli([EXAMPLE, '-o', out, '--duration', '0.5', '--fps', '4']);
    if (res.code === 0) {
      const buf = readFileSync(out);
      expect(buf.toString('latin1', 4, 8)).toBe('ftyp');
    } else {
      expect(res.code, res.stderr).toBe(3);
      expect(res.stderr).toMatch(/--channel chrome/);
    }
  });

  test('-o on the input file is refused and the project is left untouched', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'glyphart-render-e2e-'));
    const scene = path.join(dir, 'scene.glyph');
    writeFileSync(scene, readFileSync(EXAMPLE));
    const res = await cli([scene, '-o', scene, '-f', 'webm-alpha']);
    expect(res.code).toBe(1);
    expect(res.stderr).toMatch(/-o points to the input/);
    expect(readFileSync(scene).equals(readFileSync(EXAMPLE))).toBe(true);
  });

  test('a remote Studio URL is refused before any browser starts', async () => {
    const res = await cli([EXAMPLE, '-o', '/tmp/never.webm', '--studio-url', 'https://example.com/']);
    expect(res.code).toBe(1);
    expect(res.stderr).toMatch(/localhost, 127\.0\.0\.1 or \[::1\]/);
  });

  test('network limit: nothing reaches another local port (page, Worker, redirects), a redirected Studio is refused', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'glyphart-render-e2e-'));
    const listen = async (srv: Server) => {
      await new Promise<void>((done) => srv.listen(0, '127.0.0.1', done));
      return (srv.address() as AddressInfo).port;
    };
    const hits: string[] = [];
    const other = createServer((req, res) => {
      hits.push(`http ${req.url}`);
      res.end('x');
    });
    other.on('upgrade', (req, socket) => {
      hits.push(`ws ${req.url}`);
      socket.destroy();
    });
    const otherPort = await listen(other);
    const studioHits: string[] = [];
    // A stand-in Studio (loopback, so accepted) whose page tries to reach another origin.
    const studio = createServer((req, res) => {
      if (req.url === '/redirect') {
        res.writeHead(302, { location: `http://127.0.0.1:${otherPort}/landed` }).end();
        return;
      }
      if (req.url === '/hop') {
        studioHits.push(req.url);
        res.writeHead(302, { location: `http://127.0.0.1:${otherPort}/hopped` }).end();
        return;
      }
      if (req.url === '/worker.js') {
        studioHits.push(req.url);
        res.setHeader('content-type', 'text/javascript');
        res.end(`
          const ws = new Promise((done) => {
            const s = new WebSocket('ws://127.0.0.1:${otherPort}/worker-socket');
            s.onopen = () => done('open');
            s.onerror = () => done('blocked');
          });
          const get = fetch('http://127.0.0.1:${otherPort}/worker-fetch').then(() => 'open', () => 'blocked');
          Promise.all([ws, get]).then((r) => postMessage(r.join()));`);
        return;
      }
      res.setHeader('content-type', 'text/html');
      res.end(`<main><canvas></canvas></main><script>
        new WebSocket('ws://127.0.0.1:${otherPort}/socket');
        const tries = Promise.all([
          fetch('http://127.0.0.1:${otherPort}/fetch').then(() => 'open', () => 'blocked'),
          fetch('/hop', { mode: 'no-cors' }).then(() => 'open', () => 'blocked'),
          new Promise((done) => { new Worker('/worker.js').onmessage = (e) => done(e.data); }),
        ]);
        window.__GLYPHART__ = {
          loadGlyphProject: () => ({ ok: true }), setConfig() {}, captureTxt: () => tries,
          exportWebmAlpha: async () => ({ exportId: 'a', bytes: 1, chunkCount: 1, frames: 1, mimeType: (await tries).join() }),
          readExportChunk: async () => ({ base64: 'AA==' }), releaseExport() {},
        };
        window.__GLYPHART_READY__ = Promise.resolve();
      </script>`);
    });
    const studioUrl = `http://127.0.0.1:${await listen(studio)}`;
    try {
      const out = path.join(dir, 'x.webm');
      const ok = await cli([EXAMPLE, '-o', out, '--studio-url', studioUrl]);
      expect(ok.code, ok.stderr).toBe(0);
      expect(JSON.parse(ok.stdout)).toMatchObject({ mimeType: 'blocked,blocked,blocked,blocked' });
      // The attempts really ran: the Worker was loaded and the same-origin redirect was served.
      expect(studioHits.sort()).toEqual(['/hop', '/worker.js']);
      const redirected = await cli([EXAMPLE, '-o', out, '--studio-url', `${studioUrl}/redirect`]);
      expect(redirected.code).toBe(1);
      expect(redirected.stderr).toMatch(/Cannot open the Studio|redirected to/);
      // Not even the first GET of a redirect arrives.
      expect(hits).toEqual([]);
    } finally {
      for (const srv of [other, studio]) {
        srv.closeAllConnections();
        srv.close();
      }
    }
  });
});
