import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { callApi, expectState, getState, nextFrames, openStudio } from './helpers/studio';
import { png } from './helpers/png';

/**
 * API 5.8.0 (ADR-030) on real WebGL and the real browser decoder: the cell-grid JSON matches the TXT of the
 * same frame, a timeline frame is rendered and the live state restored, and a depth map sent as base64 is
 * decoded, shown in the panel and removed, without any network request.
 */
test.setTimeout(240_000);

const PHOTO = png(96, 54, (x, y) => {
  if ((x - 48) ** 2 + (y - 27) ** 2 < 12 ** 2) return [235, 235, 220];
  const v = 30 + Math.round((y / 53) * 70) + (x % 8 < 4 ? 40 : 0);
  return [v, v, v + 20];
});
const DEPTH = png(48, 27, (x, y) => {
  const near = (x - 24) ** 2 + (y - 13.5) ** 2 < 6 ** 2 ? 255 : 30;
  return [near, near, near];
});
/** Legal header and chunk list, image data that is not zlib: only the real decoder can tell. */
const BROKEN = (() => {
  const out = Buffer.from(DEPTH);
  out.fill(0xff, out.indexOf('IDAT') + 4, out.length - 16);
  return out;
})();

type Outcome = { ok: true; value: unknown } | { ok: false; error: string };

async function attempt(page: Page, method: string, ...args: unknown[]): Promise<Outcome> {
  return page.evaluate(
    async ([m, a]) => {
      const api = (window as unknown as { __GLYPHART__: Record<string, (...x: unknown[]) => unknown> }).__GLYPHART__;
      try {
        return { ok: true as const, value: await api[m as string](...(a as unknown[])) };
      } catch (err) {
        return { ok: false as const, error: err instanceof Error ? err.message : String(err) };
      }
    },
    [method, args] as const
  );
}

async function value<T>(page: Page, method: string, ...args: unknown[]): Promise<T> {
  const out = await attempt(page, method, ...args);
  if (!out.ok) throw new Error(`${method}: ${out.error}`);
  return out.value as T;
}

async function loadPhoto(page: Page) {
  await openStudio(page);
  await callApi(page, 'setConfig', { scene: 'media_upload', playing: false, trails: 0, temporalSmooth: 0, cellSize: 8 });
  await expectState(page, (s) => s.config.scene, 'media_upload');
  await page.locator('input[type="file"][accept="image/*,video/*"]').setInputFiles({ name: 'private-photo.png', mimeType: 'image/png', buffer: PHOTO });
  await expect(page.getByRole('slider', { name: /Intensità parallasse/ })).toBeVisible();
}

