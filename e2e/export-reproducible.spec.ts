import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { readStoredZip } from './helpers/formats';
import { callApi, expectState, nextFrames, openStudio, waitForApi } from './helpers/studio';

/**
 * TD-071 on real WebGL (SwiftShader): two exports from the same Studio tab give the same frames even
 * when the live preview drew in between, and the preview continues as if nothing had been exported.
 */
test.setTimeout(240_000);

const sha = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');

/** Long trails and strong smoothing: the settings that carried most of the preview into the export. */
const LOOK = { trails: 0.85, temporalSmooth: 0.5, playing: true, interactive: true, seamlessLoop: false };

/** SHA-256 of every PNG frame of an API sequence export. */
async function exportFrameHashes(page: Page, options: Record<string, unknown> = {}): Promise<string[]> {
  const chunks = await page.evaluate(async (o) => {
    const api = (window as unknown as { __GLYPHART__: Record<string, (...a: unknown[]) => Promise<unknown>> }).__GLYPHART__;
    const meta = (await api.exportPngSequence({ durationSec: 1, fps: 5, ...o })) as { exportId: string; chunkCount: number };
    const out: string[] = [];
    for (let i = 0; i < meta.chunkCount; i++) {
      out.push(((await api.readExportChunk(meta.exportId, i)) as { base64: string }).base64);
    }
    return out;
  }, options);
  return readStoredZip(Buffer.concat(chunks.map((c) => Buffer.from(c, 'base64')))).map((e) => sha(e.data));
}

/** Lets the preview draw real frames while the pointer crosses it. */
async function playLive(page: Page, frames: number) {
  const box = (await page.locator('main canvas').first().boundingBox())!;
  for (let i = 1; i <= 3; i++) {
    await page.mouse.move(box.x + (box.width * i) / 5, box.y + (box.height * i) / 4);
    await nextFrames(page, frames);
  }
}

test.describe('reproducible exports (TD-071)', () => {
  for (const scene of ['ribbons', 'fluid_swirl', 'model_3d'] as const) {
    test(`${scene}: two PNG sequences with live frames in between are identical`, async ({ page }) => {
      await openStudio(page);
      await callApi(page, 'setConfig', { ...LOOK, scene });
      await expectState(page, (s) => `${s.config.scene}|${s.config.playing}`, `${scene}|true`);
      await playLive(page, 4);
      const first = await exportFrameHashes(page);
      await playLive(page, 7);
      const second = await exportFrameHashes(page);

      expect(first).toHaveLength(5);
      expect(new Set(first).size, 'the scene moves').toBe(5);
      expect(second).toEqual(first);
    });
  }

  test('transparent export: identical too, and equal to the one of a freshly opened Studio', async ({ page }) => {
    const open = async () => {
      await openStudio(page);
      await callApi(page, 'setConfig', { ...LOOK, scene: 'ribbons' });
      await expectState(page, (s) => `${s.config.scene}|${s.config.playing}`, 'ribbons|true');
    };
    await open();
    await playLive(page, 5);
    const first = await exportFrameHashes(page, { transparent: true });
    await playLive(page, 5);
    expect(await exportFrameHashes(page, { transparent: true })).toEqual(first);
    await open();
    expect(await exportFrameHashes(page, { transparent: true })).toEqual(first);
  });

  test('Export Center: two ANSI animation downloads are byte-identical', async ({ page }) => {
    await openStudio(page);
    await callApi(page, 'setConfig', { ...LOOK, scene: 'ribbons' });
    await expectState(page, (s) => `${s.config.scene}|${s.config.playing}`, 'ribbons|true');
    const download = async () => {
      await page.locator('header').getByRole('button', { name: /Esporta/i }).click();
      await page.getByRole('tab', { name: /ANSI 24-Bit/ }).click();
      const select = (option: RegExp) => page.locator('select', { has: page.locator('option', { hasText: option }) });
      await select(/^2 sec$/).last().selectOption('2');
      await select(/^10 FPS$/).last().selectOption('10');
      const [dl] = await Promise.all([
        page.waitForEvent('download', { timeout: 120_000 }),
        page.getByRole('button', { name: /Scarica Animazione \.SH/ }).click(),
      ]);
      const hash = sha(readFileSync(await dl.path()));
      // The download fires just before the export ends, and Escape is ignored while it runs.
      await expect(async () => {
        await page.keyboard.press('Escape');
        await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 1_000 });
      }).toPass({ timeout: 30_000 });
      return hash;
    };
    await playLive(page, 4);
    const first = await download();
    await playLive(page, 6);
    expect(await download()).toBe(first);
  });

  test('the live preview is restored: same next frame as a tab that never exported', async ({ browser }) => {
    /** Plays an exact number of preview frames, optionally exports, then captures the preview. */
    const preview = async (between: 'nothing' | 'export' | 'more-preview') => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'it-IT' });
      const page = await context.newPage();
      // Paused virtual clock: the preview draws only the frames asked for with runFor().
      await page.clock.install({ time: 0 });
      await page.clock.pauseAt(1000);
      await page.goto('/');
      await waitForApi(page);
      await callApi(page, 'setConfig', { ...LOOK, scene: 'fluid_swirl', playing: false });
      await expectState(page, (s) => `${s.config.scene}|${s.config.playing}`, 'fluid_swirl|false');
      await page.clock.runFor(200);
      await callApi(page, 'setConfig', { playing: true });
      await expectState(page, (s) => s.config.playing, true);
      await page.clock.runFor(400);
      if (between === 'more-preview') await page.clock.runFor(160);
      // Hidden tab: from here on the engine skips live frames, so only the export can draw.
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      if (between === 'export') {
        let done = false;
        const hashes = exportFrameHashes(page).finally(() => (done = true));
        while (!done) {
          await page.clock.runFor(20);
          await page.waitForTimeout(20);
        }
        expect(new Set(await hashes).size).toBe(5);
      } else {
        await page.clock.runFor(200);
      }
      const png = await callApi<string>(page, 'capturePng');
      await context.close();
      return sha(png);
    };

    const untouched = await preview('nothing');
    expect(await preview('nothing'), 'the reference itself is stable').toBe(untouched);
    expect(await preview('more-preview'), 'the capture is sensitive to the preview state').not.toBe(untouched);
    expect(await preview('export')).toBe(untouched);
  });
});
