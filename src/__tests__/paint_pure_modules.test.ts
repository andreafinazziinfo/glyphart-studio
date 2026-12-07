/**
 * Unit tests of the pure Paint modules extracted from AsciiPaintStudio (TD-002). The component-level
 * behaviour is pinned by AsciiPaintStudio.characterization.test.tsx; these cover the algorithms directly,
 * including edge cases the UI cannot reach easily.
 */
import { describe, expect, it } from 'vitest';
import { DOUBLE_BOX_LUT, SINGLE_BOX_LUT, isBoxDrawChar, paintSmartBoxCell, recomputeBoxCell } from '../components/paint/boxDraw';
import { drawLayersToContext } from '../components/paint/canvasRender';
import { HISTORY_LIMIT } from '../components/paint/constants';
import { buildPaintSvg, buildTerminalGridFrames, escapeXml, generateAnsi24Bit, hexToRgb } from '../components/paint/exporters';
import { floodFillGrid } from '../components/paint/floodFill';
import {
  cloneLayers,
  compositeLayersToGrid,
  countNonEmptyInGrid,
  createEmptyGrid,
  getEffectiveLayers,
  gridToPlainText,
  resizeGrid,
} from '../components/paint/grid';
import { peekHistory, popHistory, pushHistory } from '../components/paint/history';
import { historyShortcut, textKeyAction, toolForHotkey, type KeyLike } from '../components/paint/keyboard';
import {
  clampLayerOpacity,
  insertFrameAt,
  insertLayerAbove,
  mergeLayerDown,
  moveLayer,
  removeLayer,
  replaceLayerGrid,
  resizeAllFrames,
  topLayerId,
  updateLayer,
} from '../components/paint/layerOps';
import {
  bresenhamLine,
  ellipseOutlinePoints,
  getSymmetryPoints,
  orthogonalPath,
  rectOutlinePoints,
} from '../components/paint/shapes';
import {
  clampFpsOption,
  getMaxNumericIdSuffix,
  inferSnapshotDimensions,
  sanitizePaintSnapshot,
  serializePaintSnapshot,
} from '../components/paint/snapshot';
import { createStarterFrame } from '../components/paint/starterFrame';
import type { GridPoint, PaintCell, PaintFrame, PaintLayer } from '../components/paint/types';

const cell = (char: string, color = '#fff', bg = ''): PaintCell => ({ char, color, bg });
const layer = (id: string, grid: PaintCell[][], extra: Partial<PaintLayer> = {}): PaintLayer => ({
  id,
  name: id,
  visible: true,
  opacity: 1,
  grid,
  ...extra,
});
const key = (k: string, mods: Partial<KeyLike> = {}): KeyLike => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...mods,
});
const asSet = (pts: GridPoint[]) => new Set(pts.map((p) => `${p.col},${p.row}`));
const charsOf = (grid: PaintCell[][]) => grid.map((r) => r.map((c) => c.char || '.').join(''));

