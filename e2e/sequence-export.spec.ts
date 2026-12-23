import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { decodePngRgba } from '../scripts/headless-render/core.mjs';
import { inspectGif, inspectMp4, readStoredZip } from './helpers/formats';
import { callApi, expectState, nextFrames, openStudio, waitForApi } from './helpers/studio';

/**
 * TD-068 on real WebGL (SwiftShader): export and playback of the whole scene sequence. Two scenes that
 * differ in everything a switch has to swap: trails, buffer size (`native`), 3D objects, custom shader.
 */
test.setTimeout(300_000);

const sha = (data: Buffer | string) => createHash('sha256').update(data).digest('hex');
const BASE = { playing: true, interactive: true, seamlessLoop: false };
const FPS = 24; // lowest choice of the Export Center
const SHADER = 'void mainImage(out vec4 c, in vec2 p){ vec2 u = p / iResolution.xy; c = vec4(u.x, fract(u.y + iTime), 0.4, 1.0); }';

/** 0.5 s of ribbons with a 0.25 s dissolve into 0.5 s of a second scene: 24 frames, fade on 6..11. */
function project(second: Record<string, unknown>, objects: unknown[] = []) {
  const scene = (id: string, name: string, config: unknown, sceneObjects: unknown[], transition: unknown) => ({
    id, name, config, sceneObjects, bindings: {}, transition, timeline: { duration: 0.5, keyframes: [] },
  });
  return JSON.stringify({
    format: 'glyphart-multiscene', version: '7.0', name: 'Sequence', savedAt: 1, activeScene: 0, variables: [],
    scenes: [
      scene('a', 'Intro', { ...BASE, scene: 'ribbons', trails: 0.85, temporalSmooth: 0.5 }, [], { kind: 'fade', duration: 0.25 }),
      scene('b', 'Outro', { ...BASE, ...second }, objects, { kind: 'cut', duration: 0 }),
    ],
    paint: null, nodeGraph: null,
  });
}
const NATIVE = project({ scene: 'fluid_swirl', renderStyle: 'native', trails: 0.6, customShader: { enabled: false, code: '' } });
const SHADED = project({ scene: 'topo_waves', renderStyle: 'halftone', customShader: { enabled: true, code: SHADER } });
const MODEL = project({ scene: 'model_3d', builtInSculpture: 'dna_helix' }, [
  { id: 'o', name: 'Box', kind: 'box', position: [0.8, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], color: '#ff8800', emissive: true, autoSpin: 2, visible: true },
]);

async function load(page: Page, raw: string, activeScene = 0) {
  const parsed = JSON.parse(raw) as { scenes: { config: { scene: string } }[] };
  expect(await callApi(page, 'loadGlyphProject', JSON.stringify({ ...parsed, activeScene }))).toEqual({ ok: true });
  await expectState(page, (s) => `${s.config.scene}|${s.config.playing}`, `${parsed.scenes[activeScene].config.scene}|true`);
}

async function openSequenceExport(page: Page) {
  await page.locator('header').getByRole('button', { name: /Esporta/i }).click();
  await page.getByRole('checkbox', { name: /Intera sequenza \(2 scene, 1\.0 s\)/ }).check();
  await page.getByRole('combobox', { name: 'Fotogrammi al secondo' }).selectOption(String(FPS));
}

async function closeExport(page: Page) {
  // The download fires just before the export ends, and Escape is ignored while it runs.
  await expect(async () => {
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 1_000 });
  }).toPass({ timeout: 30_000 });
}

async function exportSequence(page: Page, button: RegExp): Promise<{ name: string; data: Buffer }> {
  await openSequenceExport(page);
  const [dl] = await Promise.all([
    page.waitForEvent('download', { timeout: 200_000 }),
    page.getByRole('button', { name: button }).click(),
  ]);
  const data = readFileSync(await dl.path());
  await closeExport(page);
  return { name: dl.suggestedFilename(), data };
}

const zipFrames = (zip: Buffer) => readStoredZip(zip).map((e) => decodePngRgba(Buffer.from(e.data)));
type Frame = ReturnType<typeof decodePngRgba>;
const hashes = (frames: Frame[]) => frames.map((f) => sha(Buffer.from(f.rgba)));

