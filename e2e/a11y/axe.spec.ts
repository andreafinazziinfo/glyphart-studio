import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { callApi, expectState, nextFrames, openStudio } from '../helpers/studio';
import { png } from '../helpers/png';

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

/**
 * TD-024 (4): axe cannot judge colours in forced-colors mode (the browser swaps the author colours for system
 * colours), so the contrast is measured on computed styles: every visible text node inside `root` must reach
 * 4.5:1 against the first opaque background found going up the tree (Canvas when none), and every enabled
 * control needs a visible border. Returns the failing elements; the scenarios assert it is empty.
 */
async function forcedColorsFailures(page: Page, root: string): Promise<string[]> {
  return page.evaluate((rootSelector) => {
    const parse = (c: string): [number, number, number, number] | null => {
      const m = c.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
      return [p[0], p[1], p[2], p[3] ?? 1];
    };
    const lum = ([r, g, b]: number[]) => {
      const f = (v: number) => {
        const x = v / 255;
        return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
    };
    const canvasColor = (): number[] => {
      const probe = document.createElement('div');
      probe.style.backgroundColor = 'Canvas';
      document.body.appendChild(probe);
      const c = parse(getComputedStyle(probe).backgroundColor) ?? [255, 255, 255, 1];
      probe.remove();
      return c;
    };
    // Effective background: translucent layers (system colours can carry an alpha) are composited over what is behind them.
    const bgOf = (el: Element): number[] => {
      const layers: [number, number, number, number][] = [];
      for (let n: Element | null = el; n; n = n.parentElement) {
        const c = parse(getComputedStyle(n).backgroundColor);
        if (c && c[3] > 0) layers.push(c);
        if (c && c[3] > 0.99) break;
      }
      let acc = canvasColor();
      for (const [r, g, b, a] of layers.reverse()) acc = [r * a + acc[0] * (1 - a), g * a + acc[1] * (1 - a), b * a + acc[2] * (1 - a), 1];
      return acc;
    };
    const out: string[] = [];
    const roots = Array.from(document.querySelectorAll(rootSelector));
    if (roots.length === 0) return [`root not found: ${rootSelector}`];
    for (const r of roots) {
      const walker = document.createTreeWalker(r, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const el = n.parentElement;
        if (!el || !n.textContent?.trim() || el.getClientRects().length === 0) continue;
        const fg = parse(getComputedStyle(el).color);
        if (!fg) continue;
        const a = lum(fg);
        const b = lum(bgOf(el));
        const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        if (ratio < 4.5) out.push(`contrast ${ratio.toFixed(2)} :: ${el.tagName.toLowerCase()} "${n.textContent.trim().slice(0, 30)}"`);
      }
      for (const el of Array.from(r.querySelectorAll<HTMLElement>('button, a[href], select, input'))) {
        if (el.getClientRects().length === 0 || (el as HTMLButtonElement).disabled || el.classList.contains('hidden')) continue;
        const cs = getComputedStyle(el);
        const border = cs.borderTopStyle !== 'none' && parseFloat(cs.borderTopWidth) > 0 && !/rgba\(0, 0, 0, 0\)/.test(cs.borderTopColor);
        const ownBg = parse(cs.backgroundColor);
        // A link may rely on its underline/colour; buttons, selects and inputs need an edge.
        if (!border && el.tagName !== 'A' && !(ownBg && ownBg[3] > 0.99)) {
          out.push(`no visible edge :: ${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 30)}"`);
        }
      }
    }
    return out;
  }, root);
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

  test('inspector: Project tab with two scenes and a variable (Piano v10 F4)', async ({ page }) => {
    const scene = (id: string, name: string, cfg: Record<string, unknown>) => ({
      id, name, config: { ...cfg, playing: false }, timeline: { duration: 4, keyframes: [] }, sceneObjects: [],
      bindings: {}, transition: { kind: 'fade', duration: 1 },
    });
    const project = {
      format: 'glyphart-multiscene', version: '7.0', name: 'A11y', savedAt: 1, activeScene: 0,
      variables: [{ name: 'accent', type: 'color', value: '#ff00aa' }, { name: 'amount', type: 'number', value: 1 }],
      scenes: [scene('a', 'Intro', { scene: 'sdf_torus' }), scene('b', 'Outro', { scene: 'topo_waves' })],
      paint: null, nodeGraph: null,
    };
    await callApi(page, 'loadGlyphProject', JSON.stringify(project));
    await page.getByRole('tablist', { name: 'Sezioni ispettore' }).getByRole('tab', { name: 'Progetto' }).click();
    await expect(page.getByRole('list', { name: 'Elenco delle scene' })).toBeVisible();
    // Reorder controls, a reordered list and a variable with two linked fields are part of the scan.
    await page.getByRole('button', { name: 'Sposta giu la scena Intro' }).click();
    await expect(page.getByText('La scena Intro e ora la numero 2 di 2')).toBeAttached();
    const link = page.getByRole('combobox', { name: 'Collega un campo della scena a amount' });
    await link.selectOption('glow');
    await link.selectOption('bloom');
    await expect(page.getByRole('list', { name: 'Campi collegati a amount' }).getByRole('listitem')).toHaveCount(2);
    await scan(page, 'inspector-project');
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

/**
 * Piano v10 Q12 / TD-024: the views added after the first axe pass: Community tab, Paint import, cost estimator HUD,
 * heavy-export notice, API export banner and the runtime-error fallback. Every scenario below has an EMPTY baseline.
 */
const GALLERY_BASE = 'https://raw.githubusercontent.com/andreafinazziinfo/glyphart-gallery/main/';
const COMMUNITY_WORK = {
  format: 'glyphart-project',
  version: '5.0',
  name: 'Remote work',
  savedAt: 1,
  config: { scene: 'topo_waves', kineticText: 'COMMUNITY REMIX', customShader: { enabled: true, code: 'void main(){ gl_FragColor = vec4(1.0); }' } },
  timeline: { duration: 6, keyframes: [] },
  sceneObjects: [],
  paint: null,
  nodeGraph: null,
};
const COMMUNITY_INDEX = {
  format: 'glyphart-gallery-index',
  version: 1,
  items: [
    { id: 'neon-waves', name: 'Neon waves', author: 'octocat', path: 'works/neon-waves.glyph', tags: ['neon'], license: 'CC0-1.0' },
    { id: 'plain', name: 'Plain work', path: 'works/plain.glyph' },
  ],
};

async function mockCommunity(page: Page, files: Record<string, unknown>) {
  await page.route('https://raw.githubusercontent.com/**', async (route) => {
    const url = route.request().url();
    const key = url.startsWith(GALLERY_BASE) ? url.slice(GALLERY_BASE.length) : '';
    if (key in files) {
      await route.fulfill({
        status: 200,
        headers: { 'content-type': 'text/plain; charset=utf-8', 'access-control-allow-origin': '*' },
        body: JSON.stringify(files[key]),
      });
    } else {
      await route.fulfill({ status: 404, headers: { 'access-control-allow-origin': '*' }, body: '404: Not Found' });
    }
  });
}

async function openCommunity(page: Page, galleryName = 'Galleria', tabName = 'Community') {
  await page.keyboard.press('g');
  const dialog = page.getByRole('dialog', { name: galleryName, exact: true });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('tab', { name: tabName }).click();
  return dialog;
}

/** Heavy config: every post effect on plus six layers, so the HUD is "heavy" even at the 1280x720 canvas CI renders (14.4 ms vs the 12 ms limit). */
const EXPENSIVE_CONFIG = {
  playing: false,
  renderStyle: 'braille_dots',
  bloom: 1,
  trails: 0.9,
  rgbSplit: 1,
  glitch: 1,
  particles: 1,
  edgeDetection: true,
  pbrEnvironment: true,
  cellSize: 6,
  layers: ['sdf_torus', 'fluid_swirl', 'curl_aurora', 'sdf_torus', 'fluid_swirl', 'curl_aurora'].map((scene, i) => ({
    id: `q12-${i}`,
    name: scene,
    enabled: true,
    scene,
    opacity: 0.8,
    blendMode: 'screen',
    scale: 1,
    speed: 1,
  })),
};

const ANS_FILE = { name: 'art.ans', mimeType: 'text/plain', buffer: Buffer.from('\x1b[38;2;255;0;0mHELLO\x1b[0m\n\x1b[44m  \x1b[0m') };

async function loadDepthPhoto(page: Page) {
  await callApi(page, 'setConfig', { scene: 'media_upload', playing: false });
  await page.locator('input[type="file"][accept="image/*,video/*"]').setInputFiles({
    name: 'photo.png',
    mimeType: 'image/png',
    buffer: png(16, 9, (x, y) => [x * 15, y * 28, 128]),
  });
  await expect(page.getByRole('slider', { name: /Intensità parallasse/ })).toBeVisible();
}

async function showHud(page: Page) {
  test.setTimeout(120_000); // heavy config on a 2560x1440 viewport: SwiftShader on CI needs well over the default 45 s
  await page.setViewportSize({ width: 2560, height: 1440 }); // the estimate scales with the canvas size (CI keeps it at 1280x720)
  // Keep rendering until the HUD has seen the new canvas size (an idle engine does not report telemetry).
  await callApi(page, 'setConfig', { ...EXPENSIVE_CONFIG, playing: true });
  // The HUD is on by default; only toggle it when a previous step switched it off.
  const toggle = page.locator('header').getByRole('button', { name: /Telemetria GPU|GPU telemetry/i });
  if ((await toggle.getAttribute('aria-pressed')) !== 'true') await toggle.click();
  const badge = page.getByTestId('perf-estimate');
  await expect(badge).toBeVisible({ timeout: 20_000 });
  await expect(badge).toHaveAttribute('data-band', 'heavy', { timeout: 30_000 });
  await callApi(page, 'setConfig', { playing: false });
  await page.waitForTimeout(1_500); // let the UI transitions that follow the resize settle: axe reads mid-transition colours otherwise
  return badge;
}

async function openHeavyNotice(page: Page) {
  await showHud(page); // large canvas + expensive config: the export estimate reads the same telemetry
  await callApi(page, 'setKeyframes', [], 60); // a 60 s timeline adds a 60 s duration option
  await page.locator('#hdr-export').click();
  const dialog = page.getByRole('dialog', { name: /Export Center/ });
  await expect(dialog).toBeVisible();
  const longest = await dialog.getByLabel(/Durata esportazione|Export duration/).locator('option').last().getAttribute('value');
  await dialog.getByLabel(/Durata esportazione|Export duration/).selectOption(longest!);
  await dialog.getByLabel(/Fotogrammi al secondo|Frames per second/).selectOption('60');
  await dialog.getByRole('button', { name: /^MP4/ }).click();
  await expect(page.getByTestId('heavy-export-notice')).toBeVisible();
  return dialog;
}

async function startApiExport(page: Page) {
  await page.evaluate(() => {
    const api = (window as unknown as { __GLYPHART__: { exportPngSequence(o: unknown): Promise<unknown> } }).__GLYPHART__;
    (window as unknown as { __apiExport: Promise<unknown> }).__apiExport = api.exportPngSequence({ durationSec: 20, fps: 30 }).catch(() => null);
  });
  const banner = page.getByTestId('api-export-banner');
  await expect(banner).toBeVisible({ timeout: 20_000 });
  return banner;
}

test.describe('axe-core ratchet: Piano v10 Q12 views', () => {
  test.use({ serviceWorkers: 'block' });
  test.beforeEach(async ({ page }) => {
    await openStudio(page);
    await callApi(page, 'setConfig', { playing: false });
    await nextFrames(page, 3);
  });

  test('Community tab: list', async ({ page }) => {
    await mockCommunity(page, { 'index.json': COMMUNITY_INDEX, 'works/neon-waves.glyph': COMMUNITY_WORK });
    const dialog = await openCommunity(page);
    await expect(dialog.getByRole('list', { name: 'Lavori della community' }).getByRole('listitem')).toHaveCount(2);
    await scan(page, 'community-list');
  });

  test('Community tab: error state', async ({ page }) => {
    await mockCommunity(page, { 'index.json': { format: 'nope', version: 1, items: [] } });
    const dialog = await openCommunity(page);
    await expect(dialog.getByText(/non valido: rifiutato/)).toBeVisible();
    await scan(page, 'community-error');
  });

  test('Community tab: empty state', async ({ page }) => {
    await mockCommunity(page, { 'index.json': { format: 'glyphart-gallery-index', version: 1, items: [] } });
    const dialog = await openCommunity(page);
    await expect(dialog.getByText('Nessun lavoro nella galleria della community.')).toBeVisible();
    await scan(page, 'community-empty');
  });

  test('Community tab: after the remix action (status toast)', async ({ page }) => {
    await mockCommunity(page, { 'index.json': COMMUNITY_INDEX, 'works/neon-waves.glyph': COMMUNITY_WORK });
    const dialog = await openCommunity(page);
    await dialog.getByRole('button', { name: 'Remix Neon waves' }).click();
    await expect(dialog).toBeHidden();
    await expect(page.getByText('Shader GLSL dal link non attivato')).toBeVisible();
    await scan(page, 'community-remix-toast');
  });

  test('Paint import: success notice', async ({ page }) => {
    await callApi(page, 'setWorkspace', 'paint');
    await expect(page.getByRole('application', { name: /Canvas Paint/ })).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('paint-import-input').setInputFiles(ANS_FILE);
    await expect(page.getByText(/Importato art\.ans/)).toBeVisible();
    await scan(page, 'paint-import-done');
  });

  test('Paint import: error notice', async ({ page }) => {
    await callApi(page, 'setWorkspace', 'paint');
    await expect(page.getByRole('application', { name: /Canvas Paint/ })).toBeVisible({ timeout: 15_000 });
    await page.getByTestId('paint-import-input').setInputFiles({ name: 'bad.xp', mimeType: 'application/octet-stream', buffer: Buffer.from('not gzip') });
    await expect(page.getByText(/File non riconosciuto o danneggiato|non può decomprimere|non puo decomprimere/)).toBeVisible();
    await scan(page, 'paint-import-error');
  });

  test('Image depth panel: strength, motion and the estimated-depth state', async ({ page }) => {
    await loadDepthPhoto(page);
    await page.getByRole('slider', { name: /Intensità parallasse/ }).fill('0.6');
    await expect(page.getByRole('combobox', { name: 'Movimento' })).toBeVisible();
    await scan(page, 'depth-panel');
  });

  test('Image depth panel: refused depth map notice', async ({ page }) => {
    await loadDepthPhoto(page);
    await page.getByRole('slider', { name: /Intensità parallasse/ }).fill('0.6');
    await page.locator('input[type="file"][aria-label="Carica mappa di profondità"]').setInputFiles({
      name: 'tall.png',
      mimeType: 'image/png',
      buffer: png(9, 16, () => [128, 128, 128]),
    });
    await expect(page.getByRole('status').filter({ hasText: /stesse proporzioni/ })).toBeVisible();
    await scan(page, 'depth-panel-notice');
  });

  test('cost estimator HUD with an expensive config', async ({ page }) => {
    await showHud(page);
    await scan(page, 'hud-perf-estimate');
  });

  test('Export Center: heavy-export notice', async ({ page }) => {
    await openHeavyNotice(page);
    await scan(page, 'export-heavy-notice');
  });

  test('API export banner while an export runs', async ({ page }) => {
    const banner = await startApiExport(page);
    await scan(page, 'api-export-banner');
    await banner.getByRole('button', { name: 'Annulla' }).click();
    await expect(banner).toBeHidden({ timeout: 30_000 });
  });

  test('runtime error fallback (stale chunk, reload guard already used)', async ({ page }) => {
    page.on('pageerror', () => {});
    await page.waitForLoadState('networkidle');
    // The loop guard allows one automatic reload per minute: pretend it was just used, so the failure surfaces.
    await page.evaluate(() => sessionStorage.setItem('glyphart:chunkReloadAt', String(Date.now())));
    await page.route(/\/assets\/ExportModal-.*\.js/, (route) => route.abort());
    await page.locator('#hdr-export').click();
    await expect(page.getByRole('button', { name: 'Ricarica Studio' })).toBeVisible({ timeout: 15_000 });
    await scan(page, 'error-boundary-fallback');
  });
});

test.describe('axe-core ratchet: Piano v10 Q12 views (English UI)', () => {
  test.use({ locale: 'en-US', serviceWorkers: 'block' });
  test.beforeEach(async ({ page }) => {
    await openStudio(page);
    await expect(page.locator('html')).toHaveAttribute('lang', 'en');
    await callApi(page, 'setConfig', { playing: false });
    await nextFrames(page, 3);
  });

  test('en: Community tab', async ({ page }) => {
    await mockCommunity(page, { 'index.json': COMMUNITY_INDEX, 'works/neon-waves.glyph': COMMUNITY_WORK });
    const dialog = await openCommunity(page, 'Gallery');
    await expect(dialog.getByRole('list', { name: 'Community works' })).toBeVisible();
    await scan(page, 'en-community-list');
  });

  test('en: heavy-export notice', async ({ page }) => {
    await openHeavyNotice(page);
    await scan(page, 'en-export-heavy-notice');
  });
});

/**
 * Forced colors (TD-024 item 4): for each new view, axe without the colour rules plus a computed-style measurement
 * (see forcedColorsFailures), in both colour schemes, because the system palette changes with them.
 */
test.describe('axe-core ratchet: forced colors on the Piano v10 Q12 views', () => {
  test.use({ serviceWorkers: 'block' });
  for (const scheme of ['dark', 'light'] as const) {
    test.describe(`colorScheme ${scheme}`, () => {
      test.beforeEach(async ({ page }) => {
        await page.emulateMedia({ forcedColors: 'active', colorScheme: scheme });
        await openStudio(page);
        await callApi(page, 'setConfig', { playing: false });
        await nextFrames(page, 3);
      });
      const check = async (page: Page, name: string, root: string) => {
        await scan(page, `forced-colors-${scheme}-${name}`, { disableRules: ['color-contrast'] });
        expect(await forcedColorsFailures(page, root), `forced-colors (${scheme}) measurement on "${name}"`).toEqual([]);
      };

      test('Community tab', async ({ page }) => {
        await mockCommunity(page, { 'index.json': COMMUNITY_INDEX, 'works/neon-waves.glyph': COMMUNITY_WORK });
        const dialog = await openCommunity(page);
        await expect(dialog.getByRole('list', { name: 'Lavori della community' })).toBeVisible();
        await check(page, 'community', '[role="dialog"]');
      });

      test('Community tab error state', async ({ page }) => {
        await mockCommunity(page, { 'index.json': { format: 'nope', version: 1, items: [] } });
        const dialog = await openCommunity(page);
        await expect(dialog.getByText(/non valido: rifiutato/)).toBeVisible();
        await check(page, 'community-error', '[role="dialog"]');
      });

      test('Paint import notice', async ({ page }) => {
        await callApi(page, 'setWorkspace', 'paint');
        await expect(page.getByRole('application', { name: /Canvas Paint/ })).toBeVisible({ timeout: 15_000 });
        await page.getByTestId('paint-import-input').setInputFiles({ name: 'bad.xp', mimeType: 'application/octet-stream', buffer: Buffer.from('not gzip') });
        const notice = page.getByText(/File non riconosciuto o danneggiato|non puo decomprimere|non può decomprimere/);
        await expect(notice).toBeVisible();
        await check(page, 'paint-import-error', '[aria-live]');
      });

      test('cost estimator HUD', async ({ page }) => {
        const badge = await showHud(page);
        await check(page, 'hud', 'main');
        await expect(badge).toBeVisible();
      });

      test('heavy-export notice', async ({ page }) => {
        await openHeavyNotice(page);
        await check(page, 'heavy-export', '[data-testid="heavy-export-notice"]');
      });

      test('API export banner', async ({ page }) => {
        const banner = await startApiExport(page);
        await check(page, 'api-banner', '[data-testid="api-export-banner"]');
        await banner.getByRole('button', { name: 'Annulla' }).click();
        await expect(banner).toBeHidden({ timeout: 30_000 });
      });
    });
  }
});
