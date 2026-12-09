// @vitest-environment jsdom
/**
 * Measures how often `App` re-renders while the engine is playing (TD-001, ADR-008 step 2).
 *
 * The engine reports fps every 500 ms, GPU telemetry every 400 ms and the audio level every third
 * frame. Those reports only feed the HUD (header FPS badge, telemetry overlay, command palette
 * subtitle): they must not re-render the whole `App`.
 *
 * `App` renders are counted through `useAiBridge`, a hook `App` calls exactly once per render (and
 * nobody else calls). `LeftSidebar` renders are counted too: with audio on it now re-renders on its
 * own (audio telemetry), without `App`.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createAutoMockClass } from './helpers/engineMocks';
import type { GpuTelemetry } from '../types/studio';

const engineMock = vi.hoisted(() => ({
  ctor: null as unknown as ReturnType<typeof createAutoMockClass>,
  /** Constructor arguments of every engine instance: (canvas, config, onFps, onAudioLevel, onTelemetry). */
  ctorArgs: [] as unknown[][],
}));
const renders = vi.hoisted(() => ({ app: 0, sidebar: 0 }));

vi.mock('../engine/AsciiWebGLEngine', async () => {
  const { createAutoMockClass: make } = await import('./helpers/engineMocks');
  engineMock.ctor = make({
    compileCustomShader: () => ({ ok: true, error: null, line: null }),
    getOrbit: () => ({ yaw: 0, pitch: 0 }),
    getSimTime: () => 0,
    getAudioTelemetry: () => ({ bpm: 0, beatPulse: 0, spectrum: [], bass: 0, mid: 0, treble: 0 }),
  });
  class RecordingEngine extends engineMock.ctor.AutoMock {
    constructor(...args: unknown[]) {
      super(...args);
      engineMock.ctorArgs.push(args);
      // Microphone that always starts, so the audio-reactive path (level + telemetry poll) runs.
      (this as unknown as { audioEngine: unknown }).audioEngine = {
        label: 'Test Mic',
        startMic: async () => true,
        stop: () => undefined,
        getLastErrorKind: () => null,
        getAudioStream: () => null,
      };
    }
  }
  return { AsciiWebGLEngine: RecordingEngine };
});
vi.mock('../engine/AudioReactiveEngine', async () => {
  const { createAutoMockClass: make } = await import('./helpers/engineMocks');
  return { AudioReactiveEngine: make().AutoMock, extractOfflineAudioBands: vi.fn(async () => []) };
});
vi.mock('../engine/MidiEngine', async () => {
  const { createAutoMockClass: make } = await import('./helpers/engineMocks');
  return { MidiEngine: make({ isSupported: () => false }).AutoMock };
});
vi.mock('../engine/WebcamVisionEngine', async () => {
  const { createAutoMockClass: make } = await import('./helpers/engineMocks');
  return { WebcamVisionEngine: make().AutoMock };
});
vi.mock('../components/LeftSidebar', async (importOriginal) => {
  const real = await importOriginal<typeof import('../components/LeftSidebar')>();
  const Counted: typeof real.LeftSidebar = (props) => {
    renders.sidebar += 1;
    return real.LeftSidebar(props);
  };
  return { ...real, LeftSidebar: Counted };
});
vi.mock('../hooks/useAiBridge', async (importOriginal) => {
  const real = await importOriginal<typeof import('../hooks/useAiBridge')>();
  return {
    useAiBridge: (hooks: Parameters<typeof real.useAiBridge>[0]) => {
      renders.app += 1;
      real.useAiBridge(hooks);
    },
  };
});

import App from '../App';

type EngineCallbacks = {
  onFps: (fps: number) => void;
  onAudioLevel: (level: number) => void;
  onTelemetry: (t: GpuTelemetry) => void;
};

function engineCallbacks(): EngineCallbacks {
  const args = engineMock.ctorArgs.at(-1)!;
  return {
    onFps: args[2] as EngineCallbacks['onFps'],
    onAudioLevel: args[3] as EngineCallbacks['onAudioLevel'],
    onTelemetry: args[4] as EngineCallbacks['onTelemetry'],
  };
}

/** Callbacks of `window.setInterval(cb, 85)`: the audio telemetry poll of `App` while audio is on. */
const audioPolls: (() => void)[] = [];
const realSetInterval = window.setInterval.bind(window);

/**
 * Replays the engine's report cadence for `seconds` of playback at 60 fps: audio level every third
 * frame (a varying value, as with a real signal), fps every 500 ms, telemetry every 400 ms, and the
 * 85 ms audio telemetry poll when one is registered.
 */
function simulatePlayback(cb: EngineCallbacks, seconds: number) {
  const frameMs = 1000 / 60;
  let lastFps = 0;
  let lastTelemetry = 0;
  let nextPoll = 85;
  for (let frame = 1; frame <= seconds * 60; frame += 1) {
    const now = frame * frameMs;
    act(() => {
      if (frame % 3 === 0) cb.onAudioLevel(audioPolls.length > 0 ? ((frame / 3) % 10) / 10 : 0);
      if (audioPolls.length > 0 && now >= nextPoll) {
        audioPolls.at(-1)!();
        nextPoll += 85;
      }
      if (now - lastFps >= 500) {
        cb.onFps(57 + (frame % 4));
        lastFps = now;
      }
      if (now - lastTelemetry >= 400) {
        cb.onTelemetry({
          fps: 56 + (frame % 5),
          frameMs: 16 + (frame % 7) / 10,
          passes: 5,
          width: 1280,
          height: 720,
          vramMb: 18,
          pausedOffscreen: false,
        });
        lastTelemetry = now;
      }
    });
  }
}

