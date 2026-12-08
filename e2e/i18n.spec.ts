import { expect, test } from '@playwright/test';
import { callApi, openStudio, pauseRendering } from './helpers/studio';

/**
 * Language support (TD-014, ADR-014): detection from the browser language, switching from the header and the
 * command palette, persistence in localStorage and `<html lang>`. The default project locale is it-IT
 * (playwright.config.ts); these specs set the browser language explicitly.
 */
test.describe('English browser', () => {
  test.use({ locale: 'en-US' });

  test('detects English: header, modals and <html lang> in English', async ({ page }) => {
    await openStudio(page);
    await pauseRendering(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    const header = page.locator('header');
    await expect(header).toHaveAttribute('aria-label', 'GlyphArt Studio toolbar');
    await expect(header.getByRole('button', { name: 'Export' })).toBeVisible();
    await page.locator('#hdr-export').click();
    const dialog = page.getByRole('dialog', { name: /Export Center/ });
    await expect(dialog.getByRole('button', { name: /Download PNG/ })).toBeVisible();
    await expect(dialog.getByRole('tablist', { name: 'Export format' })).toBeVisible();
    await dialog.getByRole('button', { name: 'Close export' }).click();
    await page.keyboard.press('Control+k');
    await expect(page.getByPlaceholder(/Search workspaces/)).toBeVisible();
  });

  test('switching to Italian persists after a reload', async ({ page }) => {
    await openStudio(page);
    await pauseRendering(page);
    await page.getByTestId('language-switcher').selectOption('it');
    await expect(page.locator('html')).toHaveAttribute('lang', 'it');
    await expect(page.locator('header').getByRole('button', { name: 'Esporta' })).toBeVisible();
    expect(await page.evaluate(() => localStorage.getItem('glyphart_locale'))).toBe('it');
    await page.reload();
    await openStudio(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'it');
    await expect(page.locator('header')).toHaveAttribute('aria-label', 'Barra strumenti GlyphArt Studio');
  });

  test('toasts from the automation API follow the active language', async ({ page }) => {
    await openStudio(page);
    await pauseRendering(page);
    await callApi(page, 'applyTemplate', 'nat_wolf_alpha');
    await expect(page.getByRole('status').filter({ hasText: /Template ".*" applied!/ })).toBeVisible();
  });
});

test.describe('Italian browser', () => {
  test('switching to English from the header persists after a reload, <html lang="en">', async ({ page }) => {
    await openStudio(page);
    await pauseRendering(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'it');
    await page.getByTestId('language-switcher').selectOption('en');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('header').getByRole('button', { name: 'Export' })).toBeVisible();
    await page.reload();
    await openStudio(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('header').getByRole('button', { name: 'Export' })).toBeVisible();
  });

  test('the command palette switches the language', async ({ page }) => {
    await openStudio(page);
    await pauseRendering(page);
    await page.keyboard.press('Control+k');
    await page.getByLabel('Cerca comando').fill('lingua english');
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await expect(page.locator('header').getByRole('button', { name: 'Export' })).toBeVisible();
  });
});
