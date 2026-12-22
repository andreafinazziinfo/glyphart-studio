// Pure helpers of the headless renderer (Piano v10 F6, TD-056, ADR-028).
// No browser, no network, only node: built-ins, so every rule here is unit-tested
// (scripts/headless-render/headless-render.test.mjs) without launching Chromium.
import { createHash } from 'node:crypto';
import { crc32, inflateSync } from 'node:zlib';
import path from 'node:path';

/** Output formats: the three API 5.7.0 export methods of the Studio. */
export const RENDER_FORMATS = Object.freeze({
  mp4: { method: 'exportMp4', ext: '.mp4', transparent: false },
  'webm-alpha': { method: 'exportWebmAlpha', ext: '.webm', transparent: true },
  'png-sequence': { method: 'exportPngSequence', ext: '.zip', transparent: false },
});

/** Mirrors `AUTOMATION_EXPORT_LIMITS` (src/utils/automationExport.ts); the Studio re-validates. */
export const RENDER_LIMITS = Object.freeze({
  minDurationSec: 0.5,
  maxDurationSec: 20,
  defaultDurationSec: 2,
  minFps: 1,
  maxFps: 60,
  defaultFps: 24,
  maxFrames: 600,
  /** Same cap as `LIMITS.MAX_GLYPH_BYTES` of the Studio import. */
  maxGlyphBytes: 16 * 1024 * 1024,
});

/** Fixed page size: the export size follows the canvas, so it is part of the reproducible input. */
export const DEFAULT_VIEWPORT = Object.freeze({ width: 1280, height: 720 });

/** Exit codes of `glyphart-render` (documented in docs/HEADLESS_RENDER.md). */
export const EXIT = Object.freeze({
  OK: 0,
  USAGE: 1,
  INVALID_GLYPH: 2,
  BROWSER_UNAVAILABLE: 3,
  RENDER_FAILED: 4,
});

export class RenderCliError extends Error {
  /** @param {string} message @param {number} exitCode */
  constructor(message, exitCode) {
    super(message);
    this.name = 'RenderCliError';
    this.exitCode = exitCode;
  }
}

const usageError = (msg) => new RenderCliError(msg, EXIT.USAGE);

export const USAGE = `Usage: glyphart-render [render] <scene.glyph> -o <out.mp4|out.webm|out.zip> [options]

Renders a .glyph project to video in a headless browser, through the Studio's own import
(validation included) and its API 5.7.0 exports (exportMp4 / exportWebmAlpha / exportPngSequence).

Options:
  -o, --output <file>        Output file (required). The extension picks the format unless --format is given.
  -f, --format <fmt>         mp4 | webm-alpha | png-sequence
  -d, --duration <sec>       ${RENDER_LIMITS.minDurationSec}-${RENDER_LIMITS.maxDurationSec} (default ${RENDER_LIMITS.defaultDurationSec})
      --fps <n>              integer ${RENDER_LIMITS.minFps}-${RENDER_LIMITS.maxFps} (default ${RENDER_LIMITS.defaultFps}); duration x fps <= ${RENDER_LIMITS.maxFrames}
      --frame-hashes <file>  Also write the SHA-256 of every frame's RGBA pixels (JSON), for reproducibility checks
      --channel <name>       Browser channel, e.g. "chrome": REQUIRED for mp4 (Playwright's Chromium has no H.264 encoder)
      --studio-dir <dir>     Built Studio to serve on 127.0.0.1 (default: dist/ of this repository)
      --studio-url <url>     Use an already running Studio instead (loopback only: localhost, 127.0.0.1, [::1])
      --width <px> --height <px>  Page size (default ${DEFAULT_VIEWPORT.width}x${DEFAULT_VIEWPORT.height}); the export size follows it
      --timeout <sec>        Overall time limit (default 300)
  -h, --help                 This help

Requires Playwright (a dev tool, not a dependency of any published package):
  npm i -D playwright && npx playwright install chromium`;

