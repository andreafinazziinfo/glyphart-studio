import { expect, test, type Page } from '@playwright/test';
import { callApi, expectState, getState, openStudio } from './helpers/studio';
import { readStoredZip } from './helpers/formats';
import { png } from './helpers/png';

/**
 * Piano v10 F7, depth parallax of an uploaded image on real WebGL (SwiftShader). Deterministic: the
 * pictures are generated here, and the motion is compared through offline exports, whose clock is the
 * export clock (never wall time, never the pointer).
 */
test.setTimeout(240_000);

// A bright disc with a vertical stripe pattern on a dark ramp: sharp enough that any shift changes pixels.
const PHOTO = png(96, 54, (x, y) => {
  const inDisc = (x - 48) ** 2 + (y - 27) ** 2 < 12 ** 2;
  if (inDisc) return [235, 235, 220];
  const v = 30 + Math.round((y / 53) * 70) + (x % 8 < 4 ? 40 : 0);
  return [v, v, v + 20];
});
const DEPTH_OK = png(48, 27, (x, y) => {
  const near = (x - 24) ** 2 + (y - 13.5) ** 2 < 6 ** 2 ? 255 : 30;
  return [near, near, near];
});
const DEPTH_WRONG_ASPECT = png(27, 48, () => [128, 128, 128]);

async function exportZip(page: Page, options: Record<string, unknown>) {
  const out = await page.evaluate(async (o) => {
    const api = (window as unknown as { __GLYPHART__: Record<string, (...a: unknown[]) => Promise<unknown>> }).__GLYPHART__;
    try {
      const meta = (await api.exportPngSequence(o)) as { exportId: string; chunkCount: number };
      const chunks: string[] = [];
      for (let i = 0; i < meta.chunkCount; i++) {
        chunks.push(((await api.readExportChunk(meta.exportId, i)) as { base64: string }).base64);
      }
      await api.releaseExport(meta.exportId);
      return { ok: true as const, chunks };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : String(err) };
    }
  }, options);
  if (!out.ok) throw new Error(out.error);
  return readStoredZip(Buffer.concat(out.chunks.map((c) => Buffer.from(c, 'base64'))));
}

async function loadPhoto(page: Page) {
  await openStudio(page);
  await callApi(page, 'setConfig', { scene: 'media_upload', playing: false, trails: 0, temporalSmooth: 0, cellSize: 8 });
  await expectState(page, (s) => s.config.scene, 'media_upload');
  await page.locator('input[type="file"][accept="image/*,video/*"]').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: PHOTO });
  await expect(page.getByRole('slider', { name: /Intensità parallasse/ })).toBeVisible();
}

test.describe('depth parallax', () => {
  test('controls drive the optional config fields; a wrong-aspect depth map is refused, a good one is used', async ({ page }) => {
    await loadPhoto(page);
    expect('depthParallax' in (await getState(page)).config).toBe(false); // untouched by default

    await page.getByRole('slider', { name: /Intensità parallasse/ }).fill('0.8');
    await expectState(page, (s) => s.config.depthParallax, 0.8);
    await expect(page.getByText(/Profondità stimata/)).toBeVisible();

    const mapInput = page.locator('input[type="file"][aria-label="Carica mappa di profondità"]');
    await mapInput.setInputFiles({ name: 'tall.png', mimeType: 'image/png', buffer: DEPTH_WRONG_ASPECT });
    await expect(page.getByRole('status').filter({ hasText: /stesse proporzioni/ })).toBeVisible();
    await expect(page.getByText(/Profondità stimata/)).toBeVisible();

    await mapInput.setInputFiles({ name: 'depth.png', mimeType: 'image/png', buffer: DEPTH_OK });
    await expect(page.getByText('Mappa di profondità: depth.png')).toBeVisible();
    await page.getByRole('button', { name: 'Rimuovi mappa di profondità' }).click();
    await expect(page.getByText(/Profondità stimata/)).toBeVisible();

    await page.getByRole('slider', { name: /Intensità parallasse/ }).fill('0');
    await expectState(page, (s) => s.config.depthParallax, undefined);
  });

  test('PNG sequence: parallax changes the frames, two exports are identical, a depth map changes them again', async ({ page }) => {
    await loadPhoto(page);
    const opts = { durationSec: 1, fps: 4 };
    const flat = await exportZip(page, opts);

    await page.getByRole('slider', { name: /Intensità parallasse/ }).fill('1');
    await expectState(page, (s) => s.config.depthParallax, 1);
    const a = await exportZip(page, opts);
    const b = await exportZip(page, opts);
    expect(a).toHaveLength(4);
    for (let i = 0; i < a.length; i++) {
      expect(a[i].crcOk).toBe(true);
      expect(a[i].data.equals(b[i].data), `frame ${i + 1} differs between the two exports`).toBe(true);
    }
    expect(a.some((f, i) => !f.data.equals(flat[i].data)), 'parallax must change at least one frame').toBe(true);
    expect(a[0].data.equals(a[2].data)).toBe(false); // it moves with the export clock

    await page.locator('input[type="file"][aria-label="Carica mappa di profondità"]').setInputFiles({ name: 'depth.png', mimeType: 'image/png', buffer: DEPTH_OK });
    await expect(page.getByText('Mappa di profondità: depth.png')).toBeVisible();
    const withMap = await exportZip(page, opts);
    expect(withMap.some((f, i) => !f.data.equals(a[i].data)), 'the map must change the frames').toBe(true);

    // The export gave the engine back: the live picture is the plain image again and the config is intact.
    expect((await getState(page)).config.depthParallax).toBe(1);
  });

  test('the edge style sees the shifted picture (no shader change needed), and the engine is handed back after an export', async ({ page }) => {
    await loadPhoto(page);
    await callApi(page, 'setConfig', { renderStyle: 'edge' });
    await expectState(page, (s) => s.config.renderStyle, 'edge');
    const opts = { durationSec: 1, fps: 4 };
    const flat = await exportZip(page, opts);
    await page.getByRole('slider', { name: /Intensità parallasse/ }).fill('1');
    await expectState(page, (s) => s.config.depthParallax, 1);
    const moved = await exportZip(page, opts);
    expect(moved.some((f, i) => !f.data.equals(flat[i].data)), 'edge frames must follow the parallax').toBe(true);
    // Back to flat: the original image is restored, so an export is identical to the very first one.
    await page.getByRole('slider', { name: /Intensità parallasse/ }).fill('0');
    await expectState(page, (s) => s.config.depthParallax, undefined);
    const again = await exportZip(page, opts);
    for (let i = 0; i < again.length; i++) expect(again[i].data.equals(flat[i].data), `frame ${i + 1} differs after turning parallax off`).toBe(true);
  });
});
