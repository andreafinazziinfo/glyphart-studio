import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

/**
 * Piano v9 N1: the BUILT `@glyphart/player` (core + React wrapper) running in a real browser, the way a
 * site builder would embed it. The pages are served by `page.route` on the preview origin (nothing is added
 * to the app's `dist/`), the wrapper is bundled with React from `packages/player/dist/react.mjs`.
 *
 * Covers: frames are rendered, the `preset` attribute, the React props, a11y (role / name / axe), reduced
 * motion, and a strict host CSP (no `unsafe-inline` scripts, hash-allowed shadow style, Trusted Types).
 */

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIST = path.join(ROOT, 'packages/player/dist');
// sha256 of GLYPH_PLAYER_SHADOW_CSS (also in docs/EMBED.md; a unit test keeps them in sync)
const STYLE_HASH = 'sha256-W1asCa5RX8Z9v7bfpwKsNLmc1PApfmp/4Lcj61NaIuw=';
const STRICT_CSP = `default-src 'none'; script-src 'self'; style-src 'self' '${STYLE_HASH}'; require-trusted-types-for 'script'`;

let reactBundle = '';

test.beforeAll(async () => {
  // Always rebuild: a stale dist/ would test yesterday's code (about 3 s, also enforces the size budgets).
  execFileSync(process.execPath, [path.join(ROOT, 'packages/player/build.mjs')], { cwd: ROOT, stdio: 'inherit' });
  const { build } = await import('vite');
  const outDir = mkdtempSync(path.join(tmpdir(), 'glyph-embed-e2e-'));
  await build({
    root: ROOT,
    configFile: false,
    logLevel: 'warn',
    build: {
      outDir,
      emptyOutDir: true,
      minify: false,
      write: true,
      target: 'es2020',
      lib: { entry: path.join(ROOT, 'e2e/fixtures/player-embed/react-entry.mjs'), formats: ['iife'], name: 'EmbedApp', fileName: () => 'app.js' },
      rollupOptions: { output: { inlineDynamicImports: true } },
    },
    define: { 'process.env.NODE_ENV': '"production"' },
  });
  reactBundle = readFileSync(path.join(outDir, 'app.js'), 'utf8');
});

const VANILLA_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Vanilla embed</title><link rel="stylesheet" href="/__n1/page.css"></head>
<body><main><h1>Vanilla embed</h1>
<glyph-player id="a" scene="ribbons" render-style="ascii"></glyph-player>
<glyph-player id="b" preset="PRESET" aria-label="Preset artwork"></glyph-player>
</main><script type="module" src="/__n1/boot.js"></script></body></html>`;
const REACT_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>React embed</title></head>
<body><div id="root"></div><script src="/__n1/app.js"></script></body></html>`;
const PAGE_CSS = 'glyph-player{width:480px;height:270px}'; // an external sheet: inline style attributes are blocked by a strict CSP
// Classic script (Webflow / Wix / WordPress): no module, no bundler; the build registers the element itself
const GLOBAL_HTML = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Global script embed</title>
<link rel="stylesheet" href="/__n1/page.css"><script src="/__n1/dist/glyph-player.global.js" defer></script></head>
<body><main><h1>Global script embed</h1><glyph-player id="a" scene="curl_aurora" render-style="pixel"></glyph-player></main></body></html>`;
const BOOT_JS = `import { registerGlyphPlayerElement } from '/__n1/dist/index.mjs'; registerGlyphPlayerElement();`;
const PRESET = Buffer.from(JSON.stringify({ scene: 'topo_waves', renderStyle: 'braille_dots', cellSize: 9, embedAutoPause: false })).toString('base64');

async function serve(page: Page, csp?: string): Promise<{ violations: string[] }> {
  const violations: string[] = [];
  await page.exposeFunction('__report', (v: string) => violations.push(v));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (e) => {
      void (window as unknown as { __report: (v: string) => void }).__report(`${e.violatedDirective} ${e.blockedURI} ${e.sample}`);
    });
  });
  await page.route('**/__n1/**', async (route) => {
    const url = new URL(route.request().url());
    const name = url.pathname.replace('/__n1/', '');
    const headers: Record<string, string> = csp ? { 'Content-Security-Policy': csp } : {};
    const send = (body: string | Buffer, type: string) => route.fulfill({ status: 200, contentType: type, headers, body });
    if (name === 'vanilla.html') return send(VANILLA_HTML.replace('PRESET', PRESET), 'text/html');
    if (name === 'global.html') return send(GLOBAL_HTML, 'text/html');
    if (name === 'react.html') return send(REACT_HTML, 'text/html');
    if (name === 'page.css') return send(PAGE_CSS, 'text/css');
    if (name === 'boot.js') return send(BOOT_JS, 'text/javascript');
    if (name === 'app.js') return send(reactBundle, 'text/javascript');
    if (name.startsWith('dist/') && /^[\w.-]+$/.test(name.slice(5))) return send(readFileSync(path.join(DIST, name.slice(5))), 'text/javascript');
    return route.fulfill({ status: 404, body: 'not found' });
  });
  return { violations };
}

const inner = (page: Page, id: string) => page.locator(`#${id}`);

