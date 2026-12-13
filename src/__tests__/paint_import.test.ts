/**
 * Paint art importers (.ans, .xp, .txt): round trip with the exporter, REXPaint fixture built in the test,
 * SAUCE, CP437 and hostile inputs (oversized, truncated, decompression bomb, bad dimensions).
 */
import { describe, expect, it } from 'vitest';
import { generateAnsi24Bit } from '../components/paint/exporters';
import { createEmptyGrid } from '../components/paint/grid';
import { CP437 } from '../components/paint/import/cp437';
import { IMPORT_LIMITS, detectImportFormat, importArtBytes } from '../components/paint/import';
import { parseAnsi, xterm256 } from '../components/paint/import/ansi';
import { gunzipLimited, parseXp, parseXpPayload } from '../components/paint/import/rexpaint';
import { parsePlainText } from '../components/paint/import/text';
import type { ImportResult } from '../components/paint/import/types';

const enc = (s: string) => new TextEncoder().encode(s);
const art = (r: ImportResult) => {
  if (!r.ok) throw new Error(`expected ok, got ${r.error.code}`);
  return r.art;
};
const code = (r: ImportResult) => (r.ok ? 'ok' : r.error.code);

function buildXp(layers: { w: number; h: number; cells?: Partial<Record<string, number[]>> }[], version = -1): Uint8Array {
  const parts: number[] = [];
  const i32 = (n: number) => parts.push(n & 255, (n >> 8) & 255, (n >> 16) & 255, (n >> 24) & 255);
  i32(version);
  i32(layers.length);
  for (const l of layers) {
    i32(l.w);
    i32(l.h);
    for (let x = 0; x < l.w; x++) {
      for (let y = 0; y < l.h; y++) {
        const c = l.cells?.[`${x},${y}`];
        // default: transparent empty cell
        const [glyph, fr, fg, fb, br, bg, bb] = c ?? [0, 0, 0, 0, 255, 0, 255];
        i32(glyph);
        parts.push(fr, fg, fb, br, bg, bb);
      }
    }
  }
  return Uint8Array.from(parts);
}
async function gz(u: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([u as BlobPart]).stream().pipeThrough(new CompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

describe('ANSI import', () => {
  it('round-trips the exporter output cell for cell', () => {
    const grid = createEmptyGrid(40, 20);
    grid[0][0] = { char: '#', color: '#ff0000', bg: '' };
    grid[0][1] = { char: '█', color: '#00ff00', bg: '#0000ff' };
    grid[0][2] = { char: '', color: '', bg: '#123456' };
    grid[3][39] = { char: 'Z', color: '#abcdef', bg: '#010203' };
    grid[19][5] = { char: '░', color: '#f8fafc', bg: '' };
    grid[19][6] = { char: '▒', color: '#f8fafc', bg: '' };
    const a = art(parseAnsi(enc(generateAnsi24Bit(grid))));
    expect(a.cols).toBe(40);
    expect(a.rows).toBe(20);
    expect(a.layers).toHaveLength(1);
    expect(a.layers[0]).toEqual(grid);
  });

  it('parses 16, 256 and truecolor SGR plus bold', () => {
    const a = art(parseAnsi(enc('\x1b[31mA\x1b[1;32mB\x1b[38;5;196mC\x1b[48;2;1;2;3mD\x1b[0mE')));
    const row = a.layers[0][0];
    expect(row[0]).toMatchObject({ char: 'A', color: '#aa0000' });
    expect(row[1]).toMatchObject({ char: 'B', color: '#55ff55' });
    expect(row[2]).toMatchObject({ char: 'C', color: xterm256(196) });
    expect(row[3]).toMatchObject({ char: 'D', bg: '#010203' });
    expect(row[4]).toMatchObject({ char: 'E', bg: '' });
  });

  it('decodes CP437 bytes, honours SAUCE width and strips the record', () => {
    const sauce = new Uint8Array(128);
    sauce.set(enc('SAUCE00'), 0);
    sauce[94] = 1; // Character
    sauce[95] = 1; // ANSi
    sauce[96] = 4; // width 4
    const body = Uint8Array.from([0xdb, 0xb1, 0xb0, 0xdc, 0xdf, 0x41, 0x1a]);
    const file = new Uint8Array(body.length + 128);
    file.set(body);
    file.set(sauce, body.length);
    const a = art(parseAnsi(file));
    expect(a.cols).toBe(4);
    expect(a.rows).toBe(2);
    expect(a.layers[0][0].map((c) => c.char).join('')).toBe('█▒░▄');
    expect(a.layers[0][1][0].char).toBe('▀');
    expect(a.layers[0][1][1].char).toBe('A');
  });

  it('moves the cursor and skips unknown or private sequences', () => {
    const a = art(parseAnsi(enc('\x1b[?7h\x1b[3;5HX\x1b[1;1HY\x1b[99zQ')));
    expect(a.rows).toBe(3);
    expect(a.layers[0][2][4].char).toBe('X');
    expect(a.layers[0][0][0].char).toBe('Y');
    expect(a.layers[0][0][1].char).toBe('Q');
  });

  it('rejects hostile input with typed errors and never throws', () => {
    expect(code(parseAnsi(new Uint8Array(0)))).toBe('empty');
    expect(code(parseAnsi(enc('\x1b[2J')))).toBe('empty');
    expect(code(parseAnsi(enc('\x1b[999;1HX')))).toBe('dimensions');
    expect(code(parseAnsi(enc('\n'.repeat(500) + 'X')))).toBe('dimensions');
    expect(code(parseAnsi(enc('\x1b[500BX')))).toBe('dimensions');
    expect(code(parseAnsi(new Uint8Array(IMPORT_LIMITS.maxFileBytes + 1)))).toBe('tooLarge');
    expect(code(parseAnsi(enc(`\x1b[${'1;'.repeat(100000)}m`)))).toBe('empty');
    expect(code(parseAnsi(enc('\x1b[38;2;1')))).toBe('empty'); // truncated escape
    expect(code(parseAnsi(enc('\x1b[38;5;999mX')))).toBe('ok');
    expect(code(parseAnsi(enc('x'.repeat(100 * 100))))).toBe('dimensions');
  });
});

describe('REXPaint import', () => {
  it('maps layers, glyphs, colours and transparency (column-major)', async () => {
    const xp = buildXp([
      { w: 3, h: 2, cells: { '0,0': [0x40, 255, 0, 0, 0, 0, 255], '2,1': [0xdb, 1, 2, 3, 255, 0, 255], '1,0': [0, 0, 0, 0, 9, 8, 7] } },
      { w: 3, h: 2, cells: { '1,1': [0x41, 10, 20, 30, 255, 0, 255] } },
    ]);
    const a = art(await parseXp(await gz(xp)));
    expect([a.cols, a.rows, a.layers.length]).toEqual([3, 2, 2]);
    expect(a.layers[0][0][0]).toEqual({ char: '@', color: '#ff0000', bg: '#0000ff' });
    expect(a.layers[0][1][2]).toEqual({ char: '█', color: '#010203', bg: '' });
    expect(a.layers[0][0][1]).toEqual({ char: '', color: '', bg: '#090807' });
    expect(a.layers[0][1][1]).toEqual({ char: '', color: '', bg: '' });
    expect(a.layers[1][1][1]).toEqual({ char: 'A', color: '#0a141e', bg: '' });
  });

  it('rejects bad dimensions, layer counts, truncation and bad version', () => {
    expect(code(parseXpPayload(buildXp([{ w: 121, h: 2 }])))).toBe('dimensions');
    expect(code(parseXpPayload(buildXp([{ w: 2, h: 61 }])))).toBe('dimensions');
    expect(code(parseXpPayload(buildXp([{ w: 0, h: 2 }])))).toBe('dimensions');
    expect(code(parseXpPayload(buildXp(Array.from({ length: 10 }, () => ({ w: 1, h: 1 })))))).toBe('tooManyLayers');
    expect(code(parseXpPayload(buildXp([{ w: 2, h: 2 }]).subarray(0, 30)))).toBe('truncated');
    expect(code(parseXpPayload(new Uint8Array(3)))).toBe('truncated');
    expect(code(parseXpPayload(buildXp([{ w: 1, h: 1 }], 5)))).toBe('badFormat');
  });

  it('rejects non-gzip data, corrupt gzip and oversized files', async () => {
    expect(code(await parseXp(enc('not gzip at all')))).toBe('badFormat');
    expect(code(await parseXp((await gz(buildXp([{ w: 2, h: 2 }]))).subarray(0, 20)))).toBe('badFormat');
    expect(code(await parseXp(new Uint8Array(IMPORT_LIMITS.maxFileBytes + 1)))).toBe('tooLarge');
    expect(code(await parseXp(await gz(new Uint8Array(0))))).toBe('truncated');
  });

  it('aborts a decompression bomb while streaming', async () => {
    const bomb = await gz(new Uint8Array(50 * 1024 * 1024)); // ~50 KB gzip, 50 MB inflated
    expect(bomb.length).toBeLessThan(IMPORT_LIMITS.maxFileBytes);
    expect(code(await parseXp(bomb))).toBe('decompressedTooLarge');
    const r = await gunzipLimited(await gz(new Uint8Array(1000)), 10);
    expect(r).toEqual({ ok: false, code: 'decompressedTooLarge' });
  });
});

describe('plain text import', () => {
  it('builds a grid, expands tabs, trims trailing blank lines', () => {
    const a = art(parsePlainText(enc('﻿ab\n\tX\n\n\n'), '#f8fafc'));
    expect([a.cols, a.rows]).toEqual([9, 2]);
    expect(a.layers[0][0][0]).toEqual({ char: 'a', color: '#f8fafc', bg: '' });
    expect(a.layers[0][1][8].char).toBe('X');
    expect(a.layers[0][1][0].char).toBe('');
  });

  it('rejects empty, too wide and too tall input', () => {
    expect(code(parsePlainText(enc('  \n \n'), '#fff'))).toBe('empty');
    expect(code(parsePlainText(enc('x'.repeat(121)), '#fff'))).toBe('dimensions');
    expect(code(parsePlainText(enc('x\n'.repeat(61)), '#fff'))).toBe('dimensions');
  });
});

describe('dispatcher and tables', () => {
  it('routes by extension and rejects others', async () => {
    expect(detectImportFormat('A.ANS')).toBe('ans');
    expect(detectImportFormat('a.xp')).toBe('xp');
    expect(detectImportFormat('a.nfo')).toBe('txt');
    expect(detectImportFormat('a.exe')).toBeNull();
    expect(code(await importArtBytes('a.exe', enc('x'), '#fff'))).toBe('unsupportedExtension');
    expect(code(await importArtBytes('a.txt', enc('hi'), '#fff'))).toBe('ok');
  });

  it('CP437 table has 256 distinct glyphs', () => {
    expect(CP437).toHaveLength(256);
    expect(new Set(CP437).size).toBe(256);
  });
});