describe('shapes', () => {
  it('symmetry: no duplicate on the axis, 4 points off-axis with X+Y', () => {
    expect(getSymmetryPoints({ col: 2, row: 1 }, 10, 6, true, true)).toEqual([
      { col: 2, row: 1 },
      { col: 7, row: 1 },
      { col: 2, row: 4 },
      { col: 7, row: 4 },
    ]);
    // odd width: the centre column mirrors onto itself
    expect(getSymmetryPoints({ col: 4, row: 0 }, 9, 6, true, false)).toEqual([{ col: 4, row: 0 }]);
    expect(getSymmetryPoints({ col: 1, row: 1 }, 9, 6, false, false)).toEqual([{ col: 1, row: 1 }]);
  });

  it('bresenham includes both endpoints and is 8-connected', () => {
    const pts = bresenhamLine(0, 0, 5, 2);
    expect(pts[0]).toEqual({ col: 0, row: 0 });
    expect(pts.at(-1)).toEqual({ col: 5, row: 2 });
    for (let i = 1; i < pts.length; i++) {
      expect(Math.max(Math.abs(pts[i].col - pts[i - 1].col), Math.abs(pts[i].row - pts[i - 1].row))).toBe(1);
    }
    expect(bresenhamLine(3, 3, 3, 3)).toEqual([{ col: 3, row: 3 }]);
    expect(bresenhamLine(4, 1, 0, 1)).toHaveLength(5);
  });

  it('orthogonal path is 4-connected, major axis first', () => {
    const pts = orthogonalPath(0, 0, 3, 1);
    expect(pts).toEqual([
      { col: 0, row: 0 },
      { col: 1, row: 0 },
      { col: 2, row: 0 },
      { col: 3, row: 0 },
      { col: 3, row: 1 },
    ]);
    expect(orthogonalPath(0, 0, 1, 3).slice(0, 4).every((p) => p.col === 0)).toBe(true);
    const path = orthogonalPath(5, 5, 1, 2);
    expect(path.at(-1)).toEqual({ col: 1, row: 2 });
    for (let i = 1; i < path.length; i++) {
      expect(Math.abs(path[i].col - path[i - 1].col) + Math.abs(path[i].row - path[i - 1].row)).toBe(1);
    }
  });

  it('rect outline has no duplicates and handles lines and points', () => {
    const pts = rectOutlinePoints(5, 4, 1, 1);
    expect(pts).toHaveLength(2 * 5 + 2 * 2);
    expect(asSet(pts).size).toBe(pts.length);
    expect(rectOutlinePoints(2, 2, 2, 2)).toEqual([{ col: 2, row: 2 }]);
    expect(rectOutlinePoints(0, 3, 4, 3)).toHaveLength(5);
  });

  it('ellipse stays inside its box, is mirror symmetric, and degenerates to rect / point', () => {
    const pts = ellipseOutlinePoints(2, 1, 12, 7);
    expect(asSet(pts).size).toBe(pts.length);
    for (const p of pts) {
      expect(p.col).toBeGreaterThanOrEqual(2);
      expect(p.col).toBeLessThanOrEqual(12);
      expect(p.row).toBeGreaterThanOrEqual(1);
      expect(p.row).toBeLessThanOrEqual(7);
    }
    const set = asSet(pts);
    for (const p of pts) expect(set.has(`${14 - p.col},${p.row}`)).toBe(true);
    expect(ellipseOutlinePoints(3, 3, 3, 3)).toEqual([{ col: 3, row: 3 }]);
    expect(ellipseOutlinePoints(3, 1, 3, 5)).toEqual(rectOutlinePoints(3, 1, 3, 5));
  });
});

describe('flood fill', () => {
  it('fills the 4-connected region of identical cells only', () => {
    const g = createEmptyGrid(5, 3);
    for (let r = 0; r < 3; r++) g[r][2] = cell('|');
    floodFillGrid(g, 0, 0, cell('#', '#f00'));
    expect(charsOf(g)).toEqual(['##|..', '##|..', '##|..']);
  });

  it('is a no-op when the start already matches, and ignores out-of-bounds starts', () => {
    const g = createEmptyGrid(3, 2);
    g[0][0] = cell('x');
    const before = JSON.stringify(g);
    floodFillGrid(g, 0, 0, cell('x'));
    floodFillGrid(g, 9, 9, cell('y'));
    floodFillGrid([], 0, 0, cell('y'));
    expect(JSON.stringify(g)).toBe(before);
  });

  it('matches colour and background too, and writes independent cell copies', () => {
    const g = [[cell('a', '#1'), cell('a', '#2'), cell('a', '#1')]];
    const rep = cell('z');
    floodFillGrid(g, 0, 0, rep);
    expect(charsOf(g)).toEqual(['zaa']);
    expect(g[0][0]).not.toBe(rep);
  });
});

describe('smart box drawing', () => {
  it('connects neighbours with the right junctions (single and double)', () => {
    const g = createEmptyGrid(3, 3);
    for (const [c, r] of [
      [1, 0],
      [0, 1],
      [1, 1],
      [2, 1],
      [1, 2],
    ])
      paintSmartBoxCell(g, c, r, 'single', '#fff', '');
    expect(charsOf(g)).toEqual(['.│.', '─┼─', '.│.']);
    const d = createEmptyGrid(2, 2);
    paintSmartBoxCell(d, 0, 0, 'double', '#fff', '#000');
    paintSmartBoxCell(d, 1, 0, 'double', '#fff', '#000');
    paintSmartBoxCell(d, 1, 1, 'double', '#fff', '#000');
    expect(charsOf(d)).toEqual(['═╗', '.║']);
    expect(d[0][0].bg).toBe('#000');
  });

  it('LUTs cover all 16 masks; non box cells are left alone; out of bounds is ignored', () => {
    expect(SINGLE_BOX_LUT).toHaveLength(16);
    expect(DOUBLE_BOX_LUT).toHaveLength(16);
    expect(isBoxDrawChar('┼')).toBe(true);
    expect(isBoxDrawChar('#')).toBe(false);
    const g = [[cell('#')]];
    recomputeBoxCell(g, 0, 0);
    recomputeBoxCell(g, 5, 5);
    paintSmartBoxCell(g, -1, 0, 'single', '#fff', '');
    expect(g[0][0].char).toBe('#');
  });
});

