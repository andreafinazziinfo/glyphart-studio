// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { AsciiPaintStudio, type AsciiPaintSnapshot } from '../components/AsciiPaintStudio';

type Cell = { char: string; color: string; bg: string };
type Layer = { id: string; name: string; visible: boolean; opacity: number; grid: Cell[][] };
type Frame = { id: string; layers: Layer[] };

/**
 * The paint reducers (sanitizePaintSnapshot, pushUndoSnapshot, commitFrameLayers, ...) are private to the
 * component; they are characterised through its public contract: initialSnapshot in, getSnapshotRef() out.
 */
function mount(initial?: unknown) {
  const ref: React.MutableRefObject<(() => AsciiPaintSnapshot) | null> = { current: null };
  const utils = render(
    <AsciiPaintStudio
      initialSnapshot={initial as AsciiPaintSnapshot | undefined}
      getSnapshotRef={ref}
      palette={['#000000', '#38bdf8', '#a855f7', '#ffffff']}
    />
  );
  const snap = () => ref.current!() as AsciiPaintSnapshot & { frames: Frame[] };
  return { ...utils, snap, ref };
}

const nonEmpty = (layer: Layer) => layer.grid.flat().filter((c) => c.char && c.char !== ' ').length;
const clickTitle = (title: string | RegExp) => fireEvent.click(screen.getByTitle(title));

beforeEach(() => {
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => false);
  // 100x100 CSS box: clientX/Y map directly to percentages of the grid.
  HTMLCanvasElement.prototype.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 100, bottom: 100, width: 100, height: 100, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
});
afterEach(() => vi.useRealTimers());

describe('AsciiPaintStudio snapshot sanitising (sanitizePaintSnapshot)', () => {
  it('no snapshot: a starter frame with at least one layer', () => {
    const { snap } = mount();
    const s = snap();
    expect(s.frames.length).toBeGreaterThanOrEqual(1);
    expect(s.frames[0].layers.length).toBeGreaterThanOrEqual(1);
    expect(s.activeFrameIdx).toBe(0);
  });

  it('invalid snapshots (non-array frames, empty frames) fall back to the starter frame', () => {
    expect(mount({ frames: 'x', fps: 8, activeFrameIdx: 0 }).snap().frames.length).toBeGreaterThanOrEqual(1);
  });

  it('restores grid content, clamps dimensions, opacity and active frame, snaps fps to an allowed option', () => {
    const row = Array.from({ length: 30 }, () => ({ char: '', color: '', bg: '' }));
    const grid = Array.from({ length: 14 }, () => row.map((c) => ({ ...c })));
    grid[2][3] = { char: '@', color: '#fff', bg: '#000' };
    const { snap } = mount({
      cols: 30,
      rows: 14,
      fps: 11,
      activeFrameIdx: 99,
      frames: [
        { id: 'f1', layers: [{ id: 'l1', name: 'Base', visible: false, opacity: 0.01, grid }] },
        { id: 'f2', layers: [{ id: 'l2', name: 'Top', visible: true, opacity: 7, grid }] },
        null,
      ],
    });
    const s = snap();
    expect(s.frames).toHaveLength(2);
    expect(s.cols).toBe(30);
    expect(s.rows).toBe(14);
    expect(s.activeFrameIdx).toBe(1); // clamped
    expect(Number.isInteger(s.fps) && s.fps > 0 && s.fps !== 11).toBe(true);
    expect(s.frames[0].layers[0]).toMatchObject({ name: 'Base', visible: false, opacity: 0.1 });
    expect(s.frames[1].layers[0].opacity).toBe(1);
    expect(s.frames[0].layers[0].grid[2][3]).toEqual({ char: '@', color: '#fff', bg: '#000' });
  });

  it('malformed cells/layers are repaired: wrong types become empty strings, frames without layers get one', () => {
    const { snap } = mount({
      cols: 20,
      rows: 12,
      fps: 8,
      activeFrameIdx: 0,
      frames: [
        { layers: [] },
        { id: 'ok', layers: [{ grid: [[{ char: 5, color: null, bg: {} }, 'oops', null]] }, 'junk'] },
      ],
    });
    const s = snap();
    expect(s.frames).toHaveLength(2);
    expect(s.frames[0].layers).toHaveLength(1);
    expect(s.frames[0].layers[0].name).toBe('Livello 1');
    expect(s.frames[1].layers).toHaveLength(1);
    expect(s.frames[1].layers[0].grid[0][0]).toEqual({ char: '', color: '', bg: '' });
    expect(s.frames[1].layers[0].grid).toHaveLength(12);
    expect(s.frames[1].layers[0].grid[0]).toHaveLength(20);
  });

  it('infers grid size from the first layer grid when cols/rows are missing, within limits', () => {
    const tall = Array.from({ length: 200 }, () => Array.from({ length: 500 }, () => ({ char: '', color: '', bg: '' })));
    const { snap } = mount({ fps: 8, activeFrameIdx: 0, frames: [{ id: 'a', layers: [{ id: 'l', grid: tall }] }] });
    expect(snap().cols).toBe(120);
    expect(snap().rows).toBe(60);
  });

  it('snapshot -> restore -> snapshot is stable', () => {
    const first = mount().snap();
    document.body.innerHTML = '';
    const second = mount(JSON.parse(JSON.stringify(first))).snap();
    expect(second).toEqual(first);
  });
});

