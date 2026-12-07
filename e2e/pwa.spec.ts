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
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null))
      .toBe(true);
    // precache is filled at install; one online reload proves the controlled page works
    await page.reload({ waitUntil: 'networkidle' });

    await context.setOffline(true);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await expect(page.locator('main canvas').first()).toBeVisible({ timeout: 20_000 });
    await context.setOffline(false);
  });
});
