import { linkSync, mkdirSync, mkdtempSync, symlinkSync, truncateSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { crc32, deflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  EXIT,
  MP4_HINT,
  PLAYWRIGHT_HINT,
  RENDER_LIMITS,
  RenderCliError,
  assertLoopbackUrl,
  checkGlyphText,
  decodePngRgba,
  diffFrameHashes,
  formatFromOutput,
  hashPngSequenceZip,
  isAllowedRequest,
  isLoopbackUrl,
  loadPlaywright,
  multiSceneNotice,
  parseRenderArgs,
  readStoredZip,
  resolveStaticPath,
  studioOnlyProxy,
} from './core.mjs';
import { checkRenderPaths, readGlyphFile, resolveTarget } from './paths.mjs';
import { startStaticServer } from './server.mjs';
import { AUTOMATION_EXPORT_LIMITS } from '../../src/utils/automationExport.ts';
import { LIMITS } from '../../src/utils/configValidation.ts';

/**
 * Headless renderer (Piano v10 F6, TD-056): the pure rules of `scripts/glyphart-render.mjs`.
 * The browser part (two renders, same frame hashes) is `e2e/headless-render.spec.ts`.
 */

function pngChunk(type, body) {
  const head = Buffer.alloc(4);
  head.writeUInt32BE(body.length);
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'latin1'), body])) >>> 0);
  return Buffer.concat([head, Buffer.from(type, 'latin1'), body, tail]);
}

/** 8-bit PNG with the given colour type (2 = RGB, 6 = RGBA) and one filter type per row. */
function makePng(width, height, bpp, filters, pixel) {
  const stride = width * bpp;
  const px = Buffer.alloc(stride * height);
  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = pixel(x, y);
      px.set(p.slice(0, bpp), y * stride + x * bpp);
      rgba.set([p[0], p[1], p[2], bpp === 4 ? p[3] : 255], (y * width + x) * 4);
    }
  }
  // Encode each row with its filter (inverse of the decoder under test).
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y++) {
    const f = filters[y % filters.length];
    raw[y * (stride + 1)] = f;
    for (let x = 0; x < stride; x++) {
      const v = px[y * stride + x];
      const a = x >= bpp ? px[y * stride + x - bpp] : 0;
      const b = y > 0 ? px[(y - 1) * stride + x] : 0;
      const c = x >= bpp && y > 0 ? px[(y - 1) * stride + x - bpp] : 0;
      const pa = Math.abs(b - c);
      const pb = Math.abs(a - c);
      const pc = Math.abs(a + b - 2 * c);
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      const pred = [0, a, b, (a + b) >> 1, paeth][f];
      raw[y * (stride + 1) + 1 + x] = (v - pred) & 0xff;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr.set([8, bpp === 4 ? 6 : 2, 0, 0, 0], 8);
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
  return { png, rgba };
}

/** Stored (method 0) ZIP, like `exportPngSequence` writes. */
function storedZip(entries) {
  const parts = [];
  for (const e of entries) {
    const name = Buffer.from(e.name, 'utf8');
    const h = Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50, 0);
    h.writeUInt16LE(20, 4);
    h.writeUInt32LE(crc32(e.data) >>> 0, 14);
    h.writeUInt32LE(e.data.length, 18);
    h.writeUInt32LE(e.data.length, 22);
    h.writeUInt16LE(name.length, 26);
    parts.push(h, name, e.data);
  }
  parts.push(Buffer.from([0x50, 0x4b, 0x01, 0x02])); // start of a central directory: stops the scan
  return Buffer.concat(parts);
}

function cliError(fn) {
  try {
    fn();
  } catch (err) {
    if (err instanceof RenderCliError) return err;
    throw err;
  }
  throw new Error('expected a RenderCliError');
}

