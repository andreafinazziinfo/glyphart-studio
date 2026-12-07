import { expect, test, type Page } from '@playwright/test';

type Api = {
  setConfig: (p: Record<string, unknown>) => void;
  setWorkspace: (m: string) => void;
  setGlslShader: (code: string, enable?: boolean) => { ok: boolean };
  getState: () => { gpuTelemetry?: { pausedOffscreen: boolean } | null };
};
declare global {
  interface Window {
    __GLYPHFORGE__?: Api;
  }
}

const SHADER = `#define BRIGHT 0.15 // @slider 0.0 1.0
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  fragColor = vec4(vec3(BRIGHT), 1.0);
}`;

async function waitFrames(page: Page, n = 6) {
  await page.evaluate(
    (count) =>
      new Promise<void>((resolve) => {
        let f = 0;
        const step = () => (++f >= count ? resolve() : requestAnimationFrame(step));
        requestAnimationFrame(step);
      }),
    n
  );
}

test.describe('Zero idle GPU pause', () => {
  test('@slider change while playback is paused still updates the viewport', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__GLYPHFORGE__));

    const ok = await page.evaluate((code) => window.__GLYPHFORGE__!.setGlslShader(code, true).ok, SHADER);
    expect(ok).toBe(true);
    await page.evaluate(() => window.__GLYPHFORGE__!.setConfig({ playing: false }));
    await page.evaluate(() => window.__GLYPHFORGE__!.setWorkspace('glsl'));

    const slider = page.getByLabel('BRIGHT shader parameter');
    await expect(slider).toBeVisible({ timeout: 15_000 });
    const canvas = page.locator('main canvas').first();

    await waitFrames(page, 20);
    await page.waitForTimeout(800); // let damping settle so the engine is idle
    const before = await canvas.screenshot({ type: 'png' });

    await slider.fill('0.9');
    await waitFrames(page, 6);
    await page.waitForTimeout(300);
    const after = await canvas.screenshot({ type: 'png' });

    expect(Buffer.compare(before, after)).not.toBe(0);
  });

  test('tab visibility toggle while Paint is open keeps the engine paused', async ({ page }) => {
    await page.goto('/', { waitUntil: 'networkidle' });
    await page.waitForFunction(() => Boolean(window.__GLYPHFORGE__));

    await page.evaluate(() => window.__GLYPHFORGE__!.setWorkspace('paint'));
    await expect
      .poll(() => page.evaluate(() => window.__GLYPHFORGE__!.getState().gpuTelemetry?.pausedOffscreen), {
        timeout: 10_000,
      })
      .toBe(true);

    await page.evaluate(() => {
      const setHidden = (h: boolean) => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
        document.dispatchEvent(new Event('visibilitychange'));
      };
      setHidden(true);
      setHidden(false);
    });

    await page.waitForTimeout(1200);
    const paused = await page.evaluate(() => window.__GLYPHFORGE__!.getState().gpuTelemetry?.pausedOffscreen);
    expect(paused).toBe(true);
  });
});
