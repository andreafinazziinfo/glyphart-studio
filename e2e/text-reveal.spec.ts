import { expect, test, type Page } from '@playwright/test';
import { callApi, expectState, openStudio } from './helpers/studio';
import { readStoredZip } from './helpers/formats';

/**
 * Piano v10 F5, text reveal on real WebGL (SwiftShader): the preset reaches the engine, the baked export
 * step drives it with the export clock, and two exports of the same config at the same times are
 * identical frame by frame (exports use the same path as every other offline export).
 */
test.setTimeout(240_000);

interface ExportMeta {
  exportId: string;
  chunkCount: number;
  frames: number;
}

async function exportZip(page: Page, options: Record<string, unknown>) {
  const out = await page.evaluate(async (o) => {
    const api = (window as unknown as { __GLYPHART__: Record<string, (...a: unknown[]) => Promise<unknown>> }).__GLYPHART__;
    try {
      const meta = (await api.exportPngSequence(o)) as ExportMeta;
      const chunks: string[] = [];
      for (let i = 0; i < meta.chunkCount; i++) {
        chunks.push(((await api.readExportChunk(meta.exportId, i)) as { base64: string }).base64);
      }
      await api.releaseExport(meta.exportId);
      return { ok: true as const, meta, chunks };
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : String(err) };
    }
  }, options);
  if (!out.ok) throw new Error(out.error);
  return readStoredZip(Buffer.concat(out.chunks.map((c) => Buffer.from(c, 'base64'))));
}

async function prepare(page: Page, patch: Record<string, unknown>) {
  await page.addInitScript(() => {
    let a = 0x1234abcd;
    Math.random = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  });
  await openStudio(page);
  await callApi(page, 'setConfig', {
    scene: 'kinetic_text',
    kineticText: 'REVEAL',
    playing: false,
    trails: 0,
    temporalSmooth: 0,
    ...patch,
  });
  await expectState(page, (s) => s.config.scene, 'kinetic_text');
}

test.describe('text reveal', () => {
  test('the config accepts the fields and rejects an unknown preset', async ({ page }) => {
    await prepare(page, { kineticReveal: 'decode', kineticRevealDuration: 1, kineticRevealSeed: 9 });
    const cfg = await page.evaluate(() => (window as unknown as { __GLYPHART__: { getState(): { config: Record<string, unknown> } } }).__GLYPHART__.getState().config);
    expect(cfg).toMatchObject({ kineticReveal: 'decode', kineticRevealDuration: 1, kineticRevealSeed: 9 });
    await callApi(page, 'setConfig', { kineticReveal: 'nope' });
    const after = await page.evaluate(() => (window as unknown as { __GLYPHART__: { getState(): { config: Record<string, unknown> } } }).__GLYPHART__.getState().config);
    expect(after.kineticReveal).toBe('decode');
  });

  test('PNG sequence: two exports of the same config are identical, and the reveal animates over time', async ({ page }) => {
    await prepare(page, { kineticReveal: 'scramble', kineticRevealDuration: 1, kineticRevealSeed: 5 });
    const opts = { durationSec: 1, fps: 6 };
    const a = await exportZip(page, opts);
    const b = await exportZip(page, opts);
    expect(a).toHaveLength(6);
    expect(b).toHaveLength(6);
    for (let i = 0; i < a.length; i++) {
      expect(a[i].crcOk).toBe(true);
      expect(a[i].data.equals(b[i].data), `frame ${i + 1} differs between the two exports`).toBe(true);
    }
    // The first and a late frame are different images: the text is being revealed.
    expect(a[0].data.equals(a[4].data)).toBe(false);
  });

  test('a preset changes the exported frames compared with the static text', async ({ page }) => {
    await prepare(page, {});
    const a = await exportZip(page, { durationSec: 1, fps: 6 });
    await callApi(page, 'setConfig', { kineticReveal: 'typewriter', kineticRevealDuration: 1 });
    const b = await exportZip(page, { durationSec: 1, fps: 6 });
    // typewriter at t = 0 shows no glyph: frame 1 differs from the static text frame 1
    expect(a[0].data.equals(b[0].data)).toBe(false);
  });
});
