import { expect, test } from '@playwright/test';
import fs from 'node:fs/promises';
import { callApi, expectState, openStudio, trackPageErrors } from './helpers/studio';

// Piano v10 F3: the Export Center "Cell grid (.json)" download round-trips to exactly the .txt download.
test.use({ locale: 'en-US' });

test('cell-grid JSON download re-renders to the same text as the TXT export', async ({ page }) => {
  const errors = trackPageErrors(page);
  await openStudio(page);
  await callApi(page, 'setConfig', { scene: 'ribbons', renderStyle: 'edge', playing: false });
  await expectState(page, (s) => `${s.config.renderStyle}|${s.config.playing}`, 'edge|false');
  await page.locator('#hdr-export').click();

  const [txtDl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download .TXT' }).click(),
  ]);
  const [jsonDl] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Download .JSON' }).click(),
  ]);
  expect(jsonDl.suggestedFilename()).toBe('glyphart_ribbons_cells.json');

  const txt = await fs.readFile((await txtDl.path())!, 'utf8');
  const doc = JSON.parse(await fs.readFile((await jsonDl.path())!, 'utf8')) as {
    format: string;
    version: number;
    cols: number;
    rows: number;
    renderStyle: string;
    configHash: string;
    chars: string[];
    fg: string[];
    bg: string[];
  };
  expect(doc.format).toBe('glyphart-cell-grid');
  expect(doc.version).toBe(1);
  expect(doc.renderStyle).toBe('edge');
  expect(doc.configHash).toMatch(/^fnv1a32:[0-9a-f]{8}$/);
  expect(doc.chars).toHaveLength(doc.rows);
  expect(doc.fg).toHaveLength(doc.cols * doc.rows);
  expect(doc.bg).toHaveLength(doc.cols * doc.rows);
  expect(doc.chars.join('\n')).toBe(txt);
  expect(errors).toEqual([]);
});
