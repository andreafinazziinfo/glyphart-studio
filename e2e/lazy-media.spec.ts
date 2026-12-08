import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { callApi, expectState, openStudio, trackPageErrors } from './helpers/studio';
import { inspectGif, inspectMp4 } from './helpers/formats';

/** ADR-009: mediabunny (vendor-media) and gifenc (vendor-gif) are fetched only when a video/GIF export starts. */
const MEDIA = /\/assets\/vendor-media-/;
const GIF = /\/assets\/vendor-gif-/;

test.setTimeout(180_000);
// A service worker would answer from its cache and bypass page.route(): block it so failures can be injected.
test.use({ serviceWorkers: 'block' });

function recordRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on('request', (req) => urls.push(new URL(req.url()).pathname));
  return urls;
}

async function openExport(page: Page) {
  await openStudio(page);
  await callApi(page, 'setConfig', { scene: 'ribbons', playing: false });
  await expectState(page, (s) => s.config.scene, 'ribbons');
  await page.locator('header').getByRole('button', { name: /Esporta/i }).click();
  await expect(page.getByText(/Broadcast & Pro Export Center/i)).toBeVisible();
  await page.locator('select', { has: page.locator('option', { hasText: /\d+ sec/ }) }).selectOption({ label: '2 sec' });
  await page.locator('select', { has: page.locator('option', { hasText: /FPS/ }) }).selectOption({ label: '24 FPS' });
}

test.describe('lazy export encoders', () => {
  test('default load never requests vendor-media / vendor-gif and index.html does not preload them', async ({ page }) => {
    const urls = recordRequests(page);
    const errors = trackPageErrors(page);
    await openStudio(page);
    await page.waitForLoadState('networkidle');
    expect(urls.filter((u) => u.startsWith('/assets/')).length).toBeGreaterThan(0);
    expect(urls.filter((u) => MEDIA.test(u) || GIF.test(u))).toEqual([]);
    const html = await (await page.request.get('/')).text();
    expect(html).not.toMatch(/modulepreload[^>]*vendor-(media|gif)/);
    expect(errors).toEqual([]);
  });

  test('MP4 export fetches vendor-media on demand, shows the loading state and still produces a valid file', async ({ page }) => {
    const urls = recordRequests(page);
    await page.route(MEDIA, async (route) => {
      await new Promise((r) => setTimeout(r, 1200));
      await route.continue();
    });
    await openExport(page);
    expect(urls.some((u) => MEDIA.test(u))).toBe(false);
    const avc = await page.evaluate(async () => {
      if (typeof VideoEncoder === 'undefined') return false;
      try {
        return Boolean((await VideoEncoder.isConfigSupported({ codec: 'avc1.42001f', width: 640, height: 360, framerate: 24 })).supported);
      } catch {
        return false;
      }
    });
    const btn = page.getByRole('button', { name: /^MP4 H\.264/ });
    if (!avc) {
      await btn.click();
      await expect(page.getByText(/Caricamento codificatore MP4|MP4 offline non disponibile/).first()).toBeVisible({ timeout: 30_000 });
      await expect.poll(() => urls.some((u) => MEDIA.test(u))).toBe(true);
      test.info().annotations.push({ type: 'note', description: 'H.264 unavailable: verified on-demand load + graceful error only' });
      return;
    }
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 150_000 }), btn.click()]);
    expect(urls.some((u) => MEDIA.test(u))).toBe(true);
    const info = inspectMp4(readFileSync((await dl.path())!));
    expect(info.durationSec).toBeGreaterThan(1.75);
    expect(info.videoSamples).toBe(48);
  });

  test('GIF export fetches only the small vendor-gif chunk, not vendor-media', async ({ page }) => {
    const urls = recordRequests(page);
    await openExport(page);
    const [dl] = await Promise.all([
      page.waitForEvent('download', { timeout: 150_000 }),
      page.getByRole('button', { name: /^GIF/ }).click(),
    ]);
    expect(urls.some((u) => GIF.test(u))).toBe(true);
    expect(urls.some((u) => MEDIA.test(u))).toBe(false);
    expect(inspectGif(readFileSync((await dl.path())!)).frames).toBe(48);
  });

  test('a failed encoder download shows an error, keeps the UI usable and a retry succeeds', async ({ page }) => {
    let fail = true;
    await page.route(GIF, async (route) => {
      if (fail) await route.abort('failed');
      else await route.continue();
    });
    await openExport(page);
    const btn = page.getByRole('button', { name: /^GIF/ });
    await btn.click();
    // Inline in the Export Center AND as the global toast (TD-029).
    const encoderError = /Impossibile scaricare il codificatore/;
    await expect(page.locator('p').filter({ hasText: encoderError })).toBeVisible({ timeout: 30_000 });
    // CSS locator: while the modal is open the background (toast included) is `inert`, so it is not in the a11y tree.
    await expect(page.locator('.top-14[aria-live]').filter({ hasText: encoderError })).toBeVisible();
    await expect(btn).toBeEnabled();
    fail = false;
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 150_000 }), btn.click()]);
    expect(dl.suggestedFilename()).toMatch(/^glyphart_.*\.gif$/);
  });
});
