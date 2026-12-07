import { expect, test, type Page } from '@playwright/test';
import path from 'node:path';
import { callApi, expectState, nextFrames, openStudio, pngMeanDiff, trackPageErrors } from './helpers/studio';

/** PR 6 (TD-012): three.js / VRM live in an on-demand chunk; Draco ships as one decoder pair. */
const HEAVY_3D = /\/assets\/(vendor-3d|ThreeModelRenderer)-/;
const DRACO = /\/assets\/draco_/;
const FIXTURES = path.join(import.meta.dirname, 'fixtures');

function recordRequests(page: Page): string[] {
  const urls: string[] = [];
  page.on('request', (req) => urls.push(new URL(req.url()).pathname));
  return urls;
}

test.describe('lazy 3D engine chunk', () => {
  test('first load of the default scene never requests the 3D chunks', async ({ page }) => {
    const urls = recordRequests(page);
    const errors = trackPageErrors(page);
    await openStudio(page);
    await page.waitForLoadState('networkidle');
    await expectState(page, (s) => s.config.scene, 'humanoid_3d');
    await nextFrames(page, 4);
    expect(urls.filter((u) => u.startsWith('/assets/')).length).toBeGreaterThan(0); // the assertion is not vacuous
    expect(urls.filter((u) => HEAVY_3D.test(u) || DRACO.test(u))).toEqual([]);
    const html = await (await page.request.get('/')).text();
    expect(html).not.toMatch(/modulepreload[^>]*vendor-3d/);
    expect(errors).toEqual([]);
  });

  test('switching to a 3D model scene loads the chunk on demand and renders', async ({ page }) => {
    const urls = recordRequests(page);
    const errors = trackPageErrors(page);
    await openStudio(page);
    await page.waitForLoadState('networkidle');
    const before = await callApi<string>(page, 'capturePng');
    expect(urls.some((u) => HEAVY_3D.test(u))).toBe(false);

    await callApi(page, 'setConfig', { scene: 'model_3d' });
    await expectState(page, (s) => s.config.scene, 'model_3d');
    await expect.poll(() => urls.some((u) => /\/assets\/vendor-3d-/.test(u)), { timeout: 15_000 }).toBe(true);
    await expect(page.getByTestId('three-loading')).toBeHidden({ timeout: 15_000 });
    await nextFrames(page, 6);
    const after = await callApi<string>(page, 'capturePng');
    expect(after.length).toBeGreaterThan(2000);
    expect(after).not.toBe(before);
    expect(errors).toEqual([]);
  });

  test('a Draco-compressed GLB decodes with the single bundled decoder', async ({ page }) => {
    const urls = recordRequests(page);
    const errors = trackPageErrors(page);
    await openStudio(page);
    await page.locator('input[type="file"][accept*=".glb"]').setInputFiles(path.join(FIXTURES, 'tiny-pyramid-draco.glb'));
    await expectState(page, (s) => s.config.scene, 'model_3d');
    await expect(page.getByTitle(/tiny-pyramid-draco/i)).toBeVisible({ timeout: 20_000 });
    await nextFrames(page, 4);
    const draco = urls.filter((u) => DRACO.test(u));
    expect(draco.filter((u) => u.endsWith('.wasm'))).toHaveLength(1);
    expect(draco.filter((u) => /draco_wasm_wrapper-.*\.js$/.test(u))).toHaveLength(1);
    expect(draco.filter((u) => /draco_decoder-.*\.js$/.test(u))).toHaveLength(0);
    expect(errors).toEqual([]);
  });

  test('an immediate PNG/ANSI capture after switching to model_3d waits for the chunk and includes the 3D model', async ({ page }) => {
    const errors = trackPageErrors(page);
    // Hold the 3D chunk back so the capture is guaranteed to start before it resolves.
    await page.route(/\/assets\/vendor-3d-/, async (route) => {
      await new Promise((r) => setTimeout(r, 1500));
      await route.continue();
    });
    await openStudio(page);
    await page.waitForLoadState('networkidle');
    await callApi(page, 'setConfig', { scene: 'model_3d', playing: false });
    await expectState(page, (s) => s.config.scene, 'model_3d');
    // The API capture methods are awaited by callApi (page.evaluate resolves promises).
    const [png, ansi] = await Promise.all([callApi<string>(page, 'capturePng'), callApi<string>(page, 'captureAnsi', 60, 24, false)]);
    expect(png.length).toBeGreaterThan(2000);
    expect(ansi.length).toBeGreaterThan(0);
    await expect(page.getByTestId('three-loading')).toBeHidden();
    // Same config once everything is settled: the early capture must already contain the 3D model.
    await nextFrames(page, 6);
    const settled = await callApi<string>(page, 'capturePng');
    expect(await pngMeanDiff(page, png, settled)).toBeLessThanOrEqual(6);
    expect(errors).toEqual([]);
  });
});