function readValue(argv, i, flag) {
  const v = argv[i + 1];
  if (v === undefined || v.startsWith('--')) throw usageError(`${flag} needs a value`);
  return v;
}

function parseNumber(raw, flag, { integer = false } = {}) {
  const n = Number(raw);
  if (!Number.isFinite(n) || (integer && !Number.isInteger(n))) {
    throw usageError(`${flag} must be ${integer ? 'an integer' : 'a number'}, got "${raw}"`);
  }
  return n;
}

/** Infers the format from the output extension. */
export function formatFromOutput(output) {
  const ext = path.extname(output).toLowerCase();
  for (const [fmt, meta] of Object.entries(RENDER_FORMATS)) if (meta.ext === ext) return fmt;
  return null;
}

/**
 * Parses the command line. Throws `RenderCliError` (exit 1) on anything invalid; never touches the disk.
 * @param {string[]} argv arguments after the script name
 */
export function parseRenderArgs(argv) {
  const opts = {
    help: false,
    input: null,
    output: null,
    format: null,
    durationSec: RENDER_LIMITS.defaultDurationSec,
    fps: RENDER_LIMITS.defaultFps,
    frameHashes: null,
    channel: null,
    studioDir: null,
    studioUrl: null,
    width: DEFAULT_VIEWPORT.width,
    height: DEFAULT_VIEWPORT.height,
    timeoutSec: 300,
  };
  const positional = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    switch (a) {
      case '-h':
      case '--help':
        opts.help = true;
        break;
      case '-o':
      case '--output':
        opts.output = readValue(argv, i++, a);
        break;
      case '-f':
      case '--format':
        opts.format = readValue(argv, i++, a);
        break;
      case '-d':
      case '--duration':
        opts.durationSec = parseNumber(readValue(argv, i++, a), a);
        break;
      case '--fps':
        opts.fps = parseNumber(readValue(argv, i++, a), a, { integer: true });
        break;
      case '--frame-hashes':
        opts.frameHashes = readValue(argv, i++, a);
        break;
      case '--channel':
        opts.channel = readValue(argv, i++, a);
        break;
      case '--studio-dir':
        opts.studioDir = readValue(argv, i++, a);
        break;
      case '--studio-url':
        opts.studioUrl = readValue(argv, i++, a);
        break;
      case '--width':
        opts.width = parseNumber(readValue(argv, i++, a), a, { integer: true });
        break;
      case '--height':
        opts.height = parseNumber(readValue(argv, i++, a), a, { integer: true });
        break;
      case '--timeout':
        opts.timeoutSec = parseNumber(readValue(argv, i++, a), a);
        break;
      default:
        if (a.startsWith('-')) throw usageError(`Unknown option ${a}`);
        positional.push(a);
    }
  }
  if (opts.help) return opts;
  // `glyphart-render render scene.glyph` and `glyphart-render scene.glyph` are the same command.
  if (positional[0] === 'render') positional.shift();
  if (positional.length !== 1) throw usageError('Expected exactly one input .glyph file');
  opts.input = positional[0];
  if (!opts.output) throw usageError('Missing -o <output file>');
  if (opts.format === null) {
    opts.format = formatFromOutput(opts.output);
    if (!opts.format) throw usageError('Cannot infer the format from the output extension: use .mp4, .webm, .zip or --format');
  }
  if (!Object.hasOwn(RENDER_FORMATS, opts.format)) {
    throw usageError(`--format must be one of ${Object.keys(RENDER_FORMATS).join(', ')}`);
  }
  const L = RENDER_LIMITS;
  if (opts.durationSec < L.minDurationSec || opts.durationSec > L.maxDurationSec) {
    throw usageError(`--duration must be ${L.minDurationSec}-${L.maxDurationSec} s`);
  }
  if (opts.fps < L.minFps || opts.fps > L.maxFps) throw usageError(`--fps must be ${L.minFps}-${L.maxFps}`);
  if (Math.round(opts.durationSec * opts.fps) > L.maxFrames) {
    throw usageError(`duration x fps must be <= ${L.maxFrames} frames`);
  }
  for (const [k, v] of [['--width', opts.width], ['--height', opts.height]]) {
    if (v < 64 || v > 3840) throw usageError(`${k} must be 64-3840`);
  }
  if (!(opts.timeoutSec > 0 && opts.timeoutSec <= 3600)) throw usageError('--timeout must be 1-3600 s');
  if (opts.studioDir && opts.studioUrl) throw usageError('Use --studio-dir or --studio-url, not both');
  if (opts.studioUrl) opts.studioUrl = assertLoopbackUrl(opts.studioUrl);
  return opts;
}

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

