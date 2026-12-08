// @vitest-environment jsdom
/**
 * Characterization tests for ASCII Paint (TD-002).
 *
 * Written on the unchanged monolithic `AsciiPaintStudio` before it was split into pure modules, hooks and
 * panels. They lock the observable behaviour through the component's public contract only:
 *
 * - data: the snapshot getter (`snapshotGetterRef`, the same function `exportGlyphProject().paint` calls in
 *   App), `onSnapshotChange` and `onContentChange` (autosave);
 * - output: the exact bytes of every download (TXT, SVG, ANSI, SH, GIF, spritesheet), the clipboard text
 *   and the 2D-context call log of the canvases (main view, exports, "send to GPU").
 *
 * The snapshots in `__snapshots__/AsciiPaintStudio.characterization.test.tsx.snap` must not be updated
 * during a refactor: a diff means behaviour changed.
 */
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AsciiPaintStudio, type AsciiPaintSnapshot } from '../components/AsciiPaintStudio';

type Cell = { char: string; color: string; bg: string };
type Layer = { id: string; name: string; visible: boolean; opacity: number; grid: Cell[][] };
type Frame = { id: string; layers: Layer[] };
type Snap = Omit<AsciiPaintSnapshot, 'frames'> & { frames: Frame[]; cols: number; rows: number };

const PALETTE: [string, string, string, string] = ['#000000', '#38bdf8', '#a855f7', '#ffffff'];

// ---------------------------------------------------------------------------------------------------------
// Recording 2D context: every method call and property write, in order, as a compact string.
// ---------------------------------------------------------------------------------------------------------

const fmt = (v: unknown): string => {
  if (typeof v === 'number') return String(Math.round(v * 1000) / 1000);
  if (typeof v === 'string') return JSON.stringify(v);
  if (Array.isArray(v)) return `[${v.map(fmt).join(',')}]`;
  if (v && typeof v === 'object') return '{…}';
  return String(v);
};

interface Recorder {
  canvas: HTMLCanvasElement;
  log: string[];
}

let recorders: Recorder[] = [];
const recorderOf = new WeakMap<HTMLCanvasElement, Recorder>();

function recordingContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D {
  let rec = recorderOf.get(canvas);
  if (!rec) {
    rec = { canvas, log: [] };
    recorderOf.set(canvas, rec);
    recorders.push(rec);
  }
  const { log } = rec;
  const props: Record<string, unknown> = {};
  return new Proxy({} as Record<string | symbol, unknown>, {
    get(_t, p) {
      if (p === 'canvas') return canvas;
      if (typeof p === 'symbol') return undefined;
      if (p === 'getImageData') {
        return (x: number, y: number, w: number, h: number) => {
          log.push(`getImageData(${[x, y, w, h].map(fmt).join(',')})`);
          // Deterministic, non-uniform pixels so the GIF palette/quantizer path is exercised.
          const data = new Uint8ClampedArray(w * h * 4);
          for (let i = 0; i < data.length; i += 4) {
            data[i] = (i / 4) % 251;
            data[i + 1] = (i / 4) % 7 === 0 ? 200 : 10;
            data[i + 2] = 64;
            data[i + 3] = 255;
          }
          return { data, width: w, height: h };
        };
      }
      if (p === 'measureText') return () => ({ width: 8 });
      if (p in props) return props[p];
      return (...args: unknown[]) => {
        log.push(`${p}(${args.map(fmt).join(',')})`);
      };
    },
    set(_t, p, v) {
      if (typeof p === 'string') {
        props[p] = v;
        log.push(`${p}=${fmt(v)}`);
      }
      return true;
    },
  }) as unknown as CanvasRenderingContext2D;
}

/** Two independent 32-bit FNV-1a lanes: a stable 16-hex-digit fingerprint (no node:crypto in the DOM tsconfig). */
const hash = (input: string | Uint8Array) => {
  const units = typeof input === 'string' ? Array.from(input, (ch) => ch.codePointAt(0)!) : Array.from(input);
  let a = 0x811c9dc5;
  let b = 0x01000193 ^ units.length;
  for (const u of units) {
    a = Math.imul(a ^ u, 0x01000193) >>> 0;
    b = Math.imul(b ^ ((u * 31 + 7) & 0xffffffff), 0x01000193) >>> 0;
  }
  return a.toString(16).padStart(8, '0') + b.toString(16).padStart(8, '0');
};
/** Large logs are pinned by hash + length + a short prefix, small ones verbatim. */
const pinLog = (log: string[], verbatimMax = 160) =>
  log.length <= verbatimMax ? log : { length: log.length, fp: hash(log.join('\n')), head: log.slice(0, 40) };

// ---------------------------------------------------------------------------------------------------------
// rAF queue, downloads, clipboard
// ---------------------------------------------------------------------------------------------------------

let rafQueue = new Map<number, FrameRequestCallback>();
let rafId = 0;
function flushRaf() {
  act(() => {
    // A frame can schedule another one; run until quiet (bounded).
    for (let guard = 0; guard < 10 && rafQueue.size > 0; guard++) {
      const pending = [...rafQueue.values()];
      rafQueue.clear();
      for (const cb of pending) cb(0);
    }
  });
}

interface Download {
  name: string;
  blob: Blob;
}
let downloads: Download[] = [];
let lastBlob: Blob | null = null;

async function blobText(b: Blob) {
  return await b.text();
}
async function blobBytes(b: Blob) {
  return new Uint8Array(await b.arrayBuffer());
}

beforeEach(() => {
  recorders = [];
  downloads = [];
  lastBlob = null;
  rafQueue = new Map();
  rafId = 0;
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
    rafId += 1;
    rafQueue.set(rafId, cb);
    return rafId;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    rafQueue.delete(id);
  });
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement, type: string) {
    return type === '2d' ? recordingContext(this) : null;
  } as unknown as typeof HTMLCanvasElement.prototype.getContext);
  HTMLCanvasElement.prototype.toBlob = function (cb: BlobCallback, type?: string) {
    cb(new Blob([`PNG ${this.width}x${this.height}`], { type: type ?? 'image/png' }));
  };
  URL.createObjectURL = vi.fn((b: Blob | MediaSource) => {
    lastBlob = b as Blob;
    return 'blob:paint-test';
  });
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push({ name: this.download, blob: lastBlob as Blob });
  });
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  HTMLCanvasElement.prototype.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

