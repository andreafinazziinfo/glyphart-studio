/** Pure rasterization of strokes and shapes on the cell grid (symmetry, lines, rectangles, ellipses). */
import type { GridPoint } from './types';

export function getSymmetryPoints(
  pt: GridPoint,
  cols: number,
  rows: number,
  symX: boolean,
  symY: boolean
): GridPoint[] {
  const pts: GridPoint[] = [pt];
  const mCol = cols - 1 - pt.col;
  const mRow = rows - 1 - pt.row;

  if (symX && mCol !== pt.col) {
    pts.push({ col: mCol, row: pt.row });
  }
  if (symY && mRow !== pt.row) {
    pts.push({ col: pt.col, row: mRow });
  }
  if (symX && symY && mCol !== pt.col && mRow !== pt.row) {
    pts.push({ col: mCol, row: mRow });
  }
  return pts;
}

export function bresenhamLine(x0: number, y0: number, x1: number, y1: number): GridPoint[] {
  const pts: GridPoint[] = [];
  let cx = x0;
  let cy = y0;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;
  let err = dx - dy;

  while (true) {
    pts.push({ col: cx, row: cy });
    if (cx === x1 && cy === y1) break;
    const e2 = 2 * err;
    if (e2 > -dy) {
      err -= dy;
      cx += sx;
    }
    if (e2 < dx) {
      err += dx;
      cy += sy;
    }
  }
  return pts;
}

/** Orthogonal 4-connected path between two grid cells so box-draw strokes never break diagonally */
export function orthogonalPath(x0: number, y0: number, x1: number, y1: number): GridPoint[] {
  const pts: GridPoint[] = [{ col: x0, row: y0 }];
  let cx = x0;
  let cy = y0;
  const dx = Math.abs(x1 - x0);
  const dy = Math.abs(y1 - y0);
  const sx = x0 < x1 ? 1 : -1;
  const sy = y0 < y1 ? 1 : -1;

  if (dx >= dy) {
    while (cx !== x1) {
      cx += sx;
      pts.push({ col: cx, row: cy });
    }
    while (cy !== y1) {
      cy += sy;
      pts.push({ col: cx, row: cy });
    }
  } else {
    while (cy !== y1) {
      cy += sy;
      pts.push({ col: cx, row: cy });
    }
    while (cx !== x1) {
      cx += sx;
      pts.push({ col: cx, row: cy });
    }
  }
  return pts;
}

export function rectOutlinePoints(x0: number, y0: number, x1: number, y1: number): GridPoint[] {
  const minX = Math.min(x0, x1);
  const maxX = Math.max(x0, x1);
  const minY = Math.min(y0, y1);
  const maxY = Math.max(y0, y1);
  const pts: GridPoint[] = [];

  for (let x = minX; x <= maxX; x++) {
    pts.push({ col: x, row: minY });
    if (maxY !== minY) pts.push({ col: x, row: maxY });
  }
  for (let y = minY + 1; y < maxY; y++) {
    pts.push({ col: minX, row: y });
    if (maxX !== minX) pts.push({ col: maxX, row: y });
  }
  return pts;
}

/** Midpoint ellipse outline fitted cleanly inside the bounding box [x0..x1] x [y0..y1] */
export function ellipseOutlinePoints(
  x0: number,
  y0: number,
  x1: number,
  y1: number
): GridPoint[] {
  let xa = Math.min(x0, x1);
  let xb = Math.max(x0, x1);
  const ya = Math.min(y0, y1);
  const yb = Math.max(y0, y1);

  if (xa === xb && ya === yb) return [{ col: xa, row: ya }];
  if (xa === xb || ya === yb) return rectOutlinePoints(xa, ya, xb, yb);

  const pts: GridPoint[] = [];
  const seen = new Set<string>();
  const push = (col: number, row: number) => {
    const key = `${col},${row}`;
    if (!seen.has(key)) {
      seen.add(key);
      pts.push({ col, row });
    }
  };

  let a = xb - xa;
  const b = yb - ya;
  let b1 = b & 1;
  let dx = 4 * (1 - a) * b * b;
  let dy = 4 * (b1 + 1) * a * a;
  let err = dx + dy + b1 * a * a;

  let yLow = ya + Math.floor((b + 1) / 2);
  let yHigh = yLow - b1;
  a *= 8 * a;
  b1 = 8 * b * b;

  do {
    push(xb, yLow);
    push(xa, yLow);
    push(xa, yHigh);
    push(xb, yHigh);
    const e2 = 2 * err;
    if (e2 <= dy) {
      yLow++;
      yHigh--;
      dy += a;
      err += dy;
    }
    if (e2 >= dx || 2 * err > dy) {
      xa++;
      xb--;
      dx += b1;
      err += dx;
    }
  } while (xa <= xb);

  while (yLow - yHigh < b) {
    push(xa - 1, yLow);
    push(xb + 1, yLow++);
    push(xa - 1, yHigh);
    push(xb + 1, yHigh--);
  }

  return pts;
}
