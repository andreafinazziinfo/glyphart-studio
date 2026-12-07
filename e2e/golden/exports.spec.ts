import { expect, test, type Download, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { callApi, expectState, getState, openStudio } from '../helpers/studio';
import { PNG_SIGNATURE, inspectGif, inspectMp4, readStoredZip } from '../helpers/formats';

/**
 * Export golden tests. Every offline export goes through AsciiWebGLEngine.renderStep via the
 * timeline-baked stepFrame, so these are the guard rails for the renderStep refactor.
 * Exports are tiny (2 s) to stay fast on SwiftShader. File names are asserted with the glyphart_ prefix (PR #5).
 */
const DURATION_SEC = 2;
const FPS = 24;

test.setTimeout(180_000);

async function readDownload(dl: Download): Promise<Buffer> {
  const p = await dl.path();
  return readFileSync(p);
}

async function openExportCenter(page: Page) {
  await page.locator('header').getByRole('button', { name: /Esporta/i }).click();
  await expect(page.getByText(/Broadcast & Pro Export Center/i)).toBeVisible();
}

async function pickDurationAndFps(page: Page, sec: number, fps: number) {
  // The timeline footer has its own <select> (Durata timeline): pick the export ones by their option labels.
  await page.locator('select', { has: page.locator('option', { hasText: /\d+ sec/ }) }).selectOption({ label: `${sec} sec` });
  await page.locator('select', { has: page.locator('option', { hasText: /FPS/ }) }).selectOption({ label: `${fps} FPS` });
}

async function prepare(page: Page) {
  await page.addInitScript(() => {
    let a = 0x1234abcd;
    Math.random = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  });
  await openStudio(page);
  await callApi(page, 'setConfig', { scene: 'ribbons', playing: false });
  await expectState(page, (s) => s.config.scene, 'ribbons');
  await openExportCenter(page);
  await pickDurationAndFps(page, DURATION_SEC, FPS);
}

test.describe('offline exports', () => {
  test('MP4: ftyp brand, mvhd duration and frame count (or a graceful error without an H.264 encoder)', async ({ page }) => {
    await prepare(page);
    const avc = await page.evaluate(async () => {
      if (typeof VideoEncoder === 'undefined') return false;
      try {
        const r = await VideoEncoder.isConfigSupported({ codec: 'avc1.42001f', width: 640, height: 360, framerate: 24 });
        return Boolean(r.supported);
      } catch {
        return false;
      }
    });
    const btn = page.getByRole('button', { name: /^MP4 H\.264/ });
    if (!avc) {
      // Chromium builds without proprietary codecs: the UI must degrade with an explanation, not crash.
      await btn.click();
      await expect(page.locator('p.text-red-300, p[class*="text-red"]').first()).toBeVisible({ timeout: 30_000 });
      await expect(btn).toBeEnabled();
      test.info().annotations.push({ type: 'note', description: 'H.264 unavailable: verified graceful error path only' });
      return;
    }
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 150_000 }), btn.click()]);
    expect(dl.suggestedFilename()).toMatch(/^glyphart_.*\.mp4$/);
    const info = inspectMp4(await readDownload(dl));
    expect(['isom', 'iso2', 'mp41', 'mp42', 'avc1', 'M4V ']).toContain(info.majorBrand);
    expect(info.durationSec).toBeGreaterThan(DURATION_SEC - 0.25);
    expect(info.durationSec).toBeLessThan(DURATION_SEC + 0.25);
    expect(info.videoSamples).toBe(DURATION_SEC * FPS);
  });

  test('GIF: valid header, looping, frame count = duration x fps', async ({ page }) => {
    await prepare(page);
    const [dl] = await Promise.all([
      page.waitForEvent('download', { timeout: 150_000 }),
      page.getByRole('button', { name: /^GIF/ }).click(),
    ]);
    expect(dl.suggestedFilename()).toMatch(/^glyphart_.*\.gif$/);
    const gif = inspectGif(await readDownload(dl));
    expect(gif.header).toBe('GIF89a');
    expect(gif.width).toBeGreaterThan(16);
    expect(gif.height).toBeGreaterThan(16);
    expect(gif.frames).toBe(DURATION_SEC * FPS);
    expect(gif.loops).toBe(true);
  });

  test('PNG sequence ZIP: one valid PNG per frame, numbered, every CRC-32 correct', async ({ page }) => {
    await prepare(page);
    const [dl] = await Promise.all([
      page.waitForEvent('download', { timeout: 150_000 }),
      page.getByRole('button', { name: /PNG Seq/ }).click(),
    ]);
    expect(dl.suggestedFilename()).toMatch(/^glyphart_.*\.zip$/);
    const entries = readStoredZip(await readDownload(dl));
    expect(entries).toHaveLength(DURATION_SEC * FPS);
    expect(entries.map((e) => e.name)).toEqual(
      Array.from({ length: DURATION_SEC * FPS }, (_, i) => `frame_${String(i + 1).padStart(4, '0')}.png`)
    );
    for (const e of entries) {
      expect(e.crcOk, `${e.name} CRC-32`).toBe(true);
      expect(e.data.subarray(0, 8).equals(PNG_SIGNATURE), `${e.name} PNG signature`).toBe(true);
    }
    // Frames of a moving scene must not all be identical (renderStep really advanced).
    const unique = new Set(entries.map((e) => e.crcStored));
    expect(unique.size).toBeGreaterThan(1);
  });

  test('ANSI: frame (.ans) starts with a truecolor escape; animation (.sh) is an executable bash script', async ({ page }) => {
    await prepare(page);
    await page.getByRole('button', { name: /ANSI 24-Bit/ }).click();

    const [frame] = await Promise.all([
      page.waitForEvent('download', { timeout: 60_000 }),
      page.getByRole('button', { name: /Scarica Frame \.ANS/ }).click(),
    ]);
    expect(frame.suggestedFilename()).toMatch(/^glyphart_.*\.ans$/);
    const ans = (await readDownload(frame)).toString('utf8');
    const firstLines = ans.split('\n').slice(0, 3);
    expect(firstLines.length).toBeGreaterThan(0);
    expect(firstLines[0].charCodeAt(0)).toBe(27);
    expect(firstLines[0].slice(1)).toMatch(/^\[(38|48);2;\d+;\d+;\d+m/);
    expect(ans.split('\n').filter((l) => l.length > 0).length).toBeGreaterThanOrEqual(30); // 40 rows requested

    const [script] = await Promise.all([
      page.waitForEvent('download', { timeout: 120_000 }),
      page.getByRole('button', { name: /Scarica Animazione \.SH/ }).click(),
    ]);
    expect(script.suggestedFilename()).toMatch(/^glyphart_.*\.sh$/);
    const sh = (await readDownload(script)).toString('utf8');
    expect(sh.startsWith('#!/usr/bin/env bash')).toBe(true);
    expect(sh).toMatch(/# Frames: \d+ \| FPS: \d+/);
    expect(sh).toContain('tput civis');
  });
});

