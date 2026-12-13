import { expect, test, type Page } from '@playwright/test';
import { callApi, expectState, openStudio, trackPageErrors } from '../helpers/studio';

const paintCanvas = (page: Page) => page.locator('canvas.cursor-crosshair').first();
/** Keeps a pixel snapshot of the paint canvas under `key` in the page. */
const snapshot = (page: Page, key: string) =>
  paintCanvas(page).evaluate((c, k) => {
    const cv = c as HTMLCanvasElement;
    (window as unknown as Record<string, ImageData>)[k] = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height);
  }, key);
/** Number of pixels that differ by more than 3/255 in any channel from a snapshot (undo/redo round-trips
 *  through premultiplied alpha, so a +-1 rounding noise is expected and must not count). */
const diffPixels = (page: Page, key: string) =>
  paintCanvas(page).evaluate((c, k) => {
    const cv = c as HTMLCanvasElement;
    const ref = (window as unknown as Record<string, ImageData>)[k];
    const cur = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height);
    let n = 0;
    for (let i = 0; i < cur.data.length; i += 4) {
      if (
        Math.abs(cur.data[i] - ref.data[i]) > 3 || Math.abs(cur.data[i + 1] - ref.data[i + 1]) > 3 ||
        Math.abs(cur.data[i + 2] - ref.data[i + 2]) > 3 || Math.abs(cur.data[i + 3] - ref.data[i + 3]) > 3
      ) n += 1;
    }
    return n;
  }, key);

/** Serialised cell grids of every layer of the active Paint frame, from the project export (data, not pixels). */
const paintGrids = (page: Page) =>
  page.evaluate(() => {
    const api = (window as unknown as { __GLYPHART__: { exportGlyphProject(): { paint: unknown } } }).__GLYPHART__;
    const paint = api.exportGlyphProject().paint as {
      activeFrameIdx: number;
      frames: { layers: { grid: unknown }[] }[];
    } | null;
    if (!paint) return null;
    return JSON.stringify(paint.frames[paint.activeFrameIdx]?.layers.map((l) => l.grid));
  });

test.describe('Paint Pro', () => {
  test('stroke, layer, frame, playback and undo', async ({ page }) => {
    const errors = trackPageErrors(page);
    await openStudio(page);
    await callApi(page, 'setWorkspace', 'paint');
    await expectState(page, (s) => s.workspace, 'paint');
    const canvas = paintCanvas(page);
    await expect(canvas).toBeVisible({ timeout: 15_000 });

    // The reference must be the canvas exactly as it is right before the stroke. On CI the grid header
    // band (top ~54 px) is redrawn once the web font finishes loading, after the first paint: wait for
    // fonts, then for the canvas to stay identical for a full second, then take the reference.
    await page.evaluate(() => document.fonts.ready.then(() => undefined));
    await snapshot(page, '__settle');
    await expect
      .poll(async () => {
        const changed = await diffPixels(page, '__settle');
        await snapshot(page, '__settle');
        return changed;
      }, { intervals: [1000], timeout: 20_000 })
      .toBe(0);

    // Stroke in an empty corner area (hovering does not draw on the canvas, so the reference can be
    // taken with the pointer already in place).
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.05, box.y + box.height * 0.1);
    await snapshot(page, '__empty');
    const gridsBefore = await paintGrids(page);
    expect(gridsBefore).not.toBeNull();
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.12, { steps: 8 });
    await page.mouse.up();
    await expect.poll(() => diffPixels(page, '__empty')).toBeGreaterThan(50);

    // Undo / redo are checked on the Paint data (project export), not on pixels: on CI's Chromium the
    // same grid can be drawn with slightly different pixels depending on the draw path, while the data
    // must round-trip exactly.
    const undoBtn = page.locator('button[title="Annulla (Ctrl+Z)"]:not(header button)');
    const redoBtn = page.locator('button[title="Ripeti (Ctrl+Shift+Z)"]:not(header button)');
    await expect.poll(() => paintGrids(page)).not.toBe(gridsBefore);
    const gridsAfter = await paintGrids(page);
    await undoBtn.click();
    await expect.poll(() => paintGrids(page)).toBe(gridsBefore);
    await expect(redoBtn).toBeEnabled();
    await redoBtn.click();
    await expect.poll(() => paintGrids(page)).toBe(gridsAfter);

    // New layer.
    const layerRows = page.getByTitle('Doppio clic per rinominare');
    const layersBefore = await layerRows.count();
    await page.getByTitle('Aggiungi nuovo livello').click();
    await expect(layerRows).toHaveCount(layersBefore + 1);

    // New frame, then playback toggles between frames and back.
    await page.getByRole('button', { name: /^Add$/ }).click();
    const play = page.getByTitle('Riproduci animazione');
    await expect(play).toBeEnabled();
    await play.click();
    await expect(page.getByText('Pausa', { exact: true })).toBeVisible();
    await page.getByText('Pausa', { exact: true }).click();
    await expect(page.getByText('Play', { exact: true })).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('paint state survives leaving and re-entering the workspace', async ({ page }) => {
    await openStudio(page);
    await callApi(page, 'setWorkspace', 'paint');
    const canvas = paintCanvas(page);
    await expect(canvas).toBeVisible({ timeout: 15_000 });
    await snapshot(page, '__before2');
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.05, box.y + box.height * 0.1);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.1, { steps: 6 });
    await page.mouse.up();
    await expect.poll(() => diffPixels(page, '__before2')).toBeGreaterThan(50);
    const drawn = await paintGrids(page);
    await callApi(page, 'setWorkspace', 'studio');
    await callApi(page, 'setWorkspace', 'paint');
    await expect(canvas).toBeVisible();
    expect(await paintGrids(page)).toBe(drawn);
  });
  test('imports .ans as a new frame and rejects a hostile file', async ({ page }) => {
    await openStudio(page);
    await callApi(page, 'setWorkspace', 'paint');
    await expect(paintCanvas(page)).toBeVisible({ timeout: 15_000 });
    const frameCount = () =>
      page.evaluate(() => {
        const api = (window as unknown as { __GLYPHART__: { exportGlyphProject(): { paint: { frames: unknown[] } | null } } }).__GLYPHART__;
        return api.exportGlyphProject().paint?.frames.length ?? 0;
      });
    const before = await frameCount();
    const input = page.getByTestId('paint-import-input');
    await input.setInputFiles({
      name: 'art.ans',
      mimeType: 'text/plain',
      buffer: Buffer.from('\x1b[38;2;255;0;0mHELLO\x1b[0m\n\x1b[44m  \x1b[0m'),
    });
    await expect.poll(frameCount).toBe(before + 1);
    expect(await paintGrids(page)).toContain('HELLO'.charAt(0));

    await input.setInputFiles({ name: 'bad.xp', mimeType: 'application/octet-stream', buffer: Buffer.from('not gzip') });
    await page.waitForTimeout(300);
    expect(await frameCount()).toBe(before + 1);
  });
});
