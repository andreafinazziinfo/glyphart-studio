import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { callApi, expectState, openStudio } from './helpers/studio';
import { PNG_SIGNATURE } from './helpers/formats';

/**
 * Transparent-background exports (ADR-011) on real WebGL (SwiftShader).
 * Scene: a custom GLSL disc in the centre on pure black, no bloom/glow/trails, so the corners are
 * background (alpha must be 0) and the centre holds glyphs (alpha must be > 0).
 */
test.setTimeout(120_000);

const DISC_SHADER =
  'void mainImage(out vec4 c, in vec2 p){ vec2 uv = p / iResolution.xy - 0.5; uv.x *= iResolution.x / iResolution.y; c = vec4(vec3(step(length(uv), 0.3)), 1.0); }';

async function prepareDisc(page: Page) {
  await openStudio(page);
  await callApi(page, 'setConfig', {
    playing: false,
    bloom: 0,
    glow: 0,
    trails: 0,
    scanlines: 0,
    vignette: 0,
    rgbSplit: 0,
    glitch: 0,
    ansiBg: false,
    splitView: false,
    renderStyle: 'ascii',
  });
  const res = await callApi<{ ok: boolean; error: string | null }>(page, 'setGlslShader', DISC_SHADER, true);
  expect(res.ok, res.error ?? '').toBe(true);
  await expectState(page, (s) => s.config.customShader.enabled, true);
}

interface AlphaStats {
  width: number;
  height: number;
  corners: number[];
  maxAlpha: number;
  opaquePixels: number;
  centreMaxAlpha: number;
}

/** Decodes a PNG data URL in the page and reports corner alphas and alpha statistics. */
async function alphaStats(page: Page, dataUrl: string): Promise<AlphaStats> {
  return page.evaluate(async (url) => {
    const img = new Image();
    img.src = url;
    await img.decode();
    const c = document.createElement('canvas');
    c.width = img.naturalWidth;
    c.height = img.naturalHeight;
    const ctx = c.getContext('2d', { willReadFrequently: true })!;
    ctx.drawImage(img, 0, 0);
    const { data, width, height } = ctx.getImageData(0, 0, c.width, c.height);
    const a = (x: number, y: number) => data[(y * width + x) * 4 + 3];
    let maxAlpha = 0;
    let opaquePixels = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > maxAlpha) maxAlpha = data[i];
      if (data[i] === 255) opaquePixels++;
    }
    let centreMaxAlpha = 0;
    const r = Math.floor(Math.min(width, height) * 0.15);
    for (let y = Math.floor(height / 2) - r; y < Math.floor(height / 2) + r; y++)
      for (let x = Math.floor(width / 2) - r; x < Math.floor(width / 2) + r; x++) centreMaxAlpha = Math.max(centreMaxAlpha, a(x, y));
    return {
      width,
      height,
      corners: [a(0, 0), a(width - 1, 0), a(0, height - 1), a(width - 1, height - 1), a(4, 4), a(width - 5, height - 5)],
      maxAlpha,
      opaquePixels,
      centreMaxAlpha,
    };
  }, dataUrl);
}

