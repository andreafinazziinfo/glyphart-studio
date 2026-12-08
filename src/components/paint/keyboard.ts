/** Pure keyboard mapping for Paint: tool hotkeys and the text tool's cursor / typing actions. */
import type { GridPoint, PaintTool } from './types';

export const TOOL_HOTKEYS: Readonly<Record<string, PaintTool>> = {
  b: 'brush',
  x: 'boxdraw',
  l: 'line',
  r: 'rect',
  c: 'circle',
  g: 'fill',
  i: 'picker',
  t: 'text',
  e: 'eraser',
};

export interface KeyLike {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
}

export type HistoryShortcut = 'undo' | 'redo' | null;

/** Ctrl/Cmd+Z undo, Ctrl/Cmd+Shift+Z and Ctrl/Cmd+Y redo. */
export function historyShortcut(e: KeyLike): HistoryShortcut {
  if (!e.metaKey && !e.ctrlKey) return null;
  const key = e.key.toLowerCase();
  if (key === 'z') return e.shiftKey ? 'redo' : 'undo';
  if (key === 'y') return 'redo';
  return null;
}

/** Tool for a single-key hotkey without modifiers, or null. */
export function toolForHotkey(e: KeyLike): PaintTool | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  const key = e.key.toLowerCase();
  return Object.hasOwn(TOOL_HOTKEYS, key) ? TOOL_HOTKEYS[key] : null;
}

export type TextKeyAction =
  | { kind: 'exit' }
  | { kind: 'move'; cursor: GridPoint }
  /** Clear `at` (when in bounds) and move the cursor back. */
  | { kind: 'erase'; at: GridPoint; cursor: GridPoint }
  /** Write `char` at `at` (when in bounds); `cursor` null means the cursor stays (bottom-right corner). */
  | { kind: 'write'; at: GridPoint; char: string; cursor: GridPoint | null };

const ARROWS: Readonly<Record<string, (cur: GridPoint, cols: number, rows: number) => GridPoint>> = {
  ArrowLeft: (cur) => ({ col: Math.max(0, cur.col - 1), row: cur.row }),
  ArrowRight: (cur, cols) => ({ col: Math.min(cols - 1, cur.col + 1), row: cur.row }),
  ArrowUp: (cur) => ({ col: cur.col, row: Math.max(0, cur.row - 1) }),
  ArrowDown: (cur, _cols, rows) => ({ col: cur.col, row: Math.min(rows - 1, cur.row + 1) }),
};

/** Cursor after writing at `cur`: next column, else the line start of the next row, else stays. */
function advanceCursor(cur: GridPoint, cols: number, rows: number, lineStartCol: number): GridPoint | null {
  if (cur.col + 1 < cols) return { col: cur.col + 1, row: cur.row };
  if (cur.row + 1 < rows) return { col: Math.min(cols - 1, lineStartCol), row: cur.row + 1 };
  return null;
}

/**
 * What a key does in text mode with an active cursor; null when the key is not a text key (it then
 * falls through to the tool hotkeys).
 */
export function textKeyAction(
  e: KeyLike,
  cur: GridPoint,
  cols: number,
  rows: number,
  lineStartCol: number
): TextKeyAction | null {
  if (e.key === 'Escape') return { kind: 'exit' };
  if (Object.hasOwn(ARROWS, e.key)) {
    const arrow = ARROWS[e.key];
    return { kind: 'move', cursor: arrow(cur, cols, rows) };
  }
  if (e.key === 'Enter') {
    return { kind: 'move', cursor: { col: Math.min(cols - 1, lineStartCol), row: Math.min(rows - 1, cur.row + 1) } };
  }
  if (e.key === 'Backspace') {
    const prev = { col: Math.max(0, cur.col - 1), row: cur.row };
    return { kind: 'erase', at: prev, cursor: prev };
  }
  if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
    return {
      kind: 'write',
      at: cur,
      char: e.key === ' ' ? '' : e.key,
      cursor: advanceCursor(cur, cols, rows, lineStartCol),
    };
  }
  return null;
}