describe('parseRenderArgs', () => {
  it('accepts `render <file> -o <out>` and infers the format from the extension', () => {
    const o = parseRenderArgs(['render', 'scene.glyph', '-o', 'out.mp4']);
    expect(o).toMatchObject({ input: 'scene.glyph', output: 'out.mp4', format: 'mp4', durationSec: 2, fps: 24, width: 1280, height: 720 });
    expect(parseRenderArgs(['scene.glyph', '--output', 'a.WEBM']).format).toBe('webm-alpha');
    expect(parseRenderArgs(['scene.glyph', '-o', 'frames.zip']).format).toBe('png-sequence');
    expect(parseRenderArgs(['scene.glyph', '-o', 'x.bin', '--format', 'webm-alpha']).format).toBe('webm-alpha');
  });

  it('parses every option', () => {
    const o = parseRenderArgs([
      's.glyph', '-o', 'o.webm', '-d', '1.5', '--fps', '12', '--frame-hashes', 'h.json', '--channel', 'chrome',
      '--studio-dir', 'dist', '--width', '640', '--height', '360', '--timeout', '60',
    ]);
    expect(o).toMatchObject({ durationSec: 1.5, fps: 12, frameHashes: 'h.json', channel: 'chrome', studioDir: 'dist', width: 640, height: 360, timeoutSec: 60 });
  });

  it('--help needs nothing else', () => {
    expect(parseRenderArgs(['--help']).help).toBe(true);
  });

  it.each([
    [[], /exactly one input/],
    [['a.glyph', 'b.glyph', '-o', 'x.webm'], /exactly one input/],
    [['a.glyph'], /Missing -o/],
    [['a.glyph', '-o', 'x.gif'], /Cannot infer the format/],
    [['a.glyph', '-o', 'x.webm', '--format', 'gif'], /--format must be one of/],
    [['a.glyph', '-o', 'x.webm', '-d', '0.1'], /--duration must be/],
    [['a.glyph', '-o', 'x.webm', '-d', '21'], /--duration must be/],
    [['a.glyph', '-o', 'x.webm', '--fps', '2.5'], /must be an integer/],
    [['a.glyph', '-o', 'x.webm', '--fps', '61'], /--fps must be/],
    [['a.glyph', '-o', 'x.webm', '-d', '20', '--fps', '60'], /<= 600 frames/],
    [['a.glyph', '-o', 'x.webm', '--width', '10'], /--width must be/],
    [['a.glyph', '-o', 'x.webm', '--timeout', '0'], /--timeout/],
    [['a.glyph', '-o'], /needs a value/],
    [['a.glyph', '-o', 'x.webm', '--bogus'], /Unknown option/],
    [['a.glyph', '-o', 'x.webm', '--studio-dir', 'd', '--studio-url', 'http://127.0.0.1:1/'], /not both/],
    [['a.glyph', '-o', 'x.webm', '--studio-url', 'https://example.com/'], /loopback|localhost/],
  ])('refuses %j with exit 1', (argv, message) => {
    const err = cliError(() => parseRenderArgs(argv));
    expect(err.exitCode).toBe(EXIT.USAGE);
    expect(err.message).toMatch(message);
  });

  it('mirrors the Studio limits (the Studio re-validates; drift would only change the error source)', () => {
    expect(RENDER_LIMITS.minDurationSec).toBe(AUTOMATION_EXPORT_LIMITS.minDurationSec);
    expect(RENDER_LIMITS.maxDurationSec).toBe(AUTOMATION_EXPORT_LIMITS.maxDurationSec);
    expect(RENDER_LIMITS.defaultDurationSec).toBe(AUTOMATION_EXPORT_LIMITS.defaultDurationSec);
    expect(RENDER_LIMITS.minFps).toBe(AUTOMATION_EXPORT_LIMITS.minFps);
    expect(RENDER_LIMITS.maxFps).toBe(AUTOMATION_EXPORT_LIMITS.maxFps);
    expect(RENDER_LIMITS.defaultFps).toBe(AUTOMATION_EXPORT_LIMITS.defaultFps);
    expect(RENDER_LIMITS.maxFrames).toBe(AUTOMATION_EXPORT_LIMITS.maxFrames);
    expect(RENDER_LIMITS.maxGlyphBytes).toBe(LIMITS.MAX_GLYPH_BYTES);
  });

  it('formatFromOutput returns null for unknown extensions', () => {
    expect(formatFromOutput('a.mov')).toBeNull();
  });
});

