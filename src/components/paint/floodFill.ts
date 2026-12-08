/** 4-connected flood fill on the cell grid (exact cell match: char, colour and background). */
import { cellsMatch, inBounds } from './grid';
import type { GridPoint, PaintCell } from './types';

export function floodFillGrid(
  grid: PaintCell[][],
  startCol: number,
  startRow: number,
  replacement: PaintCell
): void {
  const rows = grid.length;
  const cols = grid[0]?.length ?? 0;
  if (!inBounds(startCol, startRow, cols, rows)) return;
  const target: PaintCell = { ...grid[startRow][startCol] };
  if (cellsMatch(target, replacement)) return;

  const queue: GridPoint[] = [{ col: startCol, row: startRow }];
  const visited = new Uint8Array(rows * cols);
  visited[startRow * cols + startCol] = 1;

  while (queue.length > 0) {
    const { col, row } = queue.pop()!;
    grid[row][col] = { ...replacement };

    const neighbors: [number, number][] = [
      [col + 1, row],
      [col - 1, row],
      [col, row + 1],
      [col, row - 1],
    ];

    for (const [nc, nr] of neighbors) {
      if (!inBounds(nc, nr, cols, rows)) continue;
      const vIdx = nr * cols + nc;
      if (visited[vIdx]) continue;
      if (cellsMatch(grid[nr][nc], target)) {
        visited[vIdx] = 1;
        queue.push({ col: nc, row: nr });
      }
    }
  }
}
