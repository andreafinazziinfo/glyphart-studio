import { expect, test } from '@playwright/test';
import { callApi, expectState, getState, openStudio, pauseRendering } from './helpers/studio';

/** A `.glyph` whose timeline / scene objects omit fields the UI dereferences (TD-031). */
const HOSTILE_GLYPH = JSON.stringify({
  format: 'glyphart-project',
  version: '5.0',
  name: 'hostile-timeline',
  savedAt: 1,
  config: { scene: 'model_3d' },
  timeline: {
    duration: 8,
    keyframes: [
      { id: 'no-colors', time: 1, easing: 'linear', label: 'No colors', values: { speed: 2 } },
      { id: 'empty-values', time: 2, values: {} },
      { id: 'bad-colors', time: 3, values: { colors: ['#fff', 5, null] } },
      { id: 'nan-time', time: 'x', values: {} },
      { id: 'no-values', time: 4 },
      { id: 'masked', time: 5, trackMask: ['palette'], values: { colors: 'nope' } },
    ],
  },
  sceneObjects: [{ id: 'o1', name: 'Torus', kind: 'torus' }],
  paint: null,
  nodeGraph: null,
});

test.describe('untrusted .glyph keeps the app mounted (TD-031)', () => {
  test('loadGlyphProject with keyframes missing values.colors does not crash the app', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await openStudio(page);
    await pauseRendering(page);

    const res = await callApi<{ ok: boolean; error?: string }>(page, 'loadGlyphProject', HOSTILE_GLYPH);
    expect(res.ok).toBe(true);

    await expectState(page, (s) => s.keyframes.map((k) => k.id), ['no-colors', 'empty-values', 'bad-colors', 'masked']);

    // The app (and the timeline) are still mounted and usable.
    await expect(page.getByText('Runtime Error Caught')).toHaveCount(0);
    await expect(page.locator('main canvas').first()).toBeVisible();
    await expect(page.getByLabel(/^Keyframe No colors/).first()).toBeVisible();

    // The API still answers and the UI still reacts after the hostile load.
    await callApi(page, 'setConfig', { kineticText: 'STILL ALIVE' });
    await expectState(page, (s) => s.config.kineticText, 'STILL ALIVE');
    expect((await getState(page)).timelineDuration).toBe(8);
    expect(pageErrors).toEqual([]);
  });

  test('setKeyframes (relay / Copilot path) with hostile keyframes does not crash the app', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await openStudio(page);
    await pauseRendering(page);

    await callApi(page, 'setKeyframes', [
      { id: 'a', time: 1, values: {} },
      { id: 'b', time: 2 },
      null,
      { id: 'c', time: 3, values: { colors: null } },
    ], 6);

    await expectState(page, (s) => s.keyframes.map((k) => k.id), ['a', 'c']);
    await expect(page.getByText('Runtime Error Caught')).toHaveCount(0);
    await expect(page.getByLabel(/^Keyframe /).first()).toBeVisible();
    expect(pageErrors).toEqual([]);
  });
});
