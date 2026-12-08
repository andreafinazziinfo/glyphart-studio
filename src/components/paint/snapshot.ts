/** Snapshot codec for Paint: sanitize untrusted input (.glyph, autosave, relay) and serialize the document. */
import { DEFAULT_COLS, DEFAULT_ROWS, FPS_OPTIONS } from './constants';
import { cloneLayers, createEmptyGrid } from './grid';
import type { AsciiPaintSnapshot, FpsOption, HydratedPaintDocument, PaintCell, PaintFrame, PaintLayer } from './types';
import { t } from '../../i18n/i18n';

export function clampFpsOption(rawFps: unknown): FpsOption {
  if (typeof rawFps !== 'number' || !Number.isFinite(rawFps)) return 8;
  let best: FpsOption = FPS_OPTIONS[0];
  let bestDist = Math.abs(rawFps - best);
  for (const opt of FPS_OPTIONS) {
    const dist = Math.abs(rawFps - opt);
    if (dist < bestDist) {
      best = opt;
      bestDist = dist;
    }
  }
  return best;
}

export function inferSnapshotDimensions(snapshot: AsciiPaintSnapshot): {
  cols: number;
  rows: number;
} {
  const clampDim = (v: unknown, min: number, max: number): number | null =>
    typeof v === 'number' && Number.isFinite(v)
      ? Math.max(min, Math.min(max, Math.round(v)))
      : null;

  const explicitCols = clampDim(snapshot.cols, 20, 120);
  const explicitRows = clampDim(snapshot.rows, 12, 60);
  if (explicitCols !== null && explicitRows !== null) {
    return { cols: explicitCols, rows: explicitRows };
  }

  for (const rawFrame of snapshot.frames) {
    if (!rawFrame || typeof rawFrame !== 'object') continue;
    const rawLayers = (rawFrame as Record<string, unknown>).layers;
    if (!Array.isArray(rawLayers)) continue;
    for (const rawLayer of rawLayers) {
      if (!rawLayer || typeof rawLayer !== 'object') continue;
      const rawGrid = (rawLayer as Record<string, unknown>).grid;
      if (Array.isArray(rawGrid) && rawGrid.length > 0 && Array.isArray(rawGrid[0])) {
        const rows = clampDim(rawGrid.length, 12, 60);
        const cols = clampDim(rawGrid[0].length, 20, 120);
        if (cols !== null && rows !== null) {
          return {
            cols: explicitCols ?? cols,
            rows: explicitRows ?? rows,
          };
        }
      }
    }
  }

  return {
    cols: explicitCols ?? DEFAULT_COLS,
    rows: explicitRows ?? DEFAULT_ROWS,
  };
}

export function sanitizeGrid(rawGrid: unknown, cols: number, rows: number): PaintCell[][] {
  const grid = createEmptyGrid(cols, rows);
  if (!Array.isArray(rawGrid)) return grid;
  const maxR = Math.min(rows, rawGrid.length);
  for (let r = 0; r < maxR; r++) {
    const rawRow = rawGrid[r];
    if (!Array.isArray(rawRow)) continue;
    const maxC = Math.min(cols, rawRow.length);
    for (let c = 0; c < maxC; c++) {
      const rawCell = rawRow[c];
      if (!rawCell || typeof rawCell !== 'object') continue;
      const cellObj = rawCell as Record<string, unknown>;
      grid[r][c] = {
        char: typeof cellObj.char === 'string' ? cellObj.char : '',
        color: typeof cellObj.color === 'string' ? cellObj.color : '',
        bg: typeof cellObj.bg === 'string' ? cellObj.bg : '',
      };
    }
  }
  return grid;
}

const nonEmptyString = (v: unknown): v is string => typeof v === 'string' && v.length > 0;

function sanitizeLayer(rawLayer: unknown, fi: number, li: number, cols: number, rows: number): PaintLayer | null {
  if (!rawLayer || typeof rawLayer !== 'object') return null;
  const layerObj = rawLayer as Record<string, unknown>;
  const rawOpacity =
    typeof layerObj.opacity === 'number' && Number.isFinite(layerObj.opacity)
      ? layerObj.opacity
      : 1;
  return {
    id: nonEmptyString(layerObj.id) ? layerObj.id : `layer_${fi + 1}_${li + 1}`,
    name: nonEmptyString(layerObj.name) ? layerObj.name : t('paint.layerN', { n: String(li + 1) }),
    visible: typeof layerObj.visible === 'boolean' ? layerObj.visible : true,
    opacity: Math.max(0.1, Math.min(1, rawOpacity)),
    grid: sanitizeGrid(layerObj.grid, cols, rows),
  };
}

function sanitizeFrame(rawFrame: unknown, fi: number, cols: number, rows: number): PaintFrame | null {
  if (!rawFrame || typeof rawFrame !== 'object') return null;
  const frameObj = rawFrame as Record<string, unknown>;
  const rawLayers: unknown[] = Array.isArray(frameObj.layers) ? frameObj.layers : [];
  const layers: PaintLayer[] = [];

  for (let li = 0; li < rawLayers.length; li++) {
    const layer = sanitizeLayer(rawLayers[li], fi, li, cols, rows);
    if (layer) layers.push(layer);
  }

  if (layers.length === 0) {
    layers.push({
      id: `layer_${fi + 1}_1`,
      name: t('paint.layerN', { n: '1' }),
      visible: true,
      opacity: 1,
      grid: createEmptyGrid(cols, rows),
    });
  }

  return {
    id: nonEmptyString(frameObj.id) ? frameObj.id : `frame_${fi + 1}`,
    layers,
  };
}

export function sanitizePaintSnapshot(
  snapshot: AsciiPaintSnapshot | null | undefined
): HydratedPaintDocument | null {
  if (!snapshot || typeof snapshot !== 'object' || !Array.isArray(snapshot.frames)) {
    return null;
  }

  const { cols, rows } = inferSnapshotDimensions(snapshot);
  const frames: PaintFrame[] = [];
  for (let fi = 0; fi < snapshot.frames.length; fi++) {
    const frame = sanitizeFrame(snapshot.frames[fi], fi, cols, rows);
    if (frame) frames.push(frame);
  }

  if (frames.length === 0) return null;

  const rawIdx =
    typeof snapshot.activeFrameIdx === 'number' &&
    Number.isFinite(snapshot.activeFrameIdx)
      ? Math.trunc(snapshot.activeFrameIdx)
      : 0;
  const activeFrameIdx = Math.max(0, Math.min(frames.length - 1, rawIdx));
  const targetLayers = frames[activeFrameIdx].layers;
  const activeLayerId =
    targetLayers[targetLayers.length - 1]?.id ?? targetLayers[0].id;

  return {
    frames,
    fps: clampFpsOption(snapshot.fps),
    activeFrameIdx,
    activeLayerId,
    cols,
    rows,
  };
}

export function getMaxNumericIdSuffix(frames: PaintFrame[]): number {
  let maxId = 10;
  const inspect = (id: string) => {
    const match = /(\d+)$/.exec(id);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxId) maxId = n;
    }
  };
  for (const frame of frames) {
    inspect(frame.id);
    for (const layer of frame.layers) {
      inspect(layer.id);
    }
  }
  return maxId;
}

export function serializePaintSnapshot(
  frames: PaintFrame[],
  fps: FpsOption,
  activeFrameIdx: number,
  cols: number,
  rows: number
): AsciiPaintSnapshot {
  return {
    frames: frames.map((frame) => ({
      id: frame.id,
      layers: cloneLayers(frame.layers),
    })),
    fps,
    activeFrameIdx,
    cols,
    rows,
  };
}