describe('grid and compositing', () => {
  it('resize crops and pads with copies', () => {
    const g = [[cell('a'), cell('b')], [cell('c'), cell('d')]];
    const bigger = resizeGrid(g, 3, 3);
    expect(charsOf(bigger)).toEqual(['ab.', 'cd.', '...']);
    expect(bigger[0][0]).not.toBe(g[0][0]);
    expect(charsOf(resizeGrid(g, 1, 1))).toEqual(['a']);
  });

  it('composite: higher glyph wins, bg-only cell occludes the glyph below, hidden and solo respected', () => {
    const base = [[cell('a', '#1'), cell('b', '#1'), cell('c', '#1')]];
    const top = [[cell('', '', '#bg'), cell('T', '#2'), cell('', '')]];
    const layers = [layer('l1', base), layer('l2', top)];
    const out = compositeLayersToGrid(layers, null, 3, 1);
    expect(out[0]).toEqual([cell('', '', '#bg'), cell('T', '#2'), cell('c', '#1')]);
    expect(compositeLayersToGrid(layers, 'l1', 3, 1)[0][1].char).toBe('b');
    expect(compositeLayersToGrid([layer('l1', base, { visible: false })], null, 3, 1)[0][0].char).toBe('');
    // working grid replaces the live layer
    const working = [[cell('W'), cell(''), cell('')]];
    expect(compositeLayersToGrid(layers, null, 3, 1, 'l1', working)[0][0].char).toBe('');
    expect(compositeLayersToGrid([layer('l1', base)], null, 3, 1, 'l1', working)[0][0].char).toBe('W');
  });

  it('effective layers: an unknown solo id falls back to visible layers', () => {
    const ls = [layer('a', []), layer('b', [], { visible: false })];
    expect(getEffectiveLayers(ls, 'zzz').map((l) => l.id)).toEqual(['a']);
    expect(getEffectiveLayers(ls, 'b').map((l) => l.id)).toEqual(['b']);
  });

  it('counts non-empty cells and renders plain text with spaces', () => {
    const g = [[cell('a'), cell('', '', '#000'), cell('')]];
    expect(countNonEmptyInGrid(g)).toBe(2);
    expect(gridToPlainText(g, 3, 1)).toBe('a  ');
  });

  it('cloneLayers is deep', () => {
    const ls = [layer('a', [[cell('x')]])];
    const c = cloneLayers(ls);
    c[0].grid[0][0].char = 'y';
    expect(ls[0].grid[0][0].char).toBe('x');
  });
});

