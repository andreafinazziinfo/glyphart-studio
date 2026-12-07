import { expect, test, type Page } from '@playwright/test';
import { callApi, expectState, nextFrames, openStudio, pngMeanDiff, trackPageErrors } from './helpers/studio';

/**
 * TD-006: WebGL context loss on the main engine canvas and on the (off-DOM) three.js canvas.
 * Contexts are recorded by wrapping getContext before the app boots so the test can reach the
 * detached 3D canvas and drive WEBGL_lose_context on it.
 */
type GlRecord = { canvas: HTMLCanvasElement; gl: WebGLRenderingContext | WebGL2RenderingContext };
type RecWindow = { __glRecords?: GlRecord[]; __GLYPHART__?: { getLogs?: () => { scope: string; message: string }[] } };

async function recordContexts(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const w = window as unknown as RecWindow;
    w.__glRecords = [];
    const orig = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      const ctx = (orig as (...a: unknown[]) => unknown).call(this, type, ...rest);
      if (ctx && /webgl/.test(type) && !w.__glRecords!.some((r) => r.gl === ctx)) {
        w.__glRecords!.push({ canvas: this, gl: ctx as WebGLRenderingContext });
      }
      return ctx;
    } as typeof orig;
  });
}

/** which: 'main' = the canvas attached to the DOM, 'three' = the detached 768x768 3D canvas. */
async function loseContext(page: Page, which: 'main' | 'three'): Promise<void> {
  await page.evaluate((w) => {
    const recs = (window as unknown as RecWindow).__glRecords!;
    const rec = recs.find((r) => (w === 'main' ? r.canvas.isConnected : !r.canvas.isConnected && r.canvas.width === 768));
    if (!rec) throw new Error(`no ${w} GL context recorded`);
    (window as unknown as { __lose: Record<string, WEBGL_lose_context | null> }).__lose ??= {};
    const ext = rec.gl.getExtension('WEBGL_lose_context');
    if (!ext) throw new Error('WEBGL_lose_context unavailable');
    (window as unknown as { __lose: Record<string, WEBGL_lose_context | null> }).__lose[w] = ext;
    ext.loseContext();
  }, which);
}

async function restoreContext(page: Page, which: 'main' | 'three'): Promise<void> {
  await page.evaluate((w) => {
    (window as unknown as { __lose: Record<string, WEBGL_lose_context> }).__lose[w].restoreContext();
  }, which);
}

async function logs(page: Page): Promise<string[]> {
  return page.evaluate(() =>
    ((window as unknown as RecWindow).__GLYPHART__?.getLogs?.() ?? []).map((l) => `${l.scope}: ${l.message}`)
  );
}

test.describe('WebGL context loss', () => {
  test('3D layer: lose -> exports fail loudly -> restore -> the model renders again', async ({ page }) => {
    test.setTimeout(90_000);
    const errors = trackPageErrors(page);
    await recordContexts(page);
    await openStudio(page);
    await page.waitForLoadState('networkidle');
    await callApi(page, 'setConfig', { scene: 'ribbons', playing: false });
    await expectState(page, (s) => s.config.scene, 'ribbons');
    const noModel = await callApi<string>(page, 'capturePng');

    await callApi(page, 'setConfig', { scene: 'model_3d' });
    await expectState(page, (s) => s.config.scene, 'model_3d');
    await expect(page.getByTestId('three-loading')).toBeHidden({ timeout: 15_000 });
    await nextFrames(page, 6);
    const before = await callApi<string>(page, 'capturePng');
    expect(await pngMeanDiff(page, before, noModel)).toBeGreaterThan(2); // the model is actually visible

    await loseContext(page, 'three');
    await nextFrames(page, 3);
    await expect.poll(async () => (await logs(page)).some((l) => /three: 3D WebGL context lost/.test(l))).toBe(true);
    // An export-style capture must not silently emit a frame without the 3D model.
    await expect(callApi(page, 'capturePng')).rejects.toThrow(/3D context lost/);

    await restoreContext(page, 'three');
    await expect.poll(async () => (await logs(page)).some((l) => /three: 3D WebGL context restored/.test(l))).toBe(true);
    await nextFrames(page, 6);
    const after = await callApi<string>(page, 'capturePng');
    expect(after.length).toBeGreaterThan(2000);
    expect(await pngMeanDiff(page, after, noModel)).toBeGreaterThan(2); // not the model-less (or black) frame
    expect(await pngMeanDiff(page, after, before)).toBeLessThanOrEqual(6); // same picture as before the loss
    expect(errors).toEqual([]);
  });

  test('main engine canvas: lose -> restore -> the same frame is rendered again', async ({ page }) => {
    test.setTimeout(60_000);
    const errors = trackPageErrors(page);
    await recordContexts(page);
    await openStudio(page);
    await page.waitForLoadState('networkidle');
    await callApi(page, 'setConfig', { scene: 'ribbons', playing: false });
    await expectState(page, (s) => s.config.scene, 'ribbons');
    await nextFrames(page, 4);
    const before = await callApi<string>(page, 'capturePng');

    await loseContext(page, 'main');
    await nextFrames(page, 3);
    await restoreContext(page, 'main');
    await nextFrames(page, 6);
    const after = await callApi<string>(page, 'capturePng');
    expect(after.length).toBeGreaterThan(2000);
    expect(await pngMeanDiff(page, after, before)).toBeLessThanOrEqual(6);
    expect(errors).toEqual([]);
  });
});