test.describe('transparent background exports (ADR-011)', () => {
  test('API capturePng({ transparent: true }): corners alpha 0, glyph pixels alpha > 0; default stays opaque', async ({ page }) => {
    await prepareDisc(page);
    const opaque = await callApi<string>(page, 'capturePng');
    const clear = await callApi<string>(page, 'capturePng', { transparent: true });
    expect(opaque).toMatch(/^data:image\/png;base64,/);
    expect(clear).toMatch(/^data:image\/png;base64,/);

    const o = await alphaStats(page, opaque);
    expect(o.corners.every((a) => a === 255)).toBe(true);
    expect(o.opaquePixels).toBe(o.width * o.height);

    const t = await alphaStats(page, clear);
    expect([t.width, t.height]).toEqual([o.width, o.height]);
    expect(t.corners).toEqual([0, 0, 0, 0, 0, 0]);
    expect(t.centreMaxAlpha).toBeGreaterThan(0);
    expect(t.opaquePixels).toBeGreaterThan(0); // solid glyph cores
    expect(t.opaquePixels).toBeLessThan(t.width * t.height / 2);
  });

  test('API captureSvg({ transparent: true }) has no page background', async ({ page }) => {
    await prepareDisc(page);
    const opaque = await callApi<string>(page, 'captureSvg');
    const clear = await callApi<string>(page, 'captureSvg', { transparent: true });
    expect(opaque).toMatch(/<svg [^>]*style="background:#000"/);
    expect(clear).toMatch(/^<svg /);
    expect(clear).not.toMatch(/<svg [^>]*style="background:/);
  });

  test('Export Center: "Sfondo trasparente" downloads a transparent PNG and disables MP4', async ({ page }) => {
    await prepareDisc(page);
    await page.locator('header').getByRole('button', { name: /Esporta/i }).click();
    await expect(page.getByText(/Broadcast & Pro Export Center/i)).toBeVisible();
    const mp4 = page.getByRole('button', { name: /^MP4 H\.264/ });
    await expect(mp4).toBeEnabled();

    await page.getByRole('checkbox', { name: 'Sfondo trasparente' }).check();
    await expect(mp4).toBeDisabled();
    await expect(mp4).toHaveAttribute('title', /non ha un canale alpha/);

    const [dl] = await Promise.all([
      page.waitForEvent('download', { timeout: 60_000 }),
      page.getByRole('button', { name: 'Scarica PNG' }).click(),
    ]);
    expect(dl.suggestedFilename()).toMatch(/^glyphart_.*_alpha\.png$/);
    const bytes = readFileSync(await dl.path());
    expect(bytes.subarray(0, 8).equals(PNG_SIGNATURE)).toBe(true);
    const t = await alphaStats(page, `data:image/png;base64,${bytes.toString('base64')}`);
    expect(t.corners).toEqual([0, 0, 0, 0, 0, 0]);
    expect(t.centreMaxAlpha).toBeGreaterThan(0);

    await page.getByRole('checkbox', { name: 'Sfondo trasparente' }).uncheck();
    await expect(mp4).toBeEnabled();
  });

  test('WebM con alpha: valid WebM with an alpha track when the browser can encode it', async ({ page }) => {
    await prepareDisc(page);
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
    await page.locator('header').getByRole('button', { name: /Esporta/i }).click();
    await page.getByRole('checkbox', { name: 'Sfondo trasparente' }).check();
    const btn = page.getByRole('button', { name: /^WebM con alpha/ });
    await expect(btn).toBeVisible();
    if (!codec) {
      // The UI must explain instead of failing: disabled button plus visible reason.
      await expect(btn).toBeDisabled();
      await expect(page.getByText(/WebM con alpha non disponibile/)).toBeVisible();
      test.skip(true, 'This Chromium cannot encode VP8/VP9 (WebCodecs): verified the disabled state only');
      return;
    }
    await expect(btn).toBeEnabled();
    await page.locator('select', { has: page.locator('option', { hasText: /\d+ sec/ }) }).selectOption({ label: '2 sec' });
    await page.locator('select', { has: page.locator('option', { hasText: /FPS/ }) }).selectOption({ label: '24 FPS' });
    const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 110_000 }), btn.click()]);
    expect(dl.suggestedFilename()).toMatch(/^glyphart_.*_alpha\.webm$/);
    const buf = readFileSync(await dl.path());
    expect(buf.readUInt32BE(0)).toBe(0x1a45dfa3); // EBML header
    expect(buf.includes(Buffer.from('webm'))).toBe(true);
    expect(buf.includes(Buffer.from('V_VP9')) || buf.includes(Buffer.from('V_VP8'))).toBe(true);
    expect(buf.includes(Buffer.from([0x53, 0xc0, 0x81, 0x01]))).toBe(true); // AlphaMode = 1
    expect(buf.includes(Buffer.from([0x75, 0xa1]))).toBe(true); // BlockAdditions (alpha side data)
  });

  test('GIF with 1-bit transparency: every frame has a Graphic Control Extension with the transparent flag', async ({ page }) => {
    await prepareDisc(page);
    await page.locator('header').getByRole('button', { name: /Esporta/i }).click();
    await page.getByRole('checkbox', { name: 'Sfondo trasparente' }).check();
    await page.locator('select', { has: page.locator('option', { hasText: /\d+ sec/ }) }).selectOption({ label: '2 sec' });
    await page.locator('select', { has: page.locator('option', { hasText: /FPS/ }) }).selectOption({ label: '24 FPS' });
    const [dl] = await Promise.all([
      page.waitForEvent('download', { timeout: 110_000 }),
      page.getByRole('button', { name: /^GIF .*alpha 1 bit/ }).click(),
    ]);
    expect(dl.suggestedFilename()).toMatch(/^glyphart_.*_alpha\.gif$/);
    const buf = readFileSync(await dl.path());
    expect(buf.subarray(0, 6).toString('latin1')).toBe('GIF89a');
    // Graphic Control Extension: 21 F9 04 <packed> <delay lo> <delay hi> <transparent index> 00
    const gces: number[] = [];
    for (let i = 0; i + 7 < buf.length; i++) {
      if (buf[i] === 0x21 && buf[i + 1] === 0xf9 && buf[i + 2] === 0x04 && buf[i + 7] === 0x00) gces.push(buf[i + 3]);
    }
    expect(gces.length).toBe(48);
    expect(gces.every((packed) => (packed & 0x01) === 1)).toBe(true); // transparent colour flag
    expect(gces.every((packed) => ((packed >> 2) & 0x07) === 2)).toBe(true); // dispose: restore to background
  });
});
