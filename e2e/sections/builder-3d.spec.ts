import { expect, test } from '@playwright/test';
import path from 'node:path';
import { callApi, expectState, nextFrames, openStudio, trackPageErrors } from '../helpers/studio';

const GLB = path.join(import.meta.dirname, '..', 'fixtures', 'tiny-pyramid.glb');

test.describe('3D Builder', () => {
  test('adds a primitive to the scene graph, edits it and removes it', async ({ page }) => {
    const errors = trackPageErrors(page);
    await openStudio(page);
    await callApi(page, 'setConfig', { scene: 'model_3d' });
    await expectState(page, (s) => s.config.scene, 'model_3d');

    await expect(page.getByText(/0 obj/)).toBeVisible();
    await page.getByRole('button', { name: /^\+?\s*Box$/ }).first().click();
    await expect(page.getByText(/1 obj/)).toBeVisible();
    await expectState(page, (s) => s.sceneObjects.length, 1);

    await page.getByLabel('Nome oggetto').fill('MyCube');
    await expect(page.getByText('MyCube').first()).toBeVisible();

    await page.getByTitle('Svuota tutta la scena 3D').click();
    await expectState(page, (s) => s.sceneObjects.length, 0);
    expect(errors).toEqual([]);
  });

  test('loads a tiny GLB through the model upload and reports its name without errors', async ({ page }) => {
    const errors = trackPageErrors(page);
    await openStudio(page);
    await callApi(page, 'setConfig', { scene: 'humanoid_3d' });
    await expect(page.getByText(/Upload \.VRM/)).toBeVisible();
    await page.locator('input[type="file"][accept*=".glb"]').setInputFiles(GLB);
    await expectState(page, (s) => s.config.scene, 'model_3d');
    await expect(page.getByTitle(/tiny-pyramid/i)).toBeVisible({ timeout: 15_000 });
    await nextFrames(page, 4);
    const png = await callApi<string>(page, 'capturePng');
    expect(png.length).toBeGreaterThan(2000);
    expect(errors).toEqual([]);
  });

  test('built-in sculpture selection through the API shows up in state', async ({ page }) => {
    await openStudio(page);
    expect(await callApi<boolean>(page, 'selectSculpture', 'wolf_lowpoly')).toBe(true);
    await expectState(page, (s) => s.config.builtInSculpture, 'wolf_lowpoly');
  });
});
