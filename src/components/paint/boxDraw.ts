/** Smart box drawing: connection-aware single / double line glyphs. */
import { inBounds } from './grid';
import type { BoxDrawStyle, PaintCell } from './types';

// 4-bit connection bitmask: N=1, E=2, S=4, W=8
export const SINGLE_BOX_LUT: readonly string[] = [
  '─', // 0: none
  '│', // 1: N
  '─', // 2: E
  '└', // 3: N|E
  '│', // 4: S
  '│', // 5: N|S
  '┌', // 6: E|S
  '├', // 7: N|E|S
  '─', // 8: W
  '┘', // 9: N|W
  '─', // 10: E|W
  '┴', // 11: N|E|W
  '┐', // 12: S|W
  '┤', // 13: N|S|W
  '┬', // 14: E|S|W
  '┼', // 15: N|E|S|W
];

export const DOUBLE_BOX_LUT: readonly string[] = [
  '═', // 0: none
  '║', // 1: N
  '═', // 2: E
  '╚', // 3: N|E
  '║', // 4: S
  '║', // 5: N|S
  '╔', // 6: E|S
  '╠', // 7: N|E|S
  '═', // 8: W
  '╝', // 9: N|W
  '═', // 10: E|W
  '╩', // 11: N|E|W
  '╗', // 12: S|W
  '╣', // 13: N|S|W
  '╦', // 14: E|S|W
  '╬', // 15: N|E|S|W
];

const SINGLE_BOX_SET = new Set<string>(SINGLE_BOX_LUT);
const DOUBLE_BOX_SET = new Set<string>(DOUBLE_BOX_LUT);

export function isBoxDrawChar(ch: string): boolean {
  return SINGLE_BOX_SET.has(ch) || DOUBLE_BOX_SET.has(ch);
}

export function getBoxCharStyle(ch: string): BoxDrawStyle {
  return DOUBLE_BOX_SET.has(ch) ? 'double' : 'single';
}

export function recomputeBoxCell(
  grid: PaintCell[][],
  col: number,
  row: number,
  forcedStyle?: BoxDrawStyle
): void {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  if (!inBounds(col, row, cols, rows)) return;
  const cell = grid[row][col];
  if (!forcedStyle && !isBoxDrawChar(cell.char)) return;

  const style = forcedStyle ?? getBoxCharStyle(cell.char);
  let mask = 0;
  if (row > 0 && isBoxDrawChar(grid[row - 1][col].char)) mask |= 1; // N
  if (col < cols - 1 && isBoxDrawChar(grid[row][col + 1].char)) mask |= 2; // E
  if (row < rows - 1 && isBoxDrawChar(grid[row + 1][col].char)) mask |= 4; // S
  if (col > 0 && isBoxDrawChar(grid[row][col - 1].char)) mask |= 8; // W

  const lut = style === 'double' ? DOUBLE_BOX_LUT : SINGLE_BOX_LUT;
  grid[row][col] = {
    ...cell,
    char: lut[mask],
  };
}

export function paintSmartBoxCell(
  grid: PaintCell[][],
  col: number,
  row: number,
  style: BoxDrawStyle,
  fg: string,
  bg: string
): void {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  if (!inBounds(col, row, cols, rows)) return;
  const lut = style === 'double' ? DOUBLE_BOX_LUT : SINGLE_BOX_LUT;
  grid[row][col] = { char: lut[0], color: fg, bg };

  recomputeBoxCell(grid, col, row, style);
  recomputeBoxCell(grid, col, row - 1);
  recomputeBoxCell(grid, col + 1, row);
  recomputeBoxCell(grid, col, row + 1);
  recomputeBoxCell(grid, col - 1, row);
}
