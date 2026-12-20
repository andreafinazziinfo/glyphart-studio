import { expect, test, type Page } from '@playwright/test';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { stripAnsi } from '../helpers/formats';
import { callApi, expectState, pngMeanDiff, waitForApi } from '../helpers/studio';

/**
 * Golden-frame characterisation of the render pipeline (AsciiWebGLEngine.renderStep).
 *
 * 9 scenes x 5 render styles, captured through the public automation API with a *controlled clock*
 * (Playwright page.clock) and frames captured paused (simTime = 0), so the output depends only on the config. The engine only advances
 * `simTime` when requestAnimationFrame fires, and the fake clock fires it in exact 16 ms steps.
 *
 * Baselines were generated on Chromium + SwiftShader (the CI configuration). Tolerances:
 *  - ASCII grid (80x32, no background colours): >= 98% of cells must match exactly.
 *  - Thumbnail (PNG downsampled to 64x64): mean absolute RGB difference <= 6 / 255.
 * Scenes are independent tests (not serial). GOLDEN_LOCAL_TOLERANT=1 (local only, ignored when CI is set)
 * turns baseline diffs into annotations. Regenerate intentionally with:  npm run test:e2e:golden:update   (then review the diff!)
 */
const UPDATE = process.env.UPDATE_GOLDEN === '1';
const BASELINE_DIR = path.join(import.meta.dirname, 'baselines');
const COLS = 80;
const ROWS = 32;
const MIN_CHAR_MATCH = 0.98;
const MAX_PIXEL_DIFF = 6;

interface BaselineRecord {
  grid: string[];
  thumb: string; // 64x64 PNG data URL
}


async function captureFrame(page: Page) {
  return page.evaluate(
    async ([cols, rows]) => {
      const w = window as unknown as {
        __GLYPHART__: {
          captureAnsi(c: number, r: number, bg: boolean): Promise<string | null> | string | null;
          capturePng(): Promise<string | null> | string | null;
        };
      };
      // Captures wait for on-demand scene assets (ADR-007), so they may return a Promise.
      return { ansi: await w.__GLYPHART__.captureAnsi(cols, rows, false), png: await w.__GLYPHART__.capturePng() };
    },
    [COLS, ROWS] as const
  );
}

// Every scene is an independent test (own page, own clock, own seeded RNG): a failing scene never hides the
// others. Local-only escape hatch: GOLDEN_LOCAL_TOLERANT=1 records diffs as annotations instead of failing
// (ignored on CI, where the committed baselines are the authority; see TD-022 and CONTRIBUTING.md).
const LOCAL_TOLERANT = process.env.GOLDEN_LOCAL_TOLERANT === '1' && !process.env.CI;
test.setTimeout(240_000);

const BASELINED_STYLES = ['ascii', 'halftone', 'pixel', 'atkinson', 'braille_dots'] as const;
const NEW_GPU_STYLES = [
  'native',
  'crt_vhs',
  'liquid_glass',
  'contour_ink',
  'risograph',
  'stipple_dither',
] as const;
const NATURAL_SCENES = ['fire_embers', 'water_caustics', 'wind_flow'] as const;

let sceneIds: string[] = [];
let styleIds: string[] = [];

test.beforeAll(async ({ browser }) => {
  const page = await browser.newPage();
  await page.goto('/');
  await waitForApi(page);
  const caps = await callApi<{ scenes: { id: string }[]; renderStyles: { id: string }[] }>(page, 'listCapabilities');
  sceneIds = caps.scenes.map((s) => s.id);
  styleIds = caps.renderStyles.map((s) => s.id);
  await page.close();
});

test('catalog is exactly 12 scenes x 11 render styles (golden coverage guard)', () => {
  expect(sceneIds).toHaveLength(12);
  expect(styleIds).toHaveLength(11);
  for (const s of NATURAL_SCENES) {
    expect(sceneIds).toContain(s);
  }
  for (const s of [...BASELINED_STYLES, ...NEW_GPU_STYLES]) {
    expect(styleIds).toContain(s);
  }
});