beforeEach(() => {
  window.localStorage.clear();
  window.location.hash = '';
  engineMock.ctor.instances.length = 0;
  engineMock.ctorArgs.length = 0;
  renders.app = 0;
  renders.sidebar = 0;
  audioPolls.length = 0;
  vi.spyOn(window, 'setInterval').mockImplementation(((handler: TimerHandler, ms?: number, ...rest: unknown[]) => {
    if (ms === 85 && typeof handler === 'function') audioPolls.push(handler as () => void);
    return realSetInterval(handler, ms, ...rest);
  }) as typeof window.setInterval);
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('App re-renders during engine playback', () => {
  it('engine telemetry reaches the HUD without re-rendering App', async () => {
    render(<App />);
    await waitFor(() => expect(engineMock.ctor.instances.length).toBeGreaterThan(0));
    await waitFor(() => expect(window.__GLYPHART__).toBeTruthy());
    const cb = engineCallbacks();

    const seconds = 5;
    const start = renders.app;
    simulatePlayback(cb, seconds);
    const perSecond = (renders.app - start) / seconds;
    // Reported for TD-001 (before/after numbers in the PR).
    console.info(`[render-rate] App renders per second during playback: ${perSecond.toFixed(2)}`);

    // The HUD still shows the latest engine report.
    act(() => {
      cb.onFps(42);
      cb.onTelemetry({ fps: 41, frameMs: 23.4, passes: 7, width: 640, height: 360, vramMb: 9.5, pausedOffscreen: false });
    });
    const header = screen.getByRole('banner');
    await waitFor(() => expect(within(header).getByText('42 FPS')).toBeInTheDocument());
    expect(screen.getByText('41 FPS')).toBeInTheDocument();
    expect(screen.getByText('7 pass GPU')).toBeInTheDocument();
    expect(window.__GLYPHART__!.getState().gpuTelemetry).toMatchObject({ fps: 41, passes: 7 });

    // Before the telemetry slice: 4.00 renders/s (fps + telemetry setState in App). Now: none.
    expect(perSecond).toBe(0);
  });

  it('config edits reach the engine without re-rendering App (Piano v9 M2: App reads no config)', async () => {
    render(<App />);
    await waitFor(() => expect(engineMock.ctor.instances.length).toBeGreaterThan(0));
    await waitFor(() => expect(window.__GLYPHART__).toBeTruthy());
    const engine = engineMock.ctor.instances.at(-1)!;
    const start = renders.app;
    // 30 config edits, as a dragged slider or a keyframed timeline (no history) would produce.
    for (let i = 1; i <= 30; i += 1) {
      act(() => window.__GLYPHART__!.setConfig({ speed: 0.5 + i / 100 }));
    }
    const lastPushed = engine.updateConfig.mock.calls.at(-1)?.[0] as { speed: number };
    expect(lastPushed.speed).toBeCloseTo(0.8);
    console.info(`[render-rate] App renders for 30 config edits: ${renders.app - start}`);
    // Before M2: one App render per edit (App subscribed to the whole config). Now: none.
    expect(renders.app - start).toBe(0);
  });

  it('the command palette subtitle follows telemetry while open, without re-rendering App (Piano v9 M2)', async () => {
    const user = userEvent.setup();
    render(<App />);
    await waitFor(() => expect(engineMock.ctor.instances.length).toBeGreaterThan(0));
    const cb = engineCallbacks();
    act(() => cb.onTelemetry({ fps: 33, frameMs: 30, passes: 4, width: 1, height: 1, vramMb: 2, pausedOffscreen: false }));
    await user.keyboard('{Control>}k{/Control}');
    const input = await screen.findByLabelText('Cerca comando', {}, { timeout: 8000 });
    await user.type(input, 'Telemetry');
    expect(await screen.findByText('33 FPS · 4 pass GPU · 2.0 MB')).toBeInTheDocument();
    const before = renders.app;
    act(() => cb.onTelemetry({ fps: 44, frameMs: 20, passes: 6, width: 1, height: 1, vramMb: 3, pausedOffscreen: false }));
    expect(await screen.findByText('44 FPS · 6 pass GPU · 3.0 MB')).toBeInTheDocument();
    // Before M2 App itself subscribed while the palette was open; now only StudioModals does.
    expect(renders.app).toBe(before);
  });

  it('audio-reactive playback: level and audio telemetry do not re-render App (TD-001 step 3)', async () => {
    const user = userEvent.setup();
    render(<App />);
    await waitFor(() => expect(engineMock.ctor.instances.length).toBeGreaterThan(0));
    await waitFor(() => expect(window.__GLYPHART__).toBeTruthy());
    const cb = engineCallbacks();
    await user.click(screen.getByRole('button', { name: /^Mic$/ }));
    await waitFor(() => expect(window.__GLYPHART__!.getState().config.audioReactive).toBe(true));
    await waitFor(() => expect(audioPolls.length).toBeGreaterThan(0));

    const seconds = 5;
    const startApp = renders.app;
    const startSidebar = renders.sidebar;
    simulatePlayback(cb, seconds);
    const appPerSecond = (renders.app - startApp) / seconds;
    const sidebarPerSecond = (renders.sidebar - startSidebar) / seconds;
    console.info(
      `[render-rate] audio ON: App renders/s ${appPerSecond.toFixed(2)}, LeftSidebar renders/s ${sidebarPerSecond.toFixed(2)}`
    );

    // The level meter still follows the engine.
    act(() => cb.onAudioLevel(0.42));
    expect(screen.getByTestId('audio-level-bar')).toHaveStyle({ width: '42%' });

    // Before (level + telemetry in App state): 27 App renders/s. Now: none.
    expect(appPerSecond).toBe(0);
  });
});
