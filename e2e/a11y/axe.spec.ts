import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { callApi, expectState, nextFrames, openStudio } from '../helpers/studio';

/**
 * Accessibility ratchet (TD-013, extended in TD-024 to open modals, every workspace state and error states). The app has known critical/serious violations today, so this suite does
 * NOT demand zero: it fails only when a critical/serious violation appears that is not in baseline.json
 * (rule id + CSS target + scenario). Fixing violations never fails the build; re-run with
 *   UPDATE_A11Y=1 npx playwright test e2e/a11y
 * after a fix to shrink the baseline (the ratchet only ever tightens). Counts are printed per scenario.
 */
const BASELINE_FILE = path.join(import.meta.dirname, 'baseline.json');
const UPDATE = process.env.UPDATE_A11Y === '1';
const BLOCKING = new Set(['critical', 'serious']);

type Baseline = Record<string, string[]>;
const baseline: Baseline = existsSync(BASELINE_FILE) ? JSON.parse(readFileSync(BASELINE_FILE, 'utf8')) : {};
const observed: Baseline = {};

async function scan(page: Page, scenario: string, options: { disableRules?: string[] } = {}) {
  const results = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'])
    .disableRules(options.disableRules ?? [])
    .analyze();
  const blocking = results.violations.filter((v) => v.impact && BLOCKING.has(v.impact));
  const keys = new Set<string>();
  const counts = { critical: 0, serious: 0, moderate: 0, minor: 0 };
  for (const v of results.violations) {
    if (v.impact) counts[v.impact] += v.nodes.length;
  }
  for (const v of blocking) {
    for (const n of v.nodes) keys.add(`${v.id} :: ${v.impact} :: ${n.target.join(' ')}`);
  }
  observed[scenario] = [...keys].sort();
  console.log(
    `[a11y] ${scenario.padEnd(22)} critical=${counts.critical} serious=${counts.serious} moderate=${counts.moderate} minor=${counts.minor}`
  );
  if (UPDATE) return;
  const known = new Set(baseline[scenario] ?? []);
  const fresh = [...keys].filter((k) => !known.has(k));
  expect(fresh, `NEW critical/serious a11y violations in "${scenario}":\n${fresh.join('\n')}`).toEqual([]);
}

test.describe.configure({ mode: 'serial' });
test.afterAll(() => {
  if (UPDATE) writeFileSync(BASELINE_FILE, JSON.stringify(observed, null, 2) + '\n');
});

