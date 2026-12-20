import { expect, test } from '@playwright/test';
import { openStudio } from './helpers/studio';

type LogEntry = { scope: string; level: string; message: string };
const readLogs = (page: import('@playwright/test').Page) =>
  page.evaluate(() => (window as unknown as { __GLYPHART__: { getLogs(): LogEntry[] } }).__GLYPHART__.getLogs());

/** TD-049 a/b: errors outside React reach the ring buffer under the production CSP; a stale chunk reloads once. */
// The PWA service worker would answer the chunk from its cache and bypass page.route: block it here.
test.use({ serviceWorkers: 'block' });

test.describe('global error handlers and stale-chunk reload', () => {
  test('uncaught errors and unhandled rejections land in the ring buffer, without network calls', async ({ page }) => {
    const outbound: string[] = [];
    page.on('request', (r) => {
      if (!r.url().startsWith('http://localhost') && !r.url().startsWith('http://127.0.0.1') && !r.url().startsWith('data:') && !r.url().startsWith('blob:')) outbound.push(r.url());
    });
    page.on('pageerror', () => {}); // expected: we throw on purpose
    await openStudio(page);
    await page.evaluate(() => {
      setTimeout(() => {
        throw new Error('e2e-uncaught');
      }, 0);
      void Promise.reject(new Error('e2e-rejection'));
    });
    await expect
      .poll(async () => (await readLogs(page)).filter((e) => e.scope === 'window').map((e) => e.message).join('\n'))
      .toMatch(/e2e-uncaught[\s\S]*e2e-rejection|e2e-rejection[\s\S]*e2e-uncaught/);
    expect(outbound).toEqual([]);
  });

  test('a lazy chunk that fails after a deploy reloads the page exactly once', async ({ page }) => {
    page.on('pageerror', () => {});
    await openStudio(page);
    await page.waitForLoadState('networkidle');
    await page.route(/\/assets\/ExportModal-.*\.js/, (route) => route.abort());
    let navigations = 0;
    page.on('framenavigated', (f) => {
      if (f === page.mainFrame()) navigations += 1;
    });
    await page.locator('#hdr-export').click();
    await expect.poll(() => navigations, { timeout: 15_000 }).toBeGreaterThanOrEqual(1);
    await page.waitForLoadState('load');
    expect(await page.evaluate(() => sessionStorage.getItem('glyphart:chunkReloadAt'))).not.toBeNull();
    // Still broken after the reload: the loop guard must hold (no second navigation).
    await page.waitForFunction(() => Boolean((window as unknown as { __GLYPHART__?: unknown }).__GLYPHART__));
    const before = navigations;
    await page.locator('#hdr-export').click();
    await page.waitForTimeout(1500);
    expect(navigations).toBe(before);
  });
});