// ---------------------------------------------------------------------------------------------------------
// Fixtures and mounting
// ---------------------------------------------------------------------------------------------------------

const COLS = 20;
const ROWS = 12;

const emptyGrid = (cols = COLS, rows = ROWS): Cell[][] =>
  Array.from({ length: rows }, () => Array.from({ length: cols }, () => ({ char: '', color: '', bg: '' })));

function put(grid: Cell[][], col: number, row: number, char: string, color = '#ffffff', bg = '') {
  grid[row][col] = { char, color, bg };
}

/** Two frames; frame 1 has Base (content) + Top (empty), frame 2 one layer with a small glyph. */
function fixture(): AsciiPaintSnapshot {
  const base = emptyGrid();
  put(base, 1, 1, 'A', '#ff0000');
  put(base, 2, 1, 'B', '#00ff00', '#000080');
  put(base, 3, 1, '', '', '#333333');
  for (let c = 5; c <= 9; c++) put(base, c, 6, '=', '#a855f7');
  const top = emptyGrid();
  put(top, 2, 1, 'T', '#ffffff');
  const f2 = emptyGrid();
  put(f2, 4, 4, '*', '#38bdf8');
  return {
    cols: COLS,
    rows: ROWS,
    fps: 8,
    activeFrameIdx: 0,
    frames: [
      {
        id: 'frame_1',
        layers: [
          { id: 'layer_1', name: 'Base', visible: true, opacity: 1, grid: base },
          { id: 'layer_2', name: 'Top', visible: true, opacity: 1, grid: top },
        ],
      },
      { id: 'frame_2', layers: [{ id: 'layer_3', name: 'Solo', visible: true, opacity: 1, grid: f2 }] },
    ],
  };
}

interface MountOpts {
  initial?: AsciiPaintSnapshot | null;
  isActive?: boolean;
  onSendToGpu?: (c: HTMLCanvasElement) => void;
  onNotify?: (m: string) => void;
}

function mount(opts: MountOpts = {}) {
  const getter: React.MutableRefObject<(() => AsciiPaintSnapshot) | null> = { current: null };
  const onSnapshotChange = vi.fn();
  const onContentChange = vi.fn();
  const props = {
    palette: PALETTE,
    snapshotGetterRef: getter,
    onSnapshotChange,
    onContentChange,
    onNotify: opts.onNotify,
    onSendToGpu: opts.onSendToGpu,
    onBackToStudio: () => {},
  };
  const utils = render(
    <AsciiPaintStudio {...props} initialSnapshot={opts.initial === undefined ? fixture() : opts.initial} isActive={opts.isActive ?? true} />
  );
  const canvas = utils.container.querySelector('canvas.cursor-crosshair') as HTMLCanvasElement;
  const snap = () => getter.current!() as Snap;
  const rerender = (extra: Partial<React.ComponentProps<typeof AsciiPaintStudio>>) =>
    utils.rerender(
      <AsciiPaintStudio {...props} initialSnapshot={opts.initial === undefined ? fixture() : opts.initial} isActive={opts.isActive ?? true} {...extra} />
    );
  return { ...utils, canvas, snap, getter, onSnapshotChange, onContentChange, rerender };
}

// ---------------------------------------------------------------------------------------------------------
// Readable dumps
// ---------------------------------------------------------------------------------------------------------

function dumpGrid(grid: Cell[][]) {
  const chars = grid.map((row) => row.map((c) => (c.char === '' ? (c.bg ? '▫' : '.') : c.char === ' ' ? '_' : c.char)).join(''));
  const cells: string[] = [];
  grid.forEach((row, r) =>
    row.forEach((c, col) => {
      if (c.char !== '' || c.bg !== '' || c.color !== '') cells.push(`${col},${r} ${JSON.stringify(c.char)} fg=${c.color || '-'} bg=${c.bg || '-'}`);
    })
  );
  return { chars, cells: cells.length <= 80 ? cells : { count: cells.length, fp: hash(cells.join('\n')) } };
}

function dump(s: Snap) {
  return {
    cols: s.cols,
    rows: s.rows,
    fps: s.fps,
    activeFrameIdx: s.activeFrameIdx,
    keys: Object.keys(s),
    frames: s.frames.map((f) => ({
      id: f.id,
      layers: f.layers.map((l) => ({ id: l.id, name: l.name, visible: l.visible, opacity: l.opacity, ...dumpGrid(l.grid) })),
    })),
  };
}

/** Active frame only (compact) */
const dumpActive = (s: Snap) => {
  const f = s.frames[s.activeFrameIdx];
  return { frame: f.id, layers: f.layers.map((l) => ({ id: l.id, name: l.name, ...dumpGrid(l.grid) })) };
};

// ---------------------------------------------------------------------------------------------------------
// Interaction helpers
// ---------------------------------------------------------------------------------------------------------

const at = (col: number, row: number, cols = COLS, rows = ROWS) => ({
  clientX: ((col + 0.5) * 100) / cols,
  clientY: ((row + 0.5) * 100) / rows,
});

function stroke(canvas: HTMLCanvasElement, path: [number, number][], cols = COLS, rows = ROWS) {
  const [first, ...rest] = path;
  fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, ...at(first[0], first[1], cols, rows) });
  for (const p of rest) fireEvent.pointerMove(canvas, { pointerId: 1, buttons: 1, ...at(p[0], p[1], cols, rows) });
  const last = path[path.length - 1];
  fireEvent.pointerUp(canvas, { pointerId: 1, ...at(last[0], last[1], cols, rows) });
}

const click = (title: string | RegExp) => fireEvent.click(screen.getByTitle(title));
const tool = (label: string) => click(new RegExp(`^${label} \\(`));
const symX = () => click("Specchia disegno lungo l'asse X centrale (Symmetry X)");
const symY = () => click("Specchia disegno lungo l'asse Y centrale (Symmetry Y)");
const key = (k: string, extra: Partial<KeyboardEventInit> = {}) => fireEvent.keyDown(window, { key: k, ...extra });

