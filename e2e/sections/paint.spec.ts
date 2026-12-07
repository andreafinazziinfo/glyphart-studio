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
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.12, { steps: 8 });
    await page.mouse.up();
    await expect.poll(() => diffPixels(page, '__empty')).toBeGreaterThan(50);
    await snapshot(page, '__painted');

    // Undo returns the previous drawing, redo brings the stroke back.
    await page.locator('button[title="Annulla (Ctrl+Z)"]:not(header button)').click();
    await page.waitForTimeout(1500);
    const bb = await paintCanvas(page).evaluate((c) => {
      const cv = c as HTMLCanvasElement; const W = window as unknown as Record<string, ImageData>;
      const a = W['__empty'], p = W['__painted'];
      const cur = cv.getContext('2d')!.getImageData(0, 0, cv.width, cv.height);
      const box = (ref: ImageData) => { let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1, n = 0, maxd = 0;
        for (let i = 0; i < cur.data.length; i += 4) { const d = Math.max(Math.abs(cur.data[i]-ref.data[i]),Math.abs(cur.data[i+1]-ref.data[i+1]),Math.abs(cur.data[i+2]-ref.data[i+2]),Math.abs(cur.data[i+3]-ref.data[i+3])); if (d > 3) { n++; maxd = Math.max(maxd, d); const q = i/4, x = q % cv.width, y = Math.floor(q / cv.width); x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);} }
        return { n, maxd, box: [x0,y0,x1,y1] }; };
      return { vsEmpty: box(a), vsPainted: box(p) };
    });
    console.log('DBG after undo', JSON.stringify(bb));
    console.log('DBG stroke bbox (painted vs empty)', JSON.stringify(await paintCanvas(page).evaluate((c) => { const cv = c as HTMLCanvasElement; const W = window as unknown as Record<string, ImageData>; const a = W['__empty'], p = W['__painted']; let x0=1e9,y0=1e9,x1=-1,y1=-1,n=0; for (let i=0;i<a.data.length;i+=4){ if (Math.abs(a.data[i]-p.data[i])>3||Math.abs(a.data[i+1]-p.data[i+1])>3||Math.abs(a.data[i+2]-p.data[i+2])>3){n++;const q=i/4,x=q%cv.width,y=Math.floor(q/cv.width);x0=Math.min(x0,x);y0=Math.min(y0,y);x1=Math.max(x1,x);y1=Math.max(y1,y);} } return {n,box:[x0,y0,x1,y1]}; })));
    await expect.poll(() => diffPixels(page, '__empty')).toBe(0);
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
