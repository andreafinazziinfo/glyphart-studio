import { expect, test, type Download, type Page } from '@playwright/test';
import { readFileSync, writeFileSync } from 'node:fs';
import { callApi, expectState, getState, openStudio, pauseRendering } from './helpers/studio';

/**
 * Multi-scene `.glyph` v7 (ADR-027, Piano v10 F4), deterministic: a 2-scene file goes in through the
 * real file input, scenes are switched from the inspector "Project" tab, "Save .glyph" writes v7 and
 * a fresh page opens it back to the same state; one scene is published as a plain v5 file.
 */
function kf(id: string, time: number) {
  return { id, time, easing: 'linear', label: id, values: { speed: 1, colors: ['#000000', '#ff0000', '#00ff00', '#ffffff'] } };
}

const TWO_SCENES = {
  format: 'glyphart-multiscene',
  version: '7.0',
  name: 'E2E two scenes',
  savedAt: 1,
  activeScene: 0,
  variables: [{ name: 'headline', type: 'text', value: 'SHARED' }],
  scenes: [
    {
      id: 'intro',
      name: 'Intro',
      config: { scene: 'sdf_torus', renderStyle: 'ascii', playing: false },
      timeline: { duration: 4, keyframes: [kf('i1', 1)] },
      sceneObjects: [],
      bindings: { kineticText: 'headline' },
      transition: { kind: 'fade', duration: 1 },
    },
    {
      id: 'outro',
      name: 'Outro',
      config: { scene: 'topo_waves', renderStyle: 'halftone', playing: false },
      timeline: { duration: 6, keyframes: [kf('o1', 2), kf('o2', 3)] },
      sceneObjects: [],
      bindings: {},
      transition: { kind: 'cut', duration: 0 },
    },
  ],
  paint: null,
  nodeGraph: null,
};

async function readDownload(dl: Download): Promise<string> {
  return readFileSync(await dl.path()).toString('utf8');
}

async function importThroughFileInput(page: Page, file: string) {
  await page.locator('header').getByRole('button', { name: /Esporta/i }).click();
  await page.getByRole('tab', { name: /Progetto \.glyph \/ JSON/ }).click();
  await page.locator('input[type="file"]').last().setInputFiles(file);
  await page.keyboard.press('Escape');
}

async function openProjectTab(page: Page) {
  await page.getByRole('tablist', { name: 'Sezioni ispettore' }).getByRole('tab', { name: 'Progetto' }).click();
  await expect(page.getByRole('list', { name: 'Elenco delle scene' })).toBeVisible();
}