for (const scene of [
  'humanoid_3d',
  'model_3d',
  'ribbons',
  'sdf_torus',
  'fluid_swirl',
  'curl_aurora',
  'topo_waves',
  'kinetic_text',
  'media_upload',
]) {
  test(`golden frames: ${scene} x 5 baselined render styles`, async ({ page }) => {
    await page.clock.install({ time: 0 });
    // Seeded Math.random (mulberry32): glitch / particles / 3D jitter must be reproducible.
    await page.addInitScript(() => {
      let a = 0x9e3779b9;
      Math.random = () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
      };
    });
    // page.clock.install() lets time flow in real time; pause it BEFORE the app boots so that the only
    // frames ever rendered are the ones we trigger with runFor().
    await page.clock.pauseAt(1000);
    await page.goto('/');
    await waitForApi(page);
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(500); // lazy chunks / decoders finish in real time, independent of the fake clock
    // Freeze simTime at 0 before any rAF tick is delivered, then drive time manually.
    await callApi(page, 'setConfig', { playing: false });
    await expectState(page, (s) => s.config.playing, false);

    const baselineFile = path.join(BASELINE_DIR, `${scene}.json`);
    const baselines: Record<string, BaselineRecord> = existsSync(baselineFile)
      ? JSON.parse(readFileSync(baselineFile, 'utf8'))
      : {};
    const produced: Record<string, BaselineRecord> = {};
    const failures: string[] = [];

    for (const style of BASELINED_STYLES) {
      // Frames are captured PAUSED (simTime stays at 0): the picture depends only on the config, never on
      // how many real-time frames the loaded machine managed to run. Animated output is covered by the
      // export suites (frames of a moving scene must differ). React applies config asynchronously, so keep
      // presenting frames until two consecutive captures are identical (the engine has caught up).
      await callApi(page, 'setConfig', { scene, renderStyle: style, playing: false });
      await expectState(page, (s) => `${s.config.scene}|${s.config.renderStyle}|${s.config.playing}`, `${scene}|${style}|false`);
      await page.waitForLoadState('networkidle'); // model_3d: the on-demand 3D chunk must be in before the first capture
      let frame = await captureFrame(page);
      for (let attempt = 0; attempt < 8; attempt++) {
        await page.waitForTimeout(150);
        await page.clock.runFor(100);
        const next = await captureFrame(page);
        const settled = next.ansi === frame.ansi && next.png === frame.png;
        frame = next;
        if (settled && attempt >= 1) break;
      }

      expect(frame.ansi, `${scene}/${style}: captureAnsi returned null`).not.toBeNull();
      expect(frame.png, `${scene}/${style}: capturePng returned null`).not.toBeNull();

      const grid = stripAnsi(frame.ansi!).split('\n').map((l) => l.padEnd(COLS, ' ').slice(0, COLS));
      expect(grid.length).toBeGreaterThanOrEqual(ROWS);
      const thumb = await page.evaluate(async (png) => {
        const img = new Image();
        await new Promise<void>((res, rej) => {
          img.onload = () => res();
          img.onerror = rej;
          img.src = png;
        });
        const c = document.createElement('canvas');
        c.width = 64;
        c.height = 64;
        c.getContext('2d')!.drawImage(img, 0, 0, 64, 64);
        return c.toDataURL('image/png');
      }, frame.png!);

      produced[style] = { grid: grid.slice(0, ROWS), thumb };

      if (UPDATE) continue;
      const base = baselines[style];
      if (!base) {
        failures.push(`${style}: no committed baseline (run npm run test:e2e:golden:update)`);
        continue;
      }
      let same = 0;
      for (let r = 0; r < ROWS; r++) {
        for (let c = 0; c < COLS; c++) if (grid[r][c] === base.grid[r][c]) same += 1;
      }
      const ratio = same / (ROWS * COLS);
      const diff = await pngMeanDiff(page, thumb, base.thumb);
      if (ratio < MIN_CHAR_MATCH) failures.push(`${style}: ASCII grid match ${(ratio * 100).toFixed(2)}% < ${MIN_CHAR_MATCH * 100}%`);
      if (diff > MAX_PIXEL_DIFF) failures.push(`${style}: thumbnail mean diff ${diff.toFixed(2)} > ${MAX_PIXEL_DIFF}`);
    }

    if (UPDATE) {
      mkdirSync(BASELINE_DIR, { recursive: true });
      writeFileSync(baselineFile, JSON.stringify(produced));
      test.info().annotations.push({ type: 'golden-updated', description: baselineFile });
      return;
    }
    if (LOCAL_TOLERANT && failures.length > 0) {
      test.info().annotations.push({ type: 'golden-diff-tolerated', description: failures.join('; ') });
    } else {
      expect(failures, failures.join('\n')).toEqual([]);
    }

    // Sanity: every non-media scene must actually draw something in every baselined style.
    if (scene !== 'media_upload') {
      for (const style of BASELINED_STYLES) {
        const inked = produced[style].grid.join('').replace(/ /g, '').length;
        expect(inked, `${scene}/${style} rendered an empty ASCII grid`).toBeGreaterThan(20);
      }
    }
  });
}

