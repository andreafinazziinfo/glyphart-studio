// @vitest-environment jsdom
/**
 * Export domain of App (Piano v9 M2, `src/app/useExportActions.ts`): timeline/audio baking, the
 * offline export sequence (assets -> stop -> bake -> export -> restore -> start), encoder error
 * toasts, ANSI script cancellation, single-frame downloads and live recording.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { createFakeEngine, createTestRuntime, type FakeEngine } from './helpers/studioRuntime';
import { DEFAULT_CONFIG } from '../data/presets';
import type { TimelineKeyframe } from '../types/studio';

const exporters = vi.hoisted(() => ({
  mp4: vi.fn(),
  gif: vi.fn(),
  webm: vi.fn(),
  zip: vi.fn(),
  bands: vi.fn(),
}));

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

import { createTimelineBakedStep, downloadBlob, useExportActions } from '../app/useExportActions';
import { EncoderLoadError } from '../utils/exportCodecs';

const KEYFRAMES: TimelineKeyframe[] = [
  { id: 'a', time: 0, easing: 'linear', label: 'A', values: { speed: 1, orbitYaw: 0, orbitPitch: 0, colors: ['#000000', '#111111', '#222222', '#333333'] } },
  { id: 'b', time: 2, easing: 'linear', label: 'B', values: { speed: 2, orbitYaw: 1, orbitPitch: 0.5, colors: ['#ffffff', '#eeeeee', '#dddddd', '#cccccc'] } },
] as TimelineKeyframe[];

let downloads: string[];
let clickSpy: ReturnType<typeof vi.spyOn>;

beforeEach(() => {
  downloads = [];
  for (const fn of Object.values(exporters)) fn.mockReset();
  exporters.mp4.mockResolvedValue(new Blob(['mp4']));
  exporters.gif.mockResolvedValue(new Blob(['gif']));
  exporters.webm.mockResolvedValue(new Blob(['webm']));
  exporters.zip.mockResolvedValue(new Blob(['zip']));
  exporters.bands.mockResolvedValue([{ bass: 1, mid: 0, treble: 0, level: 1, beat: 0 }]);
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
  clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
    downloads.push(this.download);
  });
});
afterEach(() => {
  clickSpy.mockRestore();
  vi.useRealTimers();
});

function setup(engine: FakeEngine | null = createFakeEngine()) {
  const runtime = createTestRuntime(engine);
  const { result } = renderHook(() => useExportActions(runtime));
  return { runtime, engine, actions: () => result.current };
}

/** Engine method names in call order (vi.fn invocationCallOrder). */
function callOrder(engine: FakeEngine, names: string[]): string[] {
  const calls: { name: string; order: number }[] = [];
  for (const name of names) {
    const fn = (engine as unknown as Record<string, ReturnType<typeof vi.fn>>)[name];
    fn.mock.invocationCallOrder.forEach((order) => calls.push({ name, order }));
  }
  return calls.sort((a, b) => a.order - b.order).map((c) => c.name);
}

