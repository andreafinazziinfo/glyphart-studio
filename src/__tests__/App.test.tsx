// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createAutoMockClass } from './helpers/engineMocks';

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
import { SCENES, RENDER_STYLES } from '../data/presets';
import { saveAutosaveProject } from '../utils/autosaveDb';
import { GLYPH_PROJECT_VERSION } from '../types/project';
import type { GlyphForgePublicApi } from '../utils/aiAutomationApi';

const api = () => (window.__GLYPHART__ ?? window.__GLYPHFORGE__) as GlyphForgePublicApi;
const lastEngineConfig = () => {
  const calls = engineMock.ctor.instances.at(-1)!.updateConfig.mock.calls;
  return calls.at(-1)![0] as import('../types/studio').StudioConfig;
};

beforeEach(() => {
  window.localStorage.clear();
  window.location.hash = '';
  engineMock.ctor.instances.length = 0;
});
afterEach(() => {
  vi.restoreAllMocks();
});

async function mountApp() {
  const user = userEvent.setup();
  const utils = render(<App />);
  await waitFor(() => expect(api()).toBeTruthy());
  await waitFor(() => expect(engineMock.ctor.instances.length).toBeGreaterThan(0));
  return { user, ...utils };
}

describe('App shell (engine mocked)', () => {
  it('mounts the engine once, starts it, installs the automation API, and disposes on unmount', async () => {
    const { unmount } = await mountApp();
    const inst = engineMock.ctor.instances[0];
    expect(inst.start).toHaveBeenCalledTimes(1);
    expect(inst.updateConfig).toHaveBeenCalled();
    expect(api().listCapabilities().scenes).toHaveLength(SCENES.length);
    unmount();
    expect(inst.dispose).toHaveBeenCalledTimes(1);
    expect(window.__GLYPHART__).toBeUndefined();
  });

  it('selecting a scene in the sidebar flows through updateConfig into the engine', async () => {
    const { user } = await mountApp();
    const target = SCENES.find((s) => s.id === 'sdf_torus')!;
    await user.click(screen.getByText(target.name));
    await waitFor(() => expect(lastEngineConfig().scene).toBe('sdf_torus'));
    expect(api().getState().config.scene).toBe('sdf_torus');
  });

  it('inspector render style change reaches the engine and the API state', async () => {
    const { user } = await mountApp();
    const style = RENDER_STYLES.find((s) => s.id === 'halftone')!;
    await user.click(screen.getByText(style.name));
    await waitFor(() => expect(lastEngineConfig().renderStyle).toBe('halftone'));
  });

  it('undo / redo restore the previous config (history of updateConfig)', async () => {
    const { user } = await mountApp();
    const initial = api().getState().config.scene;
    await user.click(screen.getByText(SCENES.find((s) => s.id === 'fluid_swirl')!.name));
    await waitFor(() => expect(api().getState().config.scene).toBe('fluid_swirl'));
    await user.click(screen.getByTitle('Annulla (Ctrl+Z)'));
    await waitFor(() => expect(api().getState().config.scene).toBe(initial));
    await user.click(screen.getByTitle('Ripeti (Ctrl+Shift+Z)'));
    await waitFor(() => expect(api().getState().config.scene).toBe('fluid_swirl'));
  });

  it('play/pause toggle updates config.playing', async () => {
    const { user } = await mountApp();
    const before = api().getState().config.playing;
    const header = screen.getByRole('banner');
    const toggle = within(header)
      .getAllByRole('button')
      .find((b) => b.querySelector('svg.lucide-pause, svg.lucide-play'));
    await user.click(toggle!);
    await waitFor(() => expect(api().getState().config.playing).toBe(!before));
  });

  it('workspace switcher changes the workspace reported by the API', async () => {
    const { user } = await mountApp();
    const header = screen.getByRole('banner');
    await user.click(within(header).getByRole('button', { name: /GLSL Lab/ }));
    await waitFor(() => expect(api().getState().workspace).toBe('glsl'));
    await user.click(within(header).getByRole('button', { name: /3D Studio/ }));
    await waitFor(() => expect(api().getState().workspace).toBe('studio'));
  });

  it('Ctrl+K opens the command palette and running an action closes it', async () => {
    const { user } = await mountApp();
    await user.keyboard('{Control>}k{/Control}');
    const input = await screen.findByLabelText('Cerca comando', {}, { timeout: 8000 });
    await user.type(input, 'Node Graph');
    await user.keyboard('{Enter}');
    await waitFor(() => expect(screen.queryByLabelText('Cerca comando')).toBeNull());
    await waitFor(() => expect(api().getState().workspace).toBe('nodes'));
  });

  it('Export Center opens from the header and PNG download uses the engine capture', async () => {
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const { user } = await mountApp();
    await user.click(within(screen.getByRole('banner')).getByRole('button', { name: /Esporta/ }));
    await user.click(await screen.findByRole('button', { name: 'Scarica PNG' }, { timeout: 8000 }));
    await waitFor(() => expect(engineMock.ctor.instances[0].capturePNG).toHaveBeenCalled());
    expect(click).toHaveBeenCalled();
  });

  it('ANSI frame export asks the engine for an ASCII grid with the requested size', async () => {
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    const { user } = await mountApp();
    await user.click(within(screen.getByRole('banner')).getByRole('button', { name: /Esporta/ }));
    await user.click(await screen.findByRole('tab', { name: /ANSI 24-Bit/ }));
    await user.click(screen.getByRole('button', { name: /Scarica Frame \.ANS/ }));
    await waitFor(() => expect(engineMock.ctor.instances[0].captureAsciiGrid).toHaveBeenCalledWith(100, 40));
  });

  it('templates gallery lazy-loads, applies a template and merges it into the config', async () => {
    const { user } = await mountApp();
    await user.click(within(screen.getByRole('banner')).getByRole('button', { name: /Templates?/i }));
    const dialog = await screen.findByRole('dialog', { name: /Galleria Template/ }, { timeout: 8000 });
    await user.click(within(dialog).getAllByRole('button', { name: /Remixa nello Studio/ })[0]);
    await waitFor(() => expect(screen.queryByRole('dialog', { name: /Galleria Template/ })).toBeNull());
    const { TEMPLATES } = await import('../data/templates');
    expect(api().getState().config.scene).toBe(TEMPLATES[0].config.scene);
  });
});