test('smoke: 6 new GPU render styles (ADR-017) render cleanly with non-empty pixels', async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  await page.goto('/');
  await waitForApi(page);
  await callApi(page, 'setConfig', { scene: 'ribbons', playing: false });
  await expectState(page, (s) => `${s.config.scene}|${s.config.playing}`, 'ribbons|false');

  for (const style of NEW_GPU_STYLES) {
    await callApi(page, 'setConfig', { scene: 'ribbons', renderStyle: style, playing: false });
    await expectState(page, (s) => s.config.renderStyle, style);
    await page.waitForTimeout(120);
    const frame = await captureFrame(page);
    expect(frame.png, `${style}: capturePng returned null`).not.toBeNull();
    const nonBlackPixels = await page.evaluate(async (png) => {
      const img = new Image();
      await new Promise<void>((res, rej) => {
        img.onload = () => res();
        img.onerror = rej;
        img.src = png;
      });
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0, 64, 64);
      const data = ctx.getImageData(0, 0, 64, 64).data;
      let lit = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] + data[i + 1] + data[i + 2] > 18) lit++;
      }
      return lit;
    }, frame.png!);
    expect(nonBlackPixels, `${style} rendered an empty frame`).toBeGreaterThan(30);
  }

  expect(consoleErrors, `console errors: ${consoleErrors.join('; ')}`).toEqual([]);
  expect(pageErrors, `page errors: ${pageErrors.join('; ')}`).toEqual([]);
});

/**
 * Presents frames under the fake clock until two consecutive captures are identical (the engine has caught up
 * with the React-applied config), same mechanism as the golden tests above.
 */
async function settledFrame(page: Page) {
  let frame = await captureFrame(page);
  for (let attempt = 0; attempt < 8; attempt++) {
    await page.waitForTimeout(150);
    await page.clock.runFor(100);
    const next = await captureFrame(page);
    const settled = next.ansi === frame.ansi && next.png === frame.png;
    frame = next;
    if (settled && attempt >= 1) break;
  }
  return frame;
}

test('smoke: 3 natural-element GPU scenes (ADR-020) compile and render non-black animated frames', async ({ page }) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (err) => pageErrors.push(String(err)));

  // Deterministic: controlled clock (rAF fires only in exact 16 ms steps from runFor) + seeded Math.random,
  // identical to the golden tests, so "t0" really is simTime 0 and "t1" is a known amount of fake time later.
  await page.clock.install({ time: 0 });
  await page.addInitScript(() => {
    let a = 0x9e3779b9;
    Math.random = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  });
  await page.clock.pauseAt(1000);
  await page.goto('/');
  await waitForApi(page);
  await page.waitForLoadState('networkidle');
  await page.waitForTimeout(500);
  await callApi(page, 'setConfig', { playing: false });
  await expectState(page, (s) => s.config.playing, false);

  const countLitPixels = (png: string) =>
    page.evaluate(async (src) => {
      const img = new Image();
      await new Promise<void>((res, rej) => {
        img.onload = () => res();
        img.onerror = rej;
        img.src = src;
      });
      const c = document.createElement('canvas');
      c.width = 64;
      c.height = 64;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(img, 0, 0, 64, 64);
      const data = ctx.getImageData(0, 0, 64, 64).data;
      let lit = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i] + data[i + 1] + data[i + 2] > 18) lit++;
      }
      return lit;
    }, png);

  for (const scene of NATURAL_SCENES) {
    // 1. Rich non-black output at simTime 0 (paused), native source mode, settled on THIS scene.
    await callApi(page, 'setConfig', {
      scene,
      renderStyle: 'native',
      colorMode: 'source',
      playing: false,
    });
    await expectState(
      page,
      (s) => `${s.config.scene}|${s.config.renderStyle}|${s.config.playing}`,
      `${scene}|native|false`
    );
    const frame0 = await settledFrame(page);
    expect(frame0.png, `${scene}: capturePng returned null at t0`).not.toBeNull();
    expect(await countLitPixels(frame0.png!), `${scene} rendered empty frame at t0`).toBeGreaterThan(200);

    // 2. Advance the fake clock by a known amount while playing, pause, settle again: the SAME scene must
    //    look different at the two clock values.
    await callApi(page, 'setConfig', { playing: true });
    await expectState(page, (s) => s.config.playing, true);
    await page.clock.runFor(800);
    await callApi(page, 'setConfig', { playing: false });
    await expectState(page, (s) => s.config.playing, false);
    const frame1 = await settledFrame(page);
    expect(frame1.png, `${scene}: capturePng returned null at t1`).not.toBeNull();
    expect(await countLitPixels(frame1.png!), `${scene} rendered empty frame at t1`).toBeGreaterThan(200);
    const diff = await pngMeanDiff(page, frame0.png!, frame1.png!);
    expect(diff, `${scene} did not animate between t0 and t1 (same scene)`).toBeGreaterThan(0.2);
  }

  expect(consoleErrors, `console errors: ${consoleErrors.join('; ')}`).toEqual([]);
  expect(pageErrors, `page errors: ${pageErrors.join('; ')}`).toEqual([]);
});


