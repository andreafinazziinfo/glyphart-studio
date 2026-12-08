// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, waitFor } from '@testing-library/react';
import { createAutoMockClass } from './helpers/engineMocks';
import type { TimelineKeyframe } from '../types/studio';

const engineMock = vi.hoisted(() => ({ ctor: null as unknown as ReturnType<typeof createAutoMockClass> }));

vi.mock('../engine/AsciiWebGLEngine', async () => {
  const { createAutoMockClass: make, FAKE_GRID: grid } = await import('./helpers/engineMocks');
  engineMock.ctor = make({
    compileCustomShader: () => ({ ok: true, error: null, line: null }),
    captureAsciiGrid: () => grid,
    captureAsciiFrame: () => 'frame-text',
    capturePNG: () => 'data:image/png;base64,AAAA',
    getOrbit: () => ({ yaw: 0, pitch: 0 }),
    getSimTime: () => 0,
    getAudioTelemetry: () => ({ bpm: 0, beatPulse: 0, spectrum: [], bass: 0, mid: 0, treble: 0 }),
  });
  return { AsciiWebGLEngine: engineMock.ctor.AutoMock };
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

import App from '../App';
import { DEFAULT_CONFIG } from '../data/presets';
import { executeAllowlistedAction } from '../components/AiCopilotDrawer';
import type { GlyphArtPublicApi } from '../utils/aiAutomationApi';
import type { GlyphProjectFile } from '../types/project';

type State = ReturnType<GlyphArtPublicApi['getState']>;

const api = () => window.__GLYPHART__ as GlyphArtPublicApi;
const SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><rect width="10" height="10"/></svg>';

/** Runs every call synchronously inside one `act`, i.e. without any React render in between. */
function oneTick(run: (call: (method: string, ...args: unknown[]) => unknown) => void) {
  act(() => {
    run((method, ...args) => {
      const outcome = executeAllowlistedAction(api(), method, args);
      expect(outcome.ok, `${method}: ${outcome.error ?? ''}`).toBe(true);
      return outcome.result;
    });
  });
}

async function mountApp() {
  render(<App />);
  await waitFor(() => expect(window.__GLYPHART__).toBeTruthy());
  await waitFor(() => expect(engineMock.ctor.instances.length).toBeGreaterThan(0));
}

function keyframe(id: string, time: number): TimelineKeyframe {
  const c = DEFAULT_CONFIG;
  return {
    id,
    time,
    easing: 'linear',
    label: id,
    values: {
      speed: c.speed,
      intensity: c.intensity,
      scale: c.scale,
      cellSize: c.cellSize,
      bloom: c.bloom,
      trails: c.trails,
      glitch: c.glitch,
      rgbSplit: c.rgbSplit,
      kaleidoscope: c.kaleidoscope,
      waveWarp: c.waveWarp,
      orbitYaw: 0,
      orbitPitch: 0,
      colors: [...c.colors],
    },
  };
}

beforeEach(() => {
  window.localStorage.clear();
  window.location.hash = '';
  engineMock.ctor.instances.length = 0;
});
afterEach(() => {
  vi.restoreAllMocks();
});

/**
 * TD-034: the non-config state read by the automation hooks (scene objects, timeline, workspace)
 * used to be `useState` of `App` captured by the `aiHooks` closure, so a read in the same tick as a
 * write returned the previous render. Each test below failed before the timeline / scene / UI
 * slices were read with `getState()` at call time.
 */
describe('TD-034: automation reads in one tick see the writes before them', () => {
  it('getState right after add3DObject lists the new object', async () => {
    await mountApp();
    let state: State | undefined;
    oneTick((call) => {
      call('add3DObject', { id: 'obj_a', kind: 'torus' });
      call('add3DObject', { id: 'obj_b', kind: 'box' });
      state = call('getState') as State;
    });
    expect(state?.sceneObjects.map((o) => o.id)).toEqual(['obj_a', 'obj_b']);
  });

  it('exportGlyphProject right after add3DObject and extrudeSvg saves both objects', async () => {
    await mountApp();
    let project: GlyphProjectFile | undefined;
    oneTick((call) => {
      call('add3DObject', { id: 'obj_a', kind: 'torus' });
      call('extrudeSvg', 'Logo', SVG);
      project = call('exportGlyphProject') as GlyphProjectFile;
    });
    expect(project?.sceneObjects.map((o) => o.kind)).toEqual(['torus', 'svg3d']);
  });

  it('getState right after clear3DObjects is empty', async () => {
    await mountApp();
    act(() => {
      api().add3DObject({ id: 'obj_a', kind: 'torus' });
    });
    let state: State | undefined;
    oneTick((call) => {
      call('clear3DObjects');
      state = call('getState') as State;
    });
    expect(state?.sceneObjects).toEqual([]);
  });

  it('getState and exportGlyphProject right after setKeyframes return the new timeline', async () => {
    await mountApp();
    let state: State | undefined;
    let project: GlyphProjectFile | undefined;
    oneTick((call) => {
      call('setKeyframes', [keyframe('a', 0), keyframe('b', 10)], 12);
      state = call('getState') as State;
      project = call('exportGlyphProject') as GlyphProjectFile;
    });
    expect(state?.timelineDuration).toBe(12);
    expect(state?.keyframes.map((k) => [k.id, k.time])).toEqual([['a', 0], ['b', 10]]);
    expect(project?.timeline.duration).toBe(12);
    expect(project?.timeline.keyframes.map((k) => k.id)).toEqual(['a', 'b']);
  });

  it('setKeyframes without a duration uses the duration set earlier in the same tick', async () => {
    await mountApp();
    oneTick((call) => {
      call('setKeyframes', [keyframe('a', 0)], 12);
      // No duration: times are clamped to the current one, which is 12, not the rendered 8.
      call('setKeyframes', [keyframe('a', 0), keyframe('b', 10)]);
    });
    const state = api().getState();
    expect(state.timelineDuration).toBe(12);
    expect(state.keyframes.map((k) => k.time)).toEqual([0, 10]);
  });

  it('getState right after setWorkspace reports the new workspace', async () => {
    await mountApp();
    let state: State | undefined;
    oneTick((call) => {
      call('setWorkspace', 'glsl');
      state = call('getState') as State;
    });
    expect(state?.workspace).toBe('glsl');
  });

  it('getState right after loadGlyphProject returns the loaded timeline and objects', async () => {
    await mountApp();
    let source: GlyphProjectFile | undefined;
    act(() => {
      api().setKeyframes([keyframe('x', 0), keyframe('y', 5)], 6);
      api().add3DObject({ id: 'obj_saved', kind: 'sphere' });
    });
    act(() => {
      source = api().exportGlyphProject();
      api().setKeyframes([], 8);
      api().clear3DObjects();
    });
    let state: State | undefined;
    oneTick((call) => {
      call('loadGlyphProject', JSON.stringify(source));
      state = call('getState') as State;
    });
    expect(state?.timelineDuration).toBe(6);
    expect(state?.keyframes.map((k) => k.id)).toEqual(['x', 'y']);
    expect(state?.sceneObjects.map((o) => o.id)).toEqual(['obj_saved']);
  });
});
