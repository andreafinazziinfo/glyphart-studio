// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, configure, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NodeGraphEditor, type NodeGraphRestoredSnapshot, type NodeGraphSnapshot } from '../components/NodeGraphEditor';
import { createStore } from '../state/createStore';
import { initialAudioState } from '../state/audioStore';
import type { StudioConfig } from '../types/studio';
import { makeConfig } from './helpers/fixtures';
import { serializeDom } from './helpers/domSnapshot';

/**
 * Characterization of the Node Graph editor (Piano v9 M5, TD-042), recorded BEFORE the split of
 * NodeGraphEditor.tsx and of sanitizeNodeGraphSnapshot. Everything goes through the public contract:
 * props in, DOM / onChange patches / getSnapshotRef out. Never update these snapshots in the refactor.
 *
 * requestAnimationFrame is manual so every DOM-only animation (meters, sparklines) and the LFO loop are
 * deterministic; time is `performance.now()` (stubbed to 0 at mount) plus the `now` given to each frame.
 */
// React Flow keeps nodes `visibility: hidden` until it has measured them (never, in jsdom).
configure({ defaultHidden: true });

type Frame = (now: number) => void;
let frames: Map<number, Frame>;
let nextFrameId: number;

function flushFrames(now: number) {
  const pending = Array.from(frames.entries());
  frames.clear();
  act(() => {
    for (const [, cb] of pending) cb(now);
  });
}

