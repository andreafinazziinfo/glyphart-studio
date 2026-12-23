// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  AiCopilotDrawer,
  executeAllowlistedAction,
  planOfflinePromptActions,
} from '../components/AiCopilotDrawer';
import { runAllowlistedAction } from '../components/copilot/actionExecutor';
import { executeLlmActions } from '../components/copilot/llmClient';
import { ALLOWED_RPC_METHODS, type GlyphForgePublicApi } from '../utils/aiAutomationApi';
import { DEFAULT_CONFIG } from '../data/presets';

const methodsOf = (prompt: string) => planOfflinePromptActions(prompt).map((a) => a.method);
const configPatchOf = (prompt: string) => {
  const a = planOfflinePromptActions(prompt).find((x) => x.method === 'setConfig');
  return (a?.args[0] ?? {}) as Record<string, unknown>;
};

describe('planOfflinePromptActions (offline intent planner)', () => {
  it('empty / whitespace prompt produces no actions', () => {
    expect(planOfflinePromptActions('')).toEqual([]);
    expect(planOfflinePromptActions('   \n ')).toEqual([]);
  });

  it('"reset" restores studio, clears objects/layers, disables custom GLSL and restores defaults', () => {
    const plan = planOfflinePromptActions('Reset');
    expect(plan.map((a) => a.method)).toEqual([
      'setWorkspace',
      'clear3DObjects',
      'setLayers',
      'setGlslShader',
      'setConfig',
    ]);
    expect(plan[0].args).toEqual(['studio']);
    expect(plan[3].args[1]).toBe(false);
    expect((plan[4].args[0] as { scene: string }).scene).toBe(DEFAULT_CONFIG.scene);
    expect(plan[4].args[0]).toMatchObject({ layers: [] });
  });

  it('italian and english style keywords map to the same render style', () => {
    expect(configPatchOf('stile braille')).toMatchObject({ renderStyle: 'braille_dots' });
    expect(configPatchOf('halftone effect')).toMatchObject({ renderStyle: 'halftone' });
    expect(configPatchOf('mosaico')).toMatchObject({ renderStyle: 'pixel' });
    expect(configPatchOf('8-bit look')).toMatchObject({ renderStyle: 'pixel' });
    expect(configPatchOf('dithering atkinson')).toMatchObject({ renderStyle: 'atkinson' });
    expect(configPatchOf('ascii terminale')).toMatchObject({ renderStyle: 'ascii' });
  });

  it('sculpture keywords select the sculpture and disable any custom shader first', () => {
    const plan = planOfflinePromptActions('lupo cyber con bloom viola e stile braille');
    expect(plan.map((a) => a.method)).toEqual(['setGlslShader', 'selectSculpture', 'setConfig']);
    expect(plan[0].args[1]).toBe(false);
    expect(plan[1].args).toEqual(['wolf_lowpoly']);
    expect(plan[2].args[0]).toMatchObject({ renderStyle: 'braille_dots' });
    expect((plan[2].args[0] as { bloom: number }).bloom).toBeGreaterThan(0.5);
  });

  it.each([
    ['drago', 'dragon_coil'],
    ['teschio', 'cyber_skull'],
    ['medusa', 'jellyfish_bio'],
    ['dna', 'dna_helix'],
  ])('"%s" selects %s', (word, id) => {
    const a = planOfflinePromptActions(word).find((x) => x.method === 'selectSculpture');
    expect(a?.args).toEqual([id]);
  });

  it('3D text produces a model_3d scene with a text3d object, flat text a kinetic_text scene', () => {
    const plan3d = planOfflinePromptActions('testo 3D "HELLO"');
    expect(plan3d.map((a) => a.method)).toEqual(expect.arrayContaining(['clear3DObjects', 'add3DObject', 'setConfig']));
    const obj = plan3d.find((a) => a.method === 'add3DObject')!.args[0] as { kind: string; text: string };
    expect(obj.kind).toBe('text3d');
    expect(obj.text).toBe('HELLO');
    expect(configPatchOf('testo 3D "HELLO"')).toMatchObject({ scene: 'model_3d', kineticText: 'HELLO' });

    const flat = configPatchOf('scritta "CIAO"');
    expect(flat).toMatchObject({ scene: 'kinetic_text', kineticText: 'CIAO' });
  });

  it('shader prompts activate the right GLSL preset with enable=true', () => {
    const matrix = planOfflinePromptActions('matrix rain');
    const m = matrix.find((a) => a.method === 'setGlslShader')!;
    expect(m.args[1]).toBe(true);
    expect(String(m.args[0])).toContain('mainImage');
    expect(configPatchOf('matrix rain')).toMatchObject({ rampId: 'binary_hex' });

    const plasma = planOfflinePromptActions('shader plasma arcobaleno').find((a) => a.method === 'setGlslShader')!;
    const tunnel = planOfflinePromptActions('glsl tunnel').find((a) => a.method === 'setGlslShader')!;
    expect(new Set([m.args[0], plasma.args[0], tunnel.args[0]]).size).toBe(3);
  });

  it('"N layer" builds an N-layer compositor stack clamped to 2..5', () => {
    const layersOf = (p: string) =>
      planOfflinePromptActions(p).find((a) => a.method === 'setLayers')!.args[0] as unknown[];
    expect(layersOf('3 layer aurora')).toHaveLength(3);
    expect(layersOf('5 layer')).toHaveLength(5);
    expect(layersOf('multilayer')).toHaveLength(3);
  });

  it('timeline prompt creates two keyframes over 8 seconds', () => {
    const a = planOfflinePromptActions('animazione timeline').find((x) => x.method === 'setKeyframes')!;
    const kfs = a.args[0] as { time: number }[];
    expect(kfs.map((k) => k.time)).toEqual([0, 4]);
    expect(a.args[1]).toBe(8);
  });

  it('VFX modifiers combine into a single setConfig patch (speed slow/fast mutually exclusive)', () => {
    const patch = configPatchOf('glitch crt loop veloce audio');
    expect(patch).toMatchObject({ seamlessLoop: true, audioReactive: true, speed: 1.85 });
    expect(patch.glitch).toBeGreaterThan(0);
    expect(patch.scanlines).toBeGreaterThan(0);
    expect(configPatchOf('slow zen')).toMatchObject({ speed: 0.55 });
  });

  it('unknown prompts fall back to the aurora preset; curated keywords apply templates', () => {
    const fallback = planOfflinePromptActions('qwerty asdf');
    expect(fallback).toHaveLength(1);
    expect(fallback[0].args[0]).toMatchObject({ scene: 'curl_aurora' });
    expect(planOfflinePromptActions('buco nero')[0]).toMatchObject({
      method: 'applyTemplate',
      args: ['vfx_blackhole_shader'],
    });
    // Characterization: "vaporwave" is also a palette keyword, so the palette branch wins over
    // the template fallback and only a config patch is produced.
    expect(methodsOf('vaporwave')).toEqual(['setConfig']);
  });

  it('every planned method is on the RPC allowlist', () => {
    const prompts = ['reset', 'lupo con bloom', 'testo 3D X', 'matrix', '4 layer', 'keyframe', 'vaporwave', 'foo'];
    for (const p of prompts) {
      for (const a of planOfflinePromptActions(p)) {
        expect(ALLOWED_RPC_METHODS).toContain(a.method);
      }
    }
  });
});

