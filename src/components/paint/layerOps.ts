/** Pure layer-stack and frame-list operations. Inputs are never mutated. */
import { cloneGrid, createEmptyGrid, isCellEmpty, resizeGrid } from './grid';
import type { PaintCell, PaintFrame, PaintLayer } from './types';

/** Inserts `layer` right above the layer `aboveId` (or at the top when it is not in the stack). */
export function insertLayerAbove(layers: PaintLayer[], aboveId: string, layer: PaintLayer): PaintLayer[] {
  const activeIdx = layers.findIndex((l) => l.id === aboveId);
  const insertIdx = activeIdx >= 0 ? activeIdx + 1 : layers.length;
  return [...layers.slice(0, insertIdx), layer, ...layers.slice(insertIdx)];
}

export function createBlankLayer(id: string, name: string, cols: number, rows: number): PaintLayer {
  return { id, name, visible: true, opacity: 1, grid: createEmptyGrid(cols, rows) };
}

export function duplicateLayer(layer: PaintLayer, id: string): PaintLayer {
  return {
    id,
    name: `${layer.name} copia`,
    visible: layer.visible,
    opacity: layer.opacity,
    grid: cloneGrid(layer.grid),
  };
}

/** Flattens `upper` onto a copy of `lower` (resized to cols x rows) with the compositor's occlusion rules. */
export function mergeGridDown(
  lower: PaintCell[][],
  upper: PaintCell[][],
  cols: number,
  rows: number
): PaintCell[][] {
  const mergedGrid = resizeGrid(lower, cols, rows);
  const maxR = Math.min(rows, upper.length);
  for (let r = 0; r < maxR; r++) {
    const upperRow = upper[r];
    if (!upperRow) continue;
    const maxC = Math.min(cols, upperRow.length);
    for (let c = 0; c < maxC; c++) {
      const cell = upperRow[c];
      if (isCellEmpty(cell)) continue;
      const hasChar = cell.char !== '' && cell.char !== ' ';
      const hasBg = cell.bg !== '';

      if (hasBg) {
        mergedGrid[r][c].bg = cell.bg;
        if (!hasChar) {
          mergedGrid[r][c].char = '';
          mergedGrid[r][c].color = '';
        }
      }
      if (hasChar) {
        mergedGrid[r][c].char = cell.char;
        mergedGrid[r][c].color = cell.color;
      }
    }
  }
  return mergedGrid;
}

export interface MergeDownResult {
  layers: PaintLayer[];
  lower: PaintLayer;
  upper: PaintLayer;
}

/** Merges the layer `layerId` into the one below it; null for the bottom layer or an unknown id. */
export function mergeLayerDown(
  layers: PaintLayer[],
  layerId: string,
  cols: number,
  rows: number
): MergeDownResult | null {
  const idx = layers.findIndex((l) => l.id === layerId);
  if (idx <= 0) return null;
  const lower = layers[idx - 1];
  const upper = layers[idx];
  const mergedLayer: PaintLayer = { ...lower, grid: mergeGridDown(lower.grid, upper.grid, cols, rows) };
  return {
    layers: [...layers.slice(0, idx - 1), mergedLayer, ...layers.slice(idx + 1)],
    lower,
    upper,
  };
}

/** Removes a layer; `fallbackId` is the layer below it (or the first) to select afterwards. */
export function removeLayer(
  layers: PaintLayer[],
  layerId: string
): { layers: PaintLayer[]; fallbackId: string | undefined } {
  const idx = layers.findIndex((l) => l.id === layerId);
  const next = layers.filter((l) => l.id !== layerId);
  const fallback = next[Math.max(0, idx - 1)] ?? next[0];
  return { layers: next, fallbackId: fallback?.id };
}

/** Moves a layer one step (+1 towards the top); null when the move is out of range. */
export function moveLayer(layers: PaintLayer[], layerId: string, delta: 1 | -1): PaintLayer[] | null {
  const idx = layers.findIndex((l) => l.id === layerId);
  const targetIdx = idx + delta;
  if (idx < 0 || targetIdx < 0 || targetIdx >= layers.length) return null;
  const next = layers.slice();
  const [moved] = next.splice(idx, 1);
  next.splice(targetIdx, 0, moved);
  return next;
}

export function updateLayer(
  layers: PaintLayer[],
  layerId: string,
  patch: (layer: PaintLayer) => Partial<PaintLayer>
): PaintLayer[] {
  return layers.map((l) => (l.id === layerId ? { ...l, ...patch(l) } : l));
}

export const clampLayerOpacity = (opacity: number) => Math.max(0.1, Math.min(1, opacity));

// --- Frames ---------------------------------------------------------------------------------------------

export function insertFrameAt(frames: PaintFrame[], idx: number, frame: PaintFrame): PaintFrame[] {
  return [...frames.slice(0, idx), frame, ...frames.slice(idx)];
}

export function replaceFrameLayers(frames: PaintFrame[], frameIdx: number, layers: PaintLayer[]): PaintFrame[] {
  return frames.map((frame, fi) => (fi === frameIdx ? { ...frame, layers } : frame));
}

export function replaceLayerGrid(
  frames: PaintFrame[],
  frameIdx: number,
  layerId: string,
  grid: PaintCell[][]
): PaintFrame[] {
  return frames.map((frame, fi) =>
    fi === frameIdx
      ? {
          ...frame,
          layers: frame.layers.map((layer) => (layer.id === layerId ? { ...layer, grid } : layer)),
        }
      : frame
  );
}

export function resizeAllFrames(frames: PaintFrame[], cols: number, rows: number): PaintFrame[] {
  return frames.map((frame) => ({
    ...frame,
    layers: frame.layers.map((layer) => ({
      ...layer,
      grid: resizeGrid(layer.grid, cols, rows),
    })),
  }));
}

/** Id of the top-most layer of a frame (the default selection). */
export const topLayerId = (frame: PaintFrame | undefined): string | undefined =>
  frame?.layers[frame.layers.length - 1]?.id;