test.describe('axe-core ratchet', () => {
  test.beforeEach(async ({ page }) => {
    await openStudio(page);
    await callApi(page, 'setConfig', { playing: false });
    await nextFrames(page, 3);
  });

  test('main view (3D Studio)', async ({ page }) => {
    await scan(page, 'main');
  });

  test('workspace: Node Graph', async ({ page }) => {
    await callApi(page, 'setWorkspace', 'nodes');
    await expect(page.locator('.react-flow__node').first()).toBeVisible({ timeout: 15_000 });
    await scan(page, 'workspace-nodes');
  });

  test('workspace: Paint Pro', async ({ page }) => {
    await callApi(page, 'setWorkspace', 'paint');
    await expect(page.locator('canvas.cursor-crosshair').first()).toBeVisible({ timeout: 15_000 });
    await scan(page, 'workspace-paint');
  });

  test('workspace: GLSL Lab', async ({ page }) => {
    await callApi(page, 'setWorkspace', 'glsl');
    await expect(page.getByLabel('Editor codice GLSL')).toBeVisible({ timeout: 15_000 });
    await expectState(page, (s) => s.workspace, 'glsl');
    await scan(page, 'workspace-glsl');
  });

  test('modal: Export Center', async ({ page }) => {
    await page.locator('header').getByRole('button', { name: /Esporta/i }).click();
    await expect(page.getByText(/Broadcast & Pro Export Center/i)).toBeVisible();
    await scan(page, 'modal-export');
  });

  test('modal: Template gallery', async ({ page }) => {
    await page.locator('header').getByRole('button', { name: /Templates?/i }).first().click();
    await expect(page.getByRole('dialog', { name: /Galleria Template/ })).toBeVisible();
    await scan(page, 'modal-templates');
  });

  test('modal: Gallery (my works + featured)', async ({ page }) => {
    await page.locator('header').getByRole('button', { name: 'Galleria', exact: true }).click();
    const dialog = page.getByRole('dialog', { name: 'Galleria', exact: true });
    await expect(dialog).toBeVisible();
    await scan(page, 'modal-gallery');
    await dialog.getByRole('tab', { name: /In evidenza/ }).click();
    await expect(dialog.getByRole('list', { name: 'Lavori in evidenza' })).toBeVisible();
    await scan(page, 'modal-gallery-featured');
    await dialog.getByRole('button', { name: 'Salva nella galleria' }).click();
    await expect(page.getByRole('dialog', { name: 'Salva nella galleria' })).toBeVisible();
    await scan(page, 'modal-gallery-save-dialog');
  });

  test('modal: Command palette', async ({ page }) => {
    await page.keyboard.press('Control+k');
    await expect(page.getByLabel('Cerca comando')).toBeVisible();
    await scan(page, 'modal-command-palette');
  });
  test('modal: Asset library', async ({ page }) => {
    await page.keyboard.press('a');
    await expect(page.getByRole('dialog', { name: /Libreria Asset/ })).toBeVisible();
    await scan(page, 'modal-assets');
  });

  test('modal: AI Copilot', async ({ page }) => {
    await page.locator('#hdr-copilot').click();
    await expect(page.getByRole('dialog', { name: /Copilot/i })).toBeVisible();
    await scan(page, 'modal-copilot');
  });

  test('modal: Export Center, terminal and code tabs', async ({ page }) => {
    await page.locator('#hdr-export').click();
    const dialog = page.getByRole('dialog', { name: /Export Center/ });
    await expect(dialog).toBeVisible();
    await dialog.getByRole('tab', { name: /ANSI 24-Bit/ }).click();
    await scan(page, 'modal-export-terminal');
    await dialog.getByRole('tab', { name: /React/ }).click();
    await scan(page, 'modal-export-react');
  });

  test('main view: Inspector style tab and split view', async ({ page }) => {
    await callApi(page, 'setConfig', { splitView: true });
    await page.getByRole('tablist', { name: 'Sezioni ispettore' }).getByRole('tab', { name: 'Stile' }).click();
    await scan(page, 'main-inspector-style');
  });

  test('main view: timeline expanded with keyframes', async ({ page }) => {
    await page.getByRole('button', { name: /^KF: aggiungi keyframe/ }).click();
    await expectState(page, (st) => st.keyframes.length, 1);
    await page.getByRole('button', { name: /Tracks/ }).click();
    await expect(page.getByRole('button', { name: /^Keyframe .* traccia camera/ }).first()).toBeVisible();
    await scan(page, 'timeline-expanded');
  });

  test('main view: scene description region', async ({ page }) => {
    await page.getByRole('button', { name: 'Descrivi la scena' }).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('region', { name: 'Descrizione della scena' })).toBeVisible();
    await scan(page, 'scene-description');
  });

  test('3D builder with a selected object', async ({ page }) => {
    await callApi(page, 'setConfig', { scene: 'model_3d' });
    await page.getByRole('button', { name: 'Sphere', exact: true }).click();
    await expectState(page, (s) => s.sceneObjects.length, 1);
    await expect(page.getByRole('slider', { name: 'Pos X' })).toBeVisible();
    await scan(page, 'builder-object');
  });

  test('workspace: Node Graph with an LFO node', async ({ page }) => {
    await callApi(page, 'setWorkspace', 'nodes');
    await expect(page.locator('.react-flow__node').first()).toBeVisible({ timeout: 15_000 });
    await page.getByRole('button', { name: /Nodo LFO/ }).click();
    await expect(page.getByRole('button', { name: /Nodo LFO/ })).toContainText('1/3');
    await scan(page, 'nodes-lfo');
  });

  test('workspace: Paint after a keyboard stroke', async ({ page }) => {
    await callApi(page, 'setWorkspace', 'paint');
    const canvas = page.getByRole('application', { name: /Canvas Paint/ });
    await expect(canvas).toBeVisible({ timeout: 15_000 });
    await canvas.focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.press('Space');
    await scan(page, 'paint-stroke');
  });

  test('error state: GLSL compile error', async ({ page }) => {
    await callApi(page, 'setWorkspace', 'glsl');
    await expect(page.getByLabel('Editor codice GLSL')).toBeVisible({ timeout: 15_000 });
    await callApi(page, 'setGlslShader', 'void mainImage(out vec4 c, in vec2 p){ c = vec4(undefined_symbol); }', true);
    await expect(page.getByRole('alert').filter({ hasText: /Errore di compilazione GLSL/ })).toBeVisible({ timeout: 15_000 });
    await scan(page, 'error-glsl-compile');
  });

  test('error state: assertive toast (webcam unavailable)', async ({ page }) => {
    await callApi(page, 'setConfig', { scene: 'media_upload' });
    await page.getByRole('button', { name: /Attiva Webcam Live/ }).click();
    await expect(page.locator('.top-14[aria-live="assertive"]')).toBeVisible({ timeout: 15_000 });
    await scan(page, 'error-toast');
  });

  test('forced colors: main view', async ({ page }) => {
    await page.emulateMedia({ forcedColors: 'active' });
    // axe compares the author colours, which the browser replaces with system colours in this mode.
    await scan(page, 'forced-colors-main', { disableRules: ['color-contrast'] });
  });
});