describe('createTimelineBakedStep', () => {
  it('samples keyframes over the base config, applies audio bands per frame and restores', () => {
    const engine = createFakeEngine();
    const base = { ...DEFAULT_CONFIG, speed: 0.5 };
    const bands = [
      { bass: 0.1, mid: 0, treble: 0, level: 0, beat: 0 },
      { bass: 0.9, mid: 0, treble: 0, level: 0, beat: 1 },
    ];
    const { stepFrame, restore } = createTimelineBakedStep(engine, base, { keyframes: KEYFRAMES, duration: 4 }, bands);
    stepFrame(1);
    stepFrame(1);
    stepFrame(1); // past the last band: the last one is reused
    expect(engine.updateConfig).toHaveBeenCalledTimes(3);
    const second = engine.updateConfig.mock.calls[1][0] as typeof base;
    expect(second.speed).toBeCloseTo(1.5);
    expect(second.scene).toBe(base.scene);
    expect(engine.setExportOrbit).toHaveBeenCalledWith(expect.any(Number), expect.any(Number));
    expect(engine.setOrbit).not.toHaveBeenCalled();
    expect(engine.setOfflineAudioOverride.mock.calls.map((c) => c[0])).toEqual([bands[0], bands[1], bands[1]]);
    expect(engine.renderDeterministicFrame).toHaveBeenCalledTimes(3);

    restore();
    expect(engine.setOfflineAudioOverride).toHaveBeenLastCalledWith(null);
    expect(engine.updateConfig).toHaveBeenLastCalledWith(base);
    // TD-071: orbit, clock and buffers belong to the export session, opened first and closed last.
    expect(callOrder(engine, ['beginExportSession', 'renderDeterministicFrame', 'endExportSession'])).toEqual([
      'beginExportSession',
      'renderDeterministicFrame',
      'renderDeterministicFrame',
      'renderDeterministicFrame',
      'endExportSession',
    ]);
    expect(engine.endExportSession.mock.invocationCallOrder[0]).toBeGreaterThan(
      engine.updateConfig.mock.invocationCallOrder.at(-1)!
    );
  });

  it('without keyframes or audio only renders (minimum loop 0.5 s, frame options forwarded)', () => {
    const engine = createFakeEngine();
    const { stepFrame } = createTimelineBakedStep(engine, DEFAULT_CONFIG, { keyframes: KEYFRAMES.slice(0, 1), duration: 0 }, null, {
      transparent: true,
    });
    stepFrame(0.1);
    expect(engine.updateConfig).not.toHaveBeenCalled();
    expect(engine.setOfflineAudioOverride).not.toHaveBeenCalled();
    expect(engine.renderDeterministicFrame).toHaveBeenCalledWith(0.1, { transparent: true });
  });

  it('TD-058: restore() resyncs the engine from getRestoreConfig() instead of a stale base snapshot', () => {
    const engine = createFakeEngine();
    const initial: typeof DEFAULT_CONFIG = { ...DEFAULT_CONFIG, scene: 'ribbons', bloom: 0.2 };
    let current = initial;
    const { stepFrame, restore } = createTimelineBakedStep(
      engine,
      initial,
      { keyframes: KEYFRAMES, duration: 2 },
      null,
      undefined,
      () => current
    );
    stepFrame(0.5);
    current = { ...initial, scene: 'sdf_torus', bloom: 1.4 };
    restore();
    expect(engine.updateConfig).toHaveBeenLastCalledWith(current);
  });
});