/** True for http(s) URLs on the local machine only. */
export function isLoopbackUrl(raw) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  return (u.protocol === 'http:' || u.protocol === 'https:') && LOOPBACK_HOSTS.has(u.hostname) && !u.username && !u.password;
}

/** The Studio must be served from this machine: a remote URL is refused (exit 1). Returns the normalized URL. */
export function assertLoopbackUrl(raw) {
  if (!isLoopbackUrl(raw)) {
    throw usageError(`--studio-url must be http(s) on localhost, 127.0.0.1 or [::1], got "${raw}"`);
  }
  return new URL(raw).href;
}

/**
 * Browser-wide network limit: every connection goes to a proxy address where nothing listens, except
 * the ones to the Studio's own host:port. `<-loopback>` removes Chromium's built-in bypass, so other
 * local ports (dev servers, the relay) are cut off too. Being below the page, it also covers what
 * Playwright's `route` / `routeWebSocket` miss: redirect hops and WebSockets opened by a Worker.
 * It is about HTTP(S) and WebSocket; WebRTC (UDP) does not use an HTTP proxy.
 */
export function studioOnlyProxy(studioUrl) {
  const u = new URL(studioUrl);
  const port = u.port || (u.protocol === 'https:' ? '443' : '80');
  // Port 1 (tcpmux) is privileged and unused: connections are refused at once.
  return { server: 'http://127.0.0.1:1', bypass: `<-loopback>,${u.hostname}:${port}` };
}

/**
 * Request filter of the page: only the local Studio origin and in-page `blob:` / `data:` URLs.
 * Anything else (e.g. a remote model referenced by a .glyph) is aborted and counted.
 */
export function isAllowedRequest(requestUrl, studioOrigin) {
  if (requestUrl.startsWith('blob:') || requestUrl.startsWith('data:')) return true;
  try {
    return new URL(requestUrl).origin === studioOrigin;
  } catch {
    return false;
  }
}

/** Reads and size-checks the input; the content itself is validated by the Studio import. */
export function checkGlyphText(text) {
  if (typeof text !== 'string' || text.trim().length === 0) {
    throw new RenderCliError('The .glyph file is empty', EXIT.INVALID_GLYPH);
  }
  if (Buffer.byteLength(text, 'utf8') > RENDER_LIMITS.maxGlyphBytes) {
    throw new RenderCliError(`The .glyph file is larger than ${RENDER_LIMITS.maxGlyphBytes / 1024 / 1024} MB`, EXIT.INVALID_GLYPH);
  }
  return text;
}

/** Notice for a multi-scene `.glyph` v7: the API exports render only the open scene (TD-068). Null for any other file. */
export function multiSceneNotice(text) {
  if (!text.includes('glyphart-multiscene')) return null;
  try {
    const project = JSON.parse(text);
    if (project?.format !== 'glyphart-multiscene' || !Array.isArray(project.scenes) || project.scenes.length < 2) return null;
    return `this project has ${project.scenes.length} scenes: rendering only the one open when it was saved (use the Export Center for the whole sequence)`;
  } catch {
    return null; // the Studio import reports it
  }
}