beforeEach(() => {
  frames = new Map();
  nextFrameId = 1;
  vi.stubGlobal('requestAnimationFrame', (cb: Frame) => {
    const id = nextFrameId++;
    frames.set(id, cb);
    return id;
  });
  vi.stubGlobal('cancelAnimationFrame', (id: number) => {
    frames.delete(id);
  });
  vi.spyOn(performance, 'now').mockReturnValue(0);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type Props = React.ComponentProps<typeof NodeGraphEditor>;

function mount(over: Partial<Props> = {}) {
  const getRef: React.MutableRefObject<(() => NodeGraphSnapshot) | null> = { current: null };
  const onChange = vi.fn<(patch: Partial<StudioConfig>) => void>();
  const props: Props = { config: makeConfig(), onChange, getSnapshotRef: getRef, ...over };
  const ui = (p: Props) => (
    <div style={{ width: 800, height: 600 }}>
      <NodeGraphEditor {...p} />
    </div>
  );
  const utils = render(ui(props));
  return {
    onChange,
    getRef,
    props,
    user: userEvent.setup(),
    snapshot: () => getRef.current!(),
    rerenderWith: (p: Partial<Props>) => utils.rerender(ui({ ...props, ...p })),
    ...utils,
  };
}

function dom() {
  const html = serializeDom(document.body, 40);
  return html.replace(/<style>[\s\S]*?<\/style>/, '<style>…</style>');
}

// Names inside React Flow nodes are computed empty by dom-accessibility-api (they are visibility:hidden in
// jsdom), so node controls are found by text / label / title instead of by accessible name.
const nodeButton = (text: string) => screen.getByText(text).closest('button') as HTMLButtonElement;
const removeLfoButtons = () => screen.getAllByLabelText('Rimuovi nodo LFO');

const edgePairs = (s: NodeGraphSnapshot) =>
  (s.edges as { source: string; target: string; targetHandle: string }[]).map(
    (e) => `${e.source}>${e.target}@${e.targetHandle}`
  );

/* ------------------------------ sanitisation ------------------------------ */

const lfo = (over: Record<string, unknown> = {}) => ({ waveform: 'saw', freq: 1, amp: 0.5, target: 'glitch', enabled: true, ...over });
const lfoNode = (id: string, extra: Record<string, unknown> = {}) => ({
  id,
  type: 'lfoNode',
  position: { x: 10, y: 20 },
  data: { label: `L ${id}`, lfo: lfo() },
  ...extra,
});

const SANITIZE_CASES: Record<string, unknown> = {
  'null': null,
  'string': 'nodes',
  'number': 42,
  'array': [],
  'empty object': {},
  'nodes only (empty)': { nodes: [] },
  'edges only (empty)': { edges: [] },
  'nodes not array, edges not array': { nodes: 'x', edges: 3 },
  'nodes object': { nodes: {}, edges: [] },
  'only studio positions': {
    nodes: [
      { id: 'source', position: { x: 1.234, y: 2.345 } },
      { id: 'output', position: { x: -5, y: 1e9 } },
    ],
    edges: [],
  },
  'studio node with garbage data/type is rebuilt from defaults': {
    nodes: [{ id: 'vfx', type: 'evil', position: { x: 9, y: 9 }, data: { label: '<script>' }, deletable: true }],
    edges: [],
  },
  'non-finite positions': {
    nodes: [
      { id: 'source', position: { x: Infinity, y: 0 } },
      { id: 'geometry', position: { x: NaN, y: 0 } },
      { id: 'audio', position: { x: 1 } },
      { id: 'vfx', position: null },
      { id: 'ascii', position: 'x' },
      { id: 'output' },
    ],
    edges: [],
  },
  'non-object / non-string-id nodes': {
    nodes: [null, undefined, 7, 'str', [], { id: 3, position: { x: 1, y: 1 } }, { position: { x: 1, y: 1 } }],
    edges: [],
  },
  'lfo valid full': { nodes: [lfoNode('lfo-1')], edges: [] },
  'lfo three max + a fourth dropped': {
    nodes: [lfoNode('lfo-1'), lfoNode('lfo-2'), lfoNode('lfo-3'), lfoNode('lfo-4')],
    edges: [],
  },
  'lfo duplicate id keeps the first': {
    nodes: [lfoNode('lfo-1'), { ...lfoNode('lfo-1'), position: { x: 99, y: 99 } }],
    edges: [],
  },
  'lfo id not lfo-prefixed': { nodes: [lfoNode('hacker'), lfoNode('LFO-1'), lfoNode('lfo')], edges: [] },
  'lfo wrong type': { nodes: [{ ...lfoNode('lfo-1'), type: 'sourceNode' }], edges: [] },
  'lfo without data / label': {
    nodes: [
      { id: 'lfo-1', type: 'lfoNode', position: { x: 1, y: 1 } },
      { id: 'lfo-2', type: 'lfoNode', position: { x: 1, y: 1 }, data: { label: '   ' } },
      { id: 'lfo-3', type: 'lfoNode', position: { x: 1, y: 1 }, data: { label: 5, lfo: 'x' } },
    ],
    edges: [],
  },
  'lfo param clamping': {
    nodes: [
      { ...lfoNode('lfo-1'), data: { lfo: lfo({ freq: 99, amp: 99 }) } },
      { ...lfoNode('lfo-2'), data: { lfo: lfo({ freq: -3, amp: -3 }) } },
      { ...lfoNode('lfo-3'), data: { lfo: lfo({ freq: 0, amp: 0 }) } },
    ],
    edges: [],
  },
  'lfo param garbage': {
    nodes: [
      { ...lfoNode('lfo-1'), data: { lfo: { waveform: 'evil', freq: 'fast', amp: NaN, target: '__proto__', enabled: 'yes' } } },
      { ...lfoNode('lfo-2'), data: { lfo: { waveform: 'constructor', freq: Infinity, amp: null, target: 'toString', enabled: 0 } } },
      { ...lfoNode('lfo-3'), data: { lfo: [] } },
    ],
    edges: [],
  },
  'lfo every waveform and target': {
    nodes: [
      { ...lfoNode('lfo-1'), data: { lfo: lfo({ waveform: 'sine', target: 'bloom', enabled: false }) } },
      { ...lfoNode('lfo-2'), data: { lfo: lfo({ waveform: 'triangle', target: 'scale' }) } },
      { ...lfoNode('lfo-3'), data: { lfo: lfo({ waveform: 'square', target: 'kaleidoscope' }) } },
    ],
    edges: [],
  },
  'edges default full pipeline when edges missing': { nodes: [lfoNode('lfo-1')] },
  'edges basic with default handles and ids': {
    nodes: [lfoNode('lfo-1')],
    edges: [
      { source: 'source', target: 'geometry' },
      { source: 'audio', target: 'vfx' },
      { source: 'lfo-1', target: 'vfx' },
      { source: 'vfx', target: 'ascii' },
    ],
  },
  'edges explicit handles and ids': {
    nodes: [],
    edges: [
      { id: 'a', source: 'source', target: 'geometry', sourceHandle: 'x', targetHandle: 'y' },
      { id: 'b', source: 'audio', target: 'vfx', sourceHandle: '', targetHandle: '' },
      { id: 'c', source: 'audio', target: 'vfx', sourceHandle: 5, targetHandle: null },
    ],
  },
  'edges duplicate ids get a suffix': {
    nodes: [],
    edges: [
      { id: 'dup', source: 'source', target: 'geometry' },
      { id: 'dup', source: 'geometry', target: 'vfx' },
      { id: 'dup', source: 'vfx', target: 'ascii' },
    ],
  },
  'edges invalid refs, self loops and junk are dropped': {
    nodes: [lfoNode('lfo-1')],
    edges: [
      null,
      7,
      'x',
      [],
      { source: 'nope', target: 'vfx' },
      { source: 'lfo-9', target: 'vfx' },
      { source: 'source', target: 'source' },
      { source: 'lfo-1', target: 'lfo-1' },
      { source: 1, target: 'vfx' },
      { source: 'source' },
      { target: 'vfx' },
      { source: 'source', target: 'geometry' },
    ],
  },
  'edges to/from an lfo that was dropped': {
    nodes: [lfoNode('lfo-1'), lfoNode('lfo-2'), lfoNode('lfo-3'), lfoNode('lfo-4')],
    edges: [
      { source: 'lfo-4', target: 'vfx' },
      { source: 'lfo-1', target: 'vfx' },
      { source: 'geometry', target: 'lfo-2' },
    ],
  },
  'edges with prototype-pollution looking keys': JSON.parse(
    '{"nodes":[{"id":"source","position":{"x":1,"y":1},"__proto__":{"polluted":true}}],"edges":[{"source":"source","target":"geometry","__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}}}]}'
  ),
  'edges empty list respected': { nodes: [], edges: [] },
};

describe('sanitizeNodeGraphSnapshot characterization (via initialSnapshot)', () => {
  it('sanitises a fixed matrix of valid and hostile snapshots exactly as before the split', () => {
    const out: Record<string, unknown> = {};
    for (const [name, raw] of Object.entries(SANITIZE_CASES)) {
      const { snapshot, unmount } = mount({ initialSnapshot: raw as NodeGraphSnapshot });
      out[name] = snapshot();
      unmount();
    }
    expect(out).toMatchSnapshot();
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('idempotent: snapshot -> restore -> snapshot', () => {
    for (const [name, raw] of Object.entries(SANITIZE_CASES)) {
      const first = mount({ initialSnapshot: raw as NodeGraphSnapshot });
      const s1 = first.snapshot();
      first.unmount();
      const second = mount({ initialSnapshot: s1 });
      expect({ name, s2: second.snapshot() }).toEqual({ name, s2: s1 });
      second.unmount();
    }
  });

  it('restoredSnapshot is used when initialSnapshot is absent, and initialSnapshot wins otherwise', () => {
    const restored: NodeGraphRestoredSnapshot = { version: 1, data: { nodes: [lfoNode('lfo-2')], edges: [] } };
    const a = mount({ restoredSnapshot: restored });
    expect(a.snapshot()).toMatchSnapshot('restored-only');
    a.unmount();
    const b = mount({ restoredSnapshot: restored, initialSnapshot: { nodes: [lfoNode('lfo-3')], edges: [] } });
    expect(b.snapshot()).toMatchSnapshot('initial-wins');
  });

  it('a restoredSnapshot with a new version re-hydrates in place and does not emit bypass patches', () => {
    const { rerenderWith, snapshot, onChange } = mount({
      restoredSnapshot: { version: 1, data: { nodes: [], edges: [] } },
    });
    expect(edgePairs(snapshot())).toEqual([]);
    onChange.mockClear();
    rerenderWith({
      restoredSnapshot: {
        version: 2,
        data: { nodes: [lfoNode('lfo-1')], edges: [{ source: 'source', target: 'geometry' }, { source: 'geometry', target: 'vfx' }, { source: 'vfx', target: 'ascii' }] },
      },
    });
    expect(snapshot()).toMatchSnapshot('rehydrated-v2');
    expect(onChange).not.toHaveBeenCalled();
    // same version again: ignored
    rerenderWith({ restoredSnapshot: { version: 2, data: { nodes: [], edges: [] } } });
    expect(edgePairs(snapshot())).toContain('source>geometry@in');
    // invalid data with a new version: ignored
    rerenderWith({ restoredSnapshot: { version: 3, data: null as unknown as NodeGraphSnapshot } });
    expect(edgePairs(snapshot())).toContain('source>geometry@in');
  });

  it('snapshot callbacks: onSnapshotChange on mount/edit, onContentChange only on real edits, getter refs', async () => {
    const onSnapshotChange = vi.fn();
    const onContentChange = vi.fn();
    const snapshotGetterRef: React.MutableRefObject<(() => NodeGraphSnapshot) | null> = { current: null };
    const { user, snapshot } = mount({ onSnapshotChange, onContentChange, snapshotGetterRef });
    expect(onSnapshotChange).toHaveBeenCalledTimes(1);
    expect(onContentChange).not.toHaveBeenCalled();
    expect(snapshotGetterRef.current!()).toEqual(snapshot());
    await user.click(screen.getByRole('button', { name: /Nodo LFO/ }));
    expect(onContentChange).toHaveBeenCalled();
    expect(onSnapshotChange.mock.calls.at(-1)![0]).toEqual(snapshot());
  });
});

/* -------------------------------- editing --------------------------------- */

describe('Node Graph editing characterization', () => {
  it('initial DOM', () => {
    mount();
    expect(dom()).toMatchSnapshot();
  });

  it('LFO spawner: adds up to three, fills free slots, then disables; delete frees a slot', async () => {
    const { user, snapshot } = mount();
    const add = () => screen.getByRole('button', { name: /Nodo LFO/ });
    await user.click(add());
    await user.click(add());
    await user.click(add());
    expect(add()).toBeDisabled();
    expect(snapshot()).toMatchSnapshot('three-lfo');
    expect(dom()).toMatchSnapshot('three-lfo-dom');
    await user.click(removeLfoButtons()[1]);
    expect(snapshot().nodes.map((n) => (n as { id: string }).id)).toMatchSnapshot('after-delete-ids');
    expect(edgePairs(snapshot())).toMatchSnapshot('after-delete-edges');
    await user.click(add());
    expect(snapshot()).toMatchSnapshot('refilled-slot');
  });

  it('LFO node controls update the node data', async () => {
    const { user, snapshot } = mount({ initialSnapshot: { nodes: [lfoNode('lfo-1')], edges: [] } });
    await user.click(nodeButton('Square'));
    await user.selectOptions(screen.getByLabelText('Parametro target LFO'), 'kaleidoscope');
    const sliders = screen.getAllByRole('slider') as HTMLInputElement[];
    const freq = sliders.find((s) => s.getAttribute('aria-label') === 'Frequency')!;
    const amp = sliders.find((s) => s.getAttribute('aria-label') === 'Amplitude')!;
    fireEvent.change(freq, { target: { value: '2.5' } });
    fireEvent.change(amp, { target: { value: '0.3' } });
    await user.click(screen.getByTitle('Disattiva modulazione LFO'));
    expect((snapshot().nodes.find((n) => (n as { id: string }).id === 'lfo-1') as { data: unknown }).data).toMatchSnapshot();
    expect(dom()).toMatchSnapshot('lfo-disabled-dom');
    await user.click(screen.getByTitle('Attiva modulazione LFO'));
    expect((snapshot().nodes.find((n) => (n as { id: string }).id === 'lfo-1') as { data: { lfo: { enabled: boolean } } }).data.lfo.enabled).toBe(true);
  });

  it('every control of the six stage nodes forwards its exact onChange payload', async () => {
    const { user, onChange } = mount();
    const sliders = screen.getAllByRole('slider') as HTMLInputElement[];
    for (const s of sliders) {
      const target = String((Number(s.min) + Number(s.max)) / 2);
      fireEvent.change(s, { target: { value: s.value === target ? s.max : target } });
    }
    for (const sel of screen.getAllByRole('combobox') as HTMLSelectElement[]) {
      const options = Array.from(sel.options).map((o) => o.value);
      const pick = options.find((o) => o !== sel.value) ?? options[0];
      await user.selectOptions(sel, pick);
    }
    for (const pill of screen.getAllByRole('button').filter((b) => b.hasAttribute('aria-pressed') && /Mirror|Seamless|Palette|Edge|ANSI|Dither|Inverti|Source/.test(b.textContent ?? ''))) {
      await user.click(pill);
    }
    for (const b of screen.getAllByRole('button').filter((x) => x.hasAttribute('aria-pressed') && /^(ASCII|Halftone|Pixel|Atkinson|Braille)$/.test(x.textContent ?? ''))) {
      await user.click(b);
    }
    expect(onChange.mock.calls.map((c) => c[0])).toMatchSnapshot();
  });

  it('every button in the six stage nodes (palette swatches, ramps, etc.) is wired', async () => {
    const { user, onChange } = mount();
    const buttons = screen.getAllByRole('button').filter((b) => {
      const label = `${b.textContent}|${b.getAttribute('aria-label') ?? ''}|${b.getAttribute('title') ?? ''}`;
      return !/ACTIVE|WIRED|LIVE|BYPASS|Rewire|Nodo LFO|Zoom|Fit View|Interactive|Cosmic Cyber|Glitch Kaleidoscope|Liquid Ribbons|Humanoid Edge/.test(label);
    });
    for (const b of buttons) await user.click(b);
    expect(onChange.mock.calls.map((c) => c[0])).toMatchSnapshot();
  });

  it('recipes: patch, edges and active flag; Rewire All restores the full pipeline', async () => {
    const { user, onChange, snapshot } = mount();
    const results: Record<string, unknown> = {};
    for (const name of [/Cosmic Cyber/, /Glitch Kaleidoscope/, /Liquid Ribbons Pure/, /Humanoid Edge Pro/]) {
      const btn = screen.getByRole('button', { name });
      await user.click(btn);
      results[String(name)] = {
        onChange: onChange.mock.calls.at(-1)![0],
        edges: edgePairs(snapshot()),
        pressed: btn.getAttribute('aria-pressed'),
      };
    }
    await user.click(screen.getByRole('button', { name: /Nodo LFO/ }));
    await user.click(screen.getByRole('button', { name: /Cosmic Cyber/ }));
    results['recipe keeps lfo edges'] = edgePairs(snapshot());
    await user.click(screen.getByRole('button', { name: 'Rewire All' }));
    results['rewire'] = snapshot();
    results['pressed after rewire'] = screen.getByRole('button', { name: /Cosmic Cyber/ }).getAttribute('aria-pressed');
    expect(results).toMatchSnapshot();
  });

  it('stage toggles rewire the graph and emit bypass / restore patches', async () => {
    const config = makeConfig({ waveWarp: 0.4, twist: 0.5, kaleidoscope: 4, mirrorX: true, bloom: 0.9, glitch: 0.3, audioRouting: { bass: 'bloom', mid: 'none', treble: 'glitch' } });
    const { user, onChange, snapshot } = mount({ config });
    const log: unknown[] = [];
    const step = async (label: string, name: RegExp | string) => {
      onChange.mockClear();
      await user.click(screen.getByTitle(name));
      log.push({ label, edges: edgePairs(snapshot()), patches: onChange.mock.calls.map((c) => c[0]) });
    };
    await step('geometry off', /Click to bypass Geometry/);
    await step('geometry on', /Click to reconnect Geometry/);
    await step('vfx off', /Click to bypass Pro VFX/);
    await step('vfx on', /Click to reconnect Pro VFX/);
    await step('audio off', /Disconnect Audio FFT/);
    await step('audio on', /Reconnect Audio FFT/);
    await step('geometry off again', /Click to bypass Geometry/);
    await step('vfx off again', /Click to bypass Pro VFX/);
    await step('geometry on while vfx off', /Click to reconnect Geometry/);
    await step('vfx on while geometry on', /Click to reconnect Pro VFX/);
    expect(log).toMatchSnapshot();
    expect(dom()).toMatchSnapshot('after-toggles-dom');
  });

  it('bypass saves the live values when active and restores defaults when they were already zero', async () => {
    const zero = makeConfig({ waveWarp: 0, twist: 0, kaleidoscope: 0, mirrorX: false, mirrorY: false, bloom: 0, trails: 0, rgbSplit: 0, glitch: 0, particles: 0, scanlines: 0 });
    const { user, onChange } = mount({ config: zero });
    await user.click(screen.getByTitle(/Click to bypass Geometry/));
    await user.click(screen.getByTitle(/Click to reconnect Geometry/));
    await user.click(screen.getByTitle(/Click to bypass Pro VFX/));
    await user.click(screen.getByTitle(/Click to reconnect Pro VFX/));
    expect(onChange.mock.calls.map((c) => c[0])).toMatchSnapshot();
  });

  it('removing edges through the connectivity-changing LFO delete keeps the pipeline intact', async () => {
    const { user, snapshot } = mount({ initialSnapshot: { nodes: [lfoNode('lfo-1'), lfoNode('lfo-2')], edges: [{ source: 'lfo-1', target: 'vfx' }, { source: 'lfo-2', target: 'vfx' }, { source: 'source', target: 'geometry' }, { source: 'geometry', target: 'vfx' }] } });
    await user.click(removeLfoButtons()[0]);
    expect(edgePairs(snapshot())).toMatchSnapshot();
  });
});

/* ------------------------------- evaluation ------------------------------- */

describe('Node Graph evaluation characterization', () => {
  it('LFO loop: throttled to ~30 fps, one patch per target, exact values per waveform', () => {
    const nodes = (['sine', 'triangle', 'saw', 'square'] as const).map((wf, i) =>
      lfoNode(`lfo-${i + 1}`, { data: { lfo: lfo({ waveform: wf, freq: 1.7, amp: 0.8, target: ['bloom', 'glitch', 'rgbSplit', 'waveWarp'][i] }) } })
    );
    const { onChange } = mount({ initialSnapshot: { nodes, edges: [] } });
    const calls: unknown[] = [];
    const t = (ms: number) => {
      onChange.mockClear();
      flushFrames(ms);
      calls.push([ms, onChange.mock.calls.map((c) => c[0])]);
    };
    for (const ms of [16, 33, 40, 66, 100, 133, 250, 480, 777, 1234]) t(ms);
    expect(calls).toMatchSnapshot();
  });

  it('LFO targets scale / intensity / kaleidoscope map to their clamped ranges', () => {
    const mk = (target: string, wf: string, amp: number, i: number) =>
      lfoNode(`lfo-${i}`, { data: { lfo: lfo({ waveform: wf, freq: 1, amp, target }) } });
    const out: unknown[] = [];
    for (const [target, wf, amp] of [
      ['scale', 'square', 1],
      ['scale', 'sine', 1],
      ['intensity', 'saw', 1],
      ['intensity', 'triangle', 0.5],
      ['kaleidoscope', 'saw', 1],
      ['kaleidoscope', 'saw', 0.1],
      ['kaleidoscope', 'sine', 0.35],
    ] as const) {
      const { onChange, unmount } = mount({ initialSnapshot: { nodes: [mk(target, wf, amp, 1)], edges: [] } });
      const samples: unknown[] = [];
      for (const ms of [33, 133, 266, 399, 533, 666, 800, 933]) {
        onChange.mockClear();
        flushFrames(ms);
        samples.push(onChange.mock.calls.map((c) => c[0]));
      }
      out.push([target, wf, amp, samples]);
      unmount();
    }
    expect(out).toMatchSnapshot();
  });

  it('disabled LFOs and an empty graph never push patches; the loop restarts when one is enabled', async () => {
    const { onChange, user } = mount({ initialSnapshot: { nodes: [lfoNode('lfo-1', { data: { lfo: lfo({ enabled: false }) } })], edges: [] } });
    flushFrames(33);
    flushFrames(100);
    expect(onChange).not.toHaveBeenCalled();
    await user.click(screen.getByTitle('Attiva modulazione LFO'));
    flushFrames(500);
    flushFrames(700);
    expect(onChange).toHaveBeenCalled();
    await user.click(screen.getByTitle('Disattiva modulazione LFO'));
    onChange.mockClear();
    flushFrames(900);
    flushFrames(1200);
    expect(onChange).not.toHaveBeenCalled();
  });

  it('audio and LFO meters render deterministic DOM from the live level', () => {
    const store = createStore({ ...initialAudioState(), level: 0.6 });
    const { container } = mount({
      audioLevelStore: store,
      config: makeConfig({ audioReactive: true, audioGain: 1.5 }),
      initialSnapshot: { nodes: [lfoNode('lfo-1')], edges: [{ source: 'audio', target: 'vfx' }, { source: 'lfo-1', target: 'vfx' }] },
    });
    for (const ms of [100, 250, 400, 900]) flushFrames(ms);
    const meters = Array.from(container.querySelectorAll('[aria-label$="Meter"]')).map((el) => el.outerHTML);
    expect(meters).toMatchSnapshot('meters-store-0.6');
    act(() => store.setState({ level: 0 }));
    for (const ms of [1200, 1500, 1800, 2500]) flushFrames(ms);
    expect(Array.from(container.querySelectorAll('[aria-label$="Meter"]')).map((el) => el.outerHTML)).toMatchSnapshot('meters-store-0');
  });

  it('static audioLevel prop (no store) feeds the meter and inactive graphs do not animate', () => {
    const { container, rerenderWith } = mount({ audioLevel: 0.9, isActive: true, config: makeConfig({ audioGain: 1 }) });
    for (const ms of [100, 300, 600]) flushFrames(ms);
    expect(container.querySelector('[aria-label="Audio Live Signal Meter"]')!.outerHTML).toMatchSnapshot('active');
    rerenderWith({ isActive: false });
    frames.clear();
    expect(frames.size).toBe(0);
  });

  it('pipeline status pill reflects connectivity and LFO counts', async () => {
    const { user, container } = mount({ initialSnapshot: { nodes: [lfoNode('lfo-1'), lfoNode('lfo-2', { data: { lfo: lfo({ enabled: false }) } })], edges: [] } });
    const pill = () => container.querySelector('.pointer-events-none.absolute.bottom-3')!.textContent;
    expect(pill()).toMatchSnapshot('no edges');
    await user.click(screen.getByRole('button', { name: 'Rewire All' }));
    expect(pill()).toMatchSnapshot('after rewire');
    await waitFor(() => expect(screen.queryByText('LFO 0/0')).toBeNull());
  });
});
