import { expect, test, type Page } from '@playwright/test';
import { callApi, expectState, openStudio, pauseRendering } from './helpers/studio';

/**
 * Community gallery (Piano v9 N2): the gallery repository is mocked with route interception on its
 * real URL, so the page's CSP still decides whether the request may leave (it must, for exactly this
 * origin). A remote work is remixed from its URL through the untrusted import path.
 */
const BASE = 'https://raw.githubusercontent.com/andreafinazziinfo/glyphart-gallery/main/';

const REMOTE_WORK = {
  format: 'glyphart-project',
  version: '5.0',
  name: 'Remote work',
  savedAt: 1,
  config: {
    scene: 'topo_waves',
    kineticText: 'COMMUNITY REMIX',
    customShader: { enabled: true, code: 'void main(){ gl_FragColor = vec4(1.0); }' },
  },
  timeline: { duration: 6, keyframes: [] },
  sceneObjects: [],
  paint: null,
  nodeGraph: null,
};

const INDEX = {
  format: 'glyphart-gallery-index',
  version: 1,
  items: [
    { id: 'neon-waves', name: 'Neon waves', author: 'octocat', path: 'works/neon-waves.glyph', thumbnail: 'javascript:alert(1)', tags: ['neon'] },
    { id: 'evil', name: '<img src=x onerror=alert(1)>', path: 'https://evil.example/x.glyph' },
    { id: 'html', name: 'Html thumb', path: 'works/html.glyph', thumbnail: 'data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==' },
  ],
};

async function mockGallery(page: Page, files: Record<string, unknown>): Promise<string[]> {
  const requested: string[] = [];
  await page.route('https://raw.githubusercontent.com/**', async (route) => {
    const url = route.request().url();
    requested.push(url);
    const key = url.startsWith(BASE) ? url.slice(BASE.length) : '';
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
  return requested;
}

async function openCommunityTab(page: Page) {
  await page.keyboard.press('g');
  const dialog = page.getByRole('dialog', { name: 'Galleria', exact: true });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('tab', { name: 'Community' }).click();
  return dialog;
}

test.describe('community gallery (Piano v9 N2)', () => {
  test('remix of a community work from its URL: validated, attributed, shader not enabled', async ({ page }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    const cspViolations: string[] = [];
    page.on('console', (msg) => {
      if (/Content Security Policy/i.test(msg.text())) cspViolations.push(msg.text());
    });
    const requested = await mockGallery(page, { 'index.json': INDEX, 'works/neon-waves.glyph': REMOTE_WORK });

    await openStudio(page);
    await pauseRendering(page);
    expect(requested).toEqual([]); // nothing is fetched before the Community tab is opened

    const dialog = await openCommunityTab(page);
    const list = dialog.getByRole('list', { name: 'Lavori della community' });
    await expect(list.getByRole('listitem')).toHaveCount(2);
    await expect(list.getByText('di octocat')).toBeVisible();
    // Hostile thumbnails never reach an <img>; the markup name is shown as text.
    await expect(dialog.locator('img[src^="javascript:"], img[src^="data:text"]')).toHaveCount(0);

    await list.getByRole('button', { name: 'Remix Neon waves' }).click();
    await expect(dialog).toBeHidden();

    await expectState(page, (s) => s.config.kineticText, 'COMMUNITY REMIX');
    await expectState(page, (s) => s.config.customShader.enabled, false);
    await expectState(page, (s) => s.timelineDuration, 6);
    const exported = await callApi<{ remixOf?: unknown; name: string }>(page, 'exportGlyphProject');
    expect(exported.remixOf).toEqual({ source: 'gallery', id: 'neon-waves', name: 'Neon waves' });
    await expect(page.getByText('Shader GLSL dal link non attivato')).toBeVisible();

    expect(requested).toEqual([`${BASE}index.json`, `${BASE}works/neon-waves.glyph`]);
    expect(cspViolations).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('a hostile or missing index is refused with a message and the studio stays usable', async ({ page }) => {
    await mockGallery(page, { 'index.json': { format: 'nope', version: 1, items: INDEX.items } });
    await openStudio(page);
    await pauseRendering(page);
    const dialog = await openCommunityTab(page);
    await expect(dialog.getByText(/non valido: rifiutato/)).toBeVisible();
    await expect(dialog.getByRole('list', { name: 'Lavori della community' })).toHaveCount(0);

    await page.unroute('https://raw.githubusercontent.com/**');
    await mockGallery(page, {});
    await dialog.getByRole('button', { name: 'Riprova' }).click();
    await expect(dialog.getByText('La galleria della community non è ancora disponibile.')).toBeVisible();

    await page.keyboard.press('Escape');
    await callApi(page, 'setConfig', { kineticText: 'STILL ALIVE' });
    await expectState(page, (s) => s.config.kineticText, 'STILL ALIVE');
  });
});
