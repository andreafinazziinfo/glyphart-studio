import { expect, test, type Page } from '@playwright/test';
import { callApi, expectState, getState, openStudio, pauseRendering } from '../helpers/studio';

/**
 * Screen reader semantics (TD-024), asserted on Playwright's accessibility (aria) snapshot: every control has
 * a name, toggles / tabs expose their state, sliders carry a unit-bearing value text, status and errors
 * go to live regions, the canvas has a description and a text alternative.
 */

/** Interactive roles that must never appear without an accessible name in the aria snapshot. */
const NAMED_ROLES = 'button|link|slider|combobox|textbox|switch|checkbox|radio|tab|option|spinbutton|menuitem|searchbox';
const NAMELESS = new RegExp(`^\\s*- (${NAMED_ROLES})(?:\\s*\\[[^\\]]*\\])*:?\\s*$`);

async function namelessControls(page: Page, root = 'body'): Promise<string[]> {
  const snapshot = await page.locator(root).first().ariaSnapshot();
  return snapshot.split('\n').filter((line) => NAMELESS.test(line));
}

async function expectAllRangesHaveValueText(page: Page, label: string) {
  const missing = await page.locator('input[type="range"]').evaluateAll((els) =>
    els
      .filter((el) => el.getClientRects().length > 0)
      .filter((el) => !(el.getAttribute('aria-valuetext') ?? '').trim())
      .map((el) => el.getAttribute('aria-label') ?? el.id ?? '(unnamed)')
  );
  expect(missing, `${label}: range inputs without aria-valuetext`).toEqual([]);
}

