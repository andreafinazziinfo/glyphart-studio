/** The demo artwork shown when Paint opens without a saved snapshot. */
import { paintSmartBoxCell } from './boxDraw';
import { DEFAULT_COLS, DEFAULT_ROWS } from './constants';
import { createEmptyGrid, inBounds } from './grid';
import type { PaintFrame } from './types';

export function createStarterFrame(
  palette: [string, string, string, string],
  cols = DEFAULT_COLS,
  rows = DEFAULT_ROWS
): PaintFrame {
  const [c0, c1, c2, c3] = palette;

  // Layer 0: Sci-Fi HUD Frame with Smart Box-Drawing + dark BG cells
  const hudGrid = createEmptyGrid(cols, rows);
  const hudBg = '#091124';
  for (let c = 2; c <= cols - 3; c++) {
    paintSmartBoxCell(hudGrid, c, 1, 'double', c0, hudBg);
    paintSmartBoxCell(hudGrid, c, rows - 2, 'double', c0, hudBg);
  }
  for (let r = 1; r <= rows - 2; r++) {
    paintSmartBoxCell(hudGrid, 2, r, 'double', c0, hudBg);
    paintSmartBoxCell(hudGrid, cols - 3, r, 'double', c0, hudBg);
  }
  const title = ' GLYPHART PAINT PRO v6.0 ';
  const titleStart = Math.max(3, Math.floor((cols - title.length) / 2));
  for (let i = 0; i < title.length && titleStart + i < cols - 3; i++) {
    hudGrid[1][titleStart + i] = { char: title[i], color: c1, bg: '#0c1a38' };
  }

  // Layer 1: Symmetric cosmic humanoid silhouette (transparent BG so HUD shows cleanly)
  const charGrid = createEmptyGrid(cols, rows);
  const putSym = (col: number, row: number, char: string, color: string, bg = '') => {
    if (inBounds(col, row, cols, rows)) {
      charGrid[row][col] = { char, color, bg };
    }
    const mirrorCol = cols - 1 - col;
    if (inBounds(mirrorCol, row, cols, rows)) {
      charGrid[row][mirrorCol] = { char, color, bg };
    }
  };

  const haloCoords: [number, number, string][] = [
    [22, 4, '.'], [24, 3, ':'], [26, 3, '-'], [28, 3, '='], [29, 3, '*'],
    [20, 6, ':'], [19, 8, '|'], [19, 10, ':'], [21, 12, '.'],
  ];
  for (const [c, r, ch] of haloCoords) {
    putSym(c, r, ch, c2);
  }

  // Head
  putSym(28, 6, '░', c1);
  putSym(29, 6, '▒', c3);
  putSym(27, 7, '▒', c1);
  putSym(28, 7, '▓', c3);
  putSym(29, 7, '█', c3);
  putSym(28, 8, '▒', c1);
  putSym(29, 8, '▓', c3);

  // Neck & Shoulders
  putSym(29, 9, '▓', c1);
  putSym(25, 10, '/', c1);
  putSym(26, 10, '▒', c1);
  putSym(27, 10, '▓', c3);
  putSym(28, 10, '█', c3);
  putSym(29, 10, '█', c3);

  // Arms & Torso
  for (let r = 11; r <= 17; r++) {
    putSym(29, r, r % 2 === 0 ? '█' : '▓', c3);
    putSym(28, r, '▓', c1);
    if (r <= 15) putSym(27, r, '▒', c1);
    if (r <= 14) putSym(24 - Math.floor((r - 11) / 2), r, '#', c2);
  }

  // Core energy emblem with glowing cell BG
  putSym(29, 13, '@', c3, '#1e1b4b');
  putSym(28, 13, '*', c2, '#0f172a');

  // Legs
  for (let r = 18; r <= 24; r++) {
    const legCol = r < 21 ? 28 : 27;
    putSym(legCol, r, '▓', c1);
    putSym(legCol - 1, r, '░', c0);
  }

  // Ground reflection wave
  for (let c = 18; c <= 29; c++) {
    putSym(c, 26, c % 3 === 0 ? '~' : '-', c0);
  }

  return {
    id: 'frame_1',
    layers: [
      {
        id: 'layer_1',
        name: 'HUD Frame',
        visible: true,
        opacity: 1,
        grid: hudGrid,
      },
      {
        id: 'layer_2',
        name: 'Sprite',
        visible: true,
        opacity: 1,
        grid: charGrid,
      },
    ],
  };
}
