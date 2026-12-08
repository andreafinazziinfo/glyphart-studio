import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { callApi, expectState, nextFrames, openStudio } from '../helpers/studio';

/**
 * Accessibility ratchet (TD-013). The app has known critical/serious violations today, so this suite does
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

async function scan(page: Page, scenario: string) {
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice']).analyze();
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
});
