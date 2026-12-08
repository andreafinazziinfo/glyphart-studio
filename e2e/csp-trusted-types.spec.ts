import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { callApi, expectState, openStudio, pauseRendering, trackPageErrors } from './helpers/studio';

/**
 * Piano v9 M8: CSP without generic `https:` and Trusted Types in report-only mode.
 *
 * GitHub Pages cannot send headers and browsers ignore a report-only policy in `<meta>`, so the
 * spec adds `Content-Security-Policy-Report-Only: require-trusted-types-for 'script'` to the HTML
 * response itself (page.route) and records every `securitypolicyviolation` event. The main flows
 * (3D + Draco worker, GLSL, Copilot, Asset Library, MP4/GIF export workers, service worker) must
 * produce none, enforced or reported.
 */

const FIXTURES = path.join(path.dirname(new URL(import.meta.url).pathname), 'fixtures');
const TT_REPORT_ONLY = "require-trusted-types-for 'script'; report-uri /__csp-report";
const MODEL_HOST = 'https://raw.githubusercontent.com';

interface Violation {
  directive: string;
  disposition: string;
  blocked: string;
  sample: string;
}

test.setTimeout(240_000);

async function withTrustedTypesReportOnly(page: Page): Promise<() => Promise<Violation[]>> {
  await page.route('**/*', async (route) => {
    const req = route.request();
    if (req.url().endsWith('/__csp-report')) return route.fulfill({ status: 204 });
    if (req.resourceType() !== 'document') return route.fallback();
    const response = await route.fetch();
    await route.fulfill({
      response,
      headers: { ...response.headers(), 'content-security-policy-report-only': TT_REPORT_ONLY },
    });
  });
  await page.addInitScript(() => {
    const w = window as unknown as { __violations: Violation[] };
    w.__violations = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      w.__violations.push({
        directive: e.effectiveDirective,
        disposition: e.disposition,
        blocked: e.blockedURI,
        sample: e.sample,
      });
    });
  });
  return () => page.evaluate(() => (window as unknown as { __violations: Violation[] }).__violations);
}

