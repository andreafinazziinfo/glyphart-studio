import { expect, test, type Page } from '@playwright/test';
import { waitForApi } from './helpers/studio';

/**
 * Security hardening E2E (audit "Fase 0"): the built app must run under the strict CSP in
 * index.html without violations, #preset links must not auto-activate GLSL, XSS payloads must be
 * neutralised, and the Live MCP panel must connect to a relay only with the correct token.
 */

const b64 = (obj: unknown): string => Buffer.from(JSON.stringify(obj), 'utf8').toString('base64');

async function collectViolations(page: Page): Promise<string[]> {
  const violations: string[] = [];
  page.on('console', (msg) => {
    const t = msg.text();
    if (/Content Security Policy|Refused to/i.test(t)) violations.push(t);
  });
  await page.addInitScript(() => {
    (window as unknown as { __csp: string[] }).__csp = [];
    document.addEventListener('securitypolicyviolation', (e) => {
      (window as unknown as { __csp: string[] }).__csp.push(`${e.violatedDirective} ${e.blockedURI}`);
    });
  });
  return violations;
}

const readCsp = (page: Page) =>
  page.evaluate(() => (window as unknown as { __csp: string[] }).__csp);

test.describe('security hardening', () => {
  test('ships a strict CSP meta and runs the whole studio without any CSP violation', async ({ page }) => {
    const violations = await collectViolations(page);
    const pageErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));

    await page.goto('/', { waitUntil: 'networkidle' });
    const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content');
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).not.toMatch(/script-src[^;]*unsafe-inline/);
    expect(csp).not.toMatch(/script-src[^;]*unsafe-eval(?!')/);
    // Piano v10 Q9 (TD-045): no inline styles either
    expect(csp).toMatch(/style-src 'self'(;|$)/);
    expect(csp).not.toMatch(/unsafe-inline|unsafe-hashes/);

    await expect(page.locator('main canvas').first()).toBeVisible();
    await waitForApi(page);

    // exercise GLSL compile, 3D scene, wasm instantiate (Draco path) + blob worker under the CSP
    const runtime = await page.evaluate(async () => {
      const api = window.__GLYPHART__!;
      api.selectSculpture('wolf_lowpoly');
      const shader = api.setGlslShader(
        'void mainImage(out vec4 f, in vec2 p){ f = vec4(0.2,0.4,0.8,1.0); }',
        true
      );
      const wasm = await WebAssembly.instantiate(
        new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0])
      ).then(() => true, () => false);
      const blobWorker = await new Promise<boolean>((resolve) => {
        try {
          const url = URL.createObjectURL(new Blob(['postMessage(1)'], { type: 'text/javascript' }));
          const w = new Worker(url);
          w.onmessage = () => resolve(true);
          w.onerror = () => resolve(false);
        } catch {
          resolve(false);
        }
      });
      const dataFetch = await fetch('data:text/plain;base64,aGk=').then((r) => r.text()).catch(() => 'ERR');
      return { shaderOk: shader.ok, wasm, blobWorker, dataFetch };
    });
    expect(runtime).toEqual({ shaderOk: true, wasm: true, blobWorker: true, dataFetch: 'hi' });

    // open the AI Copilot drawer (ws / fetch targets live there)
    await page.locator('header').getByRole('button', { name: /AI Copilot|Copilot/i }).first().click();
    await expect(page.getByText(/Live MCP/i).first()).toBeVisible();

    // an injected inline <script> must be blocked by the CSP (and reported as a violation): Trusted
    // Types refuse the script text first (require-trusted-types-for), script-src would refuse it next
    await page.addScriptTag({ content: 'window.__inlineRan = true' }).catch(() => undefined);
    await page.waitForTimeout(100);
    expect(await page.evaluate(() => (window as unknown as { __inlineRan?: boolean }).__inlineRan)).toBeUndefined();
    expect(await readCsp(page)).toEqual(expect.arrayContaining([expect.stringMatching(/^(script-src|require-trusted-types-for)/)]));

    // Node Graph (the former inline <style> consumer, TD-045): its theme now comes from a stylesheet
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.__GLYPHART__!.setWorkspace('nodes'));
    await expect(page.locator('.glyphart-node-flow .react-flow__node').first()).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.glyphart-node-flow .react-flow__handle.glyphart-handle').first()).toHaveCSS('border-radius', '999px');
    await expect(page.locator('.glyphart-node-flow .react-flow__controls')).toHaveCSS('border-radius', '12px');
    expect((await readCsp(page)).filter((v) => !/^(script-src|require-trusted-types-for)/.test(v))).toEqual([]);

    // an injected inline <style> and a parsed style="" attribute must be blocked (style-src 'self')
    const styleProbe = await page.evaluate(async () => {
      const el = document.createElement('style');
      el.textContent = 'body{letter-spacing:7px}';
      document.head.appendChild(el);
      const host = document.createElement('div');
      host.setAttribute('style', 'letter-spacing: 9px');
      document.body.appendChild(host);
      await new Promise((r) => setTimeout(r, 50));
      const result = { inlineStyle: getComputedStyle(document.body).letterSpacing, styleAttr: getComputedStyle(host).letterSpacing };
      el.remove();
      host.remove();
      return result;
    });
    expect(styleProbe).toEqual({ inlineStyle: 'normal', styleAttr: 'normal' });
    expect(await readCsp(page)).toEqual(
      expect.arrayContaining([expect.stringMatching(/^style-src-elem/), expect.stringMatching(/^style-src-attr/)])
    );

    // only the deliberate inline-script and inline-style probes may have produced a violation
    const unexpected = violations.filter((v) => !/inline script|script-src|TrustedScript|trusted-types|inline style|style-src/i.test(v));
    expect(unexpected).toEqual([]);
    expect(pageErrors).toEqual([]);
  });

  test('#preset link: XSS payloads are neutralised and custom GLSL needs an explicit click', async ({ page }) => {
    const evilShader = 'void mainImage(out vec4 f, in vec2 p){ f = vec4(1.0,0.0,0.0,1.0); }';
    const hash = b64({
      scene: '</title><script>window.__pwned=1</script>',
      kineticText: '</script><img src=x onerror="window.__pwned=2">',
      colors: ['"><img src=x onerror="window.__pwned=3">', '#fff', '#fff', '#fff'],
      customShader: { enabled: true, code: evilShader },
    });
    const pageErrors: string[] = [];
    page.on('pageerror', (e) => pageErrors.push(e.message));
    await page.goto(`/#preset=${hash}`, { waitUntil: 'networkidle' });
    await expect(page.locator('main canvas').first()).toBeVisible();

    const banner = page.getByTestId('pending-shader-banner');
    await expect(banner).toBeVisible();
    await waitForApi(page);
    const state = await page.evaluate(() => {
      const s = window.__GLYPHART__!.getState();
      return {
        pwned: (window as unknown as { __pwned?: number }).__pwned ?? null,
        scene: s.config.scene,
        enabled: s.config.customShader.enabled,
        codeIsDefault: !s.config.customShader.code.includes('vec4(1.0,0.0,0.0,1.0)'),
        colors: s.config.colors,
      };
    });
    expect(state.pwned).toBeNull();
    expect(state.scene).toBe('humanoid_3d'); // invalid scene fell back to the default
    expect(state.enabled).toBe(false);
    expect(state.codeIsDefault).toBe(true);
    expect(state.colors[0]).toMatch(/^#[0-9a-f]{6}$/i);

    await banner.getByRole('button', { name: 'Attiva' }).click();
    await expect(banner).toBeHidden();
    const enabled = await page.evaluate(() => {
      const s = window.__GLYPHART__!.getState();
      return s.config.customShader.enabled && s.config.customShader.code.includes('vec4(1.0,0.0,0.0,1.0)');
    });
    expect(enabled).toBe(true);
    expect(pageErrors).toEqual([]);
  });

  test('postMessage RPC: same-origin answered with an explicit target origin; opaque/foreign origin ignored', async ({ page }) => {
    // The opaque-origin probe below is a srcdoc iframe, a Trusted Types sink: this test is about the
    // RPC origin check, so it serves the page without the Trusted Types directives (enforced elsewhere,
    // see csp-trusted-types.spec.ts).
    await page.route('**/*', async (route) => {
      if (route.request().resourceType() !== 'document') return route.fallback();
      const response = await route.fetch();
      const body = (await response.text()).replace(/; require-trusted-types-for 'script'; trusted-types [^"]*/, '');
      return route.fulfill({ response, body });
    });
    await page.goto('/', { waitUntil: 'networkidle' });
    // The postMessage bridge installs with the automation API chunk (Piano v9 M6): wait for it.
    await waitForApi(page);
    const result = await page.evaluate(async () => {
      const replies: Array<{ origin: string; data: { ok: boolean } }> = [];
      window.addEventListener('message', (e) => {
        if (e.data && e.data.type === 'glyphart:result') replies.push({ origin: e.origin, data: e.data });
      });
      window.postMessage({ type: 'glyphart:call', id: 'same', method: 'listCapabilities', args: [] }, window.location.origin);
      // sandboxed iframe -> opaque ("null") origin
      const frame = document.createElement('iframe');
      frame.setAttribute('sandbox', 'allow-scripts');
      frame.srcdoc = `<script>parent.postMessage({type:'glyphart:call',id:'evil',method:'getState',args:[]},'*')<` + `/script>`;
      document.body.appendChild(frame);
      await new Promise((r) => setTimeout(r, 800));
      return replies.map((r) => ({ id: (r.data as unknown as { id: string }).id, ok: r.data.ok }));
    });
    expect(result.filter((r) => r.id === 'same')).toHaveLength(1);
    expect(result.filter((r) => r.id === 'evil')).toHaveLength(0);
  });

  test('Live MCP panel connects to the relay only with the right token', async ({ page }) => {
    const relayMod = (await import('../packages/mcp-bridge/live-relay.mjs')) as {
      startLiveRelay: (o?: object) => Promise<{ port: number; token: string; close: () => Promise<void>; getStatus: () => { connectedClients: number } }>;
    };
    const relay = await relayMod.startLiveRelay({ port: 0 });
    try {
      await page.goto('/', { waitUntil: 'networkidle' });
      await page.locator('header').getByRole('button', { name: /AI Copilot|Copilot/i }).first().click();
      await page.getByRole('dialog').getByRole('tab', { name: 'Live MCP' }).click();
      await page.getByLabel(/Relay WebSocket URL/).fill(`ws://127.0.0.1:${relay.port}`);

      // wrong token -> relay refuses (401), panel shows an error, no client registered
      await page.getByTestId('relay-token-input').fill('0'.repeat(48));
      await page.getByRole('button', { name: /Connetti a Live MCP Relay/i }).click();
      await expect(page.getByText(/Offline \/ Errore/)).toBeVisible({ timeout: 10_000 });
      expect(relay.getStatus().connectedClients).toBe(0);

      // correct token -> connected and the relay can drive the tab
      await page.getByTestId('relay-token-input').fill(relay.token);
      await page.getByRole('button', { name: /Connetti a Live MCP Relay/i }).click();
      await expect(page.getByText('Connesso', { exact: true })).toBeVisible({ timeout: 10_000 });
      expect(relay.getStatus().connectedClients).toBe(1);

      const res = await fetch(`http://127.0.0.1:${relay.port}/rpc`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${relay.token}` },
        body: JSON.stringify({ method: 'getState' }),
      });
      const json = (await res.json()) as { ok: boolean; result?: { config?: { scene?: string } } };
      expect(json.ok).toBe(true);
      expect(json.result?.config?.scene).toBeTruthy();
    } finally {
      await relay.close();
    }
  });
});
