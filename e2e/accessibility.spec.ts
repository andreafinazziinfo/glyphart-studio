import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

/**
 * Accessibility suite (TD-013): axe-core on the main view, the 4 workspaces and the modals,
 * keyboard / focus management of dialogs, and responsive usability of the header
 * (workspace switcher at phone and tablet widths).
 */

const WORKSPACES = ['3D Studio', 'Node Graph', 'Paint Pro', 'GLSL Lab'] as const;

async function openApp(page: Page) {
  await page.goto('/', { waitUntil: 'networkidle' });
  await expect(page.locator('main canvas').first()).toBeVisible();
}

async function expectNoSeriousViolations(page: Page, label: string) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
    .analyze();
  const blocking = results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious');
  const summary = blocking
    .map((v) => `${v.id} [${v.impact}] x${v.nodes.length}: ${v.nodes[0]?.target.join(' ')}`)
    .join('\n');
  // Every critical/serious violation is fixed: the expected count is exactly 0.
  expect(blocking, `${label}: critical/serious axe violations\n${summary}`).toEqual([]);
}

async function switchWorkspace(page: Page, name: (typeof WORKSPACES)[number]) {
  await page.getByRole('navigation', { name: 'Workspace' }).getByRole('button', { name }).click();
  await page.waitForTimeout(1200);
}

test.describe('Accessibility — axe-core', () => {
  test('main view has 0 critical and 0 serious violations', async ({ page }) => {
    await openApp(page);
    await expectNoSeriousViolations(page, 'main');
  });

  for (const ws of WORKSPACES) {
    test(`workspace "${ws}" has 0 critical and 0 serious violations`, async ({ page }) => {
      await openApp(page);
      await switchWorkspace(page, ws);
      await expectNoSeriousViolations(page, ws);
    });
  }

  test('Templates modal has 0 critical and 0 serious violations', async ({ page }) => {
    await openApp(page);
    await page.keyboard.press('t');
    await expect(page.getByRole('dialog', { name: /Galleria Template/ })).toBeVisible();
    await expectNoSeriousViolations(page, 'templates');
  });

  test('Gallery modal has 0 critical and 0 serious violations', async ({ page }) => {
    await openApp(page);
    await page.keyboard.press('g');
    await expect(page.getByRole('dialog', { name: 'Galleria', exact: true })).toBeVisible();
    await expectNoSeriousViolations(page, 'gallery');
  });

  test('Export modal has 0 critical and 0 serious violations', async ({ page }) => {
    await openApp(page);
    await page.locator('#hdr-export').click();
    await expect(page.getByRole('dialog', { name: /Export Center/ })).toBeVisible();
    await expectNoSeriousViolations(page, 'export');
  });

  test('Asset library modal has 0 critical and 0 serious violations', async ({ page }) => {
    await openApp(page);
    await page.keyboard.press('a');
    await expect(page.getByRole('dialog', { name: /Libreria Asset/ })).toBeVisible();
    await expectNoSeriousViolations(page, 'assets');
  });

  test('landmarks: one main, one h1, skip link, unique labels', async ({ page }) => {
    await openApp(page);
    await expect(page.locator('main')).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1, name: 'GlyphArt Studio' })).toHaveCount(1);
    const skip = page.getByRole('link', { name: 'Vai al contenuto principale' });
    await page.keyboard.press('Tab');
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main-content')).toBeFocused();
  });
});