test.describe('axe-core ratchet: failures that depend on blocked requests', () => {
  // The service worker would answer the chunk request itself and bypass page.route().
  test.use({ serviceWorkers: 'block' });

  test('error state: export failure inside the Export Center', async ({ page }) => {
    await openStudio(page);
    await callApi(page, 'setConfig', { playing: false });
    await page.route(/\/assets\/vendor-gif-/, (route) => route.abort('failed'));
    await page.locator('#hdr-export').click();
    const dialog = page.getByRole('dialog', { name: /Export Center/ });
    await dialog.getByRole('button', { name: /^GIF/ }).click();
    await expect(dialog.getByRole('alert').filter({ hasText: /Impossibile scaricare il codificatore/ })).toBeVisible({ timeout: 30_000 });
    await scan(page, 'error-export');
  });
});

/**
 * English UI (ADR-014): a few key views with the browser in en-US. New scenarios have no baseline entry, so they
 * must have zero critical/serious violations.
 */
test.describe('axe-core ratchet (English UI)', () => {
  test.use({ locale: 'en-US' });
  test.beforeEach(async ({ page }) => {
    await openStudio(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await callApi(page, 'setConfig', { playing: false });
    await nextFrames(page, 3);
  });

  test('en: main view', async ({ page }) => {
    await scan(page, 'en-main');
  });

  test('en: Export Center', async ({ page }) => {
    await page.locator('#hdr-export').click();
    await expect(page.getByRole('dialog', { name: /Export Center/ })).toBeVisible();
    await scan(page, 'en-modal-export');
  });

  test('en: Command palette', async ({ page }) => {
    await page.keyboard.press('Control+k');
    await expect(page.getByLabel('Search command')).toBeVisible();
    await scan(page, 'en-modal-command-palette');
  });

  test('en: Gallery', async ({ page }) => {
    await page.locator('header').getByRole('button', { name: 'Gallery', exact: true }).click();
    await expect(page.getByRole('dialog', { name: 'Gallery', exact: true })).toBeVisible();
    await scan(page, 'en-modal-gallery');
  });

  test('en: workspace Paint Pro', async ({ page }) => {
    await callApi(page, 'setWorkspace', 'paint');
    await expect(page.getByRole('toolbar', { name: 'Drawing tools' })).toBeVisible({ timeout: 15_000 });
    await scan(page, 'en-workspace-paint');
  });
});
