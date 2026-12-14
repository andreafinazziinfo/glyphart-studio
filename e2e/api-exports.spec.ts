import { expect, test, type Page } from '@playwright/test';
import { callApi, expectState, openStudio } from './helpers/studio';
import { PNG_SIGNATURE, readStoredZip } from './helpers/formats';

/**
 * API 5.7.0 exports (Piano v9 N4) on real WebGL (SwiftShader): the automation API renders through
 * the Export Center pipeline and returns the file in base64 chunks. Also the TD-051 ready signal.
 */
test.setTimeout(180_000);

interface ExportMeta {
  exportId: string;
  format: string;
  mimeType: string;
  fileName: string;
  bytes: number;
  chunkCount: number;
  frames: number;
  transparent: boolean;
  blobUrl: string | null;
}

/** Runs an export method in the page and reassembles the chunks (the same calls the relay forwards). */
async function exportAndRead(page: Page, method: string, options: Record<string, unknown>) {
  const out = await page.evaluate(
    async ([m, o]) => {
      const api = (window as unknown as { __GLYPHART__: Record<string, (...a: unknown[]) => Promise<unknown>> }).__GLYPHART__;
      try {
        const meta = (await api[m](o)) as ExportMeta;
        const chunks: string[] = [];
        for (let i = 0; i < meta.chunkCount; i++) {
          chunks.push(((await api.readExportChunk(meta.exportId, i)) as { base64: string }).base64);
        }
        return { ok: true as const, meta, chunks };
      } catch (err) {
        return { ok: false as const, error: err instanceof Error ? err.message : String(err) };
      }
    },
    [method, options] as const
  );
  if (!out.ok) return out;
  return { ...out, bytes: Buffer.concat(out.chunks.map((c) => Buffer.from(c, 'base64'))) };
}

async function prepare(page: Page) {
  await openStudio(page);
  await callApi(page, 'setConfig', { scene: 'ribbons', playing: false });
  await expectState(page, (s) => s.config.scene, 'ribbons');
}

