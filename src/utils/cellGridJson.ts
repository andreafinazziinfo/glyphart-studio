/**
 * Cell-grid JSON export (`exportCellGridJson`, Piano v10 F3): the current ASCII grid as data.
 *
 * Pure module (no DOM, no GL). The grid is the same one the TXT export prints, plus the colour of
 * every cell, so `cellGridToText(parseCellGridJson(json))` is byte-identical to the TXT export.
 * Layout is columnar and row-major to keep an 140x80 grid around 250 kB:
 *  - `chars`: one string per row, `cols` code points each (a blank cell is a space);
 *  - `fg` / `bg`: `rows * cols` `#rrggbb` strings, row-major, top row first.
 */
import type { RenderStyleId, StudioConfig } from '../types/studio';

export const CELL_GRID_FORMAT = 'glyphart-cell-grid';
export const CELL_GRID_VERSION = 1;
/** Upper bound accepted by the parser (the engine caps captures at 140x80). */
export const CELL_GRID_MAX_DIM = 400;

export interface CellGrid {
  cols: number;
  rows: number;
  chars: string[];
  fg: string[];
  bg: string[];
}

export interface CellGridDocument extends CellGrid {
  format: typeof CELL_GRID_FORMAT;
  version: typeof CELL_GRID_VERSION;
  renderStyle: RenderStyleId;
  /** `fnv1a32:` + 8 hex digits over the canonical (sorted-key) config JSON. */
  configHash: string;
}

const HEX_RE = /^#[0-9a-f]{6}$/;

/** `[r,g,b]` 0..255 to `#rrggbb` (values are clamped and rounded). */
export function rgbToHex(rgb: readonly [number, number, number]): string {
  let out = '#';
  for (const v of rgb) {
    const n = Math.max(0, Math.min(255, Math.round(v)));
    out += (n < 16 ? '0' : '') + n.toString(16);
  }
  return out;
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value && typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    const body = Object.keys(obj)
      .sort()
      .filter((k) => obj[k] !== undefined)
      .map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`);
    return `{${body.join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/** Deterministic, key-order independent hash of a config (FNV-1a, 32 bit). Not a security primitive. */
export function hashStudioConfig(config: StudioConfig): string {
  const text = canonicalJson(config);
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return `fnv1a32:${h.toString(16).padStart(8, '0')}`;
}

export function serializeCellGridJson(grid: CellGrid, config: StudioConfig): string {
  const doc: CellGridDocument = {
    format: CELL_GRID_FORMAT,
    version: CELL_GRID_VERSION,
    cols: grid.cols,
    rows: grid.rows,
    renderStyle: config.renderStyle,
    configHash: hashStudioConfig(config),
    chars: grid.chars,
    fg: grid.fg,
    bg: grid.bg,
  };
  return JSON.stringify(doc);
}

export type CellGridParseResult = { ok: true; doc: CellGridDocument } | { ok: false; error: string };

function validDim(n: unknown): n is number {
  return typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= CELL_GRID_MAX_DIM;
}

function validColours(list: unknown, count: number): list is string[] {
  return Array.isArray(list) && list.length === count && list.every((c) => typeof c === 'string' && HEX_RE.test(c));
}

/** Strict parser: unknown or malformed input never throws, it returns `{ ok: false, error }`. */
export function parseCellGridJson(raw: string): CellGridParseResult {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'not valid JSON' };
  }
  if (!data || typeof data !== 'object') return { ok: false, error: 'not an object' };
  const d = data as Record<string, unknown>;
  if (d.format !== CELL_GRID_FORMAT) return { ok: false, error: 'unknown format' };
  if (d.version !== CELL_GRID_VERSION) return { ok: false, error: 'unsupported version' };
  if (!validDim(d.cols) || !validDim(d.rows)) return { ok: false, error: 'invalid grid size' };
  const { cols, rows } = d;
  if (
    !Array.isArray(d.chars) ||
    d.chars.length !== rows ||
    !d.chars.every((r) => typeof r === 'string' && Array.from(r).length === cols)
  ) {
    return { ok: false, error: 'chars do not match the grid size' };
  }
  if (!validColours(d.fg, cols * rows) || !validColours(d.bg, cols * rows)) {
    return { ok: false, error: 'fg/bg do not match the grid size' };
  }
  if (typeof d.configHash !== 'string' || typeof d.renderStyle !== 'string') {
    return { ok: false, error: 'missing metadata' };
  }
  return { ok: true, doc: d as unknown as CellGridDocument };
}

/** Re-renders the grid as plain text, exactly as the TXT export prints it. */
export function cellGridToText(grid: Pick<CellGrid, 'chars'>): string {
  return grid.chars.join('\n');
}
