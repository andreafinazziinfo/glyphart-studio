import { expect, test } from '@playwright/test';
import { callApi, expectState, getState, nextFrames, openStudio } from '../helpers/studio';

test.describe('Timeline', () => {
  test('adds keyframes at the playhead, scrubs, drags a keyframe and deletes it', async ({ page }) => {
    await openStudio(page);
    await callApi(page, 'setConfig', { playing: false });
    const addAll = page.getByTitle(/Aggiungi Keyframe \(tutte le tracce\)/);
    await expect(addAll).toBeVisible();

    await addAll.click();
    await expectState(page, (s) => s.keyframes.length, 1);

    // Scrub to the middle of the bar, add a second keyframe there.
    const bar = page.getByTitle(/Trascina per fare scrub/);
    const box = (await bar.boundingBox())!;
    await page.mouse.click(box.x + box.width * 0.5, box.y + box.height / 2);
    await addAll.click();
    await expectState(page, (s) => s.keyframes.length, 2);
    const times = (await getState(page)).keyframes.map((k) => k.time).sort((a, b) => a - b);
    expect(times[1]).toBeGreaterThan(times[0] + 0.5);

    // Drag the second keyframe diamond towards the end of the bar: its time must grow.
    const diamond = page.locator('button[title*="s •"]').last();
    const d = (await diamond.boundingBox())!;
    await page.mouse.move(d.x + d.width / 2, d.y + d.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.85, d.y + d.height / 2, { steps: 10 });
    await page.mouse.up();
    await expect
      .poll(async () => Math.max(...(await getState(page)).keyframes.map((k) => k.time)))
      .toBeGreaterThan(times[1] + 0.5);

    // Delete the selected keyframe.
    await page.getByTitle('Elimina keyframe selezionato').click();
    await expectState(page, (s) => s.keyframes.length, 1);
    await nextFrames(page, 2);
  });

  test('keyframes set through the API are rendered as markers and the play button toggles', async ({ page }) => {
    await openStudio(page);
    const values = {
      speed: 1, intensity: 1, scale: 1, cellSize: 8, bloom: 0.5, trails: 0.2, glitch: 0, rgbSplit: 0.1,
      kaleidoscope: 0, waveWarp: 0, orbitYaw: 0, orbitPitch: 0, colors: ['#000000', '#38bdf8', '#a855f7', '#ffffff'],
    };
    await callApi(page, 'setKeyframes', [
      { id: 'a', time: 0, easing: 'linear', label: 'A', values },
      { id: 'b', time: 4, easing: 'easeInOut', label: 'B', values },
    ], 8);
    await expect(page.locator('button[title*="s •"]')).toHaveCount(2);
    const play = page.getByTitle('Riproduci timeline');
    await play.click();
    await expect(page.getByTitle('Pausa timeline')).toBeVisible();
    await page.getByTitle('Pausa timeline').click();
    await expect(page.getByTitle('Riproduci timeline')).toBeVisible();
  });
});
