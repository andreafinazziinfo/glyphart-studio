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

test.describe('Paint Pro', () => {
  test('stroke, layer, frame, playback and undo', async ({ page }) => {
    const errors = trackPageErrors(page);
    await openStudio(page);
    await callApi(page, 'setWorkspace', 'paint');
    await expectState(page, (s) => s.workspace, 'paint');
    const canvas = paintCanvas(page);
    await expect(canvas).toBeVisible({ timeout: 15_000 });

    // Wait until the canvas has finished its first paint (grid/background can land a few frames after
    // mount on slow CI runners), otherwise the "empty" reference is taken too early and undo never matches it.
    await snapshot(page, '__settle');
    await expect
      .poll(async () => {
        const changed = await diffPixels(page, '__settle');
        await snapshot(page, '__settle');
        return changed;
      }, { intervals: [250, 250, 500, 500, 1000], timeout: 15_000 })
      .toBe(0);

    // Stroke in an empty corner area.
    await snapshot(page, '__empty');
    const box = (await canvas.boundingBox())!;
    const bbox = (key: string) => paintCanvas(page).evaluate((c, k) => {
      const cv = c as HTMLCanvasElement; const ref = (window as unknown as Record<string, ImageData>)[k];
      const cur = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height);
      let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
      for (let i = 0; i < cur.data.length; i += 4) { if (Math.abs(cur.data[i]-ref.data[i])>3||Math.abs(cur.data[i+1]-ref.data[i+1])>3||Math.abs(cur.data[i+2]-ref.data[i+2])>3) { const p = i/4, x = p % cv.width, y = Math.floor(p / cv.width); x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);} }
      return [x0,y0,x1,y1];
    }, key);
    await page.waitForTimeout(1000);
    console.log('DBG 1s after empty snapshot: vsEmpty', await diffPixels(page, '__empty'), JSON.stringify(await bbox('__empty')));
    await page.mouse.move(box.x + box.width * 0.05, box.y + box.height * 0.1);
    await page.waitForTimeout(500);
    console.log('DBG hover only: vsEmpty', await diffPixels(page, '__empty'), JSON.stringify(await bbox('__empty')));
    await page.mouse.down();
    await page.waitForTimeout(300);
    console.log('DBG after down: vsEmpty', await diffPixels(page, '__empty'), JSON.stringify(await bbox('__empty')));
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.12, { steps: 8 });
    await page.mouse.up();
    await expect.poll(() => diffPixels(page, '__empty')).toBeGreaterThan(50);
    await snapshot(page, '__painted');

    // Undo returns the previous drawing, redo brings the stroke back.
    const undoBtn = page.locator('button[title="Annulla (Ctrl+Z)"]:not(header button)');
    console.log('DBG undo count', await undoBtn.count(), 'disabled', await undoBtn.first().isDisabled());
    console.log('DBG all undo-titled', await page.locator('button[title="Annulla (Ctrl+Z)"]').count());
    console.log('DBG before undo: vsEmpty', await diffPixels(page, '__empty'), 'vsPainted', await diffPixels(page, '__painted'));
    console.log('DBG canvas count', await page.locator('canvas.cursor-crosshair').count(), 'size', JSON.stringify(await paintCanvas(page).evaluate((c) => [ (c as HTMLCanvasElement).width, (c as HTMLCanvasElement).height ])));
    await undoBtn.click();
    await page.waitForTimeout(1500);
    console.log('DBG after undo: vsEmpty', await diffPixels(page, '__empty'), 'vsPainted', await diffPixels(page, '__painted'), 'disabled', await undoBtn.first().isDisabled());
    console.log('DBG after-undo bbox', JSON.stringify(await bbox('__empty')));
    await page.mouse.move(5, 5); await page.waitForTimeout(500);
    console.log('DBG mouse away: vsEmpty', await diffPixels(page, '__empty'), JSON.stringify(await bbox('__empty')));
    console.log('DBG ua', await page.evaluate(() => navigator.userAgent));
    // The stroke touched > 50 pixels; after undo only a handful of premultiplied-alpha rounding pixels may
    // remain, and how many depends on the Chromium build (CI installs a newer one than local runs).
    await expect.poll(() => diffPixels(page, '__empty')).toBeLessThan(20);
    await page.locator('button[title="Ripeti (Ctrl+Shift+Z)"]:not(header button)').click();
    // Redo restores the stored bitmap: allow a small AA/rounding difference vs the live stroke, but not an empty canvas.
    await expect.poll(() => diffPixels(page, '__painted')).toBeLessThan(1500);
    expect(await diffPixels(page, '__empty')).toBeGreaterThan(50);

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
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + box.width * 0.05, box.y + box.height * 0.1);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.1, { steps: 6 });
    await page.mouse.up();
    await snapshot(page, '__painted2');
    await callApi(page, 'setWorkspace', 'studio');
    await callApi(page, 'setWorkspace', 'paint');
    await expect.poll(() => diffPixels(page, '__painted2')).toBeLessThan(1500);
  });
});