describe('executeAllowlistedAction', () => {
  function fakeApi() {
    const api = Object.fromEntries(ALLOWED_RPC_METHODS.map((m) => [m, vi.fn(() => `ret:${m}`)]));
    return api as unknown as GlyphForgePublicApi & Record<string, ReturnType<typeof vi.fn>>;
  }

  it('rejects methods outside the allowlist without touching the api', () => {
    const api = fakeApi();
    const res = executeAllowlistedAction(api, 'constructor', []);
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/not allowed/);
    expect(executeAllowlistedAction(api, '__proto__', []).ok).toBe(false);
  });

  it('rejects non-array args', () => {
    const res = executeAllowlistedAction(fakeApi(), 'setConfig', 'nope' as unknown as unknown[]);
    expect(res).toEqual({ ok: false, error: 'Action args must be an array.' });
  });

  it('coerces and forwards args for each method family', () => {
    const api = fakeApi();
    executeAllowlistedAction(api, 'setConfig', [{ bloom: 1 }]);
    expect(api.setConfig).toHaveBeenCalledWith({ bloom: 1 });
    executeAllowlistedAction(api, 'setLayers', ['not-an-array']);
    expect(api.setLayers).toHaveBeenCalledWith([]);
    executeAllowlistedAction(api, 'setKeyframes', [[{ id: 'k' }], 'x']);
    expect(api.setKeyframes).toHaveBeenCalledWith([{ id: 'k' }], undefined);
    executeAllowlistedAction(api, 'setGlslShader', ['code', 'yes']);
    expect(api.setGlslShader).toHaveBeenCalledWith('code', undefined);
    executeAllowlistedAction(api, 'captureAnsi', [40, 'x', true]);
    expect(api.captureAnsi).toHaveBeenCalledWith(40, undefined, true);
    expect(executeAllowlistedAction(api, 'applyTemplate', [])).toEqual({ ok: true, result: 'ret:applyTemplate' });
    expect(api.applyTemplate).toHaveBeenCalledWith('');
  });

  it('turns thrown errors into a failed result', () => {
    const api = fakeApi();
    (api.setConfig as unknown as ReturnType<typeof vi.fn>).mockImplementation(() => {
      throw new Error('boom');
    });
    expect(executeAllowlistedAction(api, 'setConfig', [{}])).toEqual({ ok: false, error: 'boom' });
  });
});