test.describe('Names, roles and states', () => {
  test.beforeEach(async ({ page }) => {
    await openStudio(page);
    await pauseRendering(page);
  });

  test('studio view: every control has an accessible name and sliders expose unit-bearing text', async ({ page }) => {
    expect(await namelessControls(page)).toEqual([]);
    await expectAllRangesHaveValueText(page, 'studio');
    const cell = page.getByRole('slider', { name: 'Dimensione Cella / Glifo' });
    await expect(cell).toHaveAttribute('aria-valuetext', '8px');
  });

  for (const [workspace, label] of [
    ['nodes', 'Node Graph'],
    ['paint', 'Paint'],
    ['glsl', 'GLSL Lab'],
  ] as const) {
    test(`${label}: every control has an accessible name`, async ({ page }) => {
      await callApi(page, 'setWorkspace', workspace);
      await expectState(page, (s) => s.workspace, workspace);
      await expect(page.locator(workspace === 'nodes' ? '.react-flow__node' : workspace === 'paint' ? 'canvas[role="application"]' : '[aria-label="Editor codice GLSL"]').first()).toBeVisible({ timeout: 15_000 });
      expect(await namelessControls(page)).toEqual([]);
      await expectAllRangesHaveValueText(page, label);
    });
  }

  test('3D builder with an object: every control has a name, rows are groups with a pressed select button', async ({ page }) => {
    await callApi(page, 'setConfig', { scene: 'model_3d' });
    await page.getByRole('button', { name: 'Sphere', exact: true }).click();
    await expectState(page, (s) => s.sceneObjects.length, 1);
    expect(await namelessControls(page)).toEqual([]);
    await expectAllRangesHaveValueText(page, 'builder');
    const row = page.getByRole('group', { name: /^Oggetto Sphere/ });
    await expect(row).toBeVisible();
    await expect(row.getByRole('button').first()).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('slider', { name: 'Pos X' })).toHaveAttribute('aria-valuetext', /.+/);
  });

  test('modals: names, tabs and listbox have the right roles', async ({ page }) => {
    await page.locator('#hdr-export').click();
    const dialog = page.getByRole('dialog', { name: /Export Center/ });
    expect(await namelessControls(page, '[role="dialog"]')).toEqual([]);
    await expect(dialog.getByRole('tablist', { name: 'Formato di esportazione' })).toBeVisible();
    await expect(dialog.getByRole('tab', { selected: true })).toHaveCount(1);
    await expect(dialog.getByRole('tabpanel')).toBeVisible();
    await page.keyboard.press('Escape');

    await page.keyboard.press('t');
    const templates = page.getByRole('dialog', { name: /Galleria Template/ });
    await expect(templates).toBeVisible();
    expect(await namelessControls(page, '[role="dialog"]')).toEqual([]);
    await expect(templates.getByRole('button', { name: /^Tutti/ }).first()).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');

    await page.keyboard.press('a');
    await expect(page.getByRole('dialog', { name: /Libreria Asset/ })).toBeVisible();
    expect(await namelessControls(page, '[role="dialog"]')).toEqual([]);
    await page.keyboard.press('Escape');

    await page.locator('#hdr-copilot').click();
    const copilot = page.getByRole('dialog', { name: /Copilot/i });
    await expect(copilot.getByRole('tablist')).toBeVisible();
    await expect(copilot.getByRole('tab', { selected: true })).toHaveCount(1);
    expect(await namelessControls(page, '[role="dialog"]')).toEqual([]);
  });

  test('toggles expose aria-pressed and the inspector sections are tabs', async ({ page }) => {
    const split = page.locator('header').getByRole('button', { name: /Split-View/ });
    await expect(split).toHaveAttribute('aria-pressed', 'false');
    await split.click();
    await expect(split).toHaveAttribute('aria-pressed', 'true');

    const tabs = page.getByRole('tablist', { name: 'Sezioni ispettore' });
    await expect(tabs.getByRole('tab', { selected: true })).toHaveCount(1);
    await tabs.getByRole('tab', { name: 'Stile' }).click();
    await expect(tabs.getByRole('tab', { name: 'Stile' })).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByRole('tabpanel')).toBeVisible();
    // The active render style is a pressed button.
    await expect(page.getByRole('button', { name: /^ASCII HD 64/ })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByRole('button', { name: /^Halftone Dots/ })).toHaveAttribute('aria-pressed', 'false');
  });

  test('aria snapshot of the app shell keeps its landmarks', async ({ page }) => {
    await expect(page.locator('body')).toMatchAriaSnapshot(`
      - link "Vai al contenuto principale"
      - banner "Barra strumenti GlyphArt Studio":
        - heading "GlyphArt Studio" [level=1]
        - navigation "Workspace"
      - complementary "Sorgente e scena"
      - main "Anteprima GPU live":
        - application "Anteprima ASCII GPU live. Trascina per orbitare, doppio clic per ricentrare."
      - complementary "Ispettore proprietà"
      - contentinfo "Timeline e preset"
    `);
  });
});

test.describe('Canvas text alternative', () => {
  test.beforeEach(async ({ page }) => {
    await openStudio(page);
    await pauseRendering(page);
  });

  test('the canvas has an accessible description that follows the configuration', async ({ page }) => {
    const canvas = page.getByRole('application', { name: /Anteprima ASCII GPU live/ });
    await expect(canvas).toHaveAccessibleDescription(/Scena: Humanoid 3D ASCII.*ASCII HD 64.*animazione in pausa/);
    await callApi(page, 'setConfig', { renderStyle: 'halftone', bloom: 0.8 });
    await expect(canvas).toHaveAccessibleDescription(/Halftone Dots.*bagliore forte/);
  });

  test('"Descrivi la scena" is reachable by keyboard, opens a region with the ASCII frame and returns focus', async ({ page }) => {
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    const button = page.getByRole('button', { name: 'Descrivi la scena' });
    for (let i = 0; i < 150; i += 1) {
      if (await button.evaluate((el) => el === document.activeElement)) break;
      await page.keyboard.press('Tab');
    }
    await expect(button).toBeFocused();
    await expect(button).toBeVisible();
    await page.keyboard.press('Enter');
    const region = page.getByRole('region', { name: 'Descrizione della scena' });
    await expect(region).toBeFocused();
    await expect(region.getByRole('status')).toContainText('Descrizione aggiornata');
    await expect(region).toContainText(/Scena: Humanoid 3D ASCII/);
    await region.getByText('Fotogramma come testo ASCII').click();
    const frame = region.getByLabel('Fotogramma corrente come testo ASCII');
    await expect(frame).toBeVisible();
    expect(((await frame.textContent()) ?? '').trim().length).toBeGreaterThan(50);
    await page.keyboard.press('Escape');
    await expect(region).toHaveCount(0);
    await expect(button).toBeFocused();
  });
});

