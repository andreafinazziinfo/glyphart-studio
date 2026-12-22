// @vitest-environment jsdom
/**
 * Q5 — TD-058 (reject mutating automation calls with [EXPORT_BUSY] while an export is active) &
 * TD-057 (subtle accessible ApiExportBanner indicator with live progress and cancel button).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { createTestRuntime } from './helpers/studioRuntime';
import { useAutomationHooks } from '../app/useStudioAutomation';
import { ApiExportBanner } from '../components/AppBanners';
import { DEFAULT_CONFIG } from '../data/presets';
import { useAiBridge } from '../hooks/useAiBridge';
import { AppStoresContext } from '../state/appStores';
import {
  createGlyphArtApi,
  disposeGlyphArtApi,
  installGlyphArtAiApi,
  type GlyphArtAutomationHooks,
  type GlyphArtRpcResponse,
} from '../utils/aiAutomationApi';
import type { RenderExportFn } from '../utils/automationExport';

function createControllableRender() {
  let progressCb: ((pct: number) => void) | null = null;
  let resolveRender: ((out: { blob: Blob; fileName: string }) => void) | null = null;
  let rejectRender: ((err: Error) => void) | null = null;
  let signalRef: AbortSignal | null = null;

  const render: RenderExportFn = (_req, onProgress, signal) => {
    progressCb = onProgress;
    signalRef = signal;
    return new Promise((resolve, reject) => {
      resolveRender = resolve;
      rejectRender = reject;
      signal.addEventListener('abort', () => {
        const err = new Error('Export cancelled');
        err.name = 'AbortError';
        reject(err);
      });
    });
  };

  return {
    render,
    setProgress: (pct: number) => progressCb?.(pct),
    finish: (format = 'mp4') => resolveRender?.({ blob: new Blob([new Uint8Array([1, 2, 3])]), fileName: `out.${format}` }),
    fail: (err: Error) => rejectRender?.(err),
    signal: () => signalRef,
  };
}

function makeTrackedHooks(renderExport: RenderExportFn, isPipelineBusy = () => false) {
  let config = { ...DEFAULT_CONFIG };
  const calls: string[] = [];
  const track =
    <T extends unknown[], R>(name: string, fn: (...args: T) => R) =>
    (...args: T): R => {
      calls.push(name);
      return fn(...args);
    };

  const hooks: GlyphArtAutomationHooks = {
    getState: () => ({
      workspace: 'studio',
      config,
      sceneObjects: [],
      keyframes: [],
      timelineDuration: 6,
      gpuTelemetry: null,
    }),
    setConfig: track('setConfig', (patch) => {
      config = { ...config, ...patch };
    }),
    setWorkspace: track('setWorkspace', () => undefined),
    applyTemplate: track('applyTemplate', () => true),
    selectSculpture: track('selectSculpture', () => true),
    add3DObject: track('add3DObject', () => ({ id: 'o1' }) as never),
    setSceneObjects: track('setSceneObjects', () => undefined),
    extrudeSvg: track('extrudeSvg', () => true),
    setGlslShader: track('setGlslShader', () => ({ ok: true, error: null, line: null })),
    setLayers: track('setLayers', () => undefined),
    setKeyframes: track('setKeyframes', () => undefined),
    loadGlyphProject: track('loadGlyphProject', () => ({ ok: true })),
    exportGlyphProject: () => ({ format: 'glyphart-project', version: '6.0', config }) as never,
    capturePng: () => 'data:image/png;base64,AA==',
    captureSvg: () => '<svg/>',
    captureTxt: () => 'TXT',
    captureAnsi: () => 'ANSI',
    isExportPipelineBusy: isPipelineBusy,
    renderExport,
  };
  return { hooks, calls, getConfig: () => config };
}

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('TD-058: automation export lock on mutating RPC methods', () => {
  it('rejects all 11 mutating methods synchronously with [EXPORT_BUSY] during an active API export while keeping read/control methods working', async () => {
    const ctrl = createControllableRender();
    const { hooks, calls, getConfig } = makeTrackedHooks(ctrl.render);
    const api = createGlyphArtApi(hooks);

    const pending = api.exportWebmAlpha({ durationSec: 1, fps: 12 });
    expect(api.getExportStatus().busy).toBe(true);

    // Every mutating method must throw synchronously with [EXPORT_BUSY] without invoking the underlying hook.
    const mutatingInvocations: Array<[string, () => unknown]> = [
      ['setConfig', () => api.setConfig({ scene: 'fluid_swirl' })],
      ['setWorkspace', () => api.setWorkspace('paint')],
      ['applyTemplate', () => api.applyTemplate('scifi_saturn_rings')],
      ['selectSculpture', () => api.selectSculpture('wolf_lowpoly')],
      ['add3DObject', () => api.add3DObject({ kind: 'torus' })],
      ['clear3DObjects', () => api.clear3DObjects()],
      ['extrudeSvg', () => api.extrudeSvg('Logo', '<svg/>')],
      ['setGlslShader', () => api.setGlslShader('void main(){}', true)],
      ['setLayers', () => api.setLayers([])],
      ['setKeyframes', () => api.setKeyframes([])],
      ['loadGlyphProject', () => api.loadGlyphProject('{}')],
    ];
    for (const [name, invoke] of mutatingInvocations) {
      expect(invoke, `${name} must throw [EXPORT_BUSY]`).toThrow(/^\[EXPORT_BUSY\]/);
    }
    expect(calls).toEqual([]);
    expect(getConfig().scene).toBe(DEFAULT_CONFIG.scene);

    // Read and export-control methods stay operational while busy.
    expect(api.listCapabilities().methods).toHaveLength(28);
    expect(api.getState().workspace).toBe('studio');
    expect(api.exportGlyphProject()).toBeTruthy();
    expect(api.capturePng()).toBe('data:image/png;base64,AA==');
    expect(api.captureSvg()).toBe('<svg/>');
    expect(api.captureTxt()).toBe('TXT');
    expect(api.captureAnsi()).toBe('ANSI');
    expect(api.getExportStatus().busy).toBe(true);
    expect(api.releaseExport()).toBe(false);

    // Once the export finishes, mutating methods work again and readExportChunk succeeds.
    ctrl.finish('webm');
    const meta = await pending;
    expect(api.getExportStatus().busy).toBe(false);
    const chunk = await api.readExportChunk(meta.exportId, 0);
    expect(chunk.bytes).toBe(3);

    api.setConfig({ scene: 'fluid_swirl' });
    expect(getConfig().scene).toBe('fluid_swirl');
    expect(calls).toEqual(['setConfig']);
    disposeGlyphArtApi(api);
  });

  it('rejects mutating calls during Export Center busy state and after cancel unlocks cleanly', async () => {
    let centerBusy = true;
    const ctrl = createControllableRender();
    const { hooks, getConfig } = makeTrackedHooks(ctrl.render, () => centerBusy);
    const api = createGlyphArtApi(hooks);

    expect(() => api.setConfig({ bloom: 1.5 })).toThrow(/^\[EXPORT_BUSY\]/);
    expect(() => api.setWorkspace('glsl')).toThrow(/^\[EXPORT_BUSY\]/);
    centerBusy = false;

    const pending = api.exportMp4({ durationSec: 1, fps: 8 });
    expect(() => api.setConfig({ scene: 'ribbons' })).toThrow(/^\[EXPORT_BUSY\]/);
    expect(api.cancelExport()).toBe(true);
    await expect(pending).rejects.toThrow(/EXPORT_CANCELLED/);
    expect(api.getExportStatus().busy).toBe(false);

    api.setConfig({ scene: 'ribbons' });
    expect(getConfig().scene).toBe('ribbons');
    disposeGlyphArtApi(api);
  });

  it('keeps mutating calls blocked while a timed-out export is still unwinding (aborting=true)', async () => {
    vi.useFakeTimers();
    let releaseHung: (() => void) | null = null;
    const hungRender: RenderExportFn = () =>
      new Promise((_, reject) => {
        releaseHung = () => reject(Object.assign(new Error('late abort'), { name: 'AbortError' }));
      });
    const { hooks } = makeTrackedHooks(hungRender);
    const api = createGlyphArtApi(hooks);
    const pending = api.exportPngSequence({ durationSec: 1, fps: 4 });
    const expectTimeout = expect(pending).rejects.toThrow(/EXPORT_TIMEOUT/);
    await vi.advanceTimersByTimeAsync(170_001);
    await expectTimeout;

    expect(api.getExportStatus()).toMatchObject({ busy: true, running: { aborting: true } });
    expect(() => api.setConfig({ scene: 'sdf_torus' })).toThrow(/^\[EXPORT_BUSY\]/);

    releaseHung!();
    await vi.advanceTimersByTimeAsync(0);
    expect(api.getExportStatus().busy).toBe(false);
    expect(() => api.setConfig({ scene: 'sdf_torus' })).not.toThrow();
    disposeGlyphArtApi(api);
  });

  it('postMessage RPC replies with ok: false and [EXPORT_BUSY] for mutating calls while busy', async () => {
    const ctrl = createControllableRender();
    const { hooks } = makeTrackedHooks(ctrl.render);
    const uninstall = installGlyphArtAiApi(hooks);
    const replies: GlyphArtRpcResponse[] = [];
    const source = { postMessage: (msg: unknown) => void replies.push(msg as GlyphArtRpcResponse) };
    const origin = window.location.origin;

    const send = (id: string, method: string, args: unknown[] = []) => {
      window.dispatchEvent(
        new MessageEvent('message', {
          origin,
          source: source as unknown as MessageEventSource,
          data: { type: 'glyphart:call', id, method, args },
        })
      );
    };

    const pending = window.__GLYPHART__!.exportMp4({ durationSec: 1, fps: 6 });
    send('m1', 'setConfig', [{ scene: 'fluid_swirl' }]);
    send('m2', 'getState');
    expect(replies).toHaveLength(2);
    expect(replies[0]).toMatchObject({ id: 'm1', ok: false });
    expect(replies[0].error).toMatch(/^\[EXPORT_BUSY\]/);
    expect(replies[1]).toMatchObject({ id: 'm2', ok: true });

    ctrl.finish('mp4');
    await pending;
    uninstall();
  });
});

describe('TD-057: ApiExportBanner subtle UI indicator', () => {
  it('renders null when idle, shows format & live progress during API export, cancels on click, and disappears on settle', async () => {
    const runtime = createTestRuntime();
    const ctrl = createControllableRender();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AppStoresContext.Provider value={runtime.stores}>{children}</AppStoresContext.Provider>
    );

    const { result } = renderHook(
      () =>
        useAutomationHooks(runtime, {
          shader: { setGlslShader: vi.fn(() => ({ ok: true, error: null, line: null })) },
          project: {
            applyTemplate: vi.fn(),
            loadGlyphRaw: vi.fn(() => null),
            buildCurrentGlyphProject: vi.fn(() => ({}) as never),
          },
          assets: { onSelectSculpture: vi.fn(), onAddSvg3D: vi.fn() },
          exports: {
            render: {
              mp4: (d, fps, onProgress, signal) => ctrl.render({ format: 'mp4', durationSec: d, fps, frames: d * fps, transparent: false }, onProgress, signal),
              webmAlpha: (d, fps, onProgress, signal) => ctrl.render({ format: 'webm-alpha', durationSec: d, fps, frames: d * fps, transparent: true }, onProgress, signal),
              pngZip: (d, fps, onProgress, signal, opts) => ctrl.render({ format: 'png-sequence', durationSec: d, fps, frames: d * fps, transparent: opts?.transparent === true }, onProgress, signal),
              cellGridFrame: async () => null,
              isBusy: () => false,
            },
          },
        }),
      { wrapper }
    );

    const api = createGlyphArtApi(result.current);
    const view = render(<ApiExportBanner />, { wrapper });

    // Idle: strictly zero DOM rendered.
    expect(view.container.firstChild).toBeNull();

    // Start an API export -> banner appears with status role, progressbar and 0%.
    let pending!: Promise<unknown>;
    act(() => {
      pending = api.exportWebmAlpha({ durationSec: 1, fps: 12 });
    });
    const banner = screen.getByTestId('api-export-banner');
    expect(banner.getAttribute('role')).toBe('status');
    expect(banner.getAttribute('aria-live')).toBe('polite');
    expect(banner.textContent).toContain('WEBM-ALPHA');
    expect(banner.textContent).toContain('0%');
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('0');

    // Progress updates live.
    act(() => ctrl.setProgress(67.4));
    expect(banner.textContent).toContain('67%');
    expect(screen.getByRole('progressbar').getAttribute('aria-valuenow')).toBe('67');

    // Finish -> banner disappears.
    await act(async () => {
      ctrl.finish('webm');
      await pending;
    });
    expect(view.container.firstChild).toBeNull();

    // Start another export and cancel via the banner button -> aborts export and disappears on settle.
    let second!: Promise<unknown>;
    act(() => {
      second = api.exportMp4({ durationSec: 1, fps: 12 });
    });
    expect(screen.getByTestId('api-export-banner').textContent).toContain('MP4');
    const cancelBtn = screen.getByRole('button');
    await act(async () => {
      fireEvent.click(cancelBtn);
      await expect(second).rejects.toThrow(/EXPORT_CANCELLED/);
    });
    expect(ctrl.signal()?.aborted).toBe(true);
    expect(view.container.firstChild).toBeNull();

    // Also verify aborting state while a slow/unwinding render has not settled yet.
    let releaseSlow: (() => void) | null = null;
    const slowApi = createGlyphArtApi({
      ...result.current,
      renderExport: () =>
        new Promise((_, reject) => {
          releaseSlow = () => reject(Object.assign(new Error('stopped'), { name: 'AbortError' }));
        }),
    });
    let slowPending!: Promise<unknown>;
    act(() => {
      slowPending = slowApi.exportPngSequence({ durationSec: 1, fps: 6 });
    });
    act(() => {
      fireEvent.click(screen.getByRole('button'));
    });
    // Cancel button disappears while aborting; status text switches to aborting message.
    expect(screen.queryByRole('button')).toBeNull();
    expect(screen.getByTestId('api-export-banner')).toBeTruthy();

    await act(async () => {
      releaseSlow!();
      await expect(slowPending).rejects.toThrow(/EXPORT_CANCELLED/);
    });
    expect(view.container.firstChild).toBeNull();

    disposeGlyphArtApi(slowApi);
    disposeGlyphArtApi(api);
  });

  it('forwards export progress and cancel through useAiBridge to window.__GLYPHART__ and ApiExportBanner', async () => {
    const runtime = createTestRuntime();
    const ctrl = createControllableRender();
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AppStoresContext.Provider value={runtime.stores}>{children}</AppStoresContext.Provider>
    );

    const { unmount } = renderHook(
      () => {
        const hooks = useAutomationHooks(runtime, {
          shader: { setGlslShader: vi.fn(() => ({ ok: true, error: null, line: null })) },
          project: {
            applyTemplate: vi.fn(),
            loadGlyphRaw: vi.fn(() => null),
            buildCurrentGlyphProject: vi.fn(() => ({}) as never),
          },
          assets: { onSelectSculpture: vi.fn(), onAddSvg3D: vi.fn() },
          exports: {
            render: {
              mp4: (d, fps, onProgress, signal) =>
                ctrl.render({ format: 'mp4', durationSec: d, fps, frames: d * fps, transparent: false }, onProgress, signal),
              webmAlpha: (d, fps, onProgress, signal) =>
                ctrl.render({ format: 'webm-alpha', durationSec: d, fps, frames: d * fps, transparent: true }, onProgress, signal),
              pngZip: (d, fps, onProgress, signal, opts) =>
                ctrl.render({ format: 'png-sequence', durationSec: d, fps, frames: d * fps, transparent: opts?.transparent === true }, onProgress, signal),
              cellGridFrame: async () => null,
              isBusy: () => false,
            },
          },
        });
        useAiBridge(hooks);
      },
      { wrapper }
    );

    await vi.waitFor(() => expect(window.__GLYPHART__).toBeDefined());
    const view = render(<ApiExportBanner />, { wrapper });
    let pending!: Promise<unknown>;
    act(() => {
      pending = window.__GLYPHART__!.exportMp4({ durationSec: 1, fps: 12 });
    });
    expect(screen.getByTestId('api-export-banner').textContent).toContain('MP4');
    expect(() => window.__GLYPHART__!.setConfig({ scene: 'ribbons' })).toThrow(/^\[EXPORT_BUSY\]/);
    await act(async () => {
      ctrl.setProgress(55);
      ctrl.finish('mp4');
      await pending;
    });
    expect(view.container.firstChild).toBeNull();
    unmount();
  });
});