describe('TD-073 (5): async API methods are awaited, so the log carries the real outcome', () => {
  const apiWith = (overrides: Record<string, unknown>) =>
    ({
      ...Object.fromEntries(ALLOWED_RPC_METHODS.map((m) => [m, vi.fn(() => true)])),
      ...overrides,
    }) as unknown as GlyphForgePublicApi;

  it('runAllowlistedAction turns a rejected Promise into a failed result and passes resolved values through', async () => {
    const api = apiWith({
      setDepthMap: vi.fn(() => Promise.reject(new Error('[DEPTH_NO_SOURCE] nope'))),
      captureTxt: vi.fn(() => Promise.resolve('txt')),
    });
    expect(await runAllowlistedAction(api, 'setDepthMap', ['x'])).toEqual({ ok: false, error: '[DEPTH_NO_SOURCE] nope' });
    expect(await runAllowlistedAction(api, 'captureTxt', [])).toEqual({ ok: true, result: 'txt' });
    expect(await runAllowlistedAction(api, 'getState', [])).toEqual({ ok: true, result: true });
    expect(await runAllowlistedAction(api, 'nope', [])).toMatchObject({ ok: false });
  });

  it('executeLlmActions waits for each action, in order, and reports rejections without an unhandled rejection', async () => {
    const order: string[] = [];
    let release: () => void = () => {};
    const api = apiWith({
      exportMp4: vi.fn(
        () =>
          new Promise<string>((resolve) => {
            order.push('mp4 start');
            release = () => {
              order.push('mp4 end');
              resolve('done');
            };
          })
      ),
      setDepthMap: vi.fn(() => {
        order.push('depth');
        return Promise.reject(new Error('[DEPTH_DECODE_FAILED] bad'));
      }),
    });
    const pending = executeLlmActions(api, [{ method: 'exportMp4' }, { method: 'setDepthMap', args: ['p'] }, { method: 'getState' }]);
    await new Promise((r) => setTimeout(r, 5));
    expect(order).toEqual(['mp4 start']); // the next action has not started
    release();
    const { logs, okCount } = await pending;
    await new Promise((r) => setTimeout(r, 5));
    expect(order).toEqual(['mp4 start', 'mp4 end', 'depth']);
    expect(okCount).toBe(2);
    expect(logs.map((l) => [l.method, l.ok])).toEqual([['getState', true], ['setDepthMap', false], ['exportMp4', true]]); // newest first
    expect(logs[1].detail).toBe('[DEPTH_DECODE_FAILED] bad');
    // An unhandled rejection would fail the whole vitest run, so reaching this line proves there was none.
  });
});

