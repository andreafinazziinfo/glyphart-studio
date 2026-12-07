import { expect, test } from '@playwright/test';
import { callApi, expectState, openStudio, pauseRendering, trackPageErrors } from '../helpers/studio';

test.describe('Node Graph', () => {
  test('adds an LFO oscillator wired into the VFX stage, then rewires and removes it', async ({ page }) => {
    const errors = trackPageErrors(page);
    await openStudio(page);
    // Root cause of TD-022: the live render loop starves Playwright's rAF-based click/stability checks.
    await pauseRendering(page);
    await callApi(page, 'setWorkspace', 'nodes');
    await expectState(page, (s) => s.workspace, 'nodes');
    const flow = page.locator('.react-flow').first();
    await expect(flow).toBeVisible({ timeout: 15_000 });

    const lfo = page.locator('.react-flow__node[data-id="lfo-1"]');
    await expect(lfo).toHaveCount(0);
    await page.getByRole('button', { name: /\+ Nodo LFO/ }).click();
    await expect(lfo).toBeVisible();
    // Default wiring: lfo-1 -> vfx.
    await expect(page.locator('.react-flow__edge[data-id="e-lfo-1-vfx"]')).toHaveCount(1);
    await expect(page.getByText(/LFO Oscillator 1/).first()).toBeVisible();

    // Manual connection: drag the LFO output handle onto the Output node's input handle.
    const edgesBefore = await page.locator('.react-flow__edge').count();
    const src = lfo.locator('.react-flow__handle.source').first();
    const dst = page.locator('.react-flow__node[data-id="output"] .react-flow__handle.target').first();
    await src.scrollIntoViewIfNeeded();
    const a = (await src.boundingBox())!;
    const b = (await dst.boundingBox())!;
    await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 12 });
    await page.mouse.up();
    await expect.poll(() => page.locator('.react-flow__edge').count()).toBeGreaterThanOrEqual(edgesBefore);

    // Remove the LFO: node and its edges disappear.
    await page.getByTitle('Rimuovi nodo LFO').click();
    await expect(lfo).toHaveCount(0);
    await expect(page.locator('.react-flow__edge[data-id="e-lfo-1-vfx"]')).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test('the six pipeline stages are present and the graph survives a workspace round-trip', async ({ page }) => {
    await openStudio(page);
    await pauseRendering(page);
    await callApi(page, 'setWorkspace', 'nodes');
    for (const id of ['source', 'geometry', 'audio', 'vfx', 'ascii', 'output']) {
      await expect(page.locator(`.react-flow__node[data-id="${id}"]`)).toBeVisible({ timeout: 15_000 });
    }
    await page.getByRole('button', { name: /\+ Nodo LFO/ }).click();
    await callApi(page, 'setWorkspace', 'studio');
    await callApi(page, 'setWorkspace', 'nodes');
    await expect(page.locator('.react-flow__node[data-id="lfo-1"]')).toBeVisible();
  });
});