async function shot(page: Page, id: string): Promise<Buffer> {
  return inner(page, id).screenshot({ type: 'png' });
}

/** The PNG of a black / empty canvas is tiny; a rendered ASCII frame is not. */
async function expectRendered(page: Page, id: string): Promise<void> {
  await expect.poll(async () => (await shot(page, id)).length, { timeout: 15_000 }).toBeGreaterThan(3_000);
}

async function expectAnimating(page: Page, id: string): Promise<void> {
  await expectRendered(page, id);
  const first = await shot(page, id);
  await expect
    .poll(async () => Buffer.compare(first, await shot(page, id)), { timeout: 10_000, message: `${id} keeps changing` })
    .not.toBe(0);
}

test.describe('@glyphart/player embed (built artifacts)', () => {
  test('vanilla: <glyph-player> renders frames, animates, honours the preset attribute', async ({ page }) => {
    const { violations } = await serve(page);
    await page.goto('/__n1/vanilla.html');
    await expectAnimating(page, 'a');
    await expectAnimating(page, 'b');
    // two different looks: the preset player differs from the default one
    expect(Buffer.compare(await shot(page, 'a'), await shot(page, 'b'))).not.toBe(0);
    expect(violations).toEqual([]);
  });

  test('vanilla: role / accessible name, and axe finds no violations', async ({ page }) => {
    await serve(page);
    await page.goto('/__n1/vanilla.html');
    await expectRendered(page, 'a');
    await expect(page.getByRole('img', { name: 'Animated ASCII artwork' })).toBeVisible();
    await expect(page.getByRole('img', { name: 'Preset artwork' })).toBeVisible();
    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
  });

  test('reduced motion: a still picture is shown and nothing animates', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await serve(page);
    await page.goto('/__n1/vanilla.html');
    await expectRendered(page, 'a');
    await page.waitForTimeout(600); // the two still-frame ticks are long gone
    const first = await shot(page, 'a');
    await page.waitForTimeout(700);
    expect(Buffer.compare(first, await shot(page, 'a'))).toBe(0);
  });

  test('React: <GlyphPlayer> renders frames, applies props and preset, forwards the ref', async ({ page }) => {
    const { violations } = await serve(page);
    await page.goto('/__n1/react.html');
    await expectAnimating(page, 'a');
    await expectAnimating(page, 'b');
    await expect(inner(page, 'a')).toHaveAttribute('scene', 'ribbons');
    await expect(page.getByRole('img', { name: 'Ribbons artwork' })).toBeVisible();
    const before = await shot(page, 'a');
    await page.getByRole('button', { name: 'Change scene' }).click();
    await expect(inner(page, 'a')).toHaveAttribute('scene', 'sdf_torus');
    await expect.poll(async () => Buffer.compare(before, await shot(page, 'a'))).not.toBe(0);
    const ref = await page.evaluate(() => {
      const el = (window as unknown as { __playerEl: HTMLElement & { pause(): void; play(): void } }).__playerEl;
      el.pause();
      el.play();
      return el.tagName;
    });
    expect(ref).toBe('GLYPH-PLAYER');
    expect(violations).toEqual([]);
  });

  test('classic <script src> build (glyph-player.global.js) registers the element and renders', async ({ page }) => {
    const { violations } = await serve(page, STRICT_CSP);
    await page.goto('/__n1/global.html');
    await expectAnimating(page, 'a');
    expect(await page.evaluate(() => typeof (window as unknown as { GlyphArtPlayer: { mountGlyphPlayer: unknown } }).GlyphArtPlayer.mountGlyphPlayer)).toBe('function');
    expect(violations).toEqual([]);
  });

  test('strict host CSP (script-src self, hashed shadow style, Trusted Types enforced): renders with zero violations', async ({ page }) => {
    const { violations } = await serve(page, STRICT_CSP);
    await page.goto('/__n1/vanilla.html');
    await expectAnimating(page, 'a');
    await expectAnimating(page, 'b');
    expect(violations).toEqual([]);
  });
});
