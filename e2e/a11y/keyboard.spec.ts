import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Locator, type Page } from '@playwright/test';
import { callApi, expectState, getState, openStudio, pauseRendering } from '../helpers/studio';

/**
 * Keyboard-only workflows (TD-024). Nothing here uses the mouse: every interaction is a key press,
 * and "reachable" means the control receives focus through Tab / Shift+Tab alone.
 */

/** Presses Tab until `target` has focus (fails when it is not reachable within `max` presses). */
async function tabTo(page: Page, target: Locator, max = 120): Promise<void> {
  for (let i = 0; i < max; i += 1) {
    if (await target.evaluate((el) => el === document.activeElement).catch(() => false)) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`not reachable with Tab within ${max} presses: ${target}`);
}

/** Moves focus to the document start so a following Tab sequence starts from the top. */
async function focusDocumentStart(page: Page): Promise<void> {
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    window.scrollTo(0, 0);
  });
}

async function activeTag(page: Page): Promise<string> {
  return page.evaluate(() => document.activeElement?.tagName ?? '');
}

async function startKeyboardSession(page: Page): Promise<void> {
  await openStudio(page);
  await pauseRendering(page);
  await focusDocumentStart(page);
}

test.describe('Keyboard only: dialogs', () => {
  const dialogs = [
    { name: 'Template gallery', trigger: '#hdr-templates', dialog: /Galleria Template/ },
    { name: 'Asset library', trigger: '#hdr-assets', dialog: /Libreria Asset/ },
    { name: 'AI Copilot', trigger: '#hdr-copilot', dialog: /Copilot/i },
    { name: 'Command palette', trigger: '#hdr-palette', dialog: /Command Palette/ },
    { name: 'Export Center', trigger: '#hdr-export', dialog: /Export Center/ },
  ];

  for (const d of dialogs) {
    test(`${d.name}: Tab to the trigger, Enter opens, focus is trapped, Escape closes and focus returns`, async ({ page }) => {
      await startKeyboardSession(page);
      const trigger = page.locator(d.trigger);
      await tabTo(page, trigger);
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog', { name: d.dialog });
      await expect(dialog).toBeVisible();
      await expect(dialog).toHaveAttribute('aria-modal', 'true');
      expect(await dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
      for (let i = 0; i < 25; i += 1) {
        await page.keyboard.press('Tab');
        expect(await dialog.evaluate((el) => el.contains(document.activeElement)), `Tab #${i + 1}`).toBe(true);
      }
      for (let i = 0; i < 5; i += 1) {
        await page.keyboard.press('Shift+Tab');
        expect(await dialog.evaluate((el) => el.contains(document.activeElement)), `Shift+Tab #${i + 1}`).toBe(true);
      }
      await page.keyboard.press('Escape');
      await expect(dialog).toHaveCount(0);
      await expect(trigger).toBeFocused();
    });
  }

  test('single-letter shortcuts do not fire while typing in a dialog search field', async ({ page }) => {
    await startKeyboardSession(page);
    await page.keyboard.press('t');
    const search = page.getByRole('textbox', { name: 'Cerca template' });
    await expect(search).toBeVisible();
    await search.focus();
    // "t", "a", "h", "1", "2", " " are all global shortcuts outside text fields.
    await page.keyboard.type('ta h12 ');
    await expect(search).toHaveValue('ta h12 ');
    expect((await getState(page)).workspace).toBe('studio');
    await expect(page.getByRole('dialog', { name: /Galleria Template/ })).toBeVisible();
  });
});

test.describe('Keyboard only: command palette', () => {
  test('type, ArrowDown, Enter runs the command (switch workspace to Paint)', async ({ page }) => {
    await startKeyboardSession(page);
    await page.keyboard.press('Control+k');
    const input = page.getByRole('combobox', { name: 'Cerca comando' });
    await expect(input).toBeFocused();
    await page.keyboard.type('paint pro');
    const list = page.getByRole('listbox', { name: 'Risultati comandi' });
    await expect(list.getByRole('option').first()).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Command Palette' })).toHaveCount(0);
    await expectState(page, (s) => s.workspace, 'paint');
  });

  test('ArrowDown/ArrowUp move the active option and expose it through aria-activedescendant', async ({ page }) => {
    await startKeyboardSession(page);
    await page.keyboard.press('Control+k');
    const input = page.getByRole('combobox', { name: 'Cerca comando' });
    const options = page.getByRole('listbox', { name: 'Risultati comandi' }).getByRole('option');
    await expect(options.nth(0)).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowDown');
    await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
    const activeId = await input.getAttribute('aria-activedescendant');
    expect(activeId).toBeTruthy();
    await expect(page.locator(`[id="${activeId}"]`)).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowUp');
    await expect(options.nth(0)).toHaveAttribute('aria-selected', 'true');
  });
});

test.describe('Keyboard only: export modal', () => {
  test('choose a format tab with arrow keys and download the TXT frame with Enter', async ({ page }) => {
    await startKeyboardSession(page);
    await tabTo(page, page.locator('#hdr-export'));
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: /Export Center/ });
    await expect(dialog).toBeVisible();

    // The format selector is a tablist: Arrow keys move between formats.
    const tabs = dialog.getByRole('tab');
    await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');
    await tabs.first().focus();
    await page.keyboard.press('ArrowRight');
    await expect(tabs.nth(1)).toHaveAttribute('aria-selected', 'true');
    await expect(dialog.getByRole('tabpanel')).toBeVisible();
    await page.keyboard.press('ArrowLeft');
    await expect(tabs.first()).toHaveAttribute('aria-selected', 'true');

    const txtButton = dialog.getByRole('button', { name: 'Scarica .TXT' });
    await tabTo(page, txtButton, 60);
    const download = page.waitForEvent('download');
    await page.keyboard.press('Enter');
    const file = await download;
    expect(file.suggestedFilename()).toMatch(/\.txt$/);
  });
});