test.describe('automation API exports (API 5.7.0)', () => {
  test('ready signal: window.__GLYPHART_READY__ resolves with the installed API (TD-051)', async ({ page }) => {
    await page.goto('/');
    const info = await page.evaluate(async () => {
      const w = window as unknown as { __GLYPHART_READY__?: Promise<{ version: string }>; __GLYPHART__?: unknown };
      const api = await w.__GLYPHART_READY__;
      return { version: api?.version, same: api === w.__GLYPHART__ };
    });
    expect(info).toEqual({ version: '5.7.0', same: true });
  });

  test('embedded in a same-origin iframe: the parent gets glyphart:ready and a call sent on load is answered', async ({ page }) => {
    await page.route('**/__embed-test.html', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: `<!doctype html><html><body><script>
          window.__log = [];
          addEventListener('message', (e) => window.__log.push(e.data));
          const f = document.createElement('iframe');
          f.style.width = '800px'; f.style.height = '600px';
          // Sent on load, before the lazily installed bridge exists: must be buffered, not lost.
          f.onload = () => f.contentWindow.postMessage({ type: 'glyphart:call', id: 'early', method: 'getExportStatus', args: [] }, location.origin);
          f.src = '/';
          document.body.appendChild(f);
        </script></body></html>`,
      })
    );
    await page.goto('/__embed-test.html');
    await expect
      .poll(async () => page.evaluate(() => (window as unknown as { __log: Array<{ type: string; id?: string }> }).__log.map((m) => m.id ?? m.type)), {
        timeout: 30_000,
      })
      .toEqual(expect.arrayContaining(['glyphart:ready', 'early']));
    const log = await page.evaluate(() => (window as unknown as { __log: Array<Record<string, unknown>> }).__log);
    expect(log.find((m) => m.type === 'glyphart:ready')).toMatchObject({ version: '5.7.0' });
    expect(log.find((m) => m.id === 'early')).toMatchObject({ type: 'glyphart:result', ok: true, result: { busy: false } });
  });

  test('exportPngSequence({ transparent: true }): valid ZIP, frame count = duration x fps, PNG frames', async ({ page }) => {
    await prepare(page);
    const out = await exportAndRead(page, 'exportPngSequence', { durationSec: 1, fps: 6, transparent: true });
    expect(out.ok, out.ok ? '' : out.error).toBe(true);
    if (!out.ok) return;
    expect(out.meta).toMatchObject({ format: 'png-sequence', mimeType: 'application/zip', frames: 6, transparent: true });
    expect(out.meta.fileName).toMatch(/^glyphart_ribbons_6fps_alpha_frames\.zip$/);
    expect(out.bytes.length).toBe(out.meta.bytes);
    const entries = readStoredZip(out.bytes);
    expect(entries.map((e) => e.name)).toEqual(Array.from({ length: 6 }, (_, i) => `frame_000${i + 1}.png`));
    for (const e of entries) {
      expect(e.crcOk).toBe(true);
      expect(e.data.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
    }
    // Busy guard and status: nothing running now, the result is held until released.
    const status = await callApi<{ busy: boolean; ready: { exportId: string } | null }>(page, 'getExportStatus');
    expect(status.busy).toBe(false);
    expect(status.ready?.exportId).toBe(out.meta.exportId);
    expect(await callApi(page, 'releaseExport', out.meta.exportId)).toBe(true);
  });

  test('exportWebmAlpha: valid WebM with an alpha track (or a clear error without a VP8/VP9 encoder)', async ({ page }) => {
    await prepare(page);
    const codec = await page.evaluate(async () => {
      if (typeof VideoEncoder === 'undefined') return null;
      for (const c of ['vp09.00.10.08', 'vp8']) {
        try {
          const r = await VideoEncoder.isConfigSupported({ codec: c, width: 640, height: 360 });
          if (r.supported) return c;
        } catch {
          /* unsupported */
        }
      }
      return null;
    });
    const out = await exportAndRead(page, 'exportWebmAlpha', { durationSec: 1, fps: 12 });
    if (!codec) {
      expect(out.ok).toBe(false);
      test.skip(true, 'This Chromium cannot encode VP8/VP9 (WebCodecs): verified the error path only');
      return;
    }
    expect(out.ok, out.ok ? '' : out.error).toBe(true);
    if (!out.ok) return;
    expect(out.meta).toMatchObject({ format: 'webm-alpha', mimeType: 'video/webm', frames: 12, transparent: true });
    const buf = out.bytes;
    expect(buf.length).toBe(out.meta.bytes);
    expect(buf.readUInt32BE(0)).toBe(0x1a45dfa3); // EBML header
    expect(buf.includes(Buffer.from('webm'))).toBe(true);
    expect(buf.includes(Buffer.from('V_VP9')) || buf.includes(Buffer.from('V_VP8'))).toBe(true);
    expect(buf.includes(Buffer.from([0x53, 0xc0, 0x81, 0x01]))).toBe(true); // AlphaMode = 1
    // The live view is restored after the bake.
    await expectState(page, (s) => s.config.scene, 'ribbons');
  });

  test('limits and one-at-a-time: invalid options and a concurrent call are refused', async ({ page }) => {
    await prepare(page);
    const res = await page.evaluate(async () => {
      const api = (window as unknown as { __GLYPHART__: Record<string, (...a: unknown[]) => unknown> }).__GLYPHART__;
      const msg = (fn: () => unknown) => {
        try {
          fn();
          return 'no error';
        } catch (err) {
          return (err as Error).message;
        }
      };
      const tooLong = msg(() => api.exportPngSequence({ durationSec: 20, fps: 60 }));
      const first = api.exportPngSequence({ durationSec: 1, fps: 2 }) as Promise<unknown>;
      const busy = msg(() => api.exportMp4());
      await first;
      return { tooLong, busy };
    });
    expect(res.tooLong).toMatch(/^\[EXPORT_INVALID_OPTIONS\]/);
    expect(res.busy).toMatch(/^\[EXPORT_BUSY\]/);
  });
});
