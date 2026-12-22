#!/usr/bin/env node
// glyphart-render: headless video render of a .glyph project (Piano v10 F6, TD-056, ADR-028).
//
//   node scripts/glyphart-render.mjs render scene.glyph -o out.webm [--frame-hashes hashes.json]
//   node scripts/glyphart-render.mjs render scene.glyph -o out.mp4 --channel chrome
//
// Drives a real browser with Playwright (loaded lazily: a dev tool, never a dependency of the
// published packages) against the built Studio served on 127.0.0.1. The .glyph goes through the
// Studio's own import (`loadGlyphProject` -> parseGlyphProject / mergeStudioConfig validation) and
// the file comes from the API 5.7.0 export methods, i.e. the Export Center pipeline. The
// browser is given a dead proxy for everything but the Studio's host:port (see studioOnlyProxy for
// what that covers). The live relay is never involved.
// Reproducible: fresh page per export, fixed viewport, paused virtual clock and no live preview
// frame, so two renders of the same file give the same frame hashes (--frame-hashes).
import { existsSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  EXIT,
  MP4_HINT,
  RENDER_FORMATS,
  RenderCliError,
  USAGE,
  hashPngSequenceZip,
  isAllowedRequest,
  loadPlaywright,
  multiSceneNotice,
  parseRenderArgs,
  studioOnlyProxy,
} from './headless-render/core.mjs';
import { checkRenderPaths, readGlyphFile } from './headless-render/paths.mjs';
import { startStaticServer } from './headless-render/server.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Same software-GL flags as playwright.config.ts: renders on machines without a GPU (CI). */
const BROWSER_ARGS = [
  '--use-gl=angle',
  '--use-angle=swiftshader',
  '--enable-webgl',
  '--ignore-gpu-blocklist',
  '--enable-unsafe-swiftshader',
];

const log = (msg) => process.stderr.write(`[glyphart-render] ${msg}\n`);

/** Virtual start time of every page: Date.now() and performance.now() begin here, then only move when pumped. */
const CLOCK_EPOCH_MS = Date.UTC(2026, 0, 1);

/**
 * Awaits `promise` while advancing the page's paused virtual clock at about wall-clock speed, so
 * timers, requestAnimationFrame and the Studio's own export timeout behave as usual but no frame is
 * drawn outside these waits. Determinism does not depend on the pump sizes (export frames use a
 * fixed dt and the live loop is paused), only on the order of the API calls.
 */
async function pumpUntil(page, promise) {
  let settled = false;
  const tracked = promise.finally(() => {
    settled = true;
  });
  tracked.catch(() => {});
  let last = Date.now();
  while (!settled) {
    await new Promise((r) => setTimeout(r, 25));
    const now = Date.now();
    if (settled) break;
    await page.clock.runFor(Math.max(1, now - last)).catch(() => {});
    last = now;
  }
  return tracked;
}

/**
 * Opens the Studio in a fresh context and imports the .glyph. Reproducibility rules (ADR-028):
 * fixed viewport and scale, UTC, en-US, no service worker, requests outside the Studio origin aborted, and
 * a virtual clock paused before the first script runs, so the engine draws no live frame and its
 * simulation clock is 0 when the export starts. Since ADR-029 the engine resets that state itself for
 * every export, so the hidden page and the paused clock are a second, redundant guarantee.
 */