describe('loopback-only Studio and network policy', () => {
  it.each(['http://localhost:4173/', 'http://127.0.0.1:9/', 'https://[::1]:8443/x'])('accepts %s', (u) => {
    expect(isLoopbackUrl(u)).toBe(true);
    expect(assertLoopbackUrl(u)).toBe(new URL(u).href);
  });

  it.each([
    'https://andreafinazziinfo.github.io/glyphart-studio/',
    'http://127.0.0.2/',
    'http://localhost.evil.com/',
    'http://user:pw@localhost/',
    'file:///tmp/index.html',
    'javascript:alert(1)',
    'not a url',
  ])('refuses %s', (u) => {
    expect(isLoopbackUrl(u)).toBe(false);
    expect(cliError(() => assertLoopbackUrl(u)).exitCode).toBe(EXIT.USAGE);
  });

  it('lets the page reach only its own origin, blob: and data:', () => {
    const origin = 'http://127.0.0.1:5000';
    expect(isAllowedRequest('http://127.0.0.1:5000/assets/a.js', origin)).toBe(true);
    expect(isAllowedRequest('blob:http://127.0.0.1:5000/uuid', origin)).toBe(true);
    expect(isAllowedRequest('data:image/png;base64,AA==', origin)).toBe(true);
    expect(isAllowedRequest('http://127.0.0.1:5001/', origin)).toBe(false);
    expect(isAllowedRequest('https://raw.githubusercontent.com/x/model.glb', origin)).toBe(false);
    expect(isAllowedRequest('ws://127.0.0.1:8787/', origin)).toBe(false);
    expect(isAllowedRequest('::', origin)).toBe(false);
  });
});

describe('studioOnlyProxy', () => {
  it('bypasses the dead proxy only for the Studio host:port, other loopback ports included', () => {
    expect(studioOnlyProxy('http://127.0.0.1:5000/')).toEqual({ server: 'http://127.0.0.1:1', bypass: '<-loopback>,127.0.0.1:5000' });
    expect(studioOnlyProxy('http://localhost/').bypass).toBe('<-loopback>,localhost:80');
    expect(studioOnlyProxy('https://[::1]/x').bypass).toBe('<-loopback>,[::1]:443');
  });
});

describe('file checks before the render', () => {
  const setup = () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'glyphart-paths-'));
    const input = path.join(dir, 'scene.glyph');
    writeFileSync(input, '{"a":1}');
    return { dir, input, at: (name) => path.join(dir, name) };
  };
  const refused = (opts, message) => {
    const err = cliError(() => checkRenderPaths(opts));
    expect(err.exitCode).toBe(EXIT.USAGE);
    expect(err.message).toMatch(message);
  };

  it('refuses -o or --frame-hashes on the input file: same path, `..`, symlink, linked folder, hard link', () => {
    const { dir, input, at } = setup();
    symlinkSync(input, at('link.webm'));
    symlinkSync(dir, at('folder'));
    linkSync(input, at('hard.webm'));
    const aliases = [input, path.relative(process.cwd(), input), `${dir}/./x/../scene.glyph`, at('link.webm'), at('folder/scene.glyph'), at('hard.webm')];
    for (const alias of aliases) {
      refused({ input, output: alias, frameHashes: null }, /-o points to the input/);
      refused({ input, output: at('out.webm'), frameHashes: alias }, /--frame-hashes points to the input/);
    }
  });

  it('refuses -o equal to --frame-hashes, also when the file does not exist yet', () => {
    const { dir, input, at } = setup();
    symlinkSync(dir, at('folder'));
    symlinkSync('out.webm', at('dangling.json'));
    for (const hashes of [at('out.webm'), at('folder/out.webm'), at('dangling.json')]) {
      refused({ input, output: at('out.webm'), frameHashes: hashes }, /same file/);
    }
    expect(resolveTarget(at('dangling.json'))).toBe(resolveTarget(at('out.webm')));
  });

  it('refuses a missing output folder or a folder as output, and accepts normal paths', () => {
    const { dir, input, at } = setup();
    refused({ input, output: at('nope/out.webm'), frameHashes: null }, /-o: the folder .* does not exist/);
    refused({ input, output: at('out.webm'), frameHashes: at('nope/h.json') }, /--frame-hashes: the folder/);
    refused({ input, output: dir, frameHashes: null }, /is a folder/);
    writeFileSync(at('old.webm'), 'x');
    expect(() => checkRenderPaths({ input, output: at('old.webm'), frameHashes: at('h.json') })).not.toThrow();
  });

  it('readGlyphFile checks the size on disk and refuses folders', () => {
    const { dir, input, at } = setup();
    expect(readGlyphFile(input)).toBe('{"a":1}');
    writeFileSync(at('big.glyph'), '');
    truncateSync(at('big.glyph'), RENDER_LIMITS.maxGlyphBytes + 1); // sparse
    expect(cliError(() => readGlyphFile(at('big.glyph'))).exitCode).toBe(EXIT.INVALID_GLYPH);
    expect(cliError(() => readGlyphFile(dir)).exitCode).toBe(EXIT.USAGE);
  });
});