/** Frames of the scene open in the Studio, exported alone. */
async function exportAlone(page: Page): Promise<Frame[]> {
  const chunks = await page.evaluate(async (fps) => {
    const api = (window as unknown as { __GLYPHART__: Record<string, (...a: unknown[]) => Promise<unknown>> }).__GLYPHART__;
    const meta = (await api.exportPngSequence({ durationSec: 0.5, fps })) as { exportId: string; chunkCount: number };
    const out: string[] = [];
    for (let i = 0; i < meta.chunkCount; i++) out.push(((await api.readExportChunk(meta.exportId, i)) as { base64: string }).base64);
    return out;
  }, FPS);
  return zipFrames(Buffer.concat(chunks.map((c) => Buffer.from(c, 'base64'))));
}

async function openProjectTab(page: Page) {
  await page.getByRole('tablist', { name: 'Sezioni ispettore' }).getByRole('tab', { name: 'Progetto' }).click();
  await expect(page.getByRole('list', { name: 'Elenco delle scene' })).toBeVisible();
}

test.describe('scene sequence (TD-068)', () => {
  for (const [name, raw, second] of [
    ['native + fluid', NATIVE, 'fluid_swirl'],
    ['custom shader', SHADED, 'topo_waves'],
    ['3D objects', MODEL, 'model_3d'],
  ] as const) {
    test(`${name}: two exports are identical and made of the frames of each scene plus the dissolve`, async ({ page }) => {
      await openStudio(page);
      await load(page, raw);
      await nextFrames(page, 4);
      const first = zipFrames((await exportSequence(page, /PNG Seq/)).data);
      await expectState(page, (s) => s.config.scene, 'ribbons');
      await nextFrames(page, 7);
      const second_ = await exportSequence(page, /PNG Seq/);
      expect(second_.name).toBe('glyphart_sequence_2scenes_24fps_frames.zip');
      expect(first).toHaveLength(24);
      expect(hashes(zipFrames(second_.data))).toEqual(hashes(first));

      // Outside the dissolve every frame is the one of exporting that scene alone.
      const a = await exportAlone(page);
      await openProjectTab(page);
      await page.getByRole('button', { name: 'Apri la scena Outro' }).click();
      await expectState(page, (s) => s.config.scene, second);
      const b = await exportAlone(page);
      expect(hashes(first.slice(0, 7))).toEqual(hashes(a.slice(0, 7)));
      expect(hashes(first.slice(12))).toEqual(hashes(b));
      expect(new Set(hashes(b)).size, 'the second scene moves').toBeGreaterThan(6);

      // Inside it: a linear mix with the first frame of the incoming scene (the 2D canvas blends in 8 bits: up to 2.2 levels measured).
      for (let i = 7; i < 12; i++) {
        const mix = (i - 6) / 6;
        let worst = 0;
        for (let p = 0; p < first[i].rgba.length; p++) {
          worst = Math.max(worst, Math.abs(first[i].rgba[p] - (a[i].rgba[p] * (1 - mix) + b[0].rgba[p] * mix)));
        }
        expect(worst, `frame ${i}`).toBeLessThanOrEqual(3);
      }
    });
  }

  test('MP4, GIF and WebM alpha hold the whole sequence', async ({ page }) => {
    await openStudio(page);
    await load(page, NATIVE);
    const gif = await exportSequence(page, /GIF/);
    expect(gif.name).toBe('glyphart_sequence_2scenes_24fps.gif');
    expect(inspectGif(gif.data).frames).toBe(24);

    await openSequenceExport(page);
    await page.getByRole('button', { name: /MP4 H\.264/ }).click();
    const alert = page.getByRole('alert').filter({ hasText: 'MP4' });
    const outcome = await Promise.race([
      page.waitForEvent('download', { timeout: 200_000 }).then(async (dl) => readFileSync(await dl.path())),
      alert.waitFor({ timeout: 200_000 }).then(() => null),
    ]);
    if (outcome) expect(inspectMp4(outcome).videoSamples).toBe(24); // no H.264 encoder: a clear error instead
    await closeExport(page);

    await openSequenceExport(page);
    await page.getByRole('checkbox', { name: /Sfondo trasparente/ }).check();
    const webmButton = page.getByRole('button', { name: /WebM/ });
    await expect(webmButton).toBeEnabled();
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 200_000 }), webmButton.click()]);
    expect(dl.suggestedFilename()).toBe('glyphart_sequence_2scenes_24fps_alpha.webm');
    expect(readFileSync(await dl.path()).readUInt32BE(0)).toBe(0x1a45dfa3);
    await closeExport(page);
    await expectState(page, (s) => s.config.scene, 'ribbons');
  });

  test('cancel in the second scene: the open scene is back and the next export is unaffected', async ({ page }) => {
    await openStudio(page);
    await load(page, NATIVE);
    const reference = hashes(zipFrames((await exportSequence(page, /PNG Seq/)).data));
    await openSequenceExport(page);
    let downloads = 0;
    page.on('download', () => downloads++);
    await page.getByRole('button', { name: /PNG Seq/ }).click();
    await expect.poll(async () => Number(await page.getByRole('progressbar').getAttribute('aria-valuenow')), { intervals: [20], timeout: 120_000 }).toBeGreaterThan(55);
    await page.getByRole('button', { name: 'Annulla' }).click();
    await expect(page.getByRole('progressbar')).toHaveCount(0);
    expect(downloads).toBe(0);
    await closeExport(page);
    await expectState(page, (s) => s.config.scene, 'ribbons');
    expect(hashes(zipFrames((await exportSequence(page, /PNG Seq/)).data))).toEqual(reference);
  });

  // One test per kind of open scene: the three together took longer than the 300 s test timeout on a
  // slow shared CI runner (TD-069), and a timeout there is not a restore bug.
  const previewCases = [
    ['trails and fluid sizes', NATIVE, 0],
    ['spinning 3D objects', MODEL, 1],
    ['a custom shader', SHADED, 1],
  ] as const;
  for (const [label, raw, open] of previewCases) {
  test(`the live preview is restored: same next frame as a tab that never exported (${label})`, async ({ browser }) => {
    test.setTimeout(420_000);
    const preview = async (raw: string, open: number, run: boolean, extraMs = 0) => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 720 }, locale: 'it-IT' });
      const page = await context.newPage();
      // Paused virtual clock: the preview draws only the frames asked for with runFor().
      await page.clock.install({ time: 0 });
      await page.clock.pauseAt(1000);
      await page.goto('/');
      await waitForApi(page);
      await load(page, raw, open);
      await callApi(page, 'captureTxt'); // the 3D chunk is in
      // Settle paused first: how many frames the start-up draws depends on the machine.
      await callApi(page, 'setConfig', { playing: false });
      await expectState(page, (s) => s.config.playing, false);
      await page.clock.runFor(200);
      await callApi(page, 'setConfig', { playing: true });
      await expectState(page, (s) => s.config.playing, true);
      await page.clock.runFor(400 + extraMs);
      // Hidden tab: from here on the engine skips live frames, so only the export can draw.
      await page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      let done = false;
      const job = (async () => {
        await openSequenceExport(page);
        if (run) {
          await Promise.all([
            page.waitForEvent('download', { timeout: 200_000 }),
            page.getByRole('button', { name: /PNG Seq/ }).click(),
          ]);
        }
        await closeExport(page);
      })().finally(() => (done = true));
      while (!done) {
        await page.clock.runFor(20);
        await page.waitForTimeout(20);
      }
      await job;
      const png = await callApi<string>(page, 'capturePng');
      await context.close();
      return sha(png);
    };
    const untouched = await preview(raw, open, false);
    expect(await preview(raw, open, false), 'the reference itself is stable').toBe(untouched);
    expect(await preview(raw, open, false, 160), 'the capture is sensitive to the preview state').not.toBe(untouched);
    expect(await preview(raw, open, true)).toBe(untouched);
  });
  }

  test('playback: plays both scenes with the dissolve, ends on the open scene; an edit stops it', async ({ page }) => {
    await openStudio(page);
    await load(page, SHADED);
    await openProjectTab(page);
    // Records what the preview shows on every animation frame.
    await page.evaluate(() => {
      const w = window as unknown as { __seen: { fade: number; head: number }[] };
      w.__seen = [];
      const look = () => {
        const fade = document.querySelector<HTMLElement>('[data-testid="sequence-fade"]');
        const head = document.querySelector<HTMLElement>('[data-testid="sequence-playhead"]');
        if (head) w.__seen.push({ fade: fade ? Number(fade.style.opacity) : 0, head: parseFloat(head.style.left) });
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await page.getByRole('button', { name: 'Riproduci la sequenza' }).click();
    await expect(page.getByRole('button', { name: 'Ferma la sequenza' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Riproduci la sequenza' })).toBeVisible({ timeout: 120_000 });
    const seen = await page.evaluate(() => (window as unknown as { __seen: { fade: number; head: number }[] }).__seen);
    const fades = seen.filter((s) => s.fade > 0);
    expect(fades.length).toBeGreaterThan(1);
    expect(fades.every((s) => s.head >= 25 && s.head < 51)).toBe(true);
    expect(seen.some((s) => s.head > 60 && s.fade === 0)).toBe(true);
    await expect(page.getByTestId('sequence-fade')).toHaveCount(0);
    await expectState(page, (s) => s.config.scene, 'ribbons');

    await page.getByRole('button', { name: 'Riproduci la sequenza' }).click();
    await expect(page.getByTestId('sequence-playhead')).toBeVisible();
    await page.getByRole('button', { name: 'Apri la scena Outro' }).click();
    await expect(page.getByRole('button', { name: 'Riproduci la sequenza' })).toBeVisible();
    await expectState(page, (s) => s.config.scene, 'topo_waves');
    expect(await callApi(page, 'getExportStatus')).toMatchObject({ busy: false });
  });

  test('GLSL Lab sliders moved but not written into the code: the open scene is drawn with them', async ({ page }) => {
    const code = '#define AMOUNT 0.1 // @slider 0.0 1.0\nvoid mainImage(out vec4 c, in vec2 p){ c = vec4(vec3(AMOUNT * (0.6 + 0.4 * sin(iTime + p.x * 0.05))), 1.0); }';
    await openStudio(page);
    await load(page, project({ scene: 'topo_waves', renderStyle: 'halftone', customShader: { enabled: true, code } }), 1);
    const baked = await exportAlone(page);
    await callApi(page, 'setWorkspace', 'glsl');
    await page.getByRole('slider', { name: 'AMOUNT shader parameter' }).fill('0.9');
    await callApi(page, 'setWorkspace', 'studio');
    const alone = hashes(await exportAlone(page));
    expect(alone, 'the slider changes the picture').not.toEqual(hashes(baked));
    const sequence = hashes(zipFrames((await exportSequence(page, /PNG Seq/)).data));
    expect(sequence.slice(12)).toEqual(alone);
    expect(hashes(await exportAlone(page)), 'the preview keeps the value').toEqual(alone);
  });

  test('playback goes on with a video loaded', async ({ page }) => {
    await openStudio(page);
    // A real clip made in the page: the sandbox has no fixture video.
    const clip = await page.evaluate(async () => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 64;
      const ctx = canvas.getContext('2d')!;
      const rec = new MediaRecorder(canvas.captureStream(20), { mimeType: 'video/webm' });
      const parts: Blob[] = [];
      rec.ondataavailable = (e) => parts.push(e.data);
      const stopped = new Promise((r) => (rec.onstop = r));
      rec.start();
      for (let i = 0; i < 20; i++) {
        ctx.fillStyle = i % 2 ? '#f80' : '#08f';
        ctx.fillRect(0, 0, 64, 64);
        await new Promise((r) => setTimeout(r, 50));
      }
      rec.stop();
      await stopped;
      const bytes = new Uint8Array(await new Blob(parts).arrayBuffer());
      return btoa(String.fromCharCode(...bytes));
    });
    // MediaRecorder files have no duration, and the 200 ms progress poll waits for one.
    await page.evaluate(() => Object.defineProperty(HTMLMediaElement.prototype, 'duration', { configurable: true, get: () => 1 }));
    await load(page, SHADED);
    await callApi(page, 'setConfig', { scene: 'media_upload', customShader: { enabled: false } }); // shows the upload panel
    await page.locator('input[type="file"][accept="image/*,video/*"]').setInputFiles({ name: 'clip.webm', mimeType: 'video/webm', buffer: Buffer.from(clip, 'base64') });
    await expect(page.getByText(/\/ 1\.0s/)).toBeVisible(); // the poll is running
    await openProjectTab(page);
    await page.evaluate(() => {
      const w = window as unknown as { __head: number };
      w.__head = 0;
      const look = () => {
        const head = document.querySelector<HTMLElement>('[data-testid="sequence-playhead"]');
        if (head) w.__head = Math.max(w.__head, parseFloat(head.style.left));
        requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    });
    await page.getByRole('button', { name: 'Riproduci la sequenza' }).click();
    await expect(page.getByRole('button', { name: 'Ferma la sequenza' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Riproduci la sequenza' })).toBeVisible({ timeout: 120_000 });
    expect(await page.evaluate(() => (window as unknown as { __head: number }).__head), 'reached the end').toBeGreaterThan(90);
    await expectState(page, (s) => s.config.scene, 'media_upload');
  });
});