function activeToolLabel(): string | null {
  const btn = screen
    .getAllByRole('button')
    .find((b) => /^[A-Za-z ]+ \([A-Z]\)$/.test(b.title) && /to-(blue|orange)-500\/30/.test(b.className));
  return btn ? btn.title : null;
}

/** A layer name in the layers panel (the HUD shows the active layer name too). */
const layerName = (name: string) =>
  within(screen.getByRole('complementary', { name: 'Pannello livelli e frame' })).getByText(name);

const undoBtn = () => screen.getByTitle('Annulla (Ctrl+Z)') as HTMLButtonElement;
const redoBtn = () => screen.getByTitle('Ripeti (Ctrl+Shift+Z)') as HTMLButtonElement;

// =========================================================================================================

describe('Paint characterization: snapshot / autosave contract', () => {
  it('starter artwork (no snapshot): full snapshot shape and grids', () => {
    const { snap } = mount({ initial: null });
    expect(dump(snap())).toMatchSnapshot();
  });

  it('fixture hydrates as-is; getter returns fresh deep copies', () => {
    const { snap } = mount();
    const a = snap();
    expect(dump(a)).toMatchSnapshot();
    const b = snap();
    expect(b).toEqual(a);
    expect(b).not.toBe(a);
    expect(b.frames[0].layers[0].grid).not.toBe(a.frames[0].layers[0].grid);
  });

  it('onSnapshotChange fires on mount and after edits; onContentChange skips the mount', () => {
    const { canvas, onSnapshotChange, onContentChange } = mount();
    expect(onSnapshotChange).toHaveBeenCalledTimes(1);
    expect(onContentChange).toHaveBeenCalledTimes(0);
    symX();
    stroke(canvas, [[0, 0]]);
    expect(onContentChange).toHaveBeenCalledTimes(1);
    expect(onSnapshotChange).toHaveBeenCalledTimes(2);
    const last = onSnapshotChange.mock.calls.at(-1)![0] as Snap;
    expect(dumpActive(last)).toMatchSnapshot();
    // Changing fps and frame also count as content changes
    fireEvent.click(screen.getByRole('button', { name: '12' }));
    click('Frame successivo');
    expect(onContentChange).toHaveBeenCalledTimes(3);
    expect((onSnapshotChange.mock.calls.at(-1)![0] as Snap).fps).toBe(12);
    expect((onSnapshotChange.mock.calls.at(-1)![0] as Snap).activeFrameIdx).toBe(1);
  });

  it('restoredSnapshot with a new version re-hydrates and clears undo; same version is ignored', () => {
    const { snap, canvas, rerender } = mount();
    stroke(canvas, [[0, 0]]);
    expect(undoBtn().disabled).toBe(false);
    const restored = fixture();
    (restored.frames[0] as Frame).layers[0].name = 'Restored';
    restored.fps = 24;
    restored.activeFrameIdx = 1;
    rerender({ restoredSnapshot: { version: 1, data: restored } });
    expect(dump(snap())).toMatchSnapshot();
    expect(undoBtn().disabled).toBe(true);
    const other = fixture();
    (other.frames[0] as Frame).layers[0].name = 'Ignored';
    rerender({ restoredSnapshot: { version: 1, data: other } });
    expect(snap().frames[0].layers[0].name).toBe('Restored');
  });

  it('restoredSnapshot is used for the initial state when no initialSnapshot is given', () => {
    const getter: React.MutableRefObject<(() => AsciiPaintSnapshot) | null> = { current: null };
    const data = fixture();
    data.activeFrameIdx = 1;
    render(<AsciiPaintStudio palette={PALETTE} getSnapshotRef={getter} restoredSnapshot={{ version: 3, data }} />);
    expect(dump(getter.current!() as Snap)).toMatchSnapshot();
  });

  it('paletteColors (legacy prop) and default palette feed the starter art and the FG swatches', () => {
    const getter: React.MutableRefObject<(() => AsciiPaintSnapshot) | null> = { current: null };
    const { unmount } = render(<AsciiPaintStudio paletteColors={['#111111', '#222222']} getSnapshotRef={getter} />);
    const swatches = screen.getAllByLabelText(/Colore testo palette/).map((b) => b.getAttribute('aria-label'));
    expect({ swatches, starter: hash(JSON.stringify(getter.current!())) }).toMatchSnapshot();
    unmount();
    render(<AsciiPaintStudio getSnapshotRef={getter} />);
    const swatches2 = screen.getAllByLabelText(/Colore testo palette/).map((b) => b.getAttribute('aria-label'));
    expect({ swatches2, starter: hash(JSON.stringify(getter.current!())) }).toMatchSnapshot();
  });

  it('id counter continues from the highest numeric suffix in the restored data', () => {
    const data = fixture();
    (data.frames[0] as Frame).layers[1].id = 'layer_41';
    const { snap } = mount({ initial: data });
    click('Aggiungi nuovo livello');
    fireEvent.click(screen.getByRole('button', { name: /Add/ }));
    expect(snap().frames.map((f) => [f.id, f.layers.map((l) => l.id)])).toMatchSnapshot();
  });
});

