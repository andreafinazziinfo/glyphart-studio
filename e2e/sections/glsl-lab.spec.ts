import { expect, test } from '@playwright/test';
import { callApi, expectState, openStudio, trackPageErrors } from '../helpers/studio';

const VALID = `#define SPEED 1.5 // @slider 0.2 4.0
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  vec2 uv = fragCoord / max(iResolution.xy, vec2(1.0));
  fragColor = vec4(0.5 + 0.5 * sin(iTime * SPEED + uv.xyx), 1.0);
}`;

// Error is on line 3 (undeclared identifier).
const INVALID = `#define SPEED 1.5 // @slider 0.2 4.0
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  fragColor = vec4(undeclaredThing, 0.0, 0.0, 1.0);
}`;

test.describe('GLSL Lab', () => {
  test('invalid shader reports an error with a line number; fixing it clears the error', async ({ page }) => {
    const errors = trackPageErrors(page);
    await openStudio(page);
    await callApi(page, 'setWorkspace', 'glsl');
    await expectState(page, (s) => s.workspace, 'glsl');
    const editor = page.getByLabel('Editor codice GLSL');
    await expect(editor).toBeVisible({ timeout: 15_000 });

    await editor.fill(INVALID);
    await expect(page.getByText('Errore di compilazione GLSL')).toBeVisible({ timeout: 10_000 });
    const jump = page.getByTitle("Vai alla riga dell'errore");
    await expect(jump).toBeVisible();
    await expect(jump).toHaveText(/Riga 3/);

    await editor.fill(VALID);
    await expect(page.getByText(/Shader compilato/)).toBeVisible({ timeout: 10_000 });
    await expect(page.getByText('Errore di compilazione GLSL')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('@slider directive becomes a live-uniform control (value changes without rewriting or recompiling the source)', async ({ page }) => {
    await openStudio(page);
    const res = await callApi<{ ok: boolean }>(page, 'setGlslShader', VALID, true);
    expect(res.ok).toBe(true);
    await callApi(page, 'setWorkspace', 'glsl');
    const slider = page.getByLabel('SPEED shader parameter');
    await expect(slider).toBeVisible({ timeout: 15_000 });
    await slider.fill('3');
    // The app wires onUniformChange: the slider drives a live uniform, the #define default stays in the source.
    await expect(slider).toHaveValue('3');
    await expect(page.getByLabel('Editor codice GLSL')).toHaveValue(/#define SPEED 1\.5 \/\/ @slider 0\.2 4\.0/);
  });

  test('automation API surfaces the compile error line for an invalid shader', async ({ page }) => {
    await openStudio(page);
    const res = await callApi<{ ok: boolean; line: number | null; error: string | null }>(page, 'setGlslShader', INVALID, true);
    expect(res.ok).toBe(false);
    expect(res.line).toBe(3);
    expect(res.error).toBeTruthy();
    await expectState(page, (s) => s.config.customShader.enabled, false);
  });
});