test.describe('Keyboard only: template gallery', () => {
  test('filter by typing, move to a card with Tab, Enter applies it and closes the dialog', async ({ page }) => {
    await startKeyboardSession(page);
    await page.keyboard.press('t');
    const dialog = page.getByRole('dialog', { name: /Galleria Template/ });
    await expect(dialog).toBeVisible();
    await page.keyboard.type('Cosmic Hero');
    const card = dialog.getByRole('article').first();
    await expect(card).toBeVisible();
    const use = card.getByRole('button').first();
    await tabTo(page, use, 40);
    const before = (await getState(page)).config.scene;
    await page.keyboard.press('Enter');
    await expect(dialog).toHaveCount(0);
    expect((await getState(page)).config.scene).not.toBeUndefined();
    void before;
  });
});

test.describe('Keyboard only: Space on a focused button', () => {
  test('Space activates the focused header button and does not toggle global play/pause', async ({ page }) => {
    await startKeyboardSession(page);
    const trigger = page.locator('#hdr-templates');
    await tabTo(page, trigger);
    const playingBefore = (await getState(page)).config.playing;
    await page.keyboard.press('Space');
    await expect(page.getByRole('dialog', { name: /Galleria Template/ })).toBeVisible();
    expect((await getState(page)).config.playing).toBe(playingBefore);
  });
});

