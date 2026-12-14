import { expect, type Page } from '@playwright/test';

/** Minimal typed view of window.__GLYPHART__ (the public automation API). */
export interface StudioApi {
  listCapabilities(): {
    scenes: { id: string }[];
    renderStyles: { id: string }[];
    templates: { id: string }[];
    sculptures: { id: string }[];
  };
  getState(): {
    workspace: string;
    config: Record<string, unknown> & { scene: string; renderStyle: string; playing: boolean; builtInSculpture?: string; customShader: { enabled: boolean }; kineticText: string };
    sceneObjects: unknown[];
    keyframes: { id: string; time: number }[];
    timelineDuration: number;
  };
  setConfig(patch: Record<string, unknown>): void;
  setWorkspace(mode: string): void;
  applyTemplate(id: string): boolean;
  setGlslShader(code: string, enable?: boolean): { ok: boolean; error: string | null; line: number | null };
  setKeyframes(kfs: unknown[], duration?: number): void;
  selectSculpture(id: string): boolean;
  loadGlyphProject(raw: string): { ok: boolean; error?: string };
  exportGlyphProject(): Record<string, unknown>;
  capturePng(options?: { transparent?: boolean }): Promise<string | null> | string | null;
  captureSvg(options?: { transparent?: boolean }): Promise<string | null> | string | null;
  captureTxt(): Promise<string | null> | string | null;
  captureAnsi(cols?: number, rows?: number, includeBg?: boolean): Promise<string | null> | string | null;
  getExportStatus(): { busy: boolean; ready: { exportId: string } | null };
  releaseExport(exportId?: string): boolean;
}

type ApiWindow = { __GLYPHART__?: StudioApi };

export async function waitForApi(page: Page): Promise<void> {
  await page.waitForFunction(() => Boolean((window as unknown as ApiWindow).__GLYPHART__), undefined, {
    timeout: 20_000,
  });
}

/** Opens the studio and waits until the automation API and the WebGL canvas exist. */
export async function openStudio(page: Page, path = '/'): Promise<void> {
  await page.goto(path);
  await waitForApi(page);
  await expect(page.locator('main canvas').first()).toBeVisible();
}

/**
 * Stops the render loop (config.playing = false: the engine then skips redundant frames).
 * Use it in specs that exercise plain DOM interactions (React Flow, forms) and do not need live frames:
 * with SwiftShader every frame costs hundreds of ms of main-thread time, which starves the rAF-based
 * actionability checks of Playwright (a single click took ~6 s, see TD-022).
 */
export async function pauseRendering(page: Page): Promise<void> {
  await callApi(page, 'setConfig', { playing: false });
  await expectState(page, (s) => s.config.playing, false);
}

/** Calls a method of window.__GLYPHART__ and returns its (JSON-serialisable) result. */
export async function callApi<T = unknown>(page: Page, method: keyof StudioApi, ...args: unknown[]): Promise<T> {
  return page.evaluate(
    ([m, a]) => {
      const w = window as unknown as { __GLYPHART__: Record<string, (...x: unknown[]) => unknown> };
      return w.__GLYPHART__[m as string](...(a as unknown[]));
    },
    [method, args] as const
  ) as Promise<T>;
}

export async function getState(page: Page): Promise<ReturnType<StudioApi['getState']>> {
  return callApi(page, 'getState');
}

/** Polls the API state until `pick(state)` equals `expected` (state-based wait, no sleeps). */
export async function expectState<T>(
  page: Page,
  pick: (s: ReturnType<StudioApi['getState']>) => T,
  expected: T,
  timeout = 10_000
): Promise<void> {
  await expect.poll(async () => pick(await getState(page)), { timeout }).toEqual(expected);
}

/** Waits for N real animation frames (state-based alternative to fixed timeouts). */
export async function nextFrames(page: Page, n = 3): Promise<void> {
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

/** Shared check used by several specs: collect uncaught page errors. */
export function trackPageErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

/** Mean absolute difference (0..255) between two PNG data URLs, decoded in the page. */
export async function pngMeanDiff(page: Page, a: string, b: string, size = 64): Promise<number> {
  return page.evaluate(
    async ([x, y, n]) => {
      const load = (src: string) =>
        new Promise<HTMLImageElement>((resolve, reject) => {
          const img = new Image();
          img.onload = () => resolve(img);
          img.onerror = reject;
          img.src = src;
        });
      const sample = async (src: string) => {
        const img = await load(src);
        const c = document.createElement('canvas');
        c.width = n;
        c.height = n;
        const ctx = c.getContext('2d', { willReadFrequently: true })!;
        ctx.drawImage(img, 0, 0, n, n);
        return ctx.getImageData(0, 0, n, n).data;
      };
      const [da, db] = await Promise.all([sample(x), sample(y)]);
      let sum = 0;
      for (let i = 0; i < da.length; i += 4) {
        sum += Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]);
      }
      return sum / (da.length / 4) / 3;
    },
    [a, b, size] as const
  );
}