describe('Paint characterization: drawing tools', () => {
  it('brush with default Symmetry X (drag with Bresenham interpolation)', () => {
    const { canvas, snap } = mount();
    click('Mostra/Nascondi griglia'); // irrelevant to data, exercised for coverage of the toggle
    stroke(canvas, [
      [1, 9],
      [6, 11],
    ]);
    expect(dumpActive(snap())).toMatchSnapshot();
  });

  it('brush with Symmetry Y only, and with X+Y', () => {
    const { canvas, snap } = mount();
    symX();
    symY();
    stroke(canvas, [[2, 3]]);
    const yOnly = dumpActive(snap());
    symX();
    stroke(canvas, [[4, 2]]);
    expect({ yOnly, xy: dumpActive(snap()) }).toMatchSnapshot();
  });

  it('brush uses the selected glyph category char, custom char, FG/BG swatches and swap', () => {
    const { canvas, snap } = mount();
    symX();
    fireEvent.click(screen.getByRole('button', { name: 'Lettere' }));
    fireEvent.click(screen.getByTitle('Carattere "Q"'));
    fireEvent.click(screen.getByLabelText(`Colore testo palette 3: ${PALETTE[2]}`));
    fireEvent.click(screen.getByLabelText(`Colore sfondo palette 4: ${PALETTE[3]}`));
    stroke(canvas, [[0, 10]]);
    fireEvent.change(screen.getByLabelText('Carattere personalizzato'), { target: { value: 'xyλ' } });
    click('Scambia colori FG e BG');
    stroke(canvas, [[1, 10]]);
    fireEvent.click(screen.getByLabelText('BG Trasparente / Nessuno'));
    click('Scambia colori FG e BG'); // with transparent BG: BG takes the FG colour
    stroke(canvas, [[2, 10]]);
    fireEvent.change(screen.getByLabelText('Carattere personalizzato'), { target: { value: '' } });
    stroke(canvas, [[3, 10]]); // empty custom input keeps the previous active char
    fireEvent.change(screen.getByLabelText('Colore sfondo cella (BG)'), { target: { value: '#123456' } });
    stroke(canvas, [[4, 10]]);
    expect({
      grid: dumpActive(snap()),
      customValue: (screen.getByLabelText('Carattere personalizzato') as HTMLInputElement).value,
    }).toMatchSnapshot();
  });

  it('eraser clears cells along the drag (with symmetry)', () => {
    const { canvas, snap } = mount();
    // Active layer is the top-most (Top); erase on Base by selecting it.
    fireEvent.click(layerName('Base'));
    tool('Eraser');
    stroke(canvas, [
      [5, 6],
      [7, 6],
    ]);
    expect(dumpActive(snap())).toMatchSnapshot();
  });

  it('smart box: single and double styles, orthogonal path, junctions recomputed', () => {
    const { canvas, snap } = mount();
    symX();
    tool('Smart Box');
    stroke(canvas, [
      [2, 3],
      [8, 3],
      [8, 8],
    ]);
    stroke(canvas, [
      [5, 1],
      [5, 5],
    ]);
    fireEvent.click(screen.getByTitle(/Cornice Doppia/));
    stroke(canvas, [
      [12, 9],
      [16, 11],
    ]);
    fireEvent.click(screen.getByTitle(/Cornice Singola/));
    stroke(canvas, [[0, 0]]);
    expect(dumpActive(snap())).toMatchSnapshot();
  });

  it('line, rect and circle commit only on release; ellipse degenerate cases', () => {
    const { canvas, snap } = mount();
    symX();
    tool('Line');
    stroke(canvas, [
      [0, 2],
      [3, 3],
      [9, 7],
    ]);
    tool('Rect');
    stroke(canvas, [
      [11, 2],
      [18, 5],
    ]);
    tool('Circle');
    stroke(canvas, [
      [2, 6],
      [10, 11],
    ]);
    stroke(canvas, [
      [12, 7],
      [12, 10],
    ]); // zero width -> rect outline
    stroke(canvas, [[15, 9]]); // single point
    stroke(canvas, [
      [14, 6],
      [19, 9],
    ]);
    expect(dumpActive(snap())).toMatchSnapshot();
  });

  it('shape tool pointer-cancel commits like pointer-up; leave keeps the stroke going', () => {
    const { canvas, snap } = mount();
    symX();
    tool('Rect');
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, ...at(1, 1) });
    fireEvent.pointerMove(canvas, { pointerId: 1, ...at(4, 4) });
    fireEvent.pointerLeave(canvas, { pointerId: 1 });
    fireEvent.pointerCancel(canvas, { pointerId: 1 });
    // right button is ignored
    fireEvent.pointerDown(canvas, { button: 2, pointerId: 2, ...at(10, 10) });
    fireEvent.pointerUp(canvas, { pointerId: 2, ...at(10, 10) });
    expect(dumpActive(snap())).toMatchSnapshot();
  });

  it('fill: flood fill of the matching region, with symmetry, and no-op on identical cell', () => {
    const { canvas, snap } = mount();
    fireEvent.click(layerName('Base'));
    tool('Fill');
    stroke(canvas, [[0, 8]]); // empty region, symmetry X -> both seeds in same region
    const first = dumpActive(snap());
    stroke(canvas, [[6, 6]]); // the '=' run (5..9) with a different colour cell
    expect({ first, second: dumpActive(snap()) }).toMatchSnapshot();
    const before = JSON.stringify(snap());
    stroke(canvas, [[6, 6]]); // same replacement -> grid unchanged, but an undo step is pushed
    expect(JSON.stringify(snap())).toBe(before);
    expect(undoBtn().disabled).toBe(false);
  });

  it('picker samples the composited visible stack (char, FG, BG) and leaves the tool active', () => {
    const { canvas, snap } = mount();
    symX();
    tool('Picker');
    stroke(canvas, [[2, 1]]); // Top 'T' over Base 'B' with bg -> T / #ffffff / #000080
    expect(activeToolLabel()).toBe('Picker (I)');
    tool('Brush');
    stroke(canvas, [[0, 11]]);
    tool('Picker');
    stroke(canvas, [[3, 1]]); // bg-only cell: char kept, colour kept, bg taken
    tool('Brush');
    stroke(canvas, [[1, 11]]);
    tool('Picker');
    stroke(canvas, [[10, 10]]); // empty cell: bg cleared
    tool('Brush');
    stroke(canvas, [[2, 11]]);
    expect({
      grid: dumpActive(snap()),
      custom: (screen.getByLabelText('Carattere personalizzato') as HTMLInputElement).value,
    }).toMatchSnapshot();
  });

  it('text tool: typing, wrap, Enter, arrows, Backspace, Escape, space writes an empty char', () => {
    const { canvas, snap } = mount();
    tool('Text');
    stroke(canvas, [[16, 2]]);
    for (const k of ['H', 'i', ' ', '!']) key(k); // reaches col 19 then wraps to line start (16)
    key('Z');
    key('Enter');
    key('a');
    key('Backspace');
    key('Backspace');
    key('ArrowUp');
    key('ArrowLeft');
    key('ArrowLeft');
    key('ArrowDown');
    key('ArrowRight');
    key('q');
    key('Escape');
    key('w'); // no cursor: not typed (and 'w' is not a tool hotkey)
    const hud = screen.getByText(/CLICCA PER SCRIVERE|DIGITA TESTO/).textContent;
    expect({ grid: dumpActive(snap()), hud }).toMatchSnapshot();
  });

  it('text tool: modifier keys are ignored, bottom-right corner does not wrap past the grid', () => {
    const { canvas, snap } = mount();
    tool('Text');
    stroke(canvas, [[19, 11]]);
    key('k', { altKey: true });
    key('m');
    key('n');
    key('ArrowRight');
    key('ArrowDown');
    key('o');
    expect(dumpActive(snap())).toMatchSnapshot();
  });

  it('every tool hotkey selects its tool; keys typed in inputs are ignored', () => {
    mount();
    const seen: Record<string, string | null> = {};
    for (const k of ['x', 'l', 'r', 'c', 'g', 'i', 't', 'e', 'b', 'Q']) {
      key(k);
      seen[k] = activeToolLabel();
    }
    const input = screen.getByLabelText('Carattere personalizzato');
    fireEvent.keyDown(input, { key: 'e' });
    seen['e-in-input'] = activeToolLabel();
    key('e', { ctrlKey: true });
    seen['ctrl-e'] = activeToolLabel();
    expect(seen).toMatchSnapshot();
  });

  it('choosing a glyph or a colour while on eraser/picker switches back to brush', () => {
    mount();
    const seen: (string | null)[] = [];
    tool('Eraser');
    fireEvent.click(screen.getByTitle('Carattere "@"'));
    seen.push(activeToolLabel());
    tool('Picker');
    fireEvent.click(screen.getByLabelText(`Colore testo palette 1: ${PALETTE[0]}`));
    seen.push(activeToolLabel());
    tool('Eraser');
    fireEvent.click(screen.getByLabelText(`Colore sfondo palette 2: ${PALETTE[1]}`));
    seen.push(activeToolLabel());
    tool('Picker');
    fireEvent.change(screen.getByLabelText('Colore sfondo cella (BG)'), { target: { value: '#00ff00' } });
    seen.push(activeToolLabel());
    tool('Line');
    fireEvent.click(screen.getByTitle('Carattere "#"'));
    seen.push(activeToolLabel());
    expect(seen).toMatchSnapshot();
  });
});