async function openStudio(browser, opts, studioUrl, studioOrigin, glyphText, counters) {
  const context = await browser.newContext({
    viewport: { width: opts.width, height: opts.height },
    deviceScaleFactor: 1,
    locale: 'en-US',
    timezoneId: 'UTC',
    reducedMotion: 'no-preference',
    // No service worker: the render must not depend on a cache from an earlier run.
    serviceWorkers: 'block',
  });
  await context.route('**/*', (route) => {
    if (isAllowedRequest(route.request().url(), studioOrigin)) return route.continue();
    counters.blocked++;
    return route.abort('blockedbyclient');
  });
  // The two handlers count what the page tries (`blockedRequests`) and stop it early. They do not see
  // everything (redirect hops, WebSockets opened by a Worker): the browser-wide proxy covers those.
  await context.routeWebSocket(/.*/, (ws) => {
    counters.blocked++;
    void ws.close();
  });
  const page = await context.newPage();
  page.setDefaultTimeout(opts.timeoutSec * 1000);
  // The page reports itself hidden: the engine's existing idle pause (tab in background) then skips
  // every live preview frame, so nothing but the deterministic export frames touches the engine's
  // feedback buffers (trails, temporal smoothing) and its simulation clock. Export frames ignore it.
  await page.addInitScript(() => {
    Object.defineProperty(Document.prototype, 'hidden', { configurable: true, get: () => true });
    Object.defineProperty(Document.prototype, 'visibilityState', { configurable: true, get: () => 'hidden' });
  });
  await page.clock.install({ time: CLOCK_EPOCH_MS });
  await page.clock.pauseAt(CLOCK_EPOCH_MS);
  await page.goto(studioUrl, { waitUntil: 'load' }).catch((err) => {
    throw new RenderCliError(
      `Cannot open the Studio at ${studioUrl} (not running, or it redirects to another origin): ${String(err?.message ?? err).split('\n')[0]}`,
      EXIT.USAGE
    );
  });
  // Redirects to another origin die at the proxy; this is a second check before the project is loaded.
  if (new URL(page.url()).origin !== studioOrigin) {
    throw new RenderCliError(`The Studio URL redirected to ${new URL(page.url()).origin}: refused`, EXIT.USAGE);
  }
  await page.evaluate(() => window.__GLYPHART_READY__);
  // The Studio's own import path: same validation as a dropped .glyph file.
  const loaded = await page.evaluate((raw) => {
    const api = window.__GLYPHART__;
    const res = api.loadGlyphProject(raw);
    // Live preview off: export frames advance their own clock, the live loop must not touch the engine.
    if (res.ok) api.setConfig({ playing: false });
    return res;
  }, glyphText);
  if (!loaded.ok) {
    await context.close();
    throw new RenderCliError(`The Studio refused the .glyph file: ${loaded.error}`, EXIT.INVALID_GLYPH);
  }
  // Wait until the imported scene (and any on-demand 3D chunk) is ready.
  await pumpUntil(page, page.evaluate(() => window.__GLYPHART__.captureTxt()));
  return { context, page };
}

/** Runs one export method in the page and returns the file bytes (base64 chunks, as over the relay). */
async function runExport(page, method, options) {
  const out = await pumpUntil(
    page,
    page.evaluate(
      async ([m, o]) => {
        const api = window.__GLYPHART__;
        try {
          const meta = await api[m](o);
          const chunks = [];
          for (let i = 0; i < meta.chunkCount; i++) chunks.push((await api.readExportChunk(meta.exportId, i)).base64);
          api.releaseExport(meta.exportId);
          return { ok: true, meta, chunks };
        } catch (err) {
          return { ok: false, error: err instanceof Error ? err.message : String(err) };
        }
      },
      [method, options]
    )
  );
  if (!out.ok) throw new RenderCliError(`${method} failed: ${out.error}`, EXIT.RENDER_FAILED);
  const bytes = Buffer.concat(out.chunks.map((c) => Buffer.from(c, 'base64')));
  if (bytes.length !== out.meta.bytes) {
    throw new RenderCliError(`${method}: read ${bytes.length} bytes, expected ${out.meta.bytes}`, EXIT.RENDER_FAILED);
  }
  return { meta: out.meta, bytes };
}

async function hasH264Encoder(page) {
  return page.evaluate(async () => {
    if (typeof VideoEncoder === 'undefined') return false;
    try {
      const r = await VideoEncoder.isConfigSupported({ codec: 'avc1.42001f', width: 640, height: 360 });
      return Boolean(r.supported);
    } catch {
      return false;
    }
  });
}