test.describe('Accessibility — dialogs and keyboard', () => {
  test('Templates: T opens, Tab stays inside, Escape closes and focus returns', async ({ page }) => {
    await openApp(page);
    const trigger = page.locator('#hdr-templates');
    await trigger.focus();
    await page.keyboard.press('t');

    const dialog = page.getByRole('dialog', { name: /Galleria Template/ });
    await expect(dialog).toBeVisible();
    await expect(dialog).toHaveAttribute('aria-modal', 'true');
    // Initial focus is inside the dialog.
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    // Background is inert.
    expect(await page.locator('#root').evaluate((r) => r.hasAttribute('inert'))).toBe(true);

    for (let i = 0; i < 60; i += 1) {
      await page.keyboard.press('Tab');
      expect(await dialog.evaluate((d) => d.contains(document.activeElement)), `Tab #${i + 1}`).toBe(true);
    }
    for (let i = 0; i < 10; i += 1) {
      await page.keyboard.press('Shift+Tab');
      expect(await dialog.evaluate((d) => d.contains(document.activeElement)), `Shift+Tab #${i + 1}`).toBe(true);
    }

    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
    expect(await page.locator('#root').evaluate((r) => r.hasAttribute('inert'))).toBe(false);
  });

  test('Templates opened from the body: focus falls back to the header trigger', async ({ page }) => {
    await openApp(page);
    await page.locator('body').click({ position: { x: 5, y: 5 } });
    await page.keyboard.press('t');
    const dialog = page.getByRole('dialog', { name: /Galleria Template/ });
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(page.locator('#hdr-templates')).toBeFocused();
  });

  test('Export dialog: role, name, trap and focus restore', async ({ page }) => {
    await openApp(page);
    const trigger = page.locator('#hdr-export');
    await trigger.click();
    const dialog = page.getByRole('dialog', { name: /Export Center/ });
    await expect(dialog).toBeVisible();
    for (let i = 0; i < 40; i += 1) {
      await page.keyboard.press('Tab');
      expect(await dialog.evaluate((d) => d.contains(document.activeElement)), `Tab #${i + 1}`).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test('Command palette keeps autofocus on the search field', async ({ page }) => {
    await openApp(page);
    await page.keyboard.press('Control+k');
    const dialog = page.getByRole('dialog', { name: 'Command Palette' });
    await expect(dialog).toBeVisible();
    await expect(page.getByRole('combobox', { name: 'Cerca comando' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
  });

  test('range inputs show a visible focus ring', async ({ page }) => {
    await openApp(page);
    const slider = page.locator('input[type="range"]').first();
    await slider.focus();
    await page.keyboard.press('Shift+Tab');
    await page.keyboard.press('Tab');
    await expect(slider).toBeFocused();
    const outline = await slider.evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(outline).not.toBe('none');
  });

  test('prefers-reduced-motion disables UI transitions', async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await openApp(page);
    const duration = await page
      .locator('#hdr-export')
      .evaluate((el) => getComputedStyle(el).transitionDuration);
    expect(parseFloat(duration)).toBeLessThan(0.01);
  });
});

test.describe('Responsive header', () => {
  const viewports = [
    { width: 360, height: 740 },
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
  ];

  for (const vp of viewports) {
    test(`workspace buttons are visible, uncovered and clickable at ${vp.width}x${vp.height}`, async ({ page }) => {
      await page.setViewportSize(vp);
      await openApp(page);
      const nav = page.getByRole('navigation', { name: 'Workspace' });

      for (const name of WORKSPACES) {
        const btn = nav.getByRole('button', { name });
        await expect(btn).toBeVisible();
        const box = await btn.boundingBox();
        expect(box, `${name} bounding box`).not.toBeNull();
        const { x, y, width, height } = box!;
        expect(x).toBeGreaterThanOrEqual(0);
        expect(x + width).toBeLessThanOrEqual(vp.width);
        const hit = await btn.evaluate(
          (el, p) => {
            const top = document.elementFromPoint(p.x, p.y);
            return !!top && (top === el || el.contains(top));
          },
          { x: x + width / 2, y: y + height / 2 }
        );
        expect(hit, `${name} is covered by another element`).toBe(true);
        await btn.click();
        await expect(btn).toHaveAttribute('aria-current', 'page');
      }

      // No horizontal overflow of the page and no overlapping header controls.
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth
      );
      expect(overflow).toBeLessThanOrEqual(0);
      const overlaps = await page.evaluate(() => {
        const header = document.querySelector('header');
        if (!header) return ['no header'];
        const els = Array.from(header.querySelectorAll<HTMLElement>('button, a, select')).filter(
          (el) => el.getClientRects().length > 0
        );
        const found: string[] = [];
        for (let i = 0; i < els.length; i += 1) {
          for (let j = i + 1; j < els.length; j += 1) {
            const a = els[i].getBoundingClientRect();
            const b = els[j].getBoundingClientRect();
            const w = Math.min(a.right, b.right) - Math.max(a.left, b.left);
            const h = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
            if (w > 1 && h > 1) {
              found.push(`${els[i].getAttribute('aria-label') ?? els[i].textContent} x ${els[j].getAttribute('aria-label') ?? els[j].textContent}`);
            }
          }
        }
        return found;
      });
      expect(overlaps).toEqual([]);
    });
  }

  test('overflow menu at 390 px: aria-expanded, Escape closes, focus returns', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await openApp(page);
    const trigger = page.getByRole('button', { name: 'Altre azioni' });
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await trigger.click();
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    const menu = page.getByRole('menu', { name: 'Altre azioni' });
    await expect(menu).toBeVisible();
    await expect(menu.getByRole('menuitem').first()).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Escape');
    await expect(menu).toHaveCount(0);
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');
    await expect(trigger).toBeFocused();

    // A menu item opens a dialog, which returns focus to the trigger when closed.
    await trigger.click();
    await menu.getByRole('menuitem', { name: /Template/ }).click();
    const dialog = page.getByRole('dialog', { name: /Galleria Template/ });
    await expect(dialog).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toBeFocused();
  });

  test('the desktop header at 1440 px does not show the overflow menu', async ({ page }) => {
    await openApp(page);
    await expect(page.getByRole('button', { name: 'Altre azioni' })).toBeHidden();
    await expect(page.locator('#hdr-templates')).toBeVisible();
  });
});