describe('Paint characterization: layers', () => {
  it('add / duplicate / merge down / move / visibility / opacity / rename / delete', () => {
    const { snap } = mount();
    const steps: Record<string, unknown> = {};
    const record = (name: string) => {
      const f = snap().frames[snap().activeFrameIdx];
      steps[name] = f.layers.map((l) => `${l.id}:${l.name}:${l.visible ? 'v' : 'h'}:${l.opacity}:${dumpGrid(l.grid).chars.join('|').replace(/\.+/g, (m) => String(m.length))}`);
    };
    fireEvent.click(layerName('Base'));
    click('Aggiungi nuovo livello'); // inserted above Base
    record('add');
    click('Duplica livello attivo');
    record('duplicate');
    fireEvent.click(layerName('Top'));
    click('Duplica livello attivo');
    record('duplicate-top');
    click('Sposta livello giù (più sullo sfondo)');
    record('move-down');
    click('Sposta livello su (più in primo piano)');
    record('move-up');
    click('Unisci Sotto: appiattisci il livello attivo su quello sottostante');
    record('merge-down');
    fireEvent.click(layerName('Base'));
    click('Unisci Sotto: appiattisci il livello attivo su quello sottostante'); // bottom layer: no-op
    record('merge-bottom-noop');
    fireEvent.click(screen.getByLabelText('Nascondi Base'));
    record('hide-base');
    fireEvent.change(screen.getByLabelText('Opacità livello attivo'), { target: { value: '35' } });
    record('opacity-35');
    fireEvent.doubleClick(layerName('Base'));
    const input = screen.getByLabelText('Nuovo nome del livello');
    fireEvent.change(input, { target: { value: '  Sfondo  ' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    record('rename');
    fireEvent.doubleClick(layerName('Sfondo'));
    fireEvent.change(screen.getByLabelText('Nuovo nome del livello'), { target: { value: 'Nope' } });
    fireEvent.keyDown(screen.getByLabelText('Nuovo nome del livello'), { key: 'Escape' });
    record('rename-escape');
    fireEvent.doubleClick(layerName('Sfondo'));
    fireEvent.change(screen.getByLabelText('Nuovo nome del livello'), { target: { value: '   ' } });
    fireEvent.blur(screen.getByLabelText('Nuovo nome del livello'));
    record('rename-blank');
    click('Elimina livello attivo (almeno 1 richiesto)');
    record('delete');
    const panel = within(screen.getByRole('complementary', { name: 'Pannello livelli e frame' }));
    steps.activeLayerName = panel.getAllByTitle('Doppio clic per rinominare').map((d) => `${d.textContent}:${d.className.includes('font-semibold')}`);
    expect(steps).toMatchSnapshot();
  });

  it('solo affects composited outputs (text copy/download) but not data; merge-down carries solo over', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    const { snap } = mount();
    const soloTop = screen.getAllByTitle('Solo (S): mostra solo questo livello')[0]; // topmost = Top
    fireEvent.click(soloTop);
    click('Copia frame composito come testo negli appunti');
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    const hudSolo = screen.queryByText('SOLO') !== null;
    fireEvent.click(layerName('Top'));
    click('Unisci Sotto: appiattisci il livello attivo su quello sottostante');
    const afterMerge = screen.queryByText('SOLO') !== null;
    click('Copia frame composito come testo negli appunti');
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(2));
    fireEvent.click(screen.getByTitle('Disattiva Solo (mostra tutti i livelli visibili)'));
    expect({
      soloText: writeText.mock.calls[0],
      mergedSoloText: writeText.mock.calls[1],
      hudSolo,
      afterMerge,
      soloOff: screen.queryByText('SOLO') !== null,
      data: dumpActive(snap()),
    }).toMatchSnapshot();
  });

  it('deleting a soloed layer clears solo; hidden layers are skipped by composite outputs', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    mount();
    fireEvent.click(screen.getAllByTitle('Solo (S): mostra solo questo livello')[0]);
    fireEvent.click(layerName('Top'));
    click('Elimina livello attivo (almeno 1 richiesto)');
    const solo = screen.queryByText('SOLO') !== null;
    fireEvent.click(screen.getByLabelText('Nascondi Base'));
    click('Copia frame composito come testo negli appunti');
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect({ solo, text: writeText.mock.calls[0] }).toMatchSnapshot();
  });

  it('adding a layer while soloing clears solo', () => {
    mount();
    fireEvent.click(screen.getAllByTitle('Solo (S): mostra solo questo livello')[1]);
    expect(screen.queryByText('SOLO')).not.toBeNull();
    click('Aggiungi nuovo livello');
    expect(screen.queryByText('SOLO')).toBeNull();
  });
});

