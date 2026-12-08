/** Pure grid and layer helpers (no React, no DOM). */
import type { PaintCell, PaintLayer } from './types';

export function createEmptyCell(): PaintCell {
  return { char: '', color: '', bg: '' };
}

export function isCellEmpty(cell: PaintCell): boolean {
  return cell.char === '' && cell.bg === '';
}

export function createEmptyGrid(cols: number, rows: number): PaintCell[][] {
  return Array.from({ length: rows }, () =>
    Array.from({ length: cols }, () => createEmptyCell())
  );
}

export function resizeGrid(
  grid: PaintCell[][],
  newCols: number,
  newRows: number
): PaintCell[][] {
  const next = createEmptyGrid(newCols, newRows);
  const copyRows = Math.min(grid.length, newRows);
  for (let r = 0; r < copyRows; r++) {
    const srcRow = grid[r];
    if (!srcRow) continue;
    const copyCols = Math.min(srcRow.length, newCols);
    for (let c = 0; c < copyCols; c++) {
      next[r][c] = { ...srcRow[c] };
    }
  }
  return next;
}

export function cloneGrid(grid: PaintCell[][]): PaintCell[][] {
  return grid.map((row) => row.map((cell) => ({ ...cell })));
}

export function cloneLayers(layers: PaintLayer[]): PaintLayer[] {
  return layers.map((layer) => ({
    ...layer,
    grid: cloneGrid(layer.grid),
  }));
}

export function inBounds(
  col: number,
  row: number,
  cols: number,
  rows: number
): boolean {
  return col >= 0 && col < cols && row >= 0 && row < rows;
}

export function cellsMatch(a: PaintCell, b: PaintCell): boolean {
  return a.char === b.char && a.color === b.color && a.bg === b.bg;
}

export function getEffectiveLayers(
  layers: PaintLayer[],
  soloLayerId: string | null
): PaintLayer[] {
  if (soloLayerId !== null) {
    const soloed = layers.find((l) => l.id === soloLayerId);
    if (soloed) return [soloed];
  }
  return layers.filter((l) => l.visible && l.opacity > 0);
}

/** Composite visible (or soloed) layers bottom-to-top into a single 2D PaintCell grid */
export function compositeLayersToGrid(
  layers: PaintLayer[],
  soloLayerId: string | null,
  cols: number,
  rows: number,
  workingLayerId?: string | null,
  workingGrid?: PaintCell[][] | null
): PaintCell[][] {
  const result = createEmptyGrid(cols, rows);
  const activeLayers = getEffectiveLayers(layers, soloLayerId);

  for (const layer of activeLayers) {
    const srcGrid =
      workingGrid && workingLayerId === layer.id ? workingGrid : layer.grid;
    const maxR = Math.min(rows, srcGrid.length);
    for (let r = 0; r < maxR; r++) {
      const srcRow = srcGrid[r];
      const dstRow = result[r];
      const maxC = Math.min(cols, srcRow.length);
      for (let c = 0; c < maxC; c++) {
        const cell = srcRow[c];
        if (isCellEmpty(cell)) continue;
        const hasChar = cell.char !== '' && cell.char !== ' ';
        const hasBg = cell.bg !== '';

        if (hasBg) {
          dstRow[c].bg = cell.bg;
          if (!hasChar) {
            // Solid background cell occludes underlying glyph
            dstRow[c].char = '';
            dstRow[c].color = '';
          }
        }
        if (hasChar) {
          dstRow[c].char = cell.char;
          dstRow[c].color = cell.color;
        }
      }
    }
  }
  return result;
}

export function countNonEmptyInGrid(grid: PaintCell[][]): number {
  let count = 0;
  for (let r = 0; r < grid.length; r++) {
    const row = grid[r];
    if (!row) continue;
    for (let c = 0; c < row.length; c++) {
      if (!isCellEmpty(row[c])) count++;
    }
  }
  return count;
}

/** Plain text of a composited grid: one line per row, empty cells as spaces. */
export function gridToPlainText(grid: PaintCell[][], cols: number, rows: number): string {
  const lines: string[] = [];
  for (let r = 0; r < rows; r++) {
    let line = '';
    for (let c = 0; c < cols; c++) {
      const ch = grid[r][c].char;
      line += ch && ch !== '' ? ch : ' ';
    }
    lines.push(line);
  }
  return lines.join('\n');
}