describe('AiCopilotDrawer (offline tab)', () => {
  afterEach(() => {
    delete window.__GLYPHFORGE__;
    delete window.__GLYPHART__;
  });

  function mountApi() {
    const api = Object.fromEntries(ALLOWED_RPC_METHODS.map((m) => [m, vi.fn(() => true)])) as unknown as GlyphForgePublicApi &
      Record<string, ReturnType<typeof vi.fn>>;
    window.__GLYPHFORGE__ = api;
    window.__GLYPHART__ = api;
    return api;
  }

  it('renders nothing when closed', () => {
    render(<AiCopilotDrawer open={false} onClose={() => {}} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('submitting a prompt executes the planned actions against the api, logs them and notifies', async () => {
    const api = mountApi();
    const onNotify = vi.fn();
    const user = userEvent.setup();
    render(<AiCopilotDrawer open onClose={() => {}} onNotify={onNotify} />);

    const run = screen.getByRole('button', { name: /Esegui/ });
    expect(run).toBeDisabled();
    await user.type(screen.getByPlaceholderText(/lupo cyber/), 'drago con bloom');
    await user.click(run);

    expect(api.selectSculpture).toHaveBeenCalledWith('dragon_coil');
    expect(api.setConfig).toHaveBeenCalledWith(expect.objectContaining({ bloom: 0.85 }));
    expect(onNotify).toHaveBeenCalledWith(expect.stringMatching(/3\/3 azioni eseguite/));
    expect(screen.getByText(/Execution Log \(3\)/)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Pulisci/ }));
    expect(screen.getByText(/Execution Log \(0\)/)).toBeInTheDocument();
  });

  it('Reset button plans a full reset', async () => {
    const api = mountApi();
    const user = userEvent.setup();
    render(<AiCopilotDrawer open onClose={() => {}} />);
    await user.click(screen.getByRole('button', { name: /^Reset$/ }));
    expect(api.setWorkspace).toHaveBeenCalledWith('studio');
    expect(api.clear3DObjects).toHaveBeenCalled();
  });

  it('without the automation api it logs an error instead of throwing', async () => {
    const onNotify = vi.fn();
    const user = userEvent.setup();
    render(<AiCopilotDrawer open onClose={() => {}} onNotify={onNotify} />);
    await user.type(screen.getByPlaceholderText(/lupo cyber/), 'lupo');
    await user.click(screen.getByRole('button', { name: /Esegui/ }));
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith(expect.stringMatching(/non è disponibile/)));
  });

  it('TD-073 (5): a rejected async call is logged as failed and counted out of the total', async () => {
    const api = mountApi();
    (api as unknown as Record<string, unknown>).selectSculpture = vi.fn(() => Promise.reject(new Error('export busy')));
    const onNotify = vi.fn();
    const user = userEvent.setup();
    render(<AiCopilotDrawer open onClose={() => {}} onNotify={onNotify} />);
    await user.type(screen.getByPlaceholderText(/lupo cyber/), 'drago con bloom');
    await user.click(screen.getByRole('button', { name: /Esegui/ }));
    await waitFor(() => expect(onNotify).toHaveBeenCalledWith(expect.stringMatching(/2\/3 azioni eseguite/)));
    expect(screen.getByText(/export busy/)).toBeInTheDocument();
  });

  it('closes via the header button', async () => {
    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<AiCopilotDrawer open onClose={onClose} />);
    await user.click(screen.getByRole('button', { name: 'Chiudi AI Copilot' }));
    expect(onClose).toHaveBeenCalled();
  });
});