describe('Paint characterization: frames and animation', () => {
  it('add / duplicate / copy / paste / clear / delete / navigation', () => {
    const { snap } = mount();
    const steps: Record<string, unknown> = {};
    const record = (name: string) => {
      const s = snap();
      steps[name] = {
        active: s.activeFrameIdx,
        frames: s.frames.map((f) => `${f.id}[${f.layers.map((l) => `${l.id}:${l.name}:${dumpGrid(l.grid).cells instanceof Array ? (dumpGrid(l.grid).cells as string[]).length : 'many'}`).join(',')}]`),
      };
    };
    fireEvent.click(screen.getByRole('button', { name: /Add/ }));
    record('add');
    click('Frame precedente');
    record('prev');
    click('Duplica frame corrente (inclusi tutti i livelli)');
    record('duplicate');
    click('Copia tutti i livelli e le celle del frame attivo negli appunti interni');
    click('Frame successivo');
    record('next');
    click('Incolla il frame copiato sul frame attivo (supporta Undo)');
    record('paste');
    click('Annulla (Ctrl+Z)');
    record('paste-undo');
    click('Pulisci tutte le celle del livello attivo');
    record('clear-layer');
    click('Elimina frame corrente');
    record('delete');
    click('Frame precedente');
    record('prev-wrap');
    while (snap().frames.length > 1) click('Elimina frame corrente');
    record('delete-to-one');
    click('Elimina frame corrente'); // last frame: clears active layer instead
    record('delete-last');
    expect(steps).toMatchSnapshot();
  });

  it('frame strip click selects the frame and its top layer; paste resizes to the current grid', () => {
    const { snap, container } = mount();
    click('Copia tutti i livelli e le celle del frame attivo negli appunti interni');
    const select = screen.getByLabelText('Dimensione griglia canvas');
    fireEvent.change(select, { target: { value: '40x20' } });
    const strip = Array.from(container.querySelectorAll('button')).filter((b) => /^#\d/.test(b.textContent ?? ''));
    fireEvent.click(strip[1]);
    click('Incolla il frame copiato sul frame attivo (supporta Undo)');
    const s = snap();
    expect({ cols: s.cols, rows: s.rows, active: s.activeFrameIdx, layers: dumpActive(s) }).toMatchSnapshot();
  });

  it('grid resize: presets crop/pad every frame and layer, clear history, invalid values ignored', () => {
    const { snap, canvas } = mount();
    stroke(canvas, [[19, 11]]);
    const select = screen.getByLabelText('Dimensione griglia canvas') as HTMLSelectElement;
    const optionsBefore = Array.from(select.options).map((o) => `${o.value}:${o.textContent}`);
    fireEvent.change(select, { target: { value: '40x20' } });
    const grown = dump(snap());
    const undoAfterResize = undoBtn().disabled;
    // jsdom only accepts existing option values; a same-size change is a no-op
    fireEvent.change(select, { target: { value: '40x20' } });
    const optionsAfter = Array.from(select.options).map((o) => `${o.value}:${o.textContent}`);
    expect({ optionsBefore, optionsAfter, grownCols: grown.cols, grownRows: grown.rows, grown: grown.frames, undoAfterResize }).toMatchSnapshot();
  });

  it('fps buttons, play/pause, playback loop wraps, pauses on stroke and when inactive', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] });
    const { snap, canvas, rerender } = mount();
    const trace: string[] = [];
    fireEvent.click(screen.getByRole('button', { name: '24' }));
    fireEvent.click(screen.getByTitle('Riproduci animazione'));
    trace.push(`playing=${screen.queryByText('Pausa') !== null}`);
    act(() => {
      vi.advanceTimersByTime(42);
    });
    trace.push(`idx=${snap().activeFrameIdx}`);
    act(() => {
      vi.advanceTimersByTime(42);
    });
    trace.push(`idx=${snap().activeFrameIdx}`);
    rerender({ isActive: false });
    trace.push(`inactive playing=${screen.queryByText('Pausa') !== null}`);
    rerender({ isActive: true });
    fireEvent.click(screen.getByTitle('Riproduci animazione'));
    act(() => {
      vi.advanceTimersByTime(42);
    });
    trace.push(`idx=${snap().activeFrameIdx}`);
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, ...at(0, 0) });
    fireEvent.pointerUp(canvas, { pointerId: 1, ...at(0, 0) });
    trace.push(`after stroke playing=${screen.queryByText('Pausa') !== null}`);
    fireEvent.click(screen.getByRole('button', { name: '4' }));
    trace.push(`fps=${snap().fps}`);
    // a single frame cannot play
    while (snap().frames.length > 1) click('Elimina frame corrente');
    trace.push(`single disabled=${(screen.getByTitle('Aggiungi almeno 2 frame per riprodurre') as HTMLButtonElement).disabled}`);
    expect(trace).toMatchSnapshot();
  });

  it('onion skin toggles and the HUD / frame-strip badges', () => {
    const { container } = mount({ initial: { ...fixture(), activeFrameIdx: 0 } });
    const hud = () => (container.querySelector('.pointer-events-none.absolute') as HTMLElement).textContent;
    const strip = () =>
      Array.from(container.querySelectorAll('button'))
        .filter((b) => /^#\d/.test(b.textContent ?? ''))
        .map((b) => b.textContent);
    const states: Record<string, unknown> = {};
    states.initial = { hud: hud(), strip: strip() };
    click('Frame successivo');
    states.second = { hud: hud(), strip: strip() };
    click(/Prev\/Next Color/);
    states.tintOff = { hud: hud(), strip: strip() };
    click('Attiva/disattiva Onion-Skin tra frame adiacenti');
    states.onionOff = { hud: hud(), strip: strip() };
    click(/Prev\/Next Color/); // re-enables onion skin and tint
    states.tintOn = { hud: hud(), strip: strip() };
    expect(states).toMatchSnapshot();
  });
});