/** Hint printed when an mp4 is requested from a browser without an H.264 encoder. */
export const MP4_HINT =
  'This browser has no H.264 encoder (Playwright\'s bundled Chromium is normally built without it). Install Google Chrome and pass --channel chrome, or render WebM with -o out.webm.';

/** Hint printed when Playwright cannot be loaded. */
export const PLAYWRIGHT_HINT =
  'Playwright is not installed. It is a dev tool, not a dependency of GlyphArt: run `npm i -D playwright` (or use this repository, where @playwright/test is a devDependency) and `npx playwright install chromium`.';

/**
 * Loads Playwright lazily. `importer` is injectable for tests.
 * @returns {Promise<{ chromium: { launch: Function } }>}
 */
export async function loadPlaywright(importer = (name) => import(name)) {
  for (const name of ['playwright', 'playwright-core', '@playwright/test']) {
    try {
      const mod = await importer(name);
      const chromium = mod?.chromium ?? mod?.default?.chromium;
      if (chromium && typeof chromium.launch === 'function') return { chromium };
    } catch {
      // try the next one
    }
  }
  throw new RenderCliError(PLAYWRIGHT_HINT, EXIT.BROWSER_UNAVAILABLE);
}

// ---------------------------------------------------------------------------------------------
// Frame hashes: the PNG sequence of the same request is decoded here and its RGBA pixels hashed.
// Hashing pixels (not PNG or container bytes) keeps the check independent of encoder settings.
// ---------------------------------------------------------------------------------------------

/** Entries of a ZIP written with method 0 (stored), as `exportPngSequence` produces. CRC-checked. */
export function readStoredZip(buf) {
  const entries = [];
  let off = 0;
  while (off + 30 <= buf.length && buf.readUInt32LE(off) === 0x04034b50) {
    const flags = buf.readUInt16LE(off + 6);
    const method = buf.readUInt16LE(off + 8);
    const crc = buf.readUInt32LE(off + 14);
    const size = buf.readUInt32LE(off + 18);
    const nameLen = buf.readUInt16LE(off + 26);
    const extraLen = buf.readUInt16LE(off + 28);
    if (method !== 0) throw new Error(`ZIP entry uses compression method ${method}: only stored entries are supported`);
    if (flags & 0x08) throw new Error('ZIP entries with a data descriptor are not supported');
    const name = buf.toString('utf8', off + 30, off + 30 + nameLen);
    const start = off + 30 + nameLen + extraLen;
    const data = buf.subarray(start, start + size);
    if (data.length !== size) throw new Error(`ZIP entry ${name} is truncated`);
    if ((crc32(data) >>> 0) !== crc) throw new Error(`ZIP entry ${name} has a bad CRC-32`);
    entries.push({ name, data });
    off = start + size;
  }
  if (entries.length === 0) throw new Error('Not a ZIP archive or no entries');
  return entries;
}

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  return pb <= pc ? b : c;
}

