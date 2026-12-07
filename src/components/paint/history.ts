/** Undo / redo stacks of layer-stack snapshots (active frame only). Pure. */
import { HISTORY_LIMIT } from './constants';
import { cloneLayers } from './grid';
import type { PaintLayer } from './types';

export type LayerHistory = PaintLayer[][];

/** Appends a deep copy of `layers`, keeping at most HISTORY_LIMIT entries. */
export function pushHistory(stack: LayerHistory, layers: PaintLayer[]): LayerHistory {
  return [...stack.slice(-(HISTORY_LIMIT - 1)), cloneLayers(layers)];
}

export function popHistory(stack: LayerHistory): LayerHistory {
  return stack.slice(0, -1);
}

export function peekHistory(stack: LayerHistory): PaintLayer[] | undefined {
  return stack[stack.length - 1];
}
