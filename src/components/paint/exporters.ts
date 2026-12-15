/** Text exporters of a composited grid (ANSI 24-bit, SVG, terminal animation frames). Pure. */
import type { AsciiGridFrame } from '../../utils/ansiAndZipExporter';
import { CELL_H, CELL_W } from './constants';
import { compositeLayersToGrid, isCellEmpty } from './grid';
import type { PaintCell, PaintFrame } from './types';

export function hexToRgb(hex: string): [number, number, number] | null {
  const cleaned = hex.trim().replace(/^#/, '');
  if (cleaned.length === 3) {
    const r = parseInt(cleaned[0] + cleaned[0], 16);
    const g = parseInt(cleaned[1] + cleaned[1], 16);
    const b = parseInt(cleaned[2] + cleaned[2], 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
    return [r, g, b];
  }
  if (cleaned.length === 6) {
    const r = parseInt(cleaned.slice(0, 2), 16);
    const g = parseInt(cleaned.slice(2, 4), 16);
    const b = parseInt(cleaned.slice(4, 6), 16);
    if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return null;
    return [r, g, b];
  }
  return null;
}

interface AnsiRowState {
  line: string;
  fg: string;
  bg: string;
}

function appendAnsiCell(cell: PaintCell, state: AnsiRowState): void {
  const hasChar = cell.char !== '' && cell.char !== ' ';
  const hasBg = cell.bg !== '';

  if (!hasChar && !hasBg) {
    if (state.fg !== '' || state.bg !== '') {
      state.line += '\x1b[0m';
      state.fg = '';
      state.bg = '';
    }
    state.line += ' ';
    return;
  }

  // If previous cell had BG and current cell has transparent BG, reset first
  if (!hasBg && state.bg !== '') {
    state.line += '\x1b[0m';
    state.fg = '';
    state.bg = '';
  }

  if (hasBg && cell.bg !== state.bg) {
    const bgRgb = hexToRgb(cell.bg);
    if (bgRgb) {
      state.line += `\x1b[48;2;${bgRgb[0]};${bgRgb[1]};${bgRgb[2]}m`;
      state.bg = cell.bg;
    }
  }

  if (hasChar && cell.color !== state.fg) {
    const fgRgb = hexToRgb(cell.color);
    if (fgRgb) {
      state.line += `\x1b[38;2;${fgRgb[0]};${fgRgb[1]};${fgRgb[2]}m`;
      state.fg = cell.color;
    }
  }

  state.line += hasChar ? cell.char : ' ';
}

export function generateAnsi24Bit(grid: PaintCell[][]): string {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  const lines: string[] = [];
  for (let r = 0; r < rows; r++) {
    const state: AnsiRowState = { line: '', fg: '', bg: '' };
    for (let c = 0; c < cols; c++) {
      appendAnsiCell(grid[r][c], state);
    }
    if (state.fg !== '' || state.bg !== '') {
      state.line += '\x1b[0m';
    }
    lines.push(state.line);
  }
  return `${lines.join('\n')}\x1b[0m\n`;
}

export function escapeXml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

/** Vector SVG of a composited grid: background rects first, then one centred glyph per cell. */
export function buildPaintSvg(grid: PaintCell[][], gridCols: number, gridRows: number): string {
  const cw = CELL_W;
  const ch = CELL_H;
  const pad = 16;
  const width = gridCols * cw + pad * 2;
  const height = gridRows * ch + pad * 2;

  const bgRects: string[] = [];
  const textEls: string[] = [];
  for (let r = 0; r < gridRows; r++) {
    for (let c = 0; c < gridCols; c++) {
      const cell = grid[r][c];
      if (isCellEmpty(cell)) continue;
      const rx = pad + c * cw;
      const ry = pad + r * ch;
      if (cell.bg) {
        bgRects.push(
          `  <rect x="${rx}" y="${ry}" width="${cw}" height="${ch}" fill="${escapeXml(cell.bg)}" />`
        );
      }
      if (cell.char && cell.char !== ' ') {
        const tx = rx + cw / 2;
        const ty = ry + ch * 0.72;
        textEls.push(
          `  <text x="${tx}" y="${ty}" fill="${escapeXml(cell.color)}">${escapeXml(cell.char)}</text>`
        );
      }
    }
  }

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">`,
    `  <rect width="100%" height="100%" fill="#000000" />`,
    ...bgRects,
    `  <g font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="16" font-weight="700" text-anchor="middle">`,
    ...textEls,
    `  </g>`,
    `</svg>`,
  ].join('\n');
}

/** Every frame composited (no solo) into the RGB grid frames consumed by `buildTerminalShellScript`. */
export function buildTerminalGridFrames(
  frames: PaintFrame[],
  gridCols: number,
  gridRows: number
): AsciiGridFrame[] {
  return frames.map((frame) => {
    const composited = compositeLayersToGrid(frame.layers, null, gridCols, gridRows);
    const total = gridCols * gridRows;
    const chars: string[] = new Array<string>(total);
    const colors: [number, number, number][] = new Array<[number, number, number]>(total);
    const bgColors: ([number, number, number] | null)[] = new Array<
      [number, number, number] | null
    >(total);

    for (let r = 0; r < gridRows; r++) {
      for (let c = 0; c < gridCols; c++) {
        const idx = r * gridCols + c;
        const cell = composited[r][c];
        const hasChar = cell.char !== '' && cell.char !== ' ';
        chars[idx] = hasChar ? cell.char : ' ';
        const fgRgb = hasChar && cell.color ? hexToRgb(cell.color) : null;
        colors[idx] = fgRgb ?? [248, 250, 252];
        bgColors[idx] = cell.bg ? hexToRgb(cell.bg) : null;
      }
    }

    return { cols: gridCols, rows: gridRows, chars, colors, bgColors };
  });
}