describe('input and Playwright loading', () => {
  it('checkGlyphText refuses empty and oversized files with exit 2', () => {
    expect(cliError(() => checkGlyphText('  ')).exitCode).toBe(EXIT.INVALID_GLYPH);
    expect(cliError(() => checkGlyphText('x'.repeat(RENDER_LIMITS.maxGlyphBytes + 1))).exitCode).toBe(EXIT.INVALID_GLYPH);
    expect(checkGlyphText('{"a":1}')).toBe('{"a":1}');
  });

  it('multiSceneNotice speaks up only for a v7 file with several scenes', () => {
    const v7 = (scenes) => JSON.stringify({ format: 'glyphart-multiscene', version: '7.0', scenes });
    expect(multiSceneNotice(v7([{}, {}, {}]))).toMatch(/3 scenes: rendering only/);
    expect(multiSceneNotice(v7([{}]))).toBeNull();
    expect(multiSceneNotice(v7('x'))).toBeNull();
    expect(multiSceneNotice('{"format":"glyphart-project","name":"glyphart-multiscene"}')).toBeNull();
    expect(multiSceneNotice('{ glyphart-multiscene')).toBeNull();
  });

  it('loadPlaywright falls back across module names and explains how to install it', async () => {
    const chromium = { launch: () => null };
    const tried = [];
    const found = await loadPlaywright(async (name) => {
      tried.push(name);
      if (name === '@playwright/test') return { chromium };
      throw new Error('not found');
    });
    expect(found.chromium).toBe(chromium);
    expect(tried).toEqual(['playwright', 'playwright-core', '@playwright/test']);

    const err = await loadPlaywright(async () => {
      throw new Error('not found');
    }).catch((e) => e);
    expect(err).toBeInstanceOf(RenderCliError);
    expect(err.exitCode).toBe(EXIT.BROWSER_UNAVAILABLE);
    expect(err.message).toBe(PLAYWRIGHT_HINT);
    expect(PLAYWRIGHT_HINT).toMatch(/npx playwright install chromium/);
    expect(MP4_HINT).toMatch(/--channel chrome/);
  });
});

describe('frame hashes', () => {
  const pixel = (x, y) => [(x * 37 + y) & 255, (y * 91) & 255, (x * y) & 255, (x + y * 7) & 255];

  it('decodes RGB and RGBA PNGs with every filter type', () => {
    for (const bpp of [3, 4]) {
      const { png, rgba } = makePng(7, 10, bpp, [0, 1, 2, 3, 4], pixel);
      const out = decodePngRgba(png);
      expect(out.width).toBe(7);
      expect(out.height).toBe(10);
      expect(out.rgba.equals(rgba)).toBe(true);
    }
  });

  it('refuses what it cannot decode', () => {
    expect(() => decodePngRgba(Buffer.from('nope'))).toThrow(/Not a PNG/);
    const { png } = makePng(2, 2, 3, [0], pixel);
    const bad = Buffer.from(png);
    bad[24] = 16; // bit depth 16
    expect(() => decodePngRgba(bad)).toThrow(/Unsupported PNG/);
  });

  it('hashes pixels, so the same frames give the same hashes and one changed pixel is caught', () => {
    const a = makePng(4, 3, 4, [1], pixel).png;
    const b = makePng(4, 3, 4, [4], pixel).png; // same pixels, other filters: different bytes
    expect(a.equals(b)).toBe(false);
    const c = makePng(4, 3, 4, [1], (x, y) => (x === 3 && y === 2 ? [0, 0, 0, 0] : pixel(x, y))).png;
    const ha = hashPngSequenceZip(storedZip([{ name: 'frame_0001.png', data: a }, { name: 'frame_0002.png', data: a }]));
    const hb = hashPngSequenceZip(storedZip([{ name: 'frame_0001.png', data: b }, { name: 'frame_0002.png', data: b }]));
    const hc = hashPngSequenceZip(storedZip([{ name: 'frame_0001.png', data: a }, { name: 'frame_0002.png', data: c }]));
    expect(ha.frames).toHaveLength(2);
    expect(ha.frames[0]).toMatchObject({ name: 'frame_0001.png', width: 4, height: 3 });
    expect(hb.combined).toBe(ha.combined);
    expect(diffFrameHashes(ha, hb)).toEqual([]);
    expect(hc.combined).not.toBe(ha.combined);
    expect(diffFrameHashes(ha, hc)).toEqual(['frame_0002.png']);
    expect(diffFrameHashes(ha, { frames: ha.frames.slice(0, 1), combined: '' })).toEqual(['frame_0002.png']);
  });

  it('readStoredZip checks the CRC and refuses compressed entries', () => {
    const zip = storedZip([{ name: 'a.png', data: Buffer.from('abc') }]);
    expect(readStoredZip(zip)[0].data.toString()).toBe('abc');
    const badCrc = Buffer.from(zip);
    badCrc[14] ^= 0xff;
    expect(() => readStoredZip(badCrc)).toThrow(/CRC/);
    const deflated = Buffer.from(zip);
    deflated.writeUInt16LE(8, 8);
    expect(() => readStoredZip(deflated)).toThrow(/compression method 8/);
    expect(() => readStoredZip(Buffer.alloc(40))).toThrow(/Not a ZIP/);
  });
});