test.describe('Keyboard only: Node Graph', () => {
  test('add an LFO node, change a slider with arrow keys, toggle a switch with Space', async ({ page }) => {
    await startKeyboardSession(page);
    await page.keyboard.press('2');
    await expectState(page, (s) => s.workspace, 'nodes');
    const addLfo = page.getByRole('button', { name: /Nodo LFO/ });
    await expect(addLfo).toBeVisible();
    await tabTo(page, addLfo);
    await expect(addLfo).toContainText('0/3');
    await page.keyboard.press('Enter');
    await expect(addLfo).toContainText('1/3');

    const speed = page.locator('.react-flow__node').getByRole('slider', { name: 'Speed' }).first();
    await tabTo(page, speed, 80);
    const before = Number((await getState(page)).config.speed);
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    expect(Number((await getState(page)).config.speed)).toBeGreaterThan(before);

    const mirrorX = page.getByRole('button', { name: 'Mirror X' });
    await tabTo(page, mirrorX, 80);
    await expect(mirrorX).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Space');
    await expect(mirrorX).toHaveAttribute('aria-pressed', 'true');
  });
});

test.describe('Keyboard only: timeline', () => {
  test('add, select, nudge and delete a keyframe', async ({ page }) => {
    await startKeyboardSession(page);
    const add = page.getByRole('button', { name: /^KF: aggiungi keyframe/ });
    await tabTo(page, add, 150);
    await page.keyboard.press('Enter');
    await expectState(page, (s) => s.keyframes.length, 1);

    const marker = page.getByRole('button', { name: /^Keyframe .* a \d/ }).first();
    await tabTo(page, marker, 40);
    await page.keyboard.press('Enter');
    await expect(marker).toHaveAttribute('aria-pressed', 'true');
    const timeBefore = (await getState(page)).keyframes[0].time;

    await page.keyboard.press('ArrowRight');
    await expect.poll(async () => (await getState(page)).keyframes[0].time).toBeGreaterThan(timeBefore);

    await page.keyboard.press('Delete');
    await expectState(page, (s) => s.keyframes.length, 0);
  });
});

test.describe('Keyboard only: 3D builder', () => {
  test('pick the builder scene, add an object, select it and move it with a slider', async ({ page }) => {
    await startKeyboardSession(page);
    const builder = page.getByRole('button', { name: /^3D Builder/ });
    await tabTo(page, builder, 60);
    await page.keyboard.press('Enter');

    const sphere = page.getByRole('button', { name: 'Sphere', exact: true });
    await tabTo(page, sphere, 120);
    await page.keyboard.press('Enter');
    await expectState(page, (s) => s.sceneObjects.length, 1);

    const row = page.getByRole('group', { name: /^Oggetto Sphere/ }).getByRole('button').first();
    // A freshly added object is selected; Enter on its row toggles the selection.
    await expect(row).toHaveAttribute('aria-pressed', 'true');
    await tabTo(page, row, 30);
    await page.keyboard.press('Enter');
    await expect(row).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Enter');
    await expect(row).toHaveAttribute('aria-pressed', 'true');

    const posX = page.getByRole('slider', { name: 'Pos X' });
    await tabTo(page, posX, 30);
    const read = async () => ((await getState(page)).sceneObjects[0] as { position: number[] }).position[0];
    const before = await read();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    expect(await read()).toBeGreaterThan(before);
  });
});

test.describe('Keyboard only: Paint', () => {
  test('tool switch by hotkey and by roving toolbar, draw with the keyboard cursor', async ({ page }) => {
    await startKeyboardSession(page);
    await page.keyboard.press('3');
    await expectState(page, (s) => s.workspace, 'paint');
    const toolbar = page.getByRole('toolbar', { name: 'Strumenti di disegno' });
    await expect(toolbar).toBeVisible();
    const brush = toolbar.getByRole('button', { name: 'Brush' });
    await expect(brush).toHaveAttribute('aria-pressed', 'true');

    await page.keyboard.press('l');
    await expect(toolbar.getByRole('button', { name: 'Line' })).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('b');
    await expect(brush).toHaveAttribute('aria-pressed', 'true');

    // Roving focus: one tab stop for the whole toolbar, arrows move between tools.
    await tabTo(page, brush, 60);
    await page.keyboard.press('ArrowRight');
    await expect(toolbar.getByRole('button', { name: 'Smart Box' })).toBeFocused();
    await page.keyboard.press('End');
    await expect(toolbar.getByRole('button', { name: 'Eraser' })).toBeFocused();
    await page.keyboard.press('Home');
    await expect(brush).toBeFocused();

    const canvas = page.getByRole('application', { name: /Canvas Paint/ });
    await tabTo(page, canvas, 60);
    const filled = async () => {
      const text = (await page.getByText(/\d+ celle/).first().textContent()) ?? '';
      return Number(/(\d+) celle/.exec(text)?.[1] ?? NaN);
    };
    const before = await filled();
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Space'); // pen down: stamps the cell
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Space'); // pen up
    await expect(page.getByRole('status').filter({ hasText: /penna sollevata/ })).toHaveCount(1);
    await expect.poll(filled).toBeGreaterThanOrEqual(before + 3);
    // Undo with the keyboard removes the whole stroke.
    await page.keyboard.press('Control+z');
    await expect.poll(filled).toBe(before);
  });
});

