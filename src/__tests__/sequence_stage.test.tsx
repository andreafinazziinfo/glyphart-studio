// @vitest-environment jsdom
/**
 * TD-068: order of the engine calls of a sequence and what happens when any of them fails. Pixels are
 * compared in e2e/sequence-export.spec.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { DEFAULT_CONFIG } from '../data/presets';
import type { ProjectScene } from '../types/project';
import type { StudioConfig } from '../types/studio';
import type { SequenceExportKind } from '../utils/sceneSequence';
import { createFakeEngine, createTestRuntime, type FakeEngine } from './helpers/studioRuntime';

const exporters = vi.hoisted(() => ({ mp4: vi.fn(), gif: vi.fn(), webm: vi.fn(), zip: vi.fn(), bands: vi.fn() }));
vi.mock('../utils/broadcastExporter', () => ({
  exportOfflineMp4: exporters.mp4,
  exportAnimatedGif: exporters.gif,
  exportOfflineWebmAlpha: exporters.webm,
}));
vi.mock('../utils/ansiAndZipExporter', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/ansiAndZipExporter')>()),
  exportPngSequenceZip: exporters.zip,
}));
vi.mock('../engine/AudioReactiveEngine', () => ({ extractOfflineAudioBands: exporters.bands }));

import { playSequence } from '../app/sequencePlayback';
import { useExportActions } from '../app/useExportActions';
import { useSequencePlayback } from '../app/useSequencePlayback';

interface Draw {
  target: HTMLCanvasElement;
  source: unknown;
  alpha: number;
  op: string;
}
let draws: Draw[];
let downloads: string[];

beforeEach(() => {
  draws = [];
  downloads = [];
  const context2d = (target: HTMLCanvasElement) => {
    const ctx = {
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      drawImage: (source: unknown) => draws.push({ target, source, alpha: ctx.globalAlpha, op: ctx.globalCompositeOperation }),
    };
    return ctx;
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
    return context2d(this);
  } as never);
  vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push(this.download);
  });
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
  /** Encoder double: steps every frame like the real ones, honours the abort signal. */
  const encoder = async (o: { stepFrame: (dt: number) => void; durationSec: number; fps: number; signal: AbortSignal }) => {
    for (let i = 0; i < Math.round(o.durationSec * o.fps); i++) {
      if (o.signal.aborted) throw new DOMException('cancelled', 'AbortError');
      o.stepFrame(1 / o.fps);
    }
    return new Blob(['x']);
  };
  for (const fn of [exporters.mp4, exporters.gif, exporters.webm, exporters.zip]) fn.mockReset().mockImplementation(encoder);
  exporters.bands.mockReset();
});
afterEach(() => vi.restoreAllMocks());

const scene = (id: string, config: Partial<StudioConfig>, duration: number, fade = 0): ProjectScene => ({
  id,
  name: id,
  config: { ...DEFAULT_CONFIG, ...config },
  timeline: { duration, keyframes: [] },
  sceneObjects: [{ id: `${id}-obj` } as never],
  bindings: {},
  transition: fade > 0 ? { kind: 'fade', duration: fade } : { kind: 'cut', duration: 0 },
});

/** Project with `scenes[0]` open, as `applySceneToStudio` leaves the stores. */
function setup(scenes: ProjectScene[], engine: FakeEngine = createFakeEngine()) {
  const runtime = createTestRuntime(engine);
  const { stores } = runtime;
  stores.projectScenes.actions.load(scenes, 0, []);
  runtime.updateConfig(scenes[0].config);
  stores.scene.actions.setSceneObjects(scenes[0].sceneObjects);
  stores.timeline.actions.setDuration(scenes[0].timeline.duration);
  const hook = renderHook(() => {
    const actions = useExportActions(runtime);
    return { actions, toggle: useSequencePlayback(runtime, actions) };
  });
  const run = (kind: SequenceExportKind = 'zip', fps = 10, signal = new AbortController().signal, options?: { transparent: boolean }) =>
    hook.result.current.actions.onExportSequence(kind, fps, vi.fn(), signal, options);
  return { runtime, stores, engine, run, hook, busy: () => hook.result.current.actions.render.isBusy() };
}

const TWO = () => [scene('a', { scene: 'ribbons' }, 0.5, 0.2), scene('b', { scene: 'topo_waves' }, 0.3)];