describe('Paint characterization: undo / redo', () => {
  it('buttons and shortcuts (Ctrl+Z, Ctrl+Shift+Z, Ctrl+Y, Meta+Z), redo cleared by a new edit', () => {
    const { canvas, snap } = mount();
    symX();
    const trace: unknown[] = [];
    const t = () => {
      const g = snap().frames[snap().activeFrameIdx].layers.at(-1)!.grid;
      trace.push({ row0: g[0].map((c) => c.char || '.').join(''), undo: !undoBtn().disabled, redo: !redoBtn().disabled });
    };
    t();
    stroke(canvas, [[0, 0]]);
    stroke(canvas, [[1, 0]]);
    stroke(canvas, [[2, 0]]);
    t();
    key('z', { ctrlKey: true });
    t();
    key('Z', { ctrlKey: true, shiftKey: true });
    t();
    key('z', { metaKey: true });
    key('z', { metaKey: true });
    t();
    key('y', { ctrlKey: true });
    t();
    fireEvent.click(undoBtn());
    t();
    fireEvent.click(redoBtn());
    t();
    fireEvent.click(undoBtn());
    stroke(canvas, [[5, 0]]);
    t();
    // keys from a focused input do not undo
    fireEvent.keyDown(screen.getByLabelText('Carattere personalizzato'), { key: 'z', ctrlKey: true });
    t();
    expect(trace).toMatchSnapshot();
  });

  it('history is capped at 30 steps and reset by frame selection', () => {
    const { canvas, snap } = mount();
    symX();
    for (let i = 0; i < 35; i++) stroke(canvas, [[i % COLS, 5 + Math.floor(i / COLS)]]);
    let undos = 0;
    while (!undoBtn().disabled) {
      fireEvent.click(undoBtn());
      undos++;
    }
    const afterUndo = dumpActive(snap());
    let redos = 0;
    while (!redoBtn().disabled) {
      fireEvent.click(redoBtn());
      redos++;
    }
    click('Frame successivo');
    expect({ undos, redos, afterUndo, undoAfterSelect: undoBtn().disabled }).toMatchSnapshot();
  });

  it('visibility and opacity changes are not undoable; layer ops are', () => {
    mount();
    fireEvent.click(screen.getByLabelText('Nascondi Base'));
    const afterVisibility = !undoBtn().disabled;
    fireEvent.change(screen.getByLabelText('Opacità livello attivo'), { target: { value: '50' } });
    const afterOpacity = !undoBtn().disabled;
    click('Sposta livello giù (più sullo sfondo)');
    expect({ afterVisibility, afterOpacity, afterMove: !undoBtn().disabled }).toMatchSnapshot();
  });

  it('inactive studio ignores shortcuts', () => {
    const { canvas, snap, rerender } = mount();
    stroke(canvas, [[0, 0]]);
    rerender({ isActive: false });
    const before = JSON.stringify(snap());
    key('z', { ctrlKey: true });
    key('e');
    expect(JSON.stringify(snap())).toBe(before);
    expect(activeToolLabel()).toBe('Brush (B)');
  });
});

describe('Paint characterization: exports', () => {
  it('TXT, SVG and ANSI of the composited active frame', async () => {
    mount();
    click('Scarica frame composito come testo .txt');
    click('Scarica frame composito come vettoriale .svg con FG+BG');
    click(/24-bit TrueColor ANSI/);
    expect(screen.getByText('Scaricato!')).toBeTruthy();
    const out: Record<string, unknown> = {};
    for (const d of downloads) out[d.name] = { type: d.blob.type, text: await blobText(d.blob) };
    expect(out).toMatchSnapshot();
  });

  it('ANSI with escapes and SVG escaping of special characters and colours', async () => {
    const data = fixture();
    const g = (data.frames[0] as Frame).layers[0].grid;
    put(g, 0, 0, '<', '#abc', '#123');
    put(g, 1, 0, '&', 'not-a-colour', '');
    put(g, 2, 0, '"', '#ffffff', 'rgb(1,2,3)');
    put(g, 3, 0, ' ', '#ffffff', '#00ff00');
    mount({ initial: data });
    click(/24-bit TrueColor ANSI/);
    click('Scarica frame composito come vettoriale .svg con FG+BG');
    const out: Record<string, unknown> = {};
    for (const d of downloads) out[d.name] = await blobText(d.blob);
    expect(out).toMatchSnapshot();
  });

  it('terminal .sh animation of every frame', async () => {
    mount();
    click(/Esporta Terminale Animato Bash/);
    expect(downloads.map((d) => d.name)).toEqual(['glyphart_paint_anim.sh']);
    const text = await blobText(downloads[0].blob);
    expect({ type: downloads[0].blob.type, length: text.length, fp: hash(text), head: text.slice(0, 400) }).toMatchSnapshot();
  });

  it('animated GIF: offscreen draw log per frame and encoded bytes', async () => {
    mount();
    fireEvent.click(screen.getByRole('button', { name: '12' }));
    fireEvent.click(screen.getByTitle(/Esporta GIF Animata/));
    await waitFor(() => expect(downloads).toHaveLength(1));
    const bytes = await blobBytes(downloads[0].blob);
    const offscreen = recorders.filter((r) => !r.canvas.isConnected);
    expect({
      name: downloads[0].name,
      type: downloads[0].blob.type,
      bytes: { length: bytes.length, fp: hash(bytes) },
      canvases: offscreen.map((r) => ({ w: r.canvas.width, h: r.canvas.height, log: pinLog(r.log) })),
    }).toMatchSnapshot();
  });

  it('spritesheet PNG: one offscreen canvas with all frames side by side', async () => {
    mount();
    click(/Esporta Spritesheet PNG/);
    expect(downloads.map((d) => d.name)).toEqual(['glyphart_paint_spritesheet.png']);
    const offscreen = recorders.filter((r) => !r.canvas.isConnected);
    expect({
      png: await blobText(downloads[0].blob),
      canvases: offscreen.map((r) => ({ w: r.canvas.width, h: r.canvas.height, log: pinLog(r.log, 200) })),
    }).toMatchSnapshot();
  });

  it('send to GPU renders a 1440x720 offscreen composite (solo honoured) and calls back', () => {
    const onSendToGpu = vi.fn();
    mount({ onSendToGpu });
    fireEvent.click(screen.getAllByTitle('Solo (S): mostra solo questo livello')[1]); // Base
    click(/Invia composizione multi-livello/);
    expect(onSendToGpu).toHaveBeenCalledTimes(1);
    const c = onSendToGpu.mock.calls[0][0] as HTMLCanvasElement;
    expect({ w: c.width, h: c.height, log: pinLog(recorderOf.get(c)!.log, 200), label: screen.getByText('Inviato al GPU!').textContent }).toMatchSnapshot();
  });

  it('send to GPU is disabled without a callback; onSendToEngine is the legacy alias', () => {
    mount();
    expect((screen.getByTitle(/Invia composizione multi-livello/) as HTMLButtonElement).disabled).toBe(true);
    document.body.innerHTML = '';
    const onSendToEngine = vi.fn();
    render(<AsciiPaintStudio palette={PALETTE} initialSnapshot={fixture()} onSendToEngine={onSendToEngine} />);
    click(/Invia composizione multi-livello/);
    expect(onSendToEngine).toHaveBeenCalledTimes(1);
  });

  it('clipboard copy: success feedback, failure and missing API notify', async () => {
    const notes: string[] = [];
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    mount({ onNotify: (m) => notes.push(m) });
    click('Copia frame composito come testo negli appunti');
    await screen.findByText('Copiato');
    writeText.mockImplementationOnce(() => Promise.reject(new Error('denied')));
    click('Copia frame composito come testo negli appunti');
    await waitFor(() => expect(notes).toHaveLength(1));
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    click('Copia frame composito come testo negli appunti');
    expect(notes).toMatchSnapshot();
  });
});

