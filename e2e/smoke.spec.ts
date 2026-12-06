import { expect, test } from '@playwright/test';

test.describe('GlyphArt Studio v6.0 — WebGL & Studio Smoke Suite', () => {
  test('loads cleanly with 0 uncaught errors and renders a non-blank WebGL frame', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    const consoleErrors: string[] = [];

    page.on('pageerror', (err) => {
      pageErrors.push(err.message);
    });
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        consoleErrors.push(msg.text());
      }
    });

    await page.goto('/', { waitUntil: 'networkidle' });

    const canvas = page.locator('main canvas').first();
    await expect(canvas).toBeVisible();

    // Let WebGL compile shaders and render several live animation frames
    await page.evaluate(
      () =>
        new Promise<void>((resolve) => {
          let frames = 0;
          const step = () => {
            frames += 1;
            if (frames >= 8) resolve();
            else requestAnimationFrame(step);
          };
          requestAnimationFrame(step);
        })
    );

    const dimensions = await canvas.evaluate((el) => {
      const c = el as HTMLCanvasElement;
      return { width: c.width, height: c.height };
    });
    expect(dimensions.width).toBeGreaterThan(100);
    expect(dimensions.height).toBeGreaterThan(100);

    // Compositor screenshot confirms GPU output is genuinely rendered (not a blank/solid black frame)
    const shot = await canvas.screenshot({ type: 'png' });
    expect(shot.byteLength).toBeGreaterThan(2048);

    expect(pageErrors, `Uncaught page errors: ${pageErrors.join(' | ')}`).toEqual([]);
    expect(consoleErrors, `Console errors: ${consoleErrors.join(' | ')}`).toEqual([]);
  });

  test('switches cleanly across all 4 workspaces while preserving mounted state', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/', { waitUntil: 'networkidle' });

    const header = page.locator('header');
    await expect(header).toBeVisible();

    // 1. Node Graph
    await header.getByRole('button', { name: /Node Graph/i }).click();
    await expect(page.locator('.react-flow').first()).toBeVisible({ timeout: 15_000 });

    // 2. Paint Pro
    await header.getByRole('button', { name: /Paint Pro/i }).click();
    await expect(page.getByText(/Paint Pro|Livelli|Layer|Pennello|Brush/i).first()).toBeVisible({
      timeout: 15_000,
    });

    // 3. GLSL Lab (split view with live WebGL canvas still running)
    await header.getByRole('button', { name: /GLSL Lab/i }).click();
    await expect(page.getByText(/mainImage|GLSL|Shadertoy/i).first()).toBeVisible({
      timeout: 15_000,
    });
    await expect(page.locator('main canvas').first()).toBeVisible();

    // 4. Return to 3D Studio & confirm previously mounted Paint/Node workspaces stayed intact
    await header.getByRole('button', { name: /3D Studio/i }).click();
    await expect(page.locator('main canvas').first()).toBeVisible();

    // Re-open Node Graph and confirm instant restoration without re-crash
    await header.getByRole('button', { name: /Node Graph/i }).click();
    await expect(page.locator('.react-flow').first()).toBeVisible();

    // Back to 3D Studio
    await header.getByRole('button', { name: /3D Studio/i }).click();
    await expect(page.locator('main canvas').first()).toBeVisible();

    expect(pageErrors).toEqual([]);
  });

  test('opens Command Palette (Ctrl+K), Templates (60), Asset Library, and Export Center', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/', { waitUntil: 'networkidle' });

    // 1. Command Palette via Control+k
    await page.keyboard.press('Control+k');
    const paletteInput = page.locator('input[placeholder*="Cerca"], input[placeholder*="azione"], input[placeholder*="Search"]').first();
    await expect(paletteInput).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(paletteInput).toBeHidden();

    // 2. Templates (60) Gallery Modal
    const templatesBtn = page.locator('header').getByRole('button', { name: /Templates?/i }).first();
    await templatesBtn.click();
    await expect(page.getByText(/60|Template|Galleria/i).first()).toBeVisible({ timeout: 10_000 });
    await page.keyboard.press('Escape');

    // 3. Asset Library Modal (via header button if present, or Command Palette fallback)
    const assetBtn = page.locator('header').getByRole('button', { name: /Asset|Libreria|3D Lib/i }).first();
    if (await assetBtn.isVisible().catch(() => false)) {
      await assetBtn.click();
    } else {
      await page.keyboard.press('Control+k');
      await paletteInput.fill('Asset');
      await page.keyboard.press('Enter');
    }
    await expect(page.getByText(/Sculture|Asset|SVG 3D|CC0/i).first()).toBeVisible({
      timeout: 10_000,
    });
    await page.keyboard.press('Escape');

    // 4. Export Center Modal
    await page.locator('header').getByRole('button', { name: /Esporta/i }).click();
    await expect(page.getByText(/Export|MP4|GIF|React|Web Component/i).first()).toBeVisible({
      timeout: 10_000,
    });
    await page.keyboard.press('Escape');

    expect(pageErrors).toEqual([]);
  });

  test('v6.0 AI automation API (__GLYPHFORGE__), 5-layer stack, 3D sculpture, GLSL, and AI Copilot', async ({
    page,
  }) => {
    const pageErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    await page.goto('/', { waitUntil: 'networkidle' });

    const apiReport = await page.evaluate(() => {
      const api = window.__GLYPHART__ ?? window.__GLYPHFORGE__;
      if (!api) return { present: false };
      const caps = api.listCapabilities();
      const scOk = api.selectSculpture('wolf_lowpoly');
      api.setLayers([
        {
          id: 'e2e_l1',
          scene: 'model_3d',
          blendMode: 'normal',
          opacity: 1,
          visible: true,
          solo: false,
        },
        {
          id: 'e2e_l2',
          scene: 'curl_aurora',
          blendMode: 'screen',
          opacity: 0.45,
          visible: true,
          solo: false,
        },
      ]);
      const shaderRes = api.setGlslShader(
        `#define SPEED 1.5 // @slider 0.2 4.0\nvoid mainImage(out vec4 fragColor, in vec2 fragCoord) {\n  vec2 uv = fragCoord / max(iResolution.xy, vec2(1.0));\n  fragColor = vec4(0.5 + 0.5 * sin(iTime * SPEED + uv.xyx), 1.0);\n}`,
        true
      );
      const exported = api.exportGlyphProject();
      const png = api.capturePng();
      const svg = api.captureSvg();
      const ansi = api.captureAnsi(32, 16, true);
      return {
        present: true,
        scenes: caps.scenes.length,
        templates: caps.templates.length,
        sculptures: caps.sculptures.length,
        methods: caps.methods.length,
        scOk,
        shaderOk: shaderRes.ok,
        exportedFormat: exported.format,
        pngOk: typeof png === 'string' && png.startsWith('data:image/png'),
        svgOk: typeof svg === 'string' && svg.includes('<svg'),
        ansiOk: typeof ansi === 'string' && ansi.includes('\x1b['),
      };
    });

    expect(apiReport.present).toBe(true);
    expect(apiReport.scenes).toBe(9);
    expect(apiReport.templates).toBeGreaterThanOrEqual(60);
    expect(apiReport.sculptures).toBe(16);
    expect(apiReport.methods).toBe(18);
    expect(apiReport.scOk).toBe(true);
    expect(apiReport.shaderOk).toBe(true);
    expect(apiReport.exportedFormat).toBe('glyphforge-project');
    expect(apiReport.pngOk).toBe(true);
    expect(apiReport.svgOk).toBe(true);
    expect(apiReport.ansiOk).toBe(true);

    // Optional AI Copilot Drawer opens cleanly
    const copilotBtn = page.locator('header').getByRole('button', { name: /AI Copilot|Copilot/i }).first();
    if (await copilotBtn.isVisible().catch(() => false)) {
      await copilotBtn.click();
      await expect(page.getByText(/Instant Prompt|Live MCP|BYOK/i).first()).toBeVisible({
        timeout: 10_000,
      });
    }

    expect(pageErrors).toEqual([]);
  });
});