test.describe('multi-scene projects (.glyph v7)', () => {
  test.setTimeout(120_000);

  test('2 scenes: import, switch, save as v7, reopen, publish one scene as v5', async ({ page }, testInfo) => {
    await openStudio(page);
    await pauseRendering(page);
    const input = testInfo.outputPath('two-scenes.glyph');
    writeFileSync(input, JSON.stringify(TWO_SCENES));
    await importThroughFileInput(page, input);

    await expectState(page, (s) => s.config.scene, 'sdf_torus');
    let st = await getState(page);
    expect(st.config.kineticText).toBe('SHARED');
    expect(st.keyframes.map((k) => k.id)).toEqual(['i1']);

    await openProjectTab(page);
    const list = page.getByRole('list', { name: 'Elenco delle scene' });
    await expect(list.getByRole('button', { name: /^Apri la scena/ })).toHaveCount(2);
    await list.getByRole('button', { name: 'Apri la scena Outro' }).click();
    await expectState(page, (s) => s.config.scene, 'topo_waves');
    st = await getState(page);
    expect(st.config.renderStyle).toBe('halftone');
    expect(st.keyframes.map((k) => k.id)).toEqual(['o1', 'o2']);
    expect(st.timelineDuration).toBe(6);
    await expect(page.getByText('Sequenza: 2 scene, 10.0 s')).toBeVisible();

    const [dl] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')]);
    const saved = JSON.parse(await readDownload(dl));
    expect(saved.format).toBe('glyphart-multiscene');
    expect(saved.version).toBe('7.0');
    expect(saved.activeScene).toBe(1);
    expect(saved.scenes.map((s: { name: string }) => s.name)).toEqual(['Intro', 'Outro']);

    // Fresh session: the saved v7 file opens on the same scene.
    await openStudio(page);
    await pauseRendering(page);
    const savedFile = testInfo.outputPath('saved.glyph');
    writeFileSync(savedFile, JSON.stringify(saved));
    await importThroughFileInput(page, savedFile);
    await expectState(page, (s) => s.config.scene, 'topo_waves');
    await openProjectTab(page);
    await expect(page.getByRole('button', { name: 'Apri la scena Outro' })).toHaveAttribute('aria-current', 'true');

    // Publish scene 1 as a plain v5 file and check it opens as a single-scene project.
    const [one] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Esporta la scena Intro come .glyph' }).click(),
    ]);
    const single = JSON.parse(await readDownload(one));
    expect(single.format).toBe('glyphart-project');
    expect(single.config).toMatchObject({ scene: 'sdf_torus', kineticText: 'SHARED' });
    const res = await callApi<{ ok: boolean }>(page, 'loadGlyphProject', JSON.stringify(single));
    expect(res.ok).toBe(true);
    await expectState(page, (s) => s.config.scene, 'sdf_torus');
    await expect(page.getByRole('list', { name: 'Elenco delle scene' })).toHaveCount(0);
  });

  test('reorders scenes from the keyboard (Alt+Arrow and buttons), keeps the open scene and saves the new order', async ({ page }) => {
    await openStudio(page);
    await pauseRendering(page);
    const res = await callApi<{ ok: boolean }>(page, 'loadGlyphProject', JSON.stringify(TWO_SCENES));
    expect(res.ok).toBe(true);
    await expectState(page, (s) => s.config.scene, 'sdf_torus');
    await openProjectTab(page);
    const list = page.getByRole('list', { name: 'Elenco delle scene' });
    const order = () => list.getByRole('button', { name: /^Apri la scena/ }).evaluateAll((els) => els.map((e) => e.textContent));
    await expect(page.getByRole('button', { name: 'Sposta su la scena Intro' })).toBeDisabled();

    // Alt+ArrowDown on the scene button moves it, and the focus stays on it.
    const intro = list.getByRole('button', { name: 'Apri la scena Intro' });
    await intro.focus();
    await page.keyboard.press('Alt+ArrowDown');
    await expect.poll(order).toEqual(['Outro', 'Intro']);
    await expect(list.getByRole('button', { name: 'Apri la scena Intro' })).toBeFocused();
    await expect(list.getByRole('button', { name: 'Apri la scena Intro' })).toHaveAttribute('aria-current', 'true');
    expect((await getState(page)).config.scene).toBe('sdf_torus'); // the open scene did not change
    await expect(page.getByText('La scena Intro e ora la numero 2 di 2')).toBeAttached();

    // The buttons do the same; the keyboard activates them with Enter (Space is the global play/pause shortcut).
    await page.getByRole('button', { name: 'Sposta su la scena Intro' }).focus();
    await page.keyboard.press('Enter');
    await expect.poll(order).toEqual(['Intro', 'Outro']);
    await page.getByRole('button', { name: 'Sposta giu la scena Intro' }).focus();
    await page.keyboard.press('Enter');
    await expect.poll(order).toEqual(['Outro', 'Intro']);

    const [dl] = await Promise.all([page.waitForEvent('download'), page.keyboard.press('Control+s')]);
    const saved = JSON.parse(await readDownload(dl));
    expect(saved.scenes.map((sc: { name: string }) => sc.name)).toEqual(['Outro', 'Intro']);
    expect(saved.activeScene).toBe(1);
    await expect(page.getByText('Sequenza: 2 scene, 10.0 s')).toBeVisible();
  });

  test('a newer v8 file is refused with a clear message', async ({ page }) => {
    await openStudio(page);
    await pauseRendering(page);
    const res = await callApi<{ ok: boolean; error?: string }>(
      page,
      'loadGlyphProject',
      JSON.stringify({ ...TWO_SCENES, version: '8.0' })
    );
    expect(res.ok).toBe(false);
    expect(res.error).toContain('v8.0');
  });
});