describe('Paint characterization: canvas rendering (2D call log)', () => {
  const mainLog = (canvas: HTMLCanvasElement) => {
    const rec = recorderOf.get(canvas);
    const log = rec ? rec.log.slice() : [];
    if (rec) rec.log.length = 0;
    return log;
  };

  it('first paint: size, grid, onion next tint, layers, symmetry guide', () => {
    const { canvas } = mount();
    flushRaf();
    expect({ w: canvas.width, h: canvas.height, style: canvas.getAttribute('style'), log: pinLog(mainLog(canvas), 400) }).toMatchSnapshot();
  });

  it('second frame with prev tint, then classic 28% onion, then no onion, no grid, zoom 150', () => {
    const { canvas } = mount();
    flushRaf();
    mainLog(canvas);
    click('Frame successivo');
    flushRaf();
    const tinted = pinLog(mainLog(canvas), 400);
    click(/Prev\/Next Color/);
    flushRaf();
    const classic = pinLog(mainLog(canvas), 400);
    click('Attiva/disattiva Onion-Skin tra frame adiacenti');
    click('Mostra/Nascondi griglia');
    click('Zoom 150%');
    flushRaf();
    const plain = pinLog(mainLog(canvas), 400);
    expect({ tinted, classic, plain, style: canvas.getAttribute('style'), size: [canvas.width, canvas.height] }).toMatchSnapshot();
  });

  it('hover cursor per tool, shape preview and text cursor overlays', () => {
    const { canvas } = mount();
    flushRaf();
    mainLog(canvas);
    symY();
    const logs: Record<string, unknown> = {};
    for (const label of ['Brush', 'Smart Box', 'Line', 'Fill', 'Picker', 'Text', 'Eraser']) {
      tool(label);
      fireEvent.pointerMove(canvas, { pointerId: 1, ...at(3, 2) });
      fireEvent.pointerMove(canvas, { pointerId: 1, ...at(4, 2) });
      flushRaf();
      logs[label] = pinLog(mainLog(canvas).filter((l) => !/^(moveTo|lineTo)\(/.test(l)), 400);
    }
    fireEvent.click(screen.getByLabelText(`Colore sfondo palette 3: ${PALETTE[2]}`));
    tool('Rect');
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, ...at(1, 1) });
    fireEvent.pointerMove(canvas, { pointerId: 1, buttons: 1, ...at(3, 3) });
    flushRaf();
    logs.rectPreviewWithBg = pinLog(mainLog(canvas).filter((l) => !/^(moveTo|lineTo)\(/.test(l)), 400);
    fireEvent.pointerUp(canvas, { pointerId: 1, ...at(3, 3) });
    tool('Text');
    stroke(canvas, [[6, 6]]);
    flushRaf();
    logs.textCursor = pinLog(mainLog(canvas).filter((l) => !/^(moveTo|lineTo)\(/.test(l)), 400);
    fireEvent.pointerLeave(canvas);
    flushRaf();
    logs.leave = pinLog(mainLog(canvas).filter((l) => !/^(moveTo|lineTo)\(/.test(l)), 400);
    const hud = screen.queryByText(/^X:\d+ Y:\d+$/);
    expect({ logs, hud: hud?.textContent ?? null }).toMatchSnapshot();
  });

  it('live brush stroke is drawn from the working grid before commit', () => {
    const { canvas } = mount();
    flushRaf();
    mainLog(canvas);
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, ...at(10, 10) });
    fireEvent.pointerMove(canvas, { pointerId: 1, buttons: 1, ...at(12, 10) });
    flushRaf();
    const live = mainLog(canvas).filter((l) => l.startsWith('fillText'));
    fireEvent.pointerUp(canvas, { pointerId: 1, ...at(12, 10) });
    expect(live).toMatchSnapshot();
  });

  it('inactive studio does not schedule renders; hidden canvas stays untouched', () => {
    const { canvas } = mount({ isActive: false });
    flushRaf();
    expect(recorderOf.get(canvas)?.log.length ?? 0).toBe(0);
  });
});
