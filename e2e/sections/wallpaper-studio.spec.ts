import fs from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import {
  callApi,
  expectState,
  nextFrames,
  openStudio,
  pauseRendering,
  pngMeanDiff,
  trackPageErrors,
} from '../helpers/studio';

test.describe('F10: Wallpaper Studio', () => {
  test('aspect ratios (9:16 / 21:9 / 9:19.5), DOM-only lockscreen safe-area overlay, and WE/Lively .zip downloads', async ({
    page,
  }) => {
    const errors = trackPageErrors(page);
    await openStudio(page);
    await callApi(page, 'setConfig', { scene: 'ribbons', playing: false, trails: 0, temporalSmooth: 0 });
    await pauseRendering(page);
    await nextFrames(page, 2);

    // 1. Open Scene tab in right inspector and switch wallpaper aspect ratios
    await page.getByRole('tab', { name: /Scena|Scene/i }).click();
    const frameSelect = page.getByLabel(/Proporzioni canvas|Canvas and wallpaper aspect ratio/i);
    await expect(frameSelect).toBeVisible();

    await frameSelect.selectOption('9:16');
    await expectState(page, (s) => s.config.aspectRatio, '9:16');

    await frameSelect.selectOption('9:19.5');
    await expectState(page, (s) => s.config.aspectRatio, '9:19.5');
    await nextFrames(page, 4);

    // 2. Toggle Lockscreen Safe-Area Overlay ON and verify it is DOM-only (does not alter captured PNG)
    const beforePng = await callApi<string>(page, 'capturePng');
    const guideToggle = page.getByRole('switch', { name: /Guida Safe-Area Lockscreen|Lockscreen Safe-Area Guide/i });
    await expect(guideToggle).toBeVisible();
    await guideToggle.click();

    const overlay = page.getByTestId('lockscreen-safe-area');
    await expect(overlay).toBeVisible();
    await expect(overlay).toHaveAttribute('data-orientation', 'portrait');
    await expect(overlay).toHaveAttribute('aria-hidden', 'true');
    await nextFrames(page, 2);

    const afterPng = await callApi<string>(page, 'capturePng');
    expect(await pngMeanDiff(page, beforePng, afterPng)).toBeLessThan(0.5);

    // Switch to Ultrawide 21:9 and verify landscape safe-area orientation
    await frameSelect.selectOption('21:9');
    await expectState(page, (s) => s.config.aspectRatio, '21:9');
    await expect(overlay).toHaveAttribute('data-orientation', 'landscape');

    // 3. Open Export Center -> Wallpaper tab -> download Wallpaper Engine & Lively .zip bundles
    await page.locator('#hdr-export').click();
    await page.getByRole('tab', { name: /Wallpaper/i }).click();

    const titleInput = page.getByLabel(/Titolo Wallpaper|Wallpaper Title/i);
    await titleInput.fill('E2E Neon Wallpaper');

    // Wallpaper Engine .zip download
    const [weDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Wallpaper Engine \.ZIP/i }).click(),
    ]);
    expect(weDownload.suggestedFilename()).toBe('glyphart-wallpaper-engine.zip');
    const wePath = await weDownload.path();
    expect(wePath).toBeTruthy();
    const weBuf = await fs.readFile(wePath!);
    expect(weBuf.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    const weAscii = weBuf.toString('latin1');
    expect(weAscii).toContain('index.html');
    expect(weAscii).toContain('project.json');
    expect(weAscii).toContain('preview.png');
    expect(weAscii).toContain('E2E Neon Wallpaper');

    // Lively Wallpaper .zip download
    const [livelyDownload] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Lively Wallpaper \.ZIP/i }).click(),
    ]);
    expect(livelyDownload.suggestedFilename()).toBe('glyphart-lively-wallpaper.zip');
    const livelyPath = await livelyDownload.path();
    expect(livelyPath).toBeTruthy();
    const livelyBuf = await fs.readFile(livelyPath!);
    expect(livelyBuf.subarray(0, 4)).toEqual(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
    const livelyAscii = livelyBuf.toString('latin1');
    expect(livelyAscii).toContain('index.html');
    expect(livelyAscii).toContain('LivelyInfo.json');
    expect(livelyAscii).toContain('LivelyProperties.json');
    expect(livelyAscii).toContain('thumbnail.png');

    expect(errors).toEqual([]);
  });
});