describe('snapshot codec', () => {
  it('fps snaps to the nearest option, defaults to 8', () => {
    expect([1, 5, 9, 11, 17, 100, Number.NaN, '12'].map(clampFpsOption)).toEqual([4, 4, 8, 12, 12, 24, 8, 8]);
  });

  it('dimensions: explicit values clamped, else inferred from the first grid, else defaults', () => {
    expect(inferSnapshotDimensions({ frames: [], fps: 8, activeFrameIdx: 0, cols: 5, rows: 500 })).toEqual({ cols: 20, rows: 60 });
    const grid = createEmptyGrid(33, 14);
    expect(inferSnapshotDimensions({ frames: [null, { layers: [{ grid }] }], fps: 8, activeFrameIdx: 0 })).toEqual({ cols: 33, rows: 14 });
    expect(inferSnapshotDimensions({ frames: [], fps: 8, activeFrameIdx: 0, cols: 40 })).toEqual({ cols: 40, rows: 30 });
  });

  it('sanitize -> serialize round trip, active layer is the top layer of the active frame', () => {
    const frames = [
      { id: 'f1', layers: [layer('a', createEmptyGrid(20, 12)), layer('b', createEmptyGrid(20, 12))] },
      { id: 'f2', layers: [layer('c', createEmptyGrid(20, 12))] },
    ];
    const doc = sanitizePaintSnapshot({ frames, fps: 12, activeFrameIdx: 0, cols: 20, rows: 12 })!;
    expect(doc.activeLayerId).toBe('b');
    const again = serializePaintSnapshot(doc.frames, doc.fps, doc.activeFrameIdx, doc.cols, doc.rows);
    expect(again).toEqual({ frames, fps: 12, activeFrameIdx: 0, cols: 20, rows: 12 });
    expect(sanitizePaintSnapshot(null)).toBeNull();
    expect(sanitizePaintSnapshot({ frames: [1, 'x'], fps: 8, activeFrameIdx: 0 })).toBeNull();
  });

  it('ids: generated for missing ids; max numeric suffix never below 10', () => {
    const doc = sanitizePaintSnapshot({ frames: [{ layers: [{}, null, {}] }], fps: 8, activeFrameIdx: -3 })!;
    expect(doc.frames[0].id).toBe('frame_1');
    expect(doc.frames[0].layers.map((l) => l.id)).toEqual(['layer_1_1', 'layer_1_3']);
    expect(doc.activeFrameIdx).toBe(0);
    expect(getMaxNumericIdSuffix([{ id: 'frame_3', layers: [layer('layer_77', [])] }])).toBe(77);
    expect(getMaxNumericIdSuffix([{ id: 'x', layers: [] }])).toBe(10);
  });
});

describe('exporters', () => {
  it('hexToRgb accepts #rgb and #rrggbb, rejects the rest', () => {
    expect(hexToRgb('#abc')).toEqual([170, 187, 204]);
    expect(hexToRgb(' 00ff7f ')).toEqual([0, 255, 127]);
    expect(hexToRgb('#zzz')).toBeNull();
    expect(hexToRgb('#12345')).toBeNull();
    expect(hexToRgb('#gg0000')).toBeNull();
  });

  it('ANSI: 24-bit SGR, resets between background runs, trailing reset', () => {
    const g = [[cell('a', '#ff0000', '#000000'), cell('b', '#ff0000'), cell('')], [cell(''), cell(''), cell('')]];
    expect(generateAnsi24Bit(g)).toBe(
      '\x1b[48;2;0;0;0m\x1b[38;2;255;0;0ma\x1b[0m\x1b[38;2;255;0;0mb\x1b[0m \n   \x1b[0m\n'
    );
  });

  it('SVG escapes text and attributes', () => {
    expect(escapeXml(`<a & "b" 'c'>`)).toBe('&lt;a &amp; &quot;b&quot; &apos;c&apos;&gt;');
    const svg = buildPaintSvg([[cell('<', '"x"', '#000')]], 1, 1);
    expect(svg).toContain('fill="&quot;x&quot;">&lt;</text>');
    expect(svg).toContain('<rect x="16" y="16" width="14" height="20" fill="#000" />');
  });

  it('terminal frames: composited chars, default FG, null transparent BG', () => {
    const frames: PaintFrame[] = [{ id: 'f', layers: [layer('l', [[cell('x', 'nope!', '#010203'), cell('')]])] }];
    const [f] = buildTerminalGridFrames(frames, 2, 1);
    expect(f).toEqual({ cols: 2, rows: 1, chars: ['x', ' '], colors: [[248, 250, 252], [248, 250, 252]], bgColors: [[1, 2, 3], null] });
  });
});

describe('history', () => {
  it('push copies deeply and caps the stack; pop / peek', () => {
    let stack: PaintLayer[][] = [];
    const ls = [layer('a', [[cell('x')]])];
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) stack = pushHistory(stack, ls);
    expect(stack).toHaveLength(HISTORY_LIMIT);
    expect(peekHistory(stack)![0].grid).not.toBe(ls[0].grid);
    expect(popHistory(stack)).toHaveLength(HISTORY_LIMIT - 1);
    expect(peekHistory([])).toBeUndefined();
  });
});

