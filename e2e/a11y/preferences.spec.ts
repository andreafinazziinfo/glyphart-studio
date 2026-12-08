import { expect, test } from '@playwright/test';
import { callApi, expectState, getState, openStudio, pauseRendering } from '../helpers/studio';

/**
 * User preference media features (TD-024): prefers-reduced-motion, forced-colors and the document language.
 */

test.describe('prefers-reduced-motion', () => {
  test('the canvas does not autoplay, but stays under user control', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openStudio(page);
    await expectState(page, (s) => s.config.playing, false);
    // The play button and the Space shortcut still work: the user decides.
    const play = page.locator('header').getByRole('button', { name: /Riproduci animazione/ });
    await expect(play).toBeVisible();
    await play.click();
    await expectState(page, (s) => s.config.playing, true);
    await page.locator('body').press('Space');
    await expectState(page, (s) => s.config.playing, false);
  });

  test('without the preference the canvas autoplays', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openStudio(page);
    await expectState(page, (s) => s.config.playing, true);
  });

  test('turning the preference on while the studio runs pauses the canvas', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await openStudio(page);
    await expectState(page, (s) => s.config.playing, true);
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await expectState(page, (s) => s.config.playing, false);
  });

  test('UI animations and transitions are neutralised', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openStudio(page);
    const result = await page.evaluate(() => {
      const probe = document.createElement('div');
      probe.className = 'animate-spin transition-all duration-500';
      document.body.appendChild(probe);
      const cs = getComputedStyle(probe);
      const out = { animation: cs.animationDuration, transition: cs.transitionDuration, iterations: cs.animationIterationCount };
      probe.remove();
      return out;
    });
    expect(parseFloat(result.animation)).toBeLessThan(0.01);
    expect(parseFloat(result.transition)).toBeLessThan(0.01);
    expect(result.iterations).toBe('1');
  });
});

test.describe('forced-colors: active', () => {
  test.beforeEach(async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    await openStudio(page);
    await pauseRendering(page);
  });

  test('the emulation is on and controls keep a visible border', async ({ page }) => {
    expect(await page.evaluate(() => matchMedia('(forced-colors: active)').matches)).toBe(true);
    const bad = await page.evaluate(() => {
      const out: string[] = [];
      const controls = Array.from(document.querySelectorAll<HTMLElement>('header button, aside button, select, input[type="text"]')).filter(
        (el) => el.getClientRects().length > 0 && !(el as HTMLButtonElement).disabled
      );
      for (const el of controls.slice(0, 60)) {
        const cs = getComputedStyle(el);
        const visible = cs.borderTopStyle !== 'none' && parseFloat(cs.borderTopWidth) > 0 && !/rgba?\(0, 0, 0, 0\)/.test(cs.borderTopColor);
        if (!visible) out.push(el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 24) ?? el.tagName);
      }
      return out;
    });
    expect(bad).toEqual([]);
  });

  test('keyboard focus shows a system-colour outline', async ({ page }) => {
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    const outline = await page.evaluate(() => {
      const cs = getComputedStyle(document.activeElement as Element);
      return { style: cs.outlineStyle, width: parseFloat(cs.outlineWidth), color: cs.outlineColor };
    });
    expect(outline.style).not.toBe('none');
    expect(outline.width).toBeGreaterThanOrEqual(2);
    expect(outline.color).not.toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
  });

  test('pressed and selected states differ from unpressed ones without relying on tint', async ({ page }) => {
    const tabs = page.getByRole('tablist', { name: 'Sezioni ispettore' }).getByRole('tab');
    const styles = await tabs.evaluateAll((els) =>
      els.map((el) => {
        const cs = getComputedStyle(el);
        return { selected: el.getAttribute('aria-selected') === 'true', bg: cs.backgroundColor, color: cs.color };
      })
    );
    const selected = styles.find((s) => s.selected);
    const others = styles.filter((s) => !s.selected);
    expect(selected).toBeTruthy();
    for (const o of others) {
      expect(`${o.bg}|${o.color}`).not.toBe(`${selected!.bg}|${selected!.color}`);
    }
  });

  test('sliders keep a visible track and thumb', async ({ page }) => {
    const slider = page.locator('input[type="range"].studio-slider').first();
    const track = await slider.evaluate((el) => {
      const cs = getComputedStyle(el);
      return { bg: cs.backgroundColor, height: parseFloat(cs.height) };
    });
    expect(track.bg).not.toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
    expect(track.height).toBeGreaterThanOrEqual(3);
  });

  test('a dialog is delimited by a border and stays operable', async ({ page }) => {
    await page.keyboard.press('Control+k');
    const dialog = page.getByRole('dialog', { name: 'Command Palette' });
    await expect(dialog).toBeVisible();
    const border = await dialog.evaluate((el) => getComputedStyle(el).borderTopStyle);
    expect(border).not.toBe('none');
    await page.keyboard.type('paint pro');
    await page.keyboard.press('Enter');
    expect((await getState(page)).workspace).toBe('paint');
    await callApi(page, 'setWorkspace', 'studio');
  });
});

test.describe('document language', () => {
  test('<html lang> comes from the single locale source and follows the detected language', async ({ page }) => {
    await openStudio(page);
    // The browser is it-IT (playwright.config.ts): the runtime locale is Italian.
    await expect(page.locator('html')).toHaveAttribute('lang', 'it');
    await expect(page.locator('html')).toHaveAttribute('dir', 'ltr');
    // The served HTML carries the default locale (English, ADR-014) so the document is never unlabelled.
    const served = await (await page.request.get('/')).text();
    expect(served).toMatch(/<html lang="en"/);
    expect(served).not.toContain('%UI_LOCALE%');
  });
});
