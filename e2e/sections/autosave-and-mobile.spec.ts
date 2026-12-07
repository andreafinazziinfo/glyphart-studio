import { expect, test, type Page } from '@playwright/test';
import { callApi, expectState, openStudio } from '../helpers/studio';

/** Resolves once the debounced autosave has really been written to IndexedDB (reloading earlier loses the edit). */
async function waitForAutosaveWrite(page: Page) {
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            new Promise<number>((resolve) => {
              const req = indexedDB.open('glyphart_autosave_v1');
              req.onerror = () => resolve(0);
              req.onsuccess = () => {
                const db = req.result;
                if (!db.objectStoreNames.contains('projects')) { db.close(); resolve(0); return; }
                const c = db.transaction('projects', 'readonly').objectStore('projects').count();
                c.onsuccess = () => { db.close(); resolve(c.result); };
                c.onerror = () => { db.close(); resolve(0); };
              };
            })
        ),
      { timeout: 15_000, intervals: [500] }
    )
    .toBeGreaterThan(0);
}

test.describe('Autosave recovery', () => {
  test('edits are autosaved; a reload offers the previous session and restoring it brings the work back', async ({ page }) => {
    await openStudio(page);
    await callApi(page, 'setConfig', { scene: 'topo_waves', kineticText: 'AUTOSAVED' });
    await expectState(page, (s) => s.config.kineticText, 'AUTOSAVED');

    // Autosave is debounced (1.8 s): reloading before the write would lose the edit.
    await waitForAutosaveWrite(page);
    await page.reload();
    await expect(page.getByText('Sessione precedente trovata')).toBeVisible();

    await page.getByRole('button', { name: 'Ripristina', exact: true }).click();
    await expectState(page, (s) => s.config.kineticText, 'AUTOSAVED');
    await expectState(page, (s) => s.config.scene, 'topo_waves');
    await expect(page.getByText('Sessione precedente trovata')).toBeHidden();
  });

  test('"Ignora" dismisses the banner and discards the snapshot', async ({ page }) => {
    await openStudio(page);
    await callApi(page, 'setConfig', { kineticText: 'DISMISS' });
    await waitForAutosaveWrite(page);
    await page.reload();
    await expect(page.getByText('Sessione precedente trovata')).toBeVisible();
    await page.getByRole('button', { name: 'Ignora' }).click();
    await expect(page.getByText('Sessione precedente trovata')).toBeHidden();
    await page.reload();
    await page.waitForFunction(() => Boolean((window as unknown as { __GLYPHART__?: unknown }).__GLYPHART__));
    await expect(page.getByText('Sessione precedente trovata')).toBeHidden();
  });
});

test.describe('Mobile viewport smoke (390x844)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('page loads, canvas renders, no uncaught errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await openStudio(page);
    await expect(page.locator('main canvas').first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  // TD-010: the header is unusable at 390 px and overflows horizontally. Another PR fixes the header;
  // remove `fixme` when it lands (the assertion below is the acceptance criterion).
  test.fixme('no horizontal overflow at 390 px (TD-010)', async ({ page }) => {
    await openStudio(page);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
