import type { CharCategory, FpsOption, GridSizePreset, ZoomOption } from './types';

export const DEFAULT_COLS = 60;
export const DEFAULT_ROWS = 30;
export const CELL_W = 14;
export const CELL_H = 20;
export const EXPORT_CELL_W = 14;
export const EXPORT_CELL_H = 22;
export const GRID_PRESETS: readonly GridSizePreset[] = [
  { label: '40×20', cols: 40, rows: 20 },
  { label: '60×30', cols: 60, rows: 30 },
  { label: '80×24', cols: 80, rows: 24 },
  { label: '100×40', cols: 100, rows: 40 },
];
export const ZOOM_OPTIONS: readonly ZoomOption[] = [75, 100, 125, 150];
export const FPS_OPTIONS: FpsOption[] = [4, 8, 12, 24];
export const DEFAULT_PALETTE: [string, string, string, string] = [
  '#1e3a8a',
  '#38bdf8',
  '#a855f7',
  '#f8fafc',
];

export const CHAR_CATEGORIES: Record<CharCategory, { label: string; chars: string[] }> = {
  symbols: {
    label: 'Simboli',
    chars: [
      '@', '#', '%', '&', '*', '+', '=', '-', ':', '.', '/', '\\', '|', '_',
      'O', 'X', '0', '1', '░', '▒', '▓', '█',
    ],
  },
  letters: {
    label: 'Lettere',
    chars: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split(''),
  },
  digits: {
    label: 'Numeri',
    chars: '0123456789'.split(''),
  },
  blocks: {
    label: 'Box & FX',
    chars: [
      '░', '▒', '▓', '█', '▄', '▀', '■', '□', '◆', '◇', '●', '○', '▲', '▼',
      '★', '✦', '┌', '┐', '└', '┘', '─', '│', '┼', '╔', '╗', '╚', '╝', '═', '║', '╬',
    ],
  },
};

/** Undo / redo depth (per stack). */
export const HISTORY_LIMIT = 30;