test.describe('Live regions', () => {
  test('an error toast is assertive (role=alert), an info toast is polite (role=status)', async ({ page }) => {
    await openStudio(page);
    await pauseRendering(page);
    // Information: saving the project confirms with a polite status.
    await page.keyboard.press('Control+s');
    const info = page.locator('.top-14[aria-live]');
    await expect(info).toBeVisible();
    await expect(info).toHaveAttribute('role', 'status');
    await expect(info).toHaveAttribute('aria-live', 'polite');

    // Error: no camera in the test browser, the failure is announced assertively.
    await callApi(page, 'setConfig', { scene: 'media_upload' });
    await page.getByRole('button', { name: /Attiva Webcam Live/ }).click();
    const error = page.locator('.top-14[aria-live="assertive"]');
    await expect(error).toBeVisible({ timeout: 15_000 });
    await expect(error).toHaveAttribute('role', 'alert');
    await expect(error).toContainText(/Webcam non disponibile/);
  });

  test('GLSL compile errors use role=alert and success uses role=status', async ({ page }) => {
    await openStudio(page);
    await pauseRendering(page);
    await callApi(page, 'setWorkspace', 'glsl');
    await expect(page.getByLabel('Editor codice GLSL')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole('status').filter({ hasText: 'Shader compilato' })).toBeVisible();
    await callApi(page, 'setGlslShader', 'void mainImage(out vec4 c, in vec2 p){ c = vec4(undefined_symbol); }', true);
    await expect(page.getByRole('alert').filter({ hasText: /Errore di compilazione GLSL/ })).toBeVisible({ timeout: 15_000 });
  });

  test('export progress: progressbar, polite announcements and completion', async ({ page }) => {
    test.setTimeout(180_000);
    await openStudio(page);
    await pauseRendering(page);
    await page.locator('#hdr-export').click();
    const dialog = page.getByRole('dialog', { name: /Export Center/ });
    const live = dialog.getByRole('status').first();
    await expect(live).toHaveAttribute('aria-live', 'polite');
    await dialog.getByRole('combobox', { name: 'Durata esportazione' }).selectOption({ label: '2 sec' });
    const download = page.waitForEvent('download', { timeout: 150_000 });
    await dialog.getByRole('button', { name: /^GIF/ }).click();
    const bar = dialog.getByRole('progressbar');
    await expect(bar).toBeVisible({ timeout: 30_000 });
    await expect(bar).toHaveAttribute('aria-valuemin', '0');
    await expect(bar).toHaveAttribute('aria-valuemax', '100');
    await expect(bar).toHaveAttribute('aria-valuenow', /\d+/);
    await expect(dialog.getByRole('button', { name: 'Annulla' })).toBeFocused();
    await download;
    await expect(live).toContainText(/Esportazione GIF completata/, { timeout: 30_000 });
    // Focus stays inside the dialog after the job ends.
    expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
  });

  test.describe('request failures', () => {
  // The service worker would answer the chunk request itself and bypass page.route().
  test.use({ serviceWorkers: 'block' });

  test('an export failure is announced with role=alert', async ({ page }) => {
    await openStudio(page);
    await pauseRendering(page);
    await page.route(/\/assets\/vendor-gif-/, (route) => route.abort('failed'));
    await page.locator('#hdr-export').click();
    const dialog = page.getByRole('dialog', { name: /Export Center/ });
    await dialog.getByRole('button', { name: /^GIF/ }).click();
    await expect(dialog.getByRole('alert').filter({ hasText: /Impossibile scaricare il codificatore/ })).toBeVisible({ timeout: 30_000 });
    expect((await getState(page)).workspace).toBe('studio');
  });
});
});
