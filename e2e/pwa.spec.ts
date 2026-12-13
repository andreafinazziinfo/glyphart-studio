import { expect, test } from '@playwright/test';

test.describe('PWA — manifest, service worker, offline', () => {
  test('manifest is served and valid', async ({ page, request }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    const href = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(href).toBeTruthy();
    const res = await request.get(new URL(href!, page.url()).href);
    expect(res.ok()).toBe(true);
    const manifest = await res.json();
    expect(manifest.name).toBe('GlyphArt Studio');
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('./');
    expect(manifest.scope).toBe('./');
    const sizes = manifest.icons.map((i: { sizes: string }) => i.sizes);
    expect(sizes).toContain('192x192');
    expect(sizes).toContain('512x512');
    expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === 'maskable')).toBe(true);
    for (const icon of manifest.icons) {
      const r = await request.get(new URL(icon.src, new URL(href!, page.url())).href);
      expect(r.ok()).toBe(true);
    }
  });

  test('service worker registers and the studio reloads offline', async ({ page, context }) => {
    const problems: string[] = [];
    page.on('console', (m) => {
      const t = m.text();
      if (m.type() === 'error' && /Content Security Policy|service ?worker|sw\.js/i.test(t)) problems.push(t);
    });
    page.on('pageerror', (e) => problems.push(e.message));
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
      .toBe(true);
    // precache is filled at install; one online reload proves the controlled page works
    await page.reload({ waitUntil: 'networkidle' });
    const scope = await page.evaluate(async () => (await navigator.serviceWorker.ready).scope);
    expect(scope).toBe(new URL('./', page.url()).href);
    const caches = await page.evaluate(() => globalThis.caches.keys());
    expect(caches.some((k) => k.startsWith('glyphart-precache-'))).toBe(true);

    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('main canvas').first()).toBeVisible({ timeout: 20_000 });
    await context.setOffline(false);
    expect(problems).toEqual([]);
  });

  test('?sw=off unregisters the worker and clears its caches', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.goto('/?sw=off', { waitUntil: 'networkidle' });
    await expect
      .poll(() => page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length))
      .toBe(0);
    const glyphartCaches = () =>
      page.evaluate(async () => (await caches.keys()).filter((k) => k.startsWith('glyphart-')).length);
    await expect.poll(glyphartCaches).toBe(0);
    // The page stays controlled by the unregistered worker until it is closed: a later same-origin
    // fetch (a lazy chunk on idle or on first use) must not re-create the precache it just dropped.
    await page.evaluate(() => fetch(new URL('./index.html', location.href)).then((r) => r.text()));
    await page.waitForTimeout(3500); // past the idle preload of the command palette chunk
    expect(await glyphartCaches()).toBe(0);
  });
});
