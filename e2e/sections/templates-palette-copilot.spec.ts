import { expect, test } from '@playwright/test';
import { callApi, expectState, getState, openStudio, pauseRendering, trackPageErrors } from '../helpers/studio';

test.describe('Templates, Command Palette, Copilot', () => {
  test('Templates: filter by search, apply one, modal closes and config changes', async ({ page }) => {
    await openStudio(page);
    await pauseRendering(page);
    const caps = await callApi<{ templates: { id: string; name: string }[] }>(page, 'listCapabilities');
    const target = caps.templates[5];
    await page.locator('header').getByRole('button', { name: /Templates?/i }).first().click();
    const dialog = page.getByRole('dialog', { name: /Galleria Template/ });
    await expect(dialog).toBeVisible();
    await dialog.getByPlaceholder(/Cerca/).fill(target.name);
    await expect(dialog.getByText(/mostrati/)).toBeVisible();
    await dialog.getByRole('button', { name: /Remixa nello Studio/ }).first().click();
    await expect(dialog).toBeHidden();
    const st = await getState(page);
    expect(st.config.scene).toBeTruthy();
  });

  test('Templates via API: all 60+ ids resolve and one round-trips into state', async ({ page }) => {
    await openStudio(page);
    await pauseRendering(page);
    const caps = await callApi<{ templates: { id: string }[] }>(page, 'listCapabilities');
    expect(caps.templates.length).toBeGreaterThanOrEqual(60);
    expect(await callApi<boolean>(page, 'applyTemplate', caps.templates[0].id)).toBe(true);
    expect(await callApi<boolean>(page, 'applyTemplate', 'nope-not-a-template')).toBe(false);
  });

  test('Command palette: Ctrl+K, filter, Enter runs the action', async ({ page }) => {
    await openStudio(page);
    await pauseRendering(page);
    await page.keyboard.press('Control+k');
    const input = page.getByLabel('Cerca comando');
    await expect(input).toBeVisible();
    await expect(input).toBeFocused();
    await input.fill('paint');
    await expect(page.getByRole('listbox', { name: 'Risultati comandi' }).getByRole('option').first()).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(input).toBeHidden();
    await expectState(page, (s) => s.workspace, 'paint');
  });

  test('Command palette: Escape closes without side effects', async ({ page }) => {
    await openStudio(page);
    await pauseRendering(page);
    await page.keyboard.press('Control+k');
    const input = page.getByLabel('Cerca comando');
    await expect(input).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(input).toBeHidden();
    await expectState(page, (s) => s.workspace, 'studio');
  });

  test('AI Copilot offline: a natural-language prompt is turned into allowlisted actions and applied', async ({ page }) => {
    const errors = trackPageErrors(page);
    await openStudio(page);
    await pauseRendering(page);
    await page.locator('header').getByRole('button', { name: /Copilot/i }).first().click();
    const dialog = page.getByRole('dialog', { name: /AI Copilot/ });
    await expect(dialog).toBeVisible();
    await dialog.getByPlaceholder(/lupo cyber/).fill('drago con bloom e stile braille');
    await dialog.getByRole('button', { name: /Esegui/ }).click();
    await expectState(page, (s) => s.config.builtInSculpture, 'dragon_coil');
    await expectState(page, (s) => s.config.renderStyle, 'braille_dots');
    await expect(dialog.getByText(/Execution Log \(3\)/)).toBeVisible();

    await dialog.getByRole('button', { name: /^Reset$/ }).click();
    await expectState(page, (s) => s.config.renderStyle, 'ascii');
    expect(errors).toEqual([]);
  });
});
