// @vitest-environment jsdom
/**
 * TD-032: several automation calls in ONE tick (Copilot offline/LLM plans, relay batches through
 * `executeAllowlistedAction`, scripts on `window.__GLYPHART__`) must each build on the previous
 * one. App handlers used to derive nested patches from the last *rendered* config (`configRef`),
 * so every call in a batch but the last lost its nested fields. Each test below is one lost-update
 * scenario found by auditing the former `configRef` reads; all of them failed before the fix.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { createAutoMockClass } from './helpers/engineMocks';
import type { StudioConfig } from '../types/studio';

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
import { GLSL_STARTER_PRESETS } from '../data/templates';

const api = () => window.__GLYPHART__ as GlyphArtPublicApi;
const cfg = (): StudioConfig => api().getState().config;
const lastEngineConfig = () =>
  engineMock.ctor.instances.at(-1)!.updateConfig.mock.calls.at(-1)![0] as StudioConfig;

const SHADER_A = 'void mainImage(out vec4 fragColor, in vec2 fragCoord) { fragColor = vec4(0.25); }';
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

beforeEach(() => {
  window.localStorage.clear();
  window.location.hash = '';
  engineMock.ctor.instances.length = 0;
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('TD-032: automation calls in one tick build on the latest config', () => {
  it('two setConfig on the same nested object keep both fields (pose, overlay, audioRouting, customShader)', async () => {
    await mountApp();
    oneTick((call) => {
      call('setConfig', { pose: { headYaw: 0.5 } });
      call('setConfig', { pose: { armsRaise: 0.7 } });
      call('setConfig', { overlay: { enabled: true } });
      call('setConfig', { overlay: { opacity: 0.2 } });
      call('setConfig', { audioRouting: { bass: 'scale' } });
      call('setConfig', { audioRouting: { treble: 'kaleidoscope' } });
      call('setConfig', { customShader: { uniforms: { u_mix: 0.3 } } });
      call('setConfig', { customShader: { enabled: true } });
    });
    const c = cfg();
    expect(c.pose).toEqual({ ...DEFAULT_CONFIG.pose, headYaw: 0.5, armsRaise: 0.7 });
    expect(c.overlay).toEqual({ ...DEFAULT_CONFIG.overlay, enabled: true, opacity: 0.2 });
    expect(c.audioRouting).toEqual({ ...DEFAULT_CONFIG.audioRouting, bass: 'scale', treble: 'kaleidoscope' });
    expect(c.customShader).toEqual({ ...DEFAULT_CONFIG.customShader, uniforms: { u_mix: 0.3 }, enabled: true });
    // The engine gets the same final config after the commit.
    await waitFor(() => expect(lastEngineConfig()).toEqual(c));
  });

  it('selectSculpture right after setGlslShader keeps the new shader code (disabled for the 3D scene)', async () => {
    await mountApp();
    oneTick((call) => {
      call('setGlslShader', SHADER_A, true);
      call('selectSculpture', 'wolf_lowpoly');
    });
    expect(cfg().customShader).toEqual({ ...DEFAULT_CONFIG.customShader, code: SHADER_A, enabled: false });
    expect(cfg().scene).toBe('model_3d');
    expect(cfg().builtInSculpture).toBe('wolf_lowpoly');
  });

  it('add3DObject right after setGlslShader keeps the new shader code', async () => {
    await mountApp();
    oneTick((call) => {
      call('setGlslShader', SHADER_A, true);
      call('add3DObject', { kind: 'torus' });
    });
    expect(cfg().customShader).toEqual({ ...DEFAULT_CONFIG.customShader, code: SHADER_A, enabled: false });
  });

  it('extrudeSvg right after setGlslShader keeps the shader code and uses the colors set in the same tick', async () => {
    await mountApp();
    const colors = ['#000000', '#ff00aa', '#00ffaa', '#ffffff'];
    oneTick((call) => {
      call('setConfig', { colors });
      call('setGlslShader', SHADER_A, true);
      call('extrudeSvg', 'Logo', SVG);
    });
    expect(cfg().customShader).toEqual({ ...DEFAULT_CONFIG.customShader, code: SHADER_A, enabled: false });
    expect(cfg().colors).toEqual(colors);
    const svgObj = api().getState().sceneObjects.find((o) => o.kind === 'svg3d');
    expect(svgObj?.color).toBe('#ff00aa');
  });

  it('setGlslShader after setConfig({ customShader.uniforms }) in the same tick keeps the uniforms', async () => {
    await mountApp();
    oneTick((call) => {
      call('setConfig', { customShader: { uniforms: { u_glow: 0.8 } } });
      call('setGlslShader', SHADER_A, true);
    });
    expect(cfg().customShader).toEqual({ code: SHADER_A, enabled: true, uniforms: { u_glow: 0.8 } });
  });

  it('getState and exportGlyphProject right after setConfig return the new config', async () => {
    await mountApp();
    let stateScene: unknown;
    let project: ReturnType<GlyphArtPublicApi['exportGlyphProject']> | undefined;
    oneTick((call) => {
      call('setConfig', { scene: 'ribbons', bloom: 0.9 });
      stateScene = (call('getState') as ReturnType<GlyphArtPublicApi['getState']>).config.scene;
      project = call('exportGlyphProject') as ReturnType<GlyphArtPublicApi['exportGlyphProject']>;
    });
    expect(stateScene).toBe('ribbons');
    expect(project?.config.scene).toBe('ribbons');
    expect(project?.config.bloom).toBe(0.9);
    expect(project?.name).toBe('glyphart_ribbons');
  });

  it('the Space shortcut toggles the latest `playing`, not the rendered one', async () => {
    await mountApp();
    expect(cfg().playing).toBe(true);
    act(() => {
      api().setConfig({ playing: false });
      fireEvent.keyDown(document.body, { key: ' ', code: 'Space' });
    });
    expect(cfg().playing).toBe(true);
  });

  it('GLSL Lab: picking a preset while the shader is off compiles and keeps the preset code (and the uniforms)', async () => {
    await mountApp();
    // Preset that is not the current code, so the editor really switches.
    const preset = GLSL_STARTER_PRESETS.find((p) => p.code.trim() !== DEFAULT_CONFIG.customShader.code.trim())!;
    act(() => {
      // Partial nested patch: valid on the wire (relay / postMessage), not in the TS signature.
      executeAllowlistedAction(api(), 'setConfig', [{ customShader: { enabled: false, uniforms: { u_glow: 0.8 } } }]);
      api().setWorkspace('glsl');
    });
    const button = await screen.findByTitle(preset.description, {}, { timeout: 8000 });
    const compile = engineMock.ctor.instances.at(-1)!.compileCustomShader;
    compile.mockClear();
    // onChangeCode(preset) + onToggleEnabled(true) + compile now: three updates in one click.
    await userEvent.setup().click(button);
    expect(cfg().customShader).toEqual({ code: preset.code, enabled: true, uniforms: { u_glow: 0.8 } });
    // Only the preset is compiled: the previous code is never recompiled by the toggle.
    expect(compile.mock.calls.map((c) => c[0])).toEqual(compile.mock.calls.map(() => preset.code));
    expect(compile).toHaveBeenCalled();
  });

  it('a whole batch is still ONE undo step (history semantics unchanged)', async () => {
    await mountApp();
    const before = cfg();
    await new Promise((r) => setTimeout(r, 400)); // leave the 350 ms history merge window
    oneTick((call) => {
      call('setConfig', { pose: { headYaw: 0.5 } });
      call('setConfig', { pose: { armsRaise: 0.7 } });
      call('setGlslShader', SHADER_A, true);
      call('selectSculpture', 'wolf_lowpoly');
      call('setConfig', { overlay: { enabled: true } });
    });
    expect(cfg().pose.headYaw).toBe(0.5);
    const user = userEvent.setup();
    await user.click(screen.getByTitle('Annulla (Ctrl+Z)'));
    expect(JSON.stringify(cfg())).toBe(JSON.stringify(before));
    expect(screen.getByTitle('Annulla (Ctrl+Z)')).toBeDisabled();
    // Redo brings back the complete batch, not a partial one.
    await user.click(screen.getByTitle('Ripeti (Ctrl+Shift+Z)'));
    expect(cfg().pose).toEqual({ ...DEFAULT_CONFIG.pose, headYaw: 0.5, armsRaise: 0.7 });
    expect(cfg().customShader.code).toBe(SHADER_A);
    expect(cfg().overlay.enabled).toBe(true);
  });
});