test.describe('CSP: exact origins and Trusted Types (report-only)', () => {
  test('the HTML really carries the report-only Trusted Types header in this spec', async ({ page }) => {
    await withTrustedTypesReportOnly(page);
    const seen: string[] = [];
    page.on('response', (r) => {
      if (r.request().resourceType() === 'document') seen.push(r.headers()['content-security-policy-report-only'] ?? '');
    });
    await openStudio(page);
    expect(seen[0]).toContain("require-trusted-types-for 'script'");
    // sanity: a raw innerHTML string is reported (proves the listener sees TT reports)
    const probe = await page.evaluate(() => {
      const div = document.createElement('div');
      div.innerHTML = '<b>x</b>';
      return div.textContent;
    });
    expect(probe).toBe('x'); // report-only: still allowed
    await expect
      .poll(async () => (await page.evaluate(() => (window as unknown as { __violations: Violation[] }).__violations)).map((v) => v.directive))
      .toContain('require-trusted-types-for');
  });

  test('main flows produce zero CSP and zero Trusted Types violations', async ({ page }) => {
    const violations = await withTrustedTypesReportOnly(page);
    const errors = trackPageErrors(page);
    await openStudio(page);

    // GLSL compile + built-in 3D sculpture (lazy three.js chunk)
    const shader = await callApi<{ ok: boolean }>(
      page,
      'setGlslShader',
      'void mainImage(out vec4 f, in vec2 p){ f = vec4(0.2,0.4,0.8,1.0); }',
      true
    );
    expect(shader.ok).toBe(true);
    await callApi(page, 'selectSculpture', 'wolf_lowpoly');
    await expectState(page, (s) => s.config.builtInSculpture, 'wolf_lowpoly');

    // Draco GLB: three's DRACOLoader starts a blob: worker (TT default policy)
    await page.locator('input[type="file"][accept*=".glb"]').first().setInputFiles(path.join(FIXTURES, 'tiny-pyramid-draco.glb'));
    await expect(page.getByTitle(/tiny-pyramid-draco/i)).toBeVisible({ timeout: 30_000 });

    // Copilot drawer (relay / LLM UI)
    await page.locator('header').getByRole('button', { name: /AI Copilot|Copilot/i }).first().click();
    await expect(page.getByText(/Live MCP/i).first()).toBeVisible();
    await page.keyboard.press('Escape');

    // captures + GIF export (vendor-gif) + MP4 export attempt (mediabunny may start a blob: worker)
    await pauseRendering(page);
    const png = await callApi<string | null>(page, 'capturePng');
    expect(png).toMatch(/^data:image\/png/);
    await callApi(page, 'setConfig', { scene: 'ribbons' });
    await page.locator('header').getByRole('button', { name: /Esporta/i }).click();
    await expect(page.getByText(/Broadcast & Pro Export Center/i)).toBeVisible();
    await page.locator('select', { has: page.locator('option', { hasText: /\d+ sec/ }) }).selectOption({ label: '2 sec' });
    await page.locator('select', { has: page.locator('option', { hasText: /FPS/ }) }).selectOption({ label: '24 FPS' });
    const [gif] = await Promise.all([
      page.waitForEvent('download', { timeout: 150_000 }),
      page.getByRole('button', { name: /^GIF/ }).click(),
    ]);
    expect(gif.suggestedFilename()).toMatch(/\.gif$/);
    const mediaLoaded = page.waitForResponse(/\/assets\/vendor-media-/, { timeout: 60_000 }).catch(() => null);
    await page.getByRole('button', { name: /^MP4 H\.264/ }).click();
    await mediaLoaded;
    await page.waitForTimeout(3000); // let mediabunny spin up its worker

    // service worker registration (window 'load') has happened by now
    await expect.poll(() => page.evaluate(async () => Boolean(await navigator.serviceWorker.getRegistration()))).toBe(true);

    expect(await violations()).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('remote models: listed host allowed, any other host blocked by CSP and explained in the UI', async ({ page }) => {
    const violations = await withTrustedTypesReportOnly(page);
    const glb = readFileSync(path.join(FIXTURES, 'tiny-pyramid.glb'));
    let modelHostHits = 0;
    await page.route(`${MODEL_HOST}/**`, (route) => {
      modelHostHits += 1;
      return route.fulfill({
        status: 200,
        body: glb,
        headers: { 'content-type': 'model/gltf-binary', 'access-control-allow-origin': '*' },
      });
    });
    let evilHits = 0;
    await page.route('https://evil.example/**', (route) => {
      evilHits += 1;
      return route.fulfill({ status: 200, body: 'x', headers: { 'access-control-allow-origin': '*' } });
    });
    await openStudio(page);

    // direct probes of the policy (fetch = connect-src, Image = img-src)
    const probe = await page.evaluate(async (host) => {
      const ok = (u: string) => fetch(u).then((r) => r.ok, () => false);
      const img = (u: string) =>
        new Promise<boolean>((resolve) => {
          const i = new Image();
          i.onload = () => resolve(true);
          i.onerror = () => resolve(false);
          i.src = u;
        });
      return {
        modelHost: await ok(`${host}/KhronosGroup/x/tiny.glb`),
        evil: await ok('https://evil.example/model.glb'),
        evilImg: await img('https://evil.example/t.png'),
      };
    }, MODEL_HOST);
    expect(probe).toEqual({ modelHost: true, evil: false, evilImg: false });
    expect(evilHits).toBe(0);
    const blocked = (await violations()).filter((v) => v.disposition === 'enforce');
    expect(blocked.map((v) => `${v.directive} ${v.blocked}`).sort()).toEqual([
      'connect-src https://evil.example/model.glb',
      'img-src https://evil.example/t.png',
    ]);

    // Asset Library: a non-listed host gets a clear message and no request
    await page.locator('#hdr-assets').click();
    await page.getByRole('tab', { name: /Catalogo .GLB Online/i }).click();
    const urlInput = page.getByLabel('URL del modello GLB');
    await urlInput.fill('https://evil.example/model.glb');
    await page.getByRole('button', { name: 'Carica da URL' }).click();
    await expect(page.getByText(/Host non consentito dalla Content Security Policy/)).toBeVisible();
    expect(evilHits).toBe(0);

    // ...and the listed host loads the model
    await urlInput.fill(`${MODEL_HOST}/KhronosGroup/glTF-Sample-Assets/main/Models/tiny-pyramid.glb`);
    await page.getByRole('button', { name: 'Carica da URL' }).click();
    await expectState(page, (s) => s.config.scene, 'model_3d', 30_000);
    expect(modelHostHits).toBeGreaterThanOrEqual(2);
  });
});
