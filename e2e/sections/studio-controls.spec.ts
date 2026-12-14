import { expect, test } from '@playwright/test';
import { callApi, expectState, nextFrames, openStudio, pngMeanDiff, trackPageErrors } from '../helpers/studio';

test.describe('Studio controls change pixels', () => {
  test.beforeEach(async ({ page }) => {
    await openStudio(page);
    await callApi(page, 'setConfig', { scene: 'ribbons', renderStyle: 'ascii', playing: false });
    await expectState(page, (s) => s.config.playing, false);
    await nextFrames(page, 4);
  });

  const snap = (page: import('@playwright/test').Page) => callApi<string>(page, 'capturePng');

  test('render style buttons in the inspector change the picture', async ({ page }) => {
    const errors = trackPageErrors(page);
    const before = await snap(page);
    await page.getByRole('button', { name: /Halftone/i }).first().click();
    await expectState(page, (s) => s.config.renderStyle, 'halftone');
    await nextFrames(page, 4);
    const after = await snap(page);
    expect(await pngMeanDiff(page, before, after)).toBeGreaterThan(1);
    expect(errors).toEqual([]);
  });

  test('a slider in the Scena tab (intensity) and a palette in the Colori tab change the picture', async ({ page }) => {
    await page.getByRole('tab', { name: 'Colori' }).click();
    const before = await snap(page);
    const palettes = page.locator('aside').last().locator('button:has(span.rounded-full)');
    await palettes.nth(3).click();
    await nextFrames(page, 4);
    const afterPalette = await snap(page);
    expect(await pngMeanDiff(page, before, afterPalette)).toBeGreaterThan(1);

    await page.getByRole('tab', { name: 'VFX' }).click();
    const bloomLabel = page.locator('aside').last().getByText(/Bloom/i).first(); // the HUD may also name the costliest effect (N5)
    await expect(bloomLabel).toBeVisible();
    const slider = bloomLabel.locator('xpath=ancestor::div[contains(@class,"group")][1]').locator('input[type="range"]').first();
    await slider.fill('1.8');
    await nextFrames(page, 4);
    const afterBloom = await snap(page);
    expect(await pngMeanDiff(page, afterPalette, afterBloom)).toBeGreaterThan(0.2);
  });

  test('left sidebar scene selection switches scene and repaints', async ({ page }) => {
    const before = await snap(page);
    await page.locator('aside').first().getByRole('button', { name: /Fluid|Fluido/i }).first().click();
    await expectState(page, (s) => s.config.scene, 'fluid_swirl');
    await nextFrames(page, 6);
    expect(await pngMeanDiff(page, before, await snap(page))).toBeGreaterThan(1);
  });

  test('undo restores the previous picture', async ({ page }) => {
    const before = await snap(page);
    await page.locator('aside').first().getByRole('button', { name: /Fluid|Fluido/i }).first().click();
    await expectState(page, (s) => s.config.scene, 'fluid_swirl');
    const undoBtn = page.getByTitle('Annulla (Ctrl+Z)');
    await expect(undoBtn).toBeEnabled();
    await undoBtn.click();
    await expectState(page, (s) => s.config.scene, 'ribbons');
    await nextFrames(page, 6);
    expect(await pngMeanDiff(page, before, await snap(page))).toBeLessThan(8);
  });
});