/** One `tools/call` against the real stdio MCP server. */
async function mcpTool(name: string, args: Record<string, unknown>, env: Record<string, string>): Promise<Record<string, unknown>> {
  const child = spawn(process.execPath, [path.resolve('packages/mcp-bridge/server.mjs')], {
    stdio: ['pipe', 'pipe', 'ignore'],
    env: { ...process.env, ...env },
  });
  try {
    const line = await new Promise<string>((resolve, reject) => {
      let out = '';
      child.on('error', reject);
      child.on('exit', () => reject(new Error('the MCP server exited without an answer')));
      child.stdout.on('data', (d: Buffer) => {
        out += d.toString();
        if (out.includes('\n')) resolve(out.slice(0, out.indexOf('\n')));
      });
      child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } })}\n`);
    });
    const res = JSON.parse(line) as { result: { content: { text: string }[] } };
    return JSON.parse(res.result.content[0].text) as Record<string, unknown>;
  } finally {
    child.kill();
  }
}

test.describe('automation API: cell grid and depth map (API 5.8.0)', () => {
  test('captureCellGridJson: current frame equals captureTxt; a timeline frame is rendered and the state restored', async ({ page }) => {
    await loadPhoto(page);
    const both = await page.evaluate(async () => {
      const api = (window as unknown as { __GLYPHART__: Record<string, () => Promise<string>> }).__GLYPHART__;
      return { json: await api.captureCellGridJson(), txt: await api.captureTxt() };
    });
    const doc = JSON.parse(both.json) as { format: string; version: number; cols: number; rows: number; chars: string[]; fg: string[] };
    expect(doc).toMatchObject({ format: 'glyphart-cell-grid', version: 1 });
    expect(doc.chars.join('\n')).toBe(both.txt);
    expect(doc.fg).toHaveLength(doc.cols * doc.rows);

    await callApi(page, 'setConfig', { depthParallax: 1 });
    await expectState(page, (s) => s.config.depthParallax, 1);
    const before = (await getState(page)).config;
    const first = await value<string>(page, 'captureCellGridJson', { frame: 0, fps: 4 });
    const later = await value<string>(page, 'captureCellGridJson', { frame: 5, fps: 4 });
    expect(JSON.parse(later)).toMatchObject({ format: 'glyphart-cell-grid', cols: doc.cols, rows: doc.rows });
    expect(later, 'the parallax must have moved between frame 0 and frame 5').not.toBe(first);
    expect((await getState(page)).config).toEqual(before);
    expect(await value<{ busy: boolean }>(page, 'getExportStatus')).toMatchObject({ busy: false });

    const refused = await attempt(page, 'captureCellGridJson', { frame: 600, fps: 60 });
    expect(refused).toMatchObject({ ok: false, error: expect.stringMatching(/^\[EXPORT_INVALID_OPTIONS\]/) });
  });

  test('timeline frame: the same request gives the same JSON whatever the live preview drew before (ADR-029)', async ({ page }) => {
    await openStudio(page);
    await callApi(page, 'setConfig', { scene: 'ribbons', playing: true, trails: 0.8, cellSize: 8 });
    await expectState(page, (s) => s.config.trails, 0.8);
    const first = await value<string>(page, 'captureCellGridJson', { frame: 4, fps: 12 });
    await nextFrames(page, 12); // the preview moves on and fills its trails
    expect(await value<string>(page, 'captureCellGridJson', { frame: 4, fps: 12 })).toBe(first);
    expect(await value<string>(page, 'captureCellGridJson', { frame: 40, fps: 12 })).not.toBe(first);
  });

  test('setDepthMap: decodes a base64 PNG, shows it in the panel, refuses bad input, clears; no network', async ({ page }) => {
    await loadPhoto(page);
    await page.getByRole('slider', { name: /Intensità parallasse/ }).fill('0.8');
    await expectState(page, (s) => s.config.depthParallax, 0.8);
    const status = await value<Record<string, unknown>>(page, 'getDepthStatus');
    expect(status).toMatchObject({ hasSource: true, source: { width: 96, height: 54 }, kind: 'heuristic', active: true, depthParallax: 0.8 });
    expect(JSON.stringify(status)).not.toContain('private-photo');

    const requests: string[] = [];
    page.on('request', (r) => {
      if (!/^(blob|data):/.test(r.url())) requests.push(r.url());
    });
    const flat = await value<string>(page, 'captureCellGridJson', { frame: 2, fps: 4 });
    expect(await value(page, 'setDepthMap', `data:image/png;base64,${DEPTH.toString('base64')}`)).toMatchObject({ kind: 'map' });
    await expect(page.getByText('Mappa di profondità: API')).toBeVisible();
    expect(await value<string>(page, 'captureCellGridJson', { frame: 2, fps: 4 }), 'the map must change the frame').not.toBe(flat);

    // The chunk allowlist must accept what the browser itself writes (the usual way a script makes a map).
    const fromCanvas = await page.evaluate(() => {
      const c = document.createElement('canvas');
      c.width = 96;
      c.height = 54;
      const ctx = c.getContext('2d')!;
      ctx.fillStyle = '#888';
      ctx.fillRect(20, 10, 40, 30);
      return c.toDataURL('image/png');
    });
    expect(await value(page, 'setDepthMap', fromCanvas)).toMatchObject({ kind: 'map' });

    const refusals: Array<[unknown, RegExp]> = [
      [BROKEN.toString('base64'), /^\[DEPTH_DECODE_FAILED\]/],
      [png(27, 48, () => [9, 9, 9]).toString('base64'), /^\[DEPTH_ASPECT_MISMATCH\]/],
      ['https://example.com/depth.png', /^\[DEPTH_INVALID_IMAGE\]/],
      [`data:image/svg+xml;base64,${Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>').toString('base64')}`, /^\[DEPTH_INVALID_IMAGE\]/],
    ];
    for (const [input, error] of refusals) {
      expect(await attempt(page, 'setDepthMap', input)).toMatchObject({ ok: false, error: expect.stringMatching(error) });
    }
    await expect(page.getByText('Mappa di profondità: API')).toBeVisible(); // a refusal keeps the previous map

    expect(await value(page, 'setDepthMap', null)).toMatchObject({ kind: 'heuristic' });
    await expect(page.getByText(/Profondità stimata/)).toBeVisible();
    const origin = new URL(page.url()).origin;
    expect(requests.filter((u) => !u.startsWith(origin))).toEqual([]);
  });

  test('full chain: MCP server -> relay -> this tab, for the grid file and the depth map', async ({ page }) => {
    const { startLiveRelay } = (await import('../packages/mcp-bridge/live-relay.mjs')) as {
      startLiveRelay: (o?: object) => Promise<{ port: number; token: string; close: () => Promise<void> }>;
    };
    const relay = await startLiveRelay({ port: 0 });
    const dir = mkdtempSync(path.join(tmpdir(), 'glyphart-cells-e2e-'));
    try {
      await loadPhoto(page);
      await page.locator('header').getByRole('button', { name: /AI Copilot|Copilot/i }).first().click();
      await page.getByRole('dialog').getByRole('tab', { name: 'Live MCP' }).click();
      await page.getByLabel(/Relay WebSocket URL/).fill(`ws://127.0.0.1:${relay.port}`);
      await page.getByTestId('relay-token-input').fill(relay.token);
      await page.getByRole('button', { name: /Connetti a Live MCP Relay/i }).click();
      await expect(page.getByText('Connesso', { exact: true })).toBeVisible({ timeout: 10_000 });

      const env = { GLYPHART_RELAY_TOKEN: relay.token, GLYPHART_EXPORT_DIR: dir };
      const port = relay.port;
      const cells = await mcpTool('live_studio_capture_cells', { port }, env);
      expect(cells).toMatchObject({ ok: true, format: 'glyphart-cell-grid' });
      expect(readFileSync(String(cells.path), 'utf8')).toBe(await value<string>(page, 'captureCellGridJson'));
      expect(await mcpTool('live_studio_capture_cells', { port, frame: 3, fps: 4 }, env)).toMatchObject({ ok: true, cols: cells.cols });

      const set = await mcpTool('live_studio_depth_map', { port, action: 'set', pngBase64: DEPTH.toString('base64') }, env);
      expect(set).toMatchObject({ ok: true, result: { kind: 'map' } });
      const broken = await mcpTool('live_studio_depth_map', { port, action: 'set', pngBase64: BROKEN.toString('base64') }, env);
      expect(broken).toMatchObject({ ok: false, error: expect.stringMatching(/^\[DEPTH_DECODE_FAILED\]/) });
      expect(await mcpTool('live_studio_depth_map', { port, action: 'status' }, env)).toMatchObject({ ok: true, result: { kind: 'map' } });
      expect(await mcpTool('live_studio_depth_map', { port, action: 'clear' }, env)).toMatchObject({ ok: true, result: { kind: 'heuristic' } });
    } finally {
      await relay.close();
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