/** Decodes an 8-bit, non-interlaced RGB or RGBA PNG to RGBA bytes. */
export function decodePngRgba(buf) {
  if (buf.length < 8 || !buf.subarray(0, 8).equals(PNG_SIGNATURE)) throw new Error('Not a PNG');
  let off = 8;
  let width = 0;
  let height = 0;
  let colorType = -1;
  const idat = [];
  while (off + 8 <= buf.length) {
    const len = buf.readUInt32BE(off);
    const type = buf.toString('latin1', off + 4, off + 8);
    const body = buf.subarray(off + 8, off + 8 + len);
    if (type === 'IHDR') {
      width = body.readUInt32BE(0);
      height = body.readUInt32BE(4);
      const depth = body[8];
      colorType = body[9];
      if (depth !== 8 || (colorType !== 2 && colorType !== 6) || body[12] !== 0) {
        throw new Error(`Unsupported PNG (bit depth ${depth}, colour type ${colorType}, interlace ${body[12]})`);
      }
    } else if (type === 'IDAT') {
      idat.push(body);
    } else if (type === 'IEND') {
      break;
    }
    off += 12 + len;
  }
  if (!width || !height) throw new Error('PNG without IHDR');
  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = inflateSync(Buffer.concat(idat));
  if (raw.length < (stride + 1) * height) throw new Error('PNG data is truncated');
  const px = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const src = y * (stride + 1) + 1;
    const dst = y * stride;
    for (let x = 0; x < stride; x++) {
      const v = raw[src + x];
      const a = x >= bpp ? px[dst + x - bpp] : 0;
      const b = y > 0 ? px[dst - stride + x] : 0;
      const c = x >= bpp && y > 0 ? px[dst - stride + x - bpp] : 0;
      let out;
      switch (filter) {
        case 0: out = v; break;
        case 1: out = v + a; break;
        case 2: out = v + b; break;
        case 3: out = v + ((a + b) >> 1); break;
        case 4: out = v + paeth(a, b, c); break;
        default: throw new Error(`Bad PNG filter ${filter}`);
      }
      px[dst + x] = out & 0xff;
    }
  }
  if (bpp === 4) return { width, height, rgba: px };
  const rgba = Buffer.alloc(width * height * 4);
  for (let i = 0, j = 0; i < px.length; i += 3, j += 4) {
    rgba[j] = px[i];
    rgba[j + 1] = px[i + 1];
    rgba[j + 2] = px[i + 2];
    rgba[j + 3] = 255;
  }
  return { width, height, rgba };
}

const sha256 = (data) => createHash('sha256').update(data).digest('hex');

/**
 * Per-frame SHA-256 of `width x height x RGBA` for every PNG of a stored ZIP, plus one hash over the
 * ordered list. Two renders are reproducible when `combined` (equivalently every frame hash) matches.
 */
export function hashPngSequenceZip(zipBuf) {
  const frames = readStoredZip(zipBuf)
    .filter((e) => e.name.toLowerCase().endsWith('.png'))
    .map((e) => {
      const { width, height, rgba } = decodePngRgba(e.data);
      const head = Buffer.alloc(8);
      head.writeUInt32BE(width, 0);
      head.writeUInt32BE(height, 4);
      return { name: e.name, width, height, sha256: sha256(Buffer.concat([head, rgba])) };
    });
  return { frames, combined: sha256(frames.map((f) => f.sha256).join('\n')) };
}

/** Compares two frame-hash reports; returns the list of differing frame names (empty = identical). */
export function diffFrameHashes(a, b) {
  const out = [];
  const n = Math.max(a.frames.length, b.frames.length);
  for (let i = 0; i < n; i++) {
    const fa = a.frames[i];
    const fb = b.frames[i];
    if (!fa || !fb || fa.sha256 !== fb.sha256) out.push(fa?.name ?? fb?.name ?? `#${i}`);
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Static file serving of the built Studio (loopback only, see server.mjs).
// ---------------------------------------------------------------------------------------------

export const MIME_TYPES = Object.freeze({
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.woff2': 'font/woff2',
  '.glb': 'model/gltf-binary',
  '.txt': 'text/plain; charset=utf-8',
});

/**
 * Maps a request path to a file under `root`, or null when it would leave `root`
 * (`..`, encoded separators, NUL bytes). `/` maps to `index.html`.
 */
export function resolveStaticPath(root, urlPath) {
  let pathname;
  try {
    pathname = decodeURIComponent(new URL(urlPath, 'http://x').pathname);
  } catch {
    return null;
  }
  if (pathname.includes('\0') || pathname.includes('\\')) return null;
  const rel = pathname === '/' || pathname.endsWith('/') ? `${pathname}index.html` : pathname;
  const absRoot = path.resolve(root);
  const full = path.resolve(absRoot, `.${rel}`);
  if (full !== absRoot && !full.startsWith(absRoot + path.sep)) return null;
  return full;
}