describe('automation API <-> project codec (mergeStudioConfig / buildCurrentGlyphProject flows)', () => {
  it('setConfig patches are sanitised: unknown scene ids and out-of-range numbers never reach the engine', async () => {
    await mountApp();
    act(() => {
      api().setConfig({ scene: 'definitely_not_a_scene' as never, bloom: 9999, speed: -4 });
    });
    const cfg = api().getState().config;
    expect(cfg.scene).not.toBe('definitely_not_a_scene');
    expect(cfg.bloom).toBeLessThanOrEqual(2); // LIMITS.bloom = [0, 2]
    expect(cfg.speed).toBeGreaterThanOrEqual(0);
  });

  it('exportGlyphProject -> loadGlyphProject round-trips config, timeline and 3D objects', async () => {
    await mountApp();
    act(() => {
      api().setConfig({ scene: 'topo_waves', renderStyle: 'pixel', bloom: 0.5, kineticText: 'ROUNDTRIP' });
      api().setKeyframes(
        [
          { id: 'k1', time: 0, easing: 'linear', label: 'S', values: keyframeValues() },
          { id: 'k2', time: 3, easing: 'easeInOut', label: 'E', values: keyframeValues() },
        ],
        6
      );
    });
    const exported = api().exportGlyphProject();
    expect(exported.version).toBe(GLYPH_PROJECT_VERSION);
    expect(exported.timeline.keyframes).toHaveLength(2);
    expect(exported.timeline.duration).toBe(6);

    act(() => {
      api().setConfig({ scene: 'ribbons', renderStyle: 'ascii', kineticText: 'other' });
      api().setKeyframes([], 8);
    });
    let res!: { ok: boolean; error?: string };
    act(() => {
      res = api().loadGlyphProject(JSON.stringify(exported));
    });
    expect(res.ok).toBe(true);
    const state = api().getState();
    expect(state.config).toMatchObject({ scene: 'topo_waves', renderStyle: 'pixel', kineticText: 'ROUNDTRIP' });
    expect(state.keyframes.map((k) => k.id)).toEqual(['k1', 'k2']);
    expect(state.timelineDuration).toBe(6);
  });

  it('loadGlyphProject with keyframes lacking values.colors keeps the app and timeline mounted (TD-031)', async () => {
    await mountApp();
    const hostile = {
      format: 'glyphart-project',
      version: '5.0',
      timeline: {
        duration: 6,
        keyframes: [
          { id: 'a', time: 1, values: { speed: 2 } },
          { id: 'b', time: 2, values: {} },
          { id: 'c', time: 3 },
        ],
      },
    };
    let res!: { ok: boolean; error?: string };
    act(() => {
      res = api().loadGlyphProject(JSON.stringify(hostile));
    });
    expect(res.ok).toBe(true);
    expect(api().getState().keyframes.map((k) => k.id)).toEqual(['a', 'b']);
    expect(screen.queryByRole('alert')).toBeNull();
    expect(screen.getAllByLabelText(/^Keyframe /).length).toBeGreaterThan(0);
  });

  it('setKeyframes (relay / Copilot) normalizes hostile keyframes and duration', async () => {
    await mountApp();
    act(() => {
      api().setKeyframes(
        [{ id: 'x', time: 99, values: {} }, null, { id: 'y', time: 1 }] as never,
        4
      );
    });
    const state = api().getState();
    expect(state.keyframes.map((k) => k.id)).toEqual(['x']);
    expect(state.keyframes[0].time).toBe(4);
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('loadGlyphProject rejects garbage without changing state', async () => {
    await mountApp();
    const before = JSON.stringify(api().getState().config);
    let res!: { ok: boolean; error?: string };
    act(() => {
      res = api().loadGlyphProject('{not json');
    });
    expect(res.ok).toBe(false);
    expect(res.error).toBeTruthy();
    expect(JSON.stringify(api().getState().config)).toBe(before);
  });

  it('setGlslShader reports compile failures from the engine and does not enable the shader', async () => {
    await mountApp();
    const inst = engineMock.ctor.instances[0];
    inst.compileCustomShader.mockReturnValueOnce({ ok: false, error: 'ERROR: 0:3: bad', line: 3 });
    let res!: { ok: boolean; line: number | null };
    act(() => {
      res = api().setGlslShader('void mainImage(out vec4 f,in vec2 c){oops}', true);
    });
    expect(res).toMatchObject({ ok: false, line: 3 });
    expect(api().getState().config.customShader.enabled).toBe(false);
  });

  it('capture helpers delegate to the engine', async () => {
    await mountApp();
    expect(await api().capturePng()).toMatch(/^data:image\/png/);
    expect(await api().captureTxt()).toBe('frame-text');
    const ansi = (await api().captureAnsi(8, 4, false))!;
    expect(ansi).toContain('\x1b[');
  });

  it('autosave recovery: a stored session is offered and restoring it applies the saved config', async () => {
    const { user } = await (async () => {
      // Seed storage through the public autosave API, using a project exported from a first mount.
      const first = await mountApp();
      act(() => api().setConfig({ scene: 'curl_aurora', kineticText: 'RECOVER' }));
      const project = api().exportGlyphProject();
      first.unmount();
      await saveAutosaveProject(project);
      engineMock.ctor.instances.length = 0;
      return mountApp();
    })();
    const restore = await screen.findByRole('button', { name: 'Ripristina' }, { timeout: 5000 });
    await user.click(restore);
    await waitFor(() => expect(api().getState().config.kineticText).toBe('RECOVER'));
    expect(api().getState().config.scene).toBe('curl_aurora');
  });
});

function keyframeValues() {
  const c = api().getState().config;
  return {
    speed: c.speed, intensity: c.intensity, scale: c.scale, cellSize: c.cellSize, bloom: c.bloom, trails: c.trails,
    glitch: c.glitch, rgbSplit: c.rgbSplit, kaleidoscope: c.kaleidoscope, waveWarp: c.waveWarp, orbitYaw: 0, orbitPitch: 0,
    colors: [...c.colors] as [string, string, string, string],
  };
}