test.describe('project round-trips', () => {
  test('.glyph file: save from the UI, load it back through the file importer, state is identical', async ({ page }, testInfo) => {
    await openStudio(page);
    await callApi(page, 'setConfig', { scene: 'topo_waves', renderStyle: 'halftone', bloom: 0.9, kineticText: 'GOLDEN' });
    await expectState(page, (s) => s.config.renderStyle, 'halftone');
    await callApi(page, 'setKeyframes', [
      { id: 'g1', time: 0, easing: 'linear', label: 'A', values: undefinedValues() },
    ], 5);

    await openExportCenter(page);
    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: /Salva \.glyph/ }).click(),
    ]);
    expect(dl.suggestedFilename()).toMatch(/\.glyph$/);
    const raw = (await readDownload(dl)).toString('utf8');
    const parsed = JSON.parse(raw);
    expect(parsed.format).toMatch(/^glyphart-project$/);
    expect(parsed.config).toMatchObject({ scene: 'topo_waves', renderStyle: 'halftone', kineticText: 'GOLDEN' });

    // Fresh session -> import through the real file input.
    await page.goto('/');
    await expect(page.locator('main canvas').first()).toBeVisible();
    await page.waitForFunction(() => Boolean((window as unknown as { __GLYPHART__?: unknown }).__GLYPHART__));
    await page.locator('header').getByRole('button', { name: /Esporta/i }).click();
    await page.getByRole('button', { name: /Progetto \.glyph \/ JSON/ }).click();
    const file = testInfo.outputPath('roundtrip.glyph');
    (await import('node:fs')).writeFileSync(file, raw);
    await page.locator('input[type="file"]').last().setInputFiles(file);
    await expectState(page, (s) => s.config.scene, 'topo_waves');
    const st = await getState(page);
    expect(st.config).toMatchObject({ renderStyle: 'halftone', kineticText: 'GOLDEN', bloom: 0.9 });
    expect(st.timelineDuration).toBe(5);
    expect(st.keyframes.map((k) => k.id)).toEqual(['g1']);
  });

  test('API export -> import -> export is a fixed point (config, timeline, 3D objects)', async ({ page }) => {
    await openStudio(page);
    await callApi(page, 'setConfig', { scene: 'sdf_torus', renderStyle: 'pixel', paletteId: 'custom' });
    await expectState(page, (s) => s.config.scene, 'sdf_torus');
    const first = await callApi<Record<string, unknown>>(page, 'exportGlyphProject');
    const res = await callApi<{ ok: boolean }>(page, 'loadGlyphProject', JSON.stringify(first));
    expect(res.ok).toBe(true);
    const second = await callApi<Record<string, unknown>>(page, 'exportGlyphProject');
    const strip = (p: Record<string, unknown>) => {
      const { savedAt, createdAt, updatedAt, ...rest } = p as Record<string, unknown>;
      void savedAt; void createdAt; void updatedAt;
      return rest;
    };
    expect(strip(second)).toEqual(strip(first));
  });

  test('#preset link: Copia Link produces a hash that restores the same look in a fresh page', async ({ page, browser }) => {
    await openStudio(page);
    await callApi(page, 'setConfig', { scene: 'curl_aurora', renderStyle: 'atkinson', bloom: 0.77, kineticText: 'PRESET' });
    await expectState(page, (s) => s.config.renderStyle, 'atkinson');
    await openExportCenter(page);
    await page.getByRole('button', { name: /Copia Link/ }).click();
    await expect(page.getByRole('button', { name: /Link Copiato/ })).toBeVisible();
    const hash = await page.evaluate(() => window.location.hash);
    expect(hash).toMatch(/^#preset=.+/);

    const ctx = await browser.newContext();
    const fresh = await ctx.newPage();
    await fresh.goto(`/${hash}`);
    await fresh.waitForFunction(() => Boolean((window as unknown as { __GLYPHART__?: unknown }).__GLYPHART__));
    await expectState(fresh, (s) => s.config.renderStyle, 'atkinson');
    const st = await getState(fresh);
    expect(st.config).toMatchObject({ scene: 'curl_aurora', bloom: 0.77, kineticText: 'PRESET' });
    await ctx.close();
  });
});

function undefinedValues() {
  return {
    speed: 1, intensity: 1, scale: 1, cellSize: 8, bloom: 0.5, trails: 0.2, glitch: 0, rgbSplit: 0.1,
    kaleidoscope: 0, waveWarp: 0, orbitYaw: 0, orbitPitch: 0, colors: ['#000000', '#38bdf8', '#a855f7', '#ffffff'],
  };
}