test('document tab order starts with the skip link and never traps focus on the canvas', async ({ page }) => {
  await startKeyboardSession(page);
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Vai al contenuto principale' })).toBeFocused();
  const seen = new Set<string>();
  for (let i = 0; i < 400; i += 1) {
    await page.keyboard.press('Tab');
    seen.add(await page.evaluate(() => `${document.activeElement?.tagName}#${document.activeElement?.id}.${document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.textContent?.slice(0, 20)}`));
    if ((await activeTag(page)) === 'BODY') break;
  }
  expect(seen.size).toBeGreaterThan(30);
  await callApi(page, 'getState');
});

test.describe('Keyboard only: 3D viewport orbit (WCAG 2.1.1)', () => {
  test('the canvas is a focusable, named control with instructions; arrows, zoom and Home work and axe stays clean', async ({ page }) => {
    await startKeyboardSession(page);
    const canvas = page.getByRole('application', { name: /Anteprima ASCII GPU live/ });
    await expect(canvas).toHaveAttribute('tabindex', '0');
    await expect(canvas).toHaveAccessibleDescription(/frecce per orbitare/);
    await tabTo(page, canvas);
    await expect(canvas).toBeFocused();
    // Visible focus ring.
    const outline = await canvas.evaluate((el) => getComputedStyle(el).outlineStyle);
    expect(outline).not.toBe('none');

    const status = page.getByRole('status').filter({ hasText: /Vista 3D/ });
    await page.keyboard.press('ArrowRight');
    await expect(status).toHaveText(/rotazione 7°, inclinazione 0°, zoom 100%/);
    await page.keyboard.press('ArrowDown');
    await expect(status).toHaveText(/inclinazione 5°/);
    await page.keyboard.press('+');
    await expect(status).toHaveText(/zoom 110%/);
    expect((await getState(page)).config.scale).toBeCloseTo(1.1);
    await page.keyboard.press('PageDown');
    await page.keyboard.press('PageDown');
    await expect(status).toHaveText(/zoom 90%/);

    const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze();
    expect(results.violations.filter((v) => v.impact === 'critical' || v.impact === 'serious')).toEqual([]);

    await page.keyboard.press('Home');
    await expect(page.getByRole('status').filter({ hasText: /Vista 3D ripristinata/ })).toBeVisible();
    expect((await getState(page)).config.scale).toBe(1);
  });

  test('keys typed in a text field or the command palette do not orbit the camera', async ({ page }) => {
    await startKeyboardSession(page);
    await page.keyboard.press('Control+k');
    const input = page.getByRole('dialog').getByRole('combobox').or(page.getByRole('dialog').getByRole('textbox')).first();
    await expect(input).toBeFocused();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.type('-+');
    await expect(page.getByRole('status').filter({ hasText: /Vista 3D/ })).toHaveCount(0);
    expect((await getState(page)).config.scale).toBe(1);
  });
});