/** Readable trace of what the engine was asked to do. */
function trace(engine: FakeEngine): string {
  const events: [number, string][] = [];
  const add = (fn: { mock: { calls: unknown[][]; invocationCallOrder: number[] } }, label: (args: unknown[]) => string) =>
    fn.mock.calls.forEach((args, i) => events.push([fn.mock.invocationCallOrder[i], label(args)]));
  add(engine.stop, () => 'stop');
  add(engine.start, () => 'start');
  add(engine.beginSceneSequence, () => 'hold');
  add(engine.sceneSequence.load, (a) => `load:${(a[0] as StudioConfig).scene}`);
  add(engine.beginExportSession, () => '[');
  add(engine.renderDeterministicFrame, () => '.');
  add(engine.endExportSession, () => ']');
  add(engine.sceneSequence.end, (a) => `end:${(a[0] as StudioConfig).scene}`);
  return events.sort((x, y) => x[0] - y[0]).map((e) => e[1]).join(' ').replace(/ \. (?=\.)/g, ' .').replace(/\. (?=\.)/g, '.');
}

function expectPreviewBack(s: ReturnType<typeof setup>) {
  expect(s.engine.beginExportSession.mock.results.filter((r) => r.type === 'return')).toHaveLength(s.engine.endExportSession.mock.calls.length);
  expect(s.engine.sceneSequence.end).toHaveBeenCalledTimes(1);
  expect(s.engine.sceneSequence.end).toHaveBeenCalledWith(s.runtime.latestConfig(), s.stores.scene.store.getState().sceneObjects);
  expect(s.engine.start).toHaveBeenCalledTimes(1);
  expect(s.busy()).toBe(false);
  expect(s.runtime.latestConfig().scene).toBe('ribbons');
}

describe('sequence export', () => {
  it('draws the incoming still first, then each scene in its own session, then gives the preview back', async () => {
    const s = setup(TWO());
    await act(() => s.run());
    expect(trace(s.engine)).toBe(
      'stop hold load:topo_waves [ . ] load:ribbons [ ..... ] load:topo_waves [ ... ] end:ribbons start'
    );
    expect(s.engine.sceneSequence.load.mock.calls[0][1]).toEqual([{ id: 'b-obj' }]);
    expectPreviewBack(s);
    expect(downloads).toEqual(['glyphart_sequence_2scenes_10fps_frames.zip']);
    // The still uses the frame step of the export: it is the very first frame of the incoming scene.
    expect(s.engine.renderDeterministicFrame.mock.calls.every(([dt]) => dt === 0.1)).toBe(true);
  });

  it('mixes the still over the outgoing frame; transparent frames add up instead', async () => {
    const s = setup(TWO());
    const canvas = s.runtime.canvasRef.current;
    await act(() => s.run('mp4'));
    const fade = draws.findIndex((d) => d.op === 'source-over' && d.alpha < 1);
    expect(draws[fade].alpha).toBeCloseTo(1 / 3); // the 0.2 s fade is clamped to half of the 0.3 s scene
    expect(draws[fade - 1]).toMatchObject({ source: canvas, alpha: 1, op: 'copy', target: draws[fade].target });
    expect(draws[fade].target).not.toBe(canvas);
    expect(draws.filter((d) => d.alpha < 1)).toHaveLength(1);

    draws = [];
    await act(() => s.run('webm'));
    expect(draws.filter((d) => d.alpha < 1).map((d) => [d.op, Number(d.alpha.toFixed(3))])).toEqual([['copy', 0.667], ['lighter', 0.333]]);
    expect(s.engine.renderDeterministicFrame).toHaveBeenLastCalledWith(0.1, { transparent: true });
  });

  it('names and encodes every format; MP4 ignores transparency', async () => {
    const s = setup(TWO());
    const on = { transparent: true };
    const signal = new AbortController().signal;
    await act(() => s.run('mp4', 10, signal, on));
    await act(() => s.run('gif', 10, signal, on));
    await act(() => s.run('gif', 10, signal));
    await act(() => s.run('webm', 10, signal));
    await act(() => s.run('zip', 10, signal, on));
    expect(downloads).toEqual([
      'glyphart_sequence_2scenes_10fps.mp4',
      'glyphart_sequence_2scenes_10fps_alpha.gif',
      'glyphart_sequence_2scenes_10fps.gif',
      'glyphart_sequence_2scenes_10fps_alpha.webm',
      'glyphart_sequence_2scenes_10fps_alpha_frames.zip',
    ]);
    expect(exporters.gif.mock.calls.map(([o]) => [o.width, o.transparent])).toEqual([[640, true], [640, false]]);
    expect(exporters.mp4.mock.calls[0][0].durationSec).toBeCloseTo(0.8);
  });

  it('audio bands follow the sequence clock and only reach the scenes that react to audio', async () => {
    const scenes = TWO();
    scenes[1].config = { ...scenes[1].config, audioReactive: true };
    const s = setup(scenes);
    s.runtime.audioFileRef.current = new File(['a'], 'a.mp3');
    exporters.bands.mockResolvedValue(Array.from({ length: 8 }, (_, i) => ({ bass: i, mid: 0, treble: 0, level: 0, beat: 0 })));
    await act(() => s.run('mp4'));
    expect(exporters.bands).toHaveBeenCalledWith(s.runtime.audioFileRef.current, 10, 0.8);
    const bass = s.engine.setOfflineAudioOverride.mock.calls.map(([b]) => (b as { bass: number } | null)?.bass ?? null);
    expect(bass.filter((b) => b !== null)).toEqual([5, 5, 6, 7]); // still, then scene B from frame 5
    expect(exporters.mp4.mock.calls[0][0].audioFile).toBe(s.runtime.audioFileRef.current);
  });

  it('marks the open scene, so only that one is drawn with the slider values moved in the GLSL Lab', async () => {
    const s = setup(TWO());
    await act(() => s.run());
    expect(s.engine.sceneSequence.load.mock.calls.map((c) => c[2])).toEqual([false, true, false]);
  });

  it('every frame states its own scene: a config pushed by the live UI does not leak in', async () => {
    const s = setup(TWO());
    await act(() => s.run());
    const order = s.engine.updateConfig.mock;
    s.engine.renderDeterministicFrame.mock.invocationCallOrder.forEach((at, i) => {
      const last = order.calls[order.invocationCallOrder.filter((o) => o < at).length - 1][0] as StudioConfig;
      expect(last.scene).toBe(i === 0 || i > 5 ? 'topo_waves' : 'ribbons');
    });
    expect(s.engine.setKineticRevealFrame).toHaveBeenCalledWith(null);
  });

  it('refuses a sequence over the limits before touching the engine', async () => {
    const s = setup([scene('a', {}, 500), scene('b', {}, 500)]);
    await expect(s.run('mp4', 24)).rejects.toThrow(/24.?000/);
    expect(s.engine.stop).not.toHaveBeenCalled();
    expect(s.busy()).toBe(false);
  });

  it('is a no-op without an engine', async () => {
    const runtime = createTestRuntime(null);
    const { result } = renderHook(() => useExportActions(runtime));
    await result.current.onExportSequence('mp4', 10, vi.fn(), new AbortController().signal);
    expect(downloads).toEqual([]);
  });
});