describe('layer and frame ops', () => {
  const ls = () => [layer('a', [[cell('a')]]), layer('b', [[cell('b')]]), layer('c', [[cell('', '', '#c')]])];

  it('insert above the given layer, or on top when unknown', () => {
    expect(insertLayerAbove(ls(), 'a', layer('n', [])).map((l) => l.id)).toEqual(['a', 'n', 'b', 'c']);
    expect(insertLayerAbove(ls(), '?', layer('n', [])).map((l) => l.id)).toEqual(['a', 'b', 'c', 'n']);
  });

  it('merge down flattens with occlusion and keeps the lower layer props; bottom layer cannot merge', () => {
    const r = mergeLayerDown(ls(), 'c', 1, 1)!;
    expect(r.layers.map((l) => l.id)).toEqual(['a', 'b']);
    expect(r.layers[1].grid[0][0]).toEqual({ char: '', color: '', bg: '#c' });
    expect(r.lower.id).toBe('b');
    expect(r.upper.id).toBe('c');
    expect(mergeLayerDown(ls(), 'a', 1, 1)).toBeNull();
    expect(mergeLayerDown(ls(), '?', 1, 1)).toBeNull();
  });

  it('remove returns the layer below as fallback; move respects bounds', () => {
    expect(removeLayer(ls(), 'b')).toMatchObject({ fallbackId: 'a' });
    expect(removeLayer(ls(), 'a').fallbackId).toBe('b');
    expect(moveLayer(ls(), 'a', 1)!.map((l) => l.id)).toEqual(['b', 'a', 'c']);
    expect(moveLayer(ls(), 'a', -1)).toBeNull();
    expect(moveLayer(ls(), 'c', 1)).toBeNull();
    expect(moveLayer(ls(), '?', 1)).toBeNull();
  });

  it('update / opacity clamp / frame helpers do not mutate inputs', () => {
    const src = ls();
    const next = updateLayer(src, 'b', (l) => ({ visible: !l.visible }));
    expect(src[1].visible).toBe(true);
    expect(next[1].visible).toBe(false);
    expect([0, 0.5, 3].map(clampLayerOpacity)).toEqual([0.1, 0.5, 1]);
    const frames: PaintFrame[] = [{ id: 'f1', layers: src }];
    expect(insertFrameAt(frames, 0, { id: 'f0', layers: [] }).map((f) => f.id)).toEqual(['f0', 'f1']);
    const replaced = replaceLayerGrid(frames, 0, 'a', [[cell('Z')]]);
    expect(replaced[0].layers[0].grid[0][0].char).toBe('Z');
    expect(frames[0].layers[0].grid[0][0].char).toBe('a');
    expect(resizeAllFrames(frames, 2, 2)[0].layers[2].grid).toHaveLength(2);
    expect(topLayerId(frames[0])).toBe('c');
    expect(topLayerId(undefined)).toBeUndefined();
  });

  it('starter frame: two layers sized to the requested grid', () => {
    const f = createStarterFrame(['#000', '#111', '#222', '#333'], 60, 30);
    expect(f.layers.map((l) => [l.id, l.grid.length, l.grid[0].length])).toEqual([
      ['layer_1', 30, 60],
      ['layer_2', 30, 60],
    ]);
  });
});