describe('static server (loopback only)', () => {
  it('resolveStaticPath stays inside the root', () => {
    const root = path.resolve('/srv/studio');
    expect(resolveStaticPath(root, '/')).toBe(path.join(root, 'index.html'));
    expect(resolveStaticPath(root, '/assets/a.js?v=1')).toBe(path.join(root, 'assets/a.js'));
    expect(resolveStaticPath(root, '/a/')).toBe(path.join(root, 'a/index.html'));
    expect(resolveStaticPath(root, '/../etc/passwd')).toBe(path.join(root, 'etc/passwd')); // URL parsing normalizes `..`
    expect(resolveStaticPath(root, '/%2e%2e/%2e%2e/etc/passwd')).toBe(path.join(root, 'etc/passwd'));
    expect(resolveStaticPath(root, '/..%2fsecret')).toBeNull();
    expect(resolveStaticPath(root, '/a%5c..%5c..%5csecret')).toBeNull();
    expect(resolveStaticPath(root, '/a%00.js')).toBeNull();
    expect(resolveStaticPath(root, '/%E0%A4%A')).toBeNull();
  });

  it('serves files on 127.0.0.1 with types, falls back to index.html and never leaves the root', async () => {
    const dir = mkdtempSync(path.join(tmpdir(), 'glyphart-render-'));
    const root = path.join(dir, 'dist');
    mkdirSync(path.join(root, 'assets'), { recursive: true });
    writeFileSync(path.join(root, 'index.html'), '<!doctype html><title>studio</title>');
    writeFileSync(path.join(root, 'assets', 'app.js'), 'console.log(1)');
    writeFileSync(path.join(dir, 'secret.txt'), 'top secret');
    symlinkSync(path.join(dir, 'secret.txt'), path.join(root, 'leak.txt'));
    symlinkSync(dir, path.join(root, 'up'));
    symlinkSync(path.join(root, 'assets', 'app.js'), path.join(root, 'inside.js'));
    const srv = await startStaticServer(root);
    try {
      expect(srv.origin).toMatch(/^http:\/\/127\.0\.0\.1:\d+$/);
      const index = await fetch(srv.url);
      expect(index.status).toBe(200);
      expect(index.headers.get('content-type')).toMatch(/text\/html/);
      expect(await index.text()).toContain('studio');
      const js = await fetch(`${srv.origin}/assets/app.js`);
      expect(js.headers.get('content-type')).toMatch(/javascript/);
      expect(js.headers.get('x-content-type-options')).toBe('nosniff');
      expect((await fetch(`${srv.origin}/some/route`)).status).toBe(200); // SPA fallback
      expect((await fetch(`${srv.origin}/missing.js`)).status).toBe(404);
      expect((await fetch(`${srv.origin}/..%2fsecret.txt`)).status).toBe(400);
      expect((await fetch(`${srv.origin}/leak.txt`)).status).toBe(404); // symlink out of the root
      expect((await fetch(`${srv.origin}/up/secret.txt`)).status).toBe(404); // through a linked folder
      expect(await (await fetch(`${srv.origin}/inside.js`)).text()).toBe('console.log(1)');
      const head = await fetch(srv.url, { method: 'HEAD' });
      expect(head.status).toBe(200);
      expect((await fetch(srv.url, { method: 'POST', body: 'x' })).status).toBe(405);
    } finally {
      await srv.close();
    }
  });
});