describe('AsciiPaintStudio editing flows', () => {
  it('a brush stroke paints cells into the active layer (with X symmetry by default)', () => {
    const { snap, container } = mount();
    const before = nonEmpty(snap().frames[0].layers.at(-1)!);
    const canvas = container.querySelector('canvas')!;
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, clientX: 20, clientY: 40 });
    fireEvent.pointerMove(canvas, { pointerId: 1, buttons: 1, clientX: 30, clientY: 40 });
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 30, clientY: 40 });
    const after = nonEmpty(snap().frames[0].layers.at(-1)!);
    expect(after).toBeGreaterThan(before);
  });

  it('adding a layer appends/inserts a new empty layer and is undoable', async () => {
    const { snap } = mount();
    const layersBefore = snap().frames[0].layers.length;
    clickTitle('Aggiungi nuovo livello');
    await waitFor(() => expect(snap().frames[0].layers).toHaveLength(layersBefore + 1));
    expect(snap().frames[0].layers.some((l) => nonEmpty(l) === 0 && /Livello/.test(l.name))).toBe(true);

    clickTitle('Annulla (Ctrl+Z)');
    await waitFor(() => expect(snap().frames[0].layers).toHaveLength(layersBefore));
    clickTitle('Ripeti (Ctrl+Shift+Z)');
    await waitFor(() => expect(snap().frames[0].layers).toHaveLength(layersBefore + 1));
  });

  it('undo reverts a stroke; Ctrl+Z keyboard shortcut works too', async () => {
    const { snap, container } = mount();
    const target = () => snap().frames[0].layers.reduce((n, l) => n + nonEmpty(l), 0);
    const base = target();
    const canvas = container.querySelector('canvas')!;
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, clientX: 2, clientY: 2 }); // top-left corner, empty in the starter art
    fireEvent.pointerUp(canvas, { pointerId: 1, clientX: 2, clientY: 2 });
    expect(target()).toBeGreaterThan(base);
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    await waitFor(() => expect(target()).toBe(base));
  });

  it('adding / duplicating / deleting frames updates the frame list and active index', async () => {
    const { snap } = mount();
    const n = snap().frames.length;
    fireEvent.click(screen.getByRole('button', { name: /Add/ }));
    await waitFor(() => expect(snap().frames).toHaveLength(n + 1));
    expect(snap().activeFrameIdx).toBe(1);

    clickTitle('Duplica frame corrente (inclusi tutti i livelli)');
    await waitFor(() => expect(snap().frames).toHaveLength(n + 2));
    const ids = snap().frames.map((f: Frame) => f.id);
    expect(new Set(ids).size).toBe(ids.length);

    clickTitle('Elimina frame corrente');
    await waitFor(() => expect(snap().frames).toHaveLength(n + 1));
  });

  it('frame navigation wraps around', async () => {
    const { snap } = mount();
    fireEvent.click(screen.getByRole('button', { name: /Add/ }));
    await waitFor(() => expect(snap().frames.length).toBeGreaterThan(1));
    const last = snap().frames.length - 1;
    expect(snap().activeFrameIdx).toBe(1);
    clickTitle('Frame successivo');
    await waitFor(() => expect(snap().activeFrameIdx).toBe((1 + 1) % (last + 1)));
    clickTitle('Frame precedente');
    await waitFor(() => expect(snap().activeFrameIdx).toBe(1));
  });

  it('the last remaining layer cannot be deleted', () => {
    const { snap } = mount({
      cols: 20,
      rows: 12,
      fps: 8,
      activeFrameIdx: 0,
      frames: [{ id: 'f', layers: [{ id: 'only', name: 'Solo', visible: true, opacity: 1, grid: [] }] }],
    });
    clickTitle('Elimina livello attivo (almeno 1 richiesto)');
    expect(snap().frames[0].layers).toHaveLength(1);
  });

  it('playback advances frames on the fps timer and stops when a stroke starts', () => {
    vi.useFakeTimers();
    const { snap, container } = mount();
    fireEvent.click(screen.getByRole('button', { name: /Add/ }));
    expect(snap().frames.length).toBeGreaterThan(1);
    fireEvent.click(screen.getByTitle('Riproduci animazione'));
    const start = snap().activeFrameIdx;
    act(() => {
      vi.advanceTimersByTime(130); // one tick at the default 8 fps
    });
    expect(snap().activeFrameIdx).toBe((start + 1) % snap().frames.length);
    const canvas = container.querySelector('canvas')!;
    fireEvent.pointerDown(canvas, { button: 0, pointerId: 1, clientX: 10, clientY: 10 });
    const stopped = snap().activeFrameIdx;
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(snap().activeFrameIdx).toBe(stopped);
  });
});

describe('AsciiPaintStudio layer cap (TD-070 6)', () => {
  const grid = Array.from({ length: 12 }, () => Array.from({ length: 20 }, () => ({ char: '', color: '', bg: '' })));
  const frameWith = (n: number) => ({
    id: 'f1',
    layers: Array.from({ length: n }, (_, i) => ({ id: `l${i}`, name: `L${i}`, visible: true, opacity: 1, grid })),
  });
  const snapshot = (n: number) => ({ cols: 20, rows: 12, fps: 8, activeFrameIdx: 0, frames: [frameWith(n)] });

  it('add and duplicate stay enabled below 256 layers and add works', () => {
    const { snap } = mount(snapshot(255));
    const add = screen.getByTitle('Aggiungi nuovo livello') as HTMLButtonElement;
    expect(add.disabled).toBe(false);
    fireEvent.click(add);
    expect(snap().frames[0].layers).toHaveLength(256);
  });

  it('at 256 layers add and duplicate are disabled with a limit title, and clicking adds nothing', () => {
    const { snap } = mount(snapshot(256));
    const add = screen.getByTitle(/Limite di livelli raggiunto \(256 per frame\)/) as HTMLButtonElement;
    expect(add.disabled).toBe(true);
    expect((screen.getByTitle('Duplica livello attivo') as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(add);
    expect(snap().frames[0].layers).toHaveLength(256);
  });
});