describe('keyboard mapping', () => {
  it('history shortcuts', () => {
    expect(historyShortcut(key('z', { ctrlKey: true }))).toBe('undo');
    expect(historyShortcut(key('Z', { metaKey: true, shiftKey: true }))).toBe('redo');
    expect(historyShortcut(key('y', { ctrlKey: true }))).toBe('redo');
    expect(historyShortcut(key('z'))).toBeNull();
    expect(historyShortcut(key('x', { ctrlKey: true }))).toBeNull();
  });

  it('tool hotkeys ignore modifiers and unknown / prototype keys', () => {
    expect(toolForHotkey(key('G'))).toBe('fill');
    expect(toolForHotkey(key('g', { altKey: true }))).toBeNull();
    expect(toolForHotkey(key('q'))).toBeNull();
    expect(toolForHotkey(key('constructor'))).toBeNull();
  });

  it('text actions: arrows clamp, Enter returns to line start, Backspace, write and wrap', () => {
    const cur = { col: 9, row: 4 };
    expect(textKeyAction(key('ArrowRight'), cur, 10, 5, 2)).toEqual({ kind: 'move', cursor: { col: 9, row: 4 } });
    expect(textKeyAction(key('ArrowDown'), cur, 10, 5, 2)).toEqual({ kind: 'move', cursor: { col: 9, row: 4 } });
    expect(textKeyAction(key('ArrowUp'), cur, 10, 5, 2)).toEqual({ kind: 'move', cursor: { col: 9, row: 3 } });
    expect(textKeyAction(key('ArrowLeft'), { col: 0, row: 0 }, 10, 5, 2)).toEqual({ kind: 'move', cursor: { col: 0, row: 0 } });
    expect(textKeyAction(key('Enter'), { col: 5, row: 1 }, 10, 5, 2)).toEqual({ kind: 'move', cursor: { col: 2, row: 2 } });
    expect(textKeyAction(key('Backspace'), { col: 0, row: 1 }, 10, 5, 2)).toEqual({
      kind: 'erase',
      at: { col: 0, row: 1 },
      cursor: { col: 0, row: 1 },
    });
    expect(textKeyAction(key(' '), { col: 3, row: 1 }, 10, 5, 2)).toEqual({
      kind: 'write',
      at: { col: 3, row: 1 },
      char: '',
      cursor: { col: 4, row: 1 },
    });
    expect(textKeyAction(key('k'), { col: 9, row: 1 }, 10, 5, 2)).toMatchObject({ cursor: { col: 2, row: 2 } });
    expect(textKeyAction(key('k'), cur, 10, 5, 2)).toMatchObject({ kind: 'write', cursor: null });
    expect(textKeyAction(key('Escape'), cur, 10, 5, 2)).toEqual({ kind: 'exit' });
    expect(textKeyAction(key('k', { ctrlKey: true }), cur, 10, 5, 2)).toBeNull();
    expect(textKeyAction(key('Tab'), cur, 10, 5, 2)).toBeNull();
  });
});

describe('canvas compositor (drawLayersToContext)', () => {
  function recorder() {
    const log: string[] = [];
    const ctx = new Proxy({} as Record<string, unknown>, {
      get: (_t, p) => (...args: unknown[]) => log.push(`${String(p)}(${args.join(',')})`),
      set: (_t, p, v) => {
        log.push(`${String(p)}=${String(v)}`);
        return true;
      },
    }) as unknown as CanvasRenderingContext2D;
    return { ctx, log };
  }

  it('an opaque higher layer prunes what is below; translucent layers stack', () => {
    const { ctx, log } = recorder();
    const lower = layer('l', [[cell('a', '#1', '#b1')]]);
    const upper = layer('u', [[cell('b', '#2', '#b2')]]);
    drawLayersToContext(ctx, [lower, upper], null, 1, 1, 1, 10, 10, 0, 0, false);
    expect(log.filter((l) => l.startsWith('fill'))).toEqual(['fillStyle=#b2', 'fillRect(0,0,10,10)', 'fillStyle=#2', 'fillText(b,5,5.5)']);
    const r2 = recorder();
    drawLayersToContext(r2.ctx, [lower, { ...upper, opacity: 0.5 }], null, 1, 1, 1, 10, 10, 0, 0, false);
    expect(r2.log.filter((l) => l.startsWith('fillText'))).toEqual(['fillText(a,5,5.5)', 'fillText(b,5,5.5)']);
  });

  it('tint replaces colours (background at 45% alpha); glow sets the shadow; nothing drawn without layers', () => {
    const { ctx, log } = recorder();
    drawLayersToContext(ctx, [layer('l', [[cell('a', '#1', '#b1')]])], null, 0.5, 1, 1, 10, 10, 0, 0, true, null, null, 'red');
    expect(log).toEqual([
      'shadowBlur=0',
      'globalAlpha=0.225',
      'fillStyle=red',
      'fillRect(0,0,10,10)',
      'globalAlpha=0.5',
      'shadowColor=red',
      'shadowBlur=10',
      'fillStyle=red',
      'fillText(a,5,5.5)',
      'globalAlpha=1',
      'shadowBlur=0',
    ]);
    const empty = recorder();
    drawLayersToContext(empty.ctx, [layer('l', [[cell('a')]], { visible: false })], null, 1, 1, 1, 10, 10, 0, 0, false);
    expect(empty.log).toEqual([]);
  });
});