export async function render(opts, { importer } = {}) {
  const glyphText = readGlyphFile(opts.input);
  checkRenderPaths(opts);
  const notice = multiSceneNotice(glyphText);
  if (notice) log(notice);
  const studioDir = path.resolve(opts.studioDir ?? path.join(REPO_ROOT, 'dist'));
  if (!opts.studioUrl && !existsSync(path.join(studioDir, 'index.html'))) {
    throw new RenderCliError(`No built Studio in ${studioDir}: run \`npm run build\` first or pass --studio-dir`, EXIT.USAGE);
  }
  const { chromium } = await loadPlaywright(importer);
  const server = opts.studioUrl ? null : await startStaticServer(studioDir);
  const studioUrl = opts.studioUrl ?? server.url;
  const studioOrigin = new URL(studioUrl).origin;
  const counters = { blocked: 0 };
  let browser;
  try {
    try {
      browser = await chromium.launch({ headless: true, args: BROWSER_ARGS, proxy: studioOnlyProxy(studioUrl), ...(opts.channel ? { channel: opts.channel } : {}) });
    } catch (err) {
      throw new RenderCliError(
        `Cannot launch the browser${opts.channel ? ` (channel "${opts.channel}")` : ''}: ${String(err?.message ?? err).split('\n')[0]}. Install it with \`npx playwright install ${opts.channel ?? 'chromium'}\`.`,
        EXIT.BROWSER_UNAVAILABLE
      );
    }
    const meta = RENDER_FORMATS[opts.format];
    const base = { durationSec: opts.durationSec, fps: opts.fps };

    const first = await openStudio(browser, opts, studioUrl, studioOrigin, glyphText, counters);
    if (opts.format === 'mp4' && !(await hasH264Encoder(first.page))) {
      throw new RenderCliError(MP4_HINT, EXIT.BROWSER_UNAVAILABLE);
    }
    log(`rendering ${opts.input} -> ${opts.output} (${opts.format}, ${opts.durationSec}s @ ${opts.fps} fps)`);
    const video = await runExport(first.page, meta.method, opts.format === 'png-sequence' ? { ...base, transparent: false } : base);
    await first.context.close();
    writeFileSync(opts.output, video.bytes);

    let hashes = null;
    if (opts.frameHashes) {
      // The encoder input of the same request, lossless: the PNG frames with the same alpha mode,
      // rendered from the same starting state in a fresh page (an export leaves feedback buffers behind).
      let zip = video;
      if (opts.format !== 'png-sequence') {
        const second = await openStudio(browser, opts, studioUrl, studioOrigin, glyphText, counters);
        zip = await runExport(second.page, 'exportPngSequence', { ...base, transparent: meta.transparent });
        await second.context.close();
      }
      hashes = {
        tool: 'glyphart-render',
        format: opts.format,
        durationSec: opts.durationSec,
        fps: opts.fps,
        viewport: { width: opts.width, height: opts.height },
        ...hashPngSequenceZip(zip.bytes),
      };
      writeFileSync(opts.frameHashes, `${JSON.stringify(hashes, null, 2)}\n`);
    }
    return {
      ok: true,
      output: opts.output,
      format: opts.format,
      mimeType: video.meta.mimeType,
      bytes: video.bytes.length,
      frames: video.meta.frames,
      durationSec: video.meta.durationSec,
      fps: video.meta.fps,
      blockedRequests: counters.blocked,
      ...(hashes ? { frameHashes: opts.frameHashes, combined: hashes.combined } : {}),
    };
  } finally {
    await browser?.close().catch(() => {});
    await server?.close();
  }
}

export async function main(argv = process.argv.slice(2)) {
  let opts;
  try {
    opts = parseRenderArgs(argv);
    if (opts.help) {
      process.stdout.write(`${USAGE}\n`);
      return EXIT.OK;
    }
    const timer = setTimeout(() => {
      log(`timed out after ${opts.timeoutSec} s`);
      process.exit(EXIT.RENDER_FAILED);
    }, opts.timeoutSec * 1000);
    timer.unref();
    const summary = await render(opts);
    process.stdout.write(`${JSON.stringify(summary)}\n`);
    return EXIT.OK;
  } catch (err) {
    if (err instanceof RenderCliError) {
      log(`error: ${err.message}`);
      if (err.exitCode === EXIT.USAGE) process.stderr.write(`\n${USAGE}\n`);
      return err.exitCode;
    }
    if (err?.code === 'ENOENT') {
      log(`error: file not found: ${err.path}`);
      return EXIT.USAGE;
    }
    log(`error: ${err?.stack ?? err}`);
    return EXIT.RENDER_FAILED;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await main();
}
