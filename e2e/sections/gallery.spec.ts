import { expect, test, type Page } from '@playwright/test';
import { callApi, expectState, nextFrames, openStudio } from '../helpers/studio';

/** Gallery (local-first, IndexedDB): save -> remix -> modified -> saved as a new work, delete, share link. */

async function openGallery(page: Page) {
  await page.locator('header').getByRole('button', { name: 'Galleria', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Galleria', exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function saveCurrent(page: Page, name: string) {
  const dialog = await openGallery(page);
  await dialog.getByRole('button', { name: 'Salva nella galleria' }).click();
  const save = page.getByRole('dialog', { name: 'Salva nella galleria' });
  const input = save.getByLabel('Nome del lavoro');
  await expect(input).toBeFocused();
  await input.fill(name);
  await save.getByRole('button', { name: 'Salva', exact: true }).click();
  await expect(save).toBeHidden();
  await expect(dialog.getByRole('heading', { name, exact: true })).toBeVisible();
  return dialog;
}

test.describe('Gallery', () => {
  test.beforeEach(async ({ page }) => {
    await openStudio(page);
    await callApi(page, 'setConfig', { playing: false });
    await nextFrames(page, 2);
    await page.evaluate(() => indexedDB.deleteDatabase('glyphart_gallery_v1'));
  });

  test('save, remix keeps attribution, modified remix is saved as a new work', async ({ page }) => {
    await callApi(page, 'setConfig', { scene: 'topo_waves' });
    const dialog = await saveCurrent(page, 'Base E2E');
    // The thumbnail is a real captured PNG.
    await expect(dialog.locator('img[alt="Anteprima di Base E2E"]')).toHaveAttribute('src', /^data:image\/(png|jpeg);base64,/);
    await dialog.getByRole('button', { name: 'Remix Base E2E' }).click();
    await expect(dialog).toBeHidden();
    await expectState(page, (s) => s.config.scene, 'topo_waves');
    const exported = await callApi<{ remixOf?: { source: string; name: string } }>(page, 'exportGlyphProject');
    expect(exported.remixOf).toMatchObject({ source: 'gallery', name: 'Base E2E' });

    await callApi(page, 'setConfig', { scene: 'curl_aurora' });
    const again = await openGallery(page);
    await again.getByRole('button', { name: 'Salva nella galleria' }).click();
    const save = page.getByRole('dialog', { name: 'Salva nella galleria' });
    await expect(save.getByLabel('Nome del lavoro')).toHaveValue('Remix di Base E2E');
    await save.getByRole('button', { name: 'Salva', exact: true }).click();
    await expect(again.getByRole('heading', { name: 'Remix di Base E2E', exact: true })).toBeVisible();
    await expect(again.getByText('Remix di Base E2E', { exact: true }).first()).toBeVisible();
    await expect(again.getByRole('heading', { name: 'Base E2E', exact: true })).toBeVisible();
    await expect(again.getByText(/^Remix di Base E2E$/)).toHaveCount(2); // heading + attribution line

    // Opening the original restores its scene and clears the attribution.
    await again.getByRole('button', { name: 'Apri Base E2E' }).click();
    await expectState(page, (s) => s.config.scene, 'topo_waves');
    expect((await callApi<{ remixOf?: unknown }>(page, 'exportGlyphProject')).remixOf).toBeUndefined();
  });

  test('works persist across a reload', async ({ page }) => {
    test.setTimeout(90_000);
    await saveCurrent(page, 'Persistente');
    await page.keyboard.press('Escape');
    await page.reload();
    await openStudio(page);
    await callApi(page, 'setConfig', { playing: false });
    const dialog = await openGallery(page);
    await expect(dialog.getByRole('heading', { name: 'Persistente' })).toBeVisible();
  });

  test('delete asks for confirmation, then removes the work and keeps focus in the gallery', async ({ page }) => {
    const dialog = await saveCurrent(page, 'Da cancellare');
    await dialog.getByRole('button', { name: 'Elimina Da cancellare' }).click();
    const confirm = page.getByRole('dialog', { name: /Eliminare/ });
    await expect(confirm.getByRole('button', { name: 'Annulla' })).toBeFocused();
    await confirm.getByRole('button', { name: 'Annulla' }).click();
    await expect(dialog.getByRole('heading', { name: 'Da cancellare' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Elimina Da cancellare' }).click();
    await page.getByRole('dialog', { name: /Eliminare/ }).getByRole('button', { name: 'Elimina', exact: true }).click();
    await expect(dialog.getByText(/Nessun lavoro salvato/)).toBeVisible();
    // Focus returns inside the gallery (not lost on <body>) after the card disappeared.
    await expect(dialog.getByRole('button', { name: 'Salva nella galleria' })).toBeFocused();
  });

  test('featured works: lazy thumbnails, open and remix a template', async ({ page }) => {
    const dialog = await openGallery(page);
    await dialog.getByRole('tab', { name: /In evidenza/ }).click();
    const first = dialog.getByRole('list', { name: 'Lavori in evidenza' }).getByRole('listitem').first();
    await expect(first.locator('img')).toHaveAttribute('src', /^data:image\/png;base64,/);
    const caps = await callApi<{ templates: { id: string; name: string }[] }>(page, 'listCapabilities');
    await first.getByRole('button', { name: /^Remix / }).click();
    await expect(dialog).toBeHidden();
    const exported = await callApi<{ remixOf?: { source: string; id: string } }>(page, 'exportGlyphProject');
    expect(exported.remixOf?.source).toBe('template');
    expect(caps.templates.map((t) => t.id)).toContain(exported.remixOf?.id);
  });

  test('share link round trip through #preset', async ({ page, context }) => {
    await context.grantPermissions(['clipboard-read', 'clipboard-write']);
    await callApi(page, 'setConfig', { scene: 'sdf_torus', bloom: 0.77 });
    const dialog = await saveCurrent(page, 'Condiviso');
    await dialog.getByRole('button', { name: /Copia il link di condivisione di Condiviso/ }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Link di condivisione' }).first()).toBeAttached();
    const url = await page.evaluate(() => navigator.clipboard.readText());
    expect(url).toContain('#preset=');
    // A fresh page: a hash-only navigation would not reload the document.
    const shared = await context.newPage();
    const target = new URL(url);
    await openStudio(shared, target.pathname + target.hash);
    await expectState(shared, (s) => s.config.scene, 'sdf_torus');
    expect((await callApi<{ config: { bloom: number } }>(shared, 'getState')).config.bloom).toBeCloseTo(0.77, 2);
  });

  test('keyboard: header button opens, Escape closes and restores focus, shortcut G reopens', async ({ page }) => {
    await saveCurrent(page, 'Uno');
    await page.keyboard.press('Escape');
    await page.locator('#hdr-gallery').focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Galleria', exact: true });
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
    await expect(page.locator('#hdr-gallery')).toBeFocused();
    await page.keyboard.press('g');
    await expect(dialog).toBeVisible();
  });

  test('command palette lists the gallery action', async ({ page }) => {
    await page.keyboard.press('Control+k');
    await page.getByLabel('Cerca comando').fill('Apri Galleria (lavori');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Galleria', exact: true })).toBeVisible();
  });
});