describe('sequence export: every failure gives the preview and the lock back', () => {
  const boom = (at: number) => {
    let n = 0;
    return vi.fn(() => {
      if (++n === at) throw new Error('boom');
    });
  };
  it.each([
    ['drawing the still', 1],
    ['a frame of the first scene', 3],
    ['a frame of the second scene', 8],
  ])('%s', async (_name, at) => {
    const s = setup(TWO(), createFakeEngine({ renderDeterministicFrame: boom(at) }));
    await expect(s.run()).rejects.toThrow('boom');
    expectPreviewBack(s);
    expect(downloads).toEqual([]);
    await act(() => s.run()); // the next export works
    expect(downloads).toHaveLength(1);
  });

  it('loading a scene, opening its session, or closing it', async () => {
    const load = createFakeEngine();
    load.sceneSequence.load.mockImplementationOnce(() => undefined).mockImplementationOnce(() => { throw new Error('load'); });
    const a = setup(TWO(), load);
    await expect(a.run()).rejects.toThrow('load');
    expectPreviewBack(a);

    const end = vi.fn();
    const begin = createFakeEngine({ endExportSession: end, beginExportSession: vi.fn(() => end).mockImplementationOnce(() => end).mockImplementationOnce(() => { throw new Error('session'); }) });
    const b = setup(TWO(), begin);
    await expect(b.run()).rejects.toThrow('session');
    expectPreviewBack(b);

    const close = createFakeEngine();
    close.endExportSession.mockImplementation(() => { throw new Error('close'); });
    const c = setup(TWO(), close);
    await expect(c.run()).rejects.toThrow('close');
    expectPreviewBack(c);
  });

  it('the hold itself fails: the preview restarts', async () => {
    const s = setup(TWO(), createFakeEngine({ beginSceneSequence: vi.fn(() => { throw new Error('no buffers'); }) }));
    await expect(s.run()).rejects.toThrow('no buffers');
    expect(s.engine.start).toHaveBeenCalledTimes(1);
    expect(s.busy()).toBe(false);
  });

  it('a 3D chunk that cannot load stops everything before the first frame', async () => {
    const s = setup(TWO(), createFakeEngine({ whenAssetsReady: vi.fn(async (c?: StudioConfig) => { if (c?.scene === 'topo_waves') throw new Error('no 3D'); }) }));
    await expect(s.run()).rejects.toThrow('no 3D');
    expect(s.engine.beginSceneSequence).not.toHaveBeenCalled();
    expect(s.busy()).toBe(false);
  });

  it('cancel in the second scene', async () => {
    const ctrl = new AbortController();
    let n = 0;
    const s = setup(TWO(), createFakeEngine({ renderDeterministicFrame: vi.fn(() => { if (++n === 7) ctrl.abort(); }) }));
    await expect(s.run('gif', 10, ctrl.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expectPreviewBack(s);
  });

  it('restores what is live at the end, not what was live at the start (TD-058)', async () => {
    const s = setup(TWO());
    exporters.zip.mockImplementationOnce(async () => {
      s.runtime.updateConfig({ bloom: 0.77 });
      return new Blob(['x']);
    });
    await act(() => s.run());
    expect(s.engine.sceneSequence.end.mock.calls[0][0]).toMatchObject({ scene: 'ribbons', bloom: 0.77 });
  });
});

describe('depth parallax', () => {
  it('keeps the live loop off the media texture for the whole sequence and releases it once', async () => {
    const s = setup([scene('a', { scene: 'media_upload', depthParallax: 0.5 }, 0.2), scene('b', { scene: 'media_upload' }, 0.2)]);
    const { session } = s.stores.depth;
    session.setSource(document.createElement('img'), 4, 4);
    vi.spyOn(session, 'ensureCompute').mockResolvedValue();
    vi.spyOn(session, 'render').mockReturnValue(null);
    const locked: boolean[] = [];
    s.engine.renderDeterministicFrame.mockImplementation(() => void locked.push(session.isLocked()));
    await act(() => s.run());
    expect(session.ensureCompute).toHaveBeenCalled();
    expect(locked).toEqual([true, true, true, true]);
    expect(session.isLocked()).toBe(false);
  });
});

describe('sequence playback', () => {
  let tick: (ms: number) => void;
  beforeEach(() => {
    let now = 0;
    let queue: FrameRequestCallback[] = [];
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => queue.push(cb));
    vi.stubGlobal('cancelAnimationFrame', () => (queue = []));
    tick = (ms) => {
      now += ms;
      const run = queue;
      queue = [];
      run.forEach((cb) => cb(now));
    };
  });
  afterEach(() => vi.unstubAllGlobals());

  async function play(s: ReturnType<typeof setup>) {
    document.body.append(s.runtime.canvasRef.current!);
    act(() => s.hook.result.current.toggle());
    expect(s.stores.sequence.store.getState().status).toBe('loading');
    await vi.waitFor(() => expect(s.engine.stop).toHaveBeenCalled());
  }
  const status = (s: ReturnType<typeof setup>) => s.stores.sequence.store.getState().status;
  const overlay = () => document.querySelector<HTMLElement>('[data-testid="sequence-fade"]');

  it('plays every scene once with the dissolve on top, then gives the preview back', async () => {
    const s = setup(TWO());
    s.stores.timeline.actions.setPlaying(true);
    await play(s);
    const seen: string[] = [];
    for (let i = 0; i < 18; i++) {
      tick(50);
      seen.push(`${s.stores.sequence.store.getState().sceneIndex}${overlay() ? '+' : ''}`);
    }
    await vi.waitFor(() => expect(status(s)).toBe('idle'));
    expect(seen.join(' ')).toMatch(/^(0 )+(0\+ )+(1 )+/);
    expect(s.stores.timeline.store.getState().playing).toBe(false);
    expect(overlay()).toBeNull();
    expectPreviewBack(s);
    // Scenes react to the audio playing now: the silence of the export session is lifted.
    expect(s.engine.setOfflineAudioOverride).toHaveBeenCalledWith(null);
    expect(s.runtime.toast).not.toHaveBeenCalled();
  });

  it.each<[string, (s: ReturnType<typeof setup>) => void]>([
    ['the stop button', (s) => s.hook.result.current.toggle()],
    ['a config change', (s) => s.runtime.updateConfig({ bloom: 0.9 })],
    ['a 3D object change', (s) => s.stores.scene.actions.setSceneObjects([])],
    ['a timeline change', (s) => s.stores.timeline.actions.setDuration(3)],
    ['another image or video', (s) => s.stores.media.actions.setMediaLabel('new.png')],
    ['a transition change', (s) => s.stores.projectScenes.actions.setTransition(0, { kind: 'cut', duration: 0 })],
    ['the Export Center opening', (s) => s.stores.ui.actions.setExportOpen(true)],
    ['unmounting the Studio', (s) => s.hook.unmount()],
  ])('%s stops it at once', async (_name, edit) => {
    const s = setup(TWO());
    await play(s);
    tick(50);
    tick(50);
    expect(status(s)).toBe('playing');
    act(() => edit(s));
    expect(s.engine.sceneSequence.end).toHaveBeenCalledTimes(1); // synchronously
    await vi.waitFor(() => expect(status(s)).toBe('idle'));
    expectPreviewBack(s);
  });

  it('panels, telemetry and the progress of a loaded video do not stop it', async () => {
    const s = setup(TWO());
    s.stores.media.actions.setVideoInfo({ duration: 9, currentTime: 1, paused: true });
    await play(s);
    tick(50);
    act(() => s.stores.ui.actions.setLeftOpen((v) => !v));
    act(() => s.stores.media.actions.setVideoInfo({ duration: 9, currentTime: 1, paused: true })); // the 200 ms poll
    act(() => s.stores.media.actions.setVideoInfo({ duration: 9, currentTime: 1.2, paused: false }));
    tick(50);
    expect(s.engine.sceneSequence.end).not.toHaveBeenCalled(); // a stop gives the preview back synchronously
    expect(status(s)).toBe('playing');
    act(() => s.hook.result.current.toggle());
    await vi.waitFor(() => expect(status(s)).toBe('idle'));
  });

  it('refuses to start while an export runs, and the other way round', async () => {
    const s = setup(TWO());
    let finish: (b: Blob) => void = () => undefined;
    exporters.zip.mockImplementationOnce(() => new Promise((r) => (finish = r)));
    const exporting = s.run();
    await vi.waitFor(() => expect(exporters.zip).toHaveBeenCalled());
    act(() => s.hook.result.current.toggle());
    await vi.waitFor(() => expect(s.runtime.toast).toHaveBeenCalledWith(expect.stringMatching(/export/i), 6000, 'error'));
    expect(status(s)).toBe('idle');
    finish(new Blob(['x']));
    await exporting;

    await play(s);
    await expect(s.run()).rejects.toMatchObject({ name: 'ExportBusyError' });
    act(() => s.hook.result.current.toggle());
    await vi.waitFor(() => expect(s.busy()).toBe(false));
  });

  it('a scene that cannot be drawn is reported and the preview comes back', async () => {
    let n = 0;
    const s = setup(TWO(), createFakeEngine({ renderDeterministicFrame: vi.fn(() => { if (++n === 3) throw new Error('lost'); }) }));
    await play(s);
    for (let i = 0; i < 4; i++) tick(50);
    await vi.waitFor(() => expect(status(s)).toBe('idle'));
    expect(s.runtime.toast).toHaveBeenCalledTimes(1);
    expectPreviewBack(s);
  });

  it('stopped while still loading: nothing is drawn', async () => {
    let ready: () => void = () => undefined;
    const s = setup(TWO(), createFakeEngine({ whenAssetsReady: vi.fn(() => new Promise<void>((r) => (ready = r))) }));
    act(() => s.hook.result.current.toggle());
    await vi.waitFor(() => expect(s.engine.whenAssetsReady).toHaveBeenCalled());
    act(() => s.hook.result.current.toggle());
    ready();
    await vi.waitFor(() => {
      ready(); // one wait per scene
      expect(status(s)).toBe('idle');
    });
    expect(s.engine.beginSceneSequence).not.toHaveBeenCalled();
    expect(s.busy()).toBe(false);
  });

  it('does nothing without an engine', async () => {
    await expect(playSequence(createTestRuntime(null), vi.fn(), new AbortController().signal)).resolves.toBeUndefined();
  });
});