describe('useExportActions: offline exports', () => {
  it('MP4: assets, stop, audio bands, export, restore, restart; file named after the scene', async () => {
    const { runtime, engine, actions } = setup();
    runtime.audioFileRef.current = new File(['a'], 'a.mp3');
    runtime.updateConfig({ scene: 'sdf_torus', audioReactive: true });
    const signal = new AbortController().signal;
    await act(() => actions().onExportMp4(2, 24, vi.fn(), signal));
    expect(exporters.bands).toHaveBeenCalledWith(runtime.audioFileRef.current, 24, 2);
    expect(exporters.mp4).toHaveBeenCalledWith(
      expect.objectContaining({ durationSec: 2, fps: 24, audioFile: runtime.audioFileRef.current, signal })
    );
    expect(callOrder(engine!, ['whenAssetsReady', 'stop', 'beginExportSession', 'updateConfig', 'endExportSession', 'start'])).toEqual([
      'whenAssetsReady',
      'stop',
      'beginExportSession',
      'updateConfig',
      'endExportSession',
      'start',
    ]);
    expect(downloads).toEqual(['glyphart_sdf_torus_24fps.mp4']);
  });

  it('MP4: a missing encoder chunk is toasted and rethrown; the engine is restored anyway', async () => {
    const { runtime, engine, actions } = setup();
    exporters.mp4.mockRejectedValue(new EncoderLoadError());
    await expect(actions().onExportMp4(1, 12, vi.fn(), new AbortController().signal)).rejects.toBeInstanceOf(EncoderLoadError);
    expect(runtime.toast).toHaveBeenCalledWith(expect.any(String), 6000, 'error');
    expect(engine!.start).toHaveBeenCalled();
    expect(downloads).toEqual([]);
  });

  it('TD-071: the preview restarts and the lock is released when the export session cannot start', async () => {
    const engine = createFakeEngine({
      beginExportSession: vi.fn(() => {
        throw new Error('no export buffers');
      }),
    });
    const { actions } = setup(engine);
    const signal = new AbortController().signal;
    await expect(actions().onExportMp4(1, 12, vi.fn(), signal)).rejects.toThrow('no export buffers');
    expect(engine.start).toHaveBeenCalledTimes(1);
    expect(exporters.mp4).not.toHaveBeenCalled();
    expect(actions().render.isBusy()).toBe(false);
  });

  it('GIF: transparent frames come from the export canvas; other errors are not toasted', async () => {
    const { runtime, engine, actions } = setup();
    await act(() => actions().onExportGif(1, 10, vi.fn(), new AbortController().signal, { transparent: true }));
    expect(engine!.prepareTransparentExport).toHaveBeenCalled();
    expect(exporters.gif).toHaveBeenCalledWith(expect.objectContaining({ transparent: true, width: 640 }));
    expect(downloads).toEqual([`glyphart_${DEFAULT_CONFIG.scene}_alpha.gif`]);

    exporters.gif.mockRejectedValue(new Error('boom'));
    await expect(actions().onExportGif(1, 10, vi.fn(), new AbortController().signal)).rejects.toThrow('boom');
    expect(runtime.toast).not.toHaveBeenCalled();
  });

  it('PNG ZIP and WebM alpha name their files; audio extraction failures do not abort the export', async () => {
    const { runtime, actions } = setup();
    runtime.audioFileRef.current = new File(['a'], 'a.wav');
    runtime.updateConfig({ audioReactive: true });
    exporters.bands.mockRejectedValue(new Error('decode'));
    await act(() => actions().onExportPngZip(1, 30, vi.fn(), new AbortController().signal));
    await act(() => actions().onExportPngZip(1, 30, vi.fn(), new AbortController().signal, { transparent: true }));
    await act(() => actions().onExportWebmAlpha(1, 30, vi.fn(), new AbortController().signal));
    const scene = DEFAULT_CONFIG.scene;
    expect(downloads).toEqual([
      `glyphart_${scene}_30fps_frames.zip`,
      `glyphart_${scene}_30fps_alpha_frames.zip`,
      `glyphart_${scene}_30fps_alpha.webm`,
    ]);
    // ZIP errors propagate without a toast; WebM encoder errors are toasted.
    exporters.zip.mockRejectedValue(new EncoderLoadError());
    await expect(actions().onExportPngZip(1, 30, vi.fn(), new AbortController().signal)).rejects.toBeInstanceOf(EncoderLoadError);
    expect(runtime.toast).not.toHaveBeenCalled();
    exporters.webm.mockRejectedValue(new EncoderLoadError());
    await expect(actions().onExportWebmAlpha(1, 30, vi.fn(), new AbortController().signal)).rejects.toBeInstanceOf(EncoderLoadError);
    expect(runtime.toast).toHaveBeenCalledTimes(1);
  });

  it('every offline export is a no-op without an engine (or canvas)', async () => {
    const { actions } = setup(null);
    const signal = new AbortController().signal;
    await actions().onExportMp4(1, 1, vi.fn(), signal);
    await actions().onExportGif(1, 1, vi.fn(), signal);
    await actions().onExportPngZip(1, 1, vi.fn(), signal);
    await actions().onExportWebmAlpha(1, 1, vi.fn(), signal);
    await actions().onDownloadAnsiScript(1, 1, 8, 4, false);
    expect(downloads).toEqual([]);
  });

  it('ANSI script: progress up to 100, capped at 180 frames; cancellation throws AbortError and restores', async () => {
    const { engine, actions } = setup();
    const progress: number[] = [];
    await act(() => actions().onDownloadAnsiScript(10, 30, 8, 4, true, (p) => progress.push(p)));
    expect(engine!.captureAsciiGrid).toHaveBeenCalledTimes(180);
    expect(progress[0]).toBe(0);
    expect(progress.at(-1)).toBe(100);
    expect(downloads).toEqual([`glyphart_${DEFAULT_CONFIG.scene}_anim.sh`]);

    const ctrl = new AbortController();
    ctrl.abort();
    await expect(actions().onDownloadAnsiScript(1, 10, 8, 4, false, undefined, ctrl.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(engine!.start).toHaveBeenCalledTimes(2);
  });

  it('TD-058: runBaked restore() resyncs engine from the live config store when export finishes', async () => {
    const { runtime, engine, actions } = setup();
    runtime.updateConfig({ scene: 'ribbons', bloom: 0.3 });
    exporters.mp4.mockImplementationOnce(async () => {
      // Simulate a store change mid-export (e.g. from UI) — restore() must push the live store config, not the old snapshot.
      runtime.updateConfig({ scene: 'curl_aurora', bloom: 1.1 });
      return new Blob(['mp4']);
    });
    await act(() => actions().onExportMp4(1, 12, vi.fn(), new AbortController().signal));
    expect(engine!.updateConfig).toHaveBeenLastCalledWith(runtime.stores.config.store.getState().config);
    expect((engine!.updateConfig.mock.calls.at(-1)![0] as typeof DEFAULT_CONFIG).scene).toBe('curl_aurora');
  });
});

describe('useExportActions: single frames and recording', () => {
  it('PNG / SVG / TXT / ANSI frames wait for assets and download with the current scene', async () => {
    const { runtime, actions } = setup();
    runtime.updateConfig({ scene: 'curl_aurora' });
    actions().onDownloadPng({ transparent: true });
    actions().onDownloadSvg();
    actions().onDownloadSvg({ transparent: true });
    actions().onDownloadTxt();
    actions().onDownloadAnsiFrame(8, 4, true);
    await vi.waitFor(() => expect(downloads).toHaveLength(5));
    expect(downloads.sort()).toEqual(
      [
        'glyphart_curl_aurora_alpha.png',
        'glyphart_curl_aurora.svg',
        'glyphart_curl_aurora_alpha.svg',
        'glyphart_curl_aurora.txt',
        'glyphart_curl_aurora.ans',
      ].sort()
    );
  });

  it('single frames are named after the scene at click time, not after the asset wait (ADR-008)', async () => {
    let release: () => void = () => undefined;
    const assetsReady = new Promise<void>((resolve) => (release = resolve));
    const engine = createFakeEngine({ whenAssetsReady: vi.fn(() => assetsReady) });
    const { runtime, actions } = setup(engine);
    runtime.updateConfig({ scene: 'curl_aurora' });
    actions().onDownloadPng();
    actions().onDownloadTxt();
    actions().onDownloadSvg();
    actions().onDownloadAnsiFrame(8, 4, false);
    runtime.updateConfig({ scene: 'sdf_torus' }); // changed while the 3D chunk is still loading
    release();
    await vi.waitFor(() => expect(downloads).toHaveLength(4));
    expect(downloads.every((name) => name.startsWith('glyphart_curl_aurora'))).toBe(true);
  });

  it('a failing frame capture is logged and toasted; empty captures download nothing', async () => {
    const engine = createFakeEngine({
      whenAssetsReady: vi.fn(async () => {
        throw new Error('3D chunk failed');
      }),
    });
    const { runtime, actions } = setup(engine);
    actions().onDownloadPng();
    await vi.waitFor(() => expect(runtime.toast).toHaveBeenCalledWith(expect.any(String), 6000, 'error'));

    const empty = createFakeEngine({ capturePNG: vi.fn(() => ''), captureAsciiFrame: vi.fn(() => '') });
    const second = setup(empty);
    second.actions().onDownloadPng();
    second.actions().onDownloadSvg();
    second.actions().onDownloadTxt();
    await new Promise((r) => setTimeout(r, 0));
    expect(downloads).toEqual([]);
    const none = setup(null);
    none.actions().onDownloadAnsiFrame(8, 4, false);
    await new Promise((r) => setTimeout(r, 0));
    expect(downloads).toEqual([]);
  });

  it('live recording: names the file after the scene and toasts a failure', () => {
    const { runtime, actions } = setup();
    const toggle = vi.spyOn(runtime.stores.exports, 'toggleRecording').mockReturnValueOnce('started').mockReturnValueOnce('failed');
    actions().onToggleRecord();
    expect(toggle).toHaveBeenCalledWith(expect.objectContaining({ fileName: `glyphart_${DEFAULT_CONFIG.scene}.webm` }));
    expect(runtime.toast).not.toHaveBeenCalled();
    actions().onToggleRecord();
    expect(runtime.toast).toHaveBeenCalledWith(expect.any(String), 6000);
    runtime.canvasRef.current = null;
    actions().onToggleRecord();
    expect(toggle).toHaveBeenCalledTimes(2);
  });

  it('downloadBlob revokes the object URL after a second', () => {
    vi.useFakeTimers();
    downloadBlob(new Blob(['x']), 'x.txt');
    expect(downloads).toEqual(['x.txt']);
    vi.advanceTimersByTime(1000);
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:x');
  });
});
