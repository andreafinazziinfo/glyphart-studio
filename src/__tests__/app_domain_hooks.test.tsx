// @vitest-environment jsdom
/**
 * Domain hooks of App (Piano v9 M2, `src/app/`): MIDI, scene assets + drop router, timeline,
 * keyboard shortcuts, shader and project IO. Each runs on a test runtime (real stores, fake engine),
 * without mounting App; App-level wiring stays covered by App.test and the characterization suites.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { createFakeEngine, createTestRuntime } from './helpers/studioRuntime';

const midi = vi.hoisted(() => ({
  instances: [] as Record<string, unknown>[],
  connectResult: { ok: true, inputs: [{ id: 'in1', name: 'Pad' }] } as { ok: boolean; inputs: unknown[]; error?: string },
}));
vi.mock('../engine/MidiEngine', async () => {
  const { vi: v } = await import('vitest');
  class FakeMidi {
    onParamChange: ((target: string, value: number) => void) | null = null;
    onLearnComplete: ((m: { cc: number; target: string }) => void) | null = null;
    onDevicesChange: ((inputs: unknown[]) => void) | null = null;
    connect = v.fn(async () => midi.connectResult);
    startLearn = v.fn();
    cancelLearn = v.fn();
    removeMapping = v.fn();
    getMappings = v.fn(() => [{ id: 'm1', cc: 7, target: 'speed' }]);
    dispose = v.fn();
    constructor() {
      midi.instances.push(this as unknown as Record<string, unknown>);
    }
  }
  return { MidiEngine: FakeMidi };
});
const fonts = vi.hoisted(() => ({ load: vi.fn() }));
vi.mock('../engine/glyphAtlas', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../engine/glyphAtlas')>()),
  loadCustomFontFile: fonts.load,
}));
const codec = vi.hoisted(() => ({ download: vi.fn() }));
vi.mock('../utils/projectCodec', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/projectCodec')>()),
  downloadGlyphProject: codec.download,
}));

import { MIDI_RANGES, useMidiActions } from '../app/useMidiActions';
import { classifyDroppedFile, createSvgObject, useSceneAssetActions } from '../app/useSceneAssetActions';
import { useTimelineActions } from '../app/useTimelineActions';
import { resolveShortcut, useKeyboardShortcuts } from '../app/useKeyboardShortcuts';
import { useShaderActions } from '../app/useShaderActions';
import { useProjectIO } from '../app/useProjectIO';
import { createAutomationObject } from '../app/useStudioAutomation';
import { DEFAULT_CONFIG } from '../data/presets';
import { TEMPLATES } from '../data/templates';
import type { TimelineKeyframe } from '../types/studio';

beforeEach(() => {
  midi.instances.length = 0;
  midi.connectResult = { ok: true, inputs: [{ id: 'in1', name: 'Pad' }] };
  fonts.load.mockReset();
  codec.download.mockReset();
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('useMidiActions', () => {
  it('connects once, maps CC values to config (rounded where integral, no history) and learns', async () => {
    const runtime = createTestRuntime();
    const { result, unmount } = renderHook(() => useMidiActions(runtime));
    await act(() => result.current.onConnectMidi());
    expect(runtime.stores.midi.store.getState()).toMatchObject({ connected: true, inputs: [{ id: 'in1', name: 'Pad' }] });
    expect(runtime.toast).toHaveBeenCalled();
    const engine = midi.instances[0] as unknown as {
      onParamChange: (t: string, v: number) => void;
      onLearnComplete: (m: { cc: number; target: string }) => void;
      onDevicesChange: (i: unknown[]) => void;
      startLearn: ReturnType<typeof vi.fn>;
      cancelLearn: ReturnType<typeof vi.fn>;
      removeMapping: ReturnType<typeof vi.fn>;
      dispose: ReturnType<typeof vi.fn>;
    };
    act(() => engine.onParamChange('speed', 1.7));
    act(() => engine.onParamChange('cellSize', 9.6));
    act(() => engine.onParamChange('overlayOpacity', 0.25));
    expect(runtime.latestConfig()).toMatchObject({ speed: 1.7, cellSize: 10 });
    expect(runtime.latestConfig().overlay.opacity).toBe(0.25);
    expect(runtime.stores.config.store.getState().historyPast).toHaveLength(0);

    act(() => result.current.onStartMidiLearn('bloom'));
    expect(engine.startLearn).toHaveBeenCalledWith('bloom', ...MIDI_RANGES.bloom);
    expect(runtime.stores.midi.store.getState().learningTarget).toBe('bloom');
    act(() => engine.onLearnComplete({ cc: 7, target: 'bloom' }));
    expect(runtime.stores.midi.store.getState()).toMatchObject({ learningTarget: null, mappings: [{ id: 'm1' }] });
    act(() => result.current.onStartMidiLearn('glitch'));
    act(() => result.current.onCancelMidiLearn());
    expect(engine.cancelLearn).toHaveBeenCalled();
    expect(runtime.stores.midi.store.getState().learningTarget).toBeNull();
    act(() => result.current.onRemoveMidiMapping('m1'));
    expect(engine.removeMapping).toHaveBeenCalledWith('m1');
    act(() => engine.onDevicesChange([]));
    expect(runtime.stores.midi.store.getState().inputs).toEqual([]);

    await act(() => result.current.onConnectMidi());
    expect(midi.instances).toHaveLength(1);
    unmount();
    expect(engine.dispose).toHaveBeenCalled();
  });

  it('reports an unsupported browser; learn/remove are no-ops before connecting', async () => {
    midi.connectResult = { ok: false, inputs: [], error: 'no midi' };
    const runtime = createTestRuntime();
    const { result } = renderHook(() => useMidiActions(runtime));
    act(() => result.current.onStartMidiLearn('speed'));
    act(() => result.current.onRemoveMidiMapping('x'));
    expect(runtime.toast).not.toHaveBeenCalled();
    await act(() => result.current.onConnectMidi());
    expect(runtime.toast).toHaveBeenCalledWith('no midi');
    expect(runtime.stores.midi.store.getState().connected).toBe(false);
    midi.connectResult = { ok: true, inputs: [] };
    await act(() => result.current.onConnectMidi());
    expect(runtime.stores.midi.store.getState().connected).toBe(true);
  });
});

describe('useSceneAssetActions', () => {
  function setup(engine = createFakeEngine()) {
    const runtime = createTestRuntime(engine);
    const targets = { loadGlyphFile: vi.fn(async () => null as string | null), audioFile: vi.fn(async () => {}), mediaFile: vi.fn() };
    const { result } = renderHook(() => useSceneAssetActions(runtime, targets));
    return { runtime, engine, targets, actions: () => result.current };
  }

  it('classifies dropped files in the former order', () => {
    const f = (name: string, type = '') => classifyDroppedFile({ name, type });
    expect(f('p.glyph').kind).toBe('glyph');
    expect(f('p.JSON').kind).toBe('glyph');
    expect(f('logo.svg', 'image/svg+xml').kind).toBe('svg');
    expect(f('font.woff2').kind).toBe('font');
    expect(f('avatar.vrm').kind).toBe('model');
    expect(f('song.flac').kind).toBe('audio');
    expect(f('x.bin', 'audio/ogg').kind).toBe('audio');
    expect(f('a.png', 'image/png').kind).toBe('media');
    expect(f('README')).toEqual({ kind: 'unsupported', ext: 'readme' });
    expect(createSvgObject('', '<svg/>', '#fff', 5)).toMatchObject({ id: 'svg3d_5', name: 'SVG 3D', kind: 'svg3d' });
  });

  it('routes every dropped kind and toasts the result', async () => {
    const { runtime, targets, actions } = setup();
    fonts.load.mockResolvedValue('MyFont');
    targets.loadGlyphFile.mockResolvedValueOnce('bad project');
    await act(() => actions().globalFileDrop(new File(['{}'], 'p.glyph')));
    await act(() => actions().globalFileDrop(new File(['<svg></svg>'], 'logo.svg')));
    await act(() => actions().globalFileDrop(new File(['f'], 'f.ttf')));
    await act(() => actions().globalFileDrop(new File(['m'], 'm.glb')));
    await act(() => actions().globalFileDrop(new File(['a'], 'a.mp3')));
    await act(() => actions().globalFileDrop(new File(['i'], 'i.png', { type: 'image/png' })));
    await act(() => actions().globalFileDrop(new File(['x'], 'x.exe')));
    expect(targets.loadGlyphFile).toHaveBeenCalled();
    expect(targets.audioFile).toHaveBeenCalled();
    expect(targets.mediaFile).toHaveBeenCalled();
    expect(runtime.latestConfig().customFontName).toBe('MyFont');
    expect(runtime.stores.scene.store.getState().sceneObjects.map((o) => o.name)).toEqual(['logo']);
    expect(runtime.stores.scene.store.getState().modelLabel).toBe('m.glb');
    expect(runtime.toast.mock.calls.length).toBeGreaterThanOrEqual(7);
  });

  it('import failures of a dropped file are error toasts (assertive), the success one is not', async () => {
    const { runtime, targets, actions } = setup();
    targets.loadGlyphFile.mockResolvedValueOnce('bad project');
    await act(() => actions().globalFileDrop(new File(['{}'], 'p.glyph')));
    expect(runtime.toast).toHaveBeenLastCalledWith(expect.stringContaining('bad project'), 6000, 'error');
    await act(() => actions().globalFileDrop(new File(['x'], 'x.exe')));
    expect(runtime.toast).toHaveBeenLastCalledWith(expect.any(String), undefined, 'error');
    runtime.toast.mockClear();
    await act(() => actions().globalFileDrop(new File(['{}'], 'ok.glyph')));
    expect(runtime.toast).not.toHaveBeenCalledWith(expect.anything(), expect.anything(), 'error');
  });

  it('sculptures, SVG extrusion and CC0 URLs switch to model_3d with the shader off and close the library', async () => {
    const { runtime, engine, actions } = setup();
    runtime.updateConfig({ customShader: { code: 'x', enabled: true } });
    runtime.stores.ui.actions.setAssetLibraryOpen(true);
    act(() => actions().onSelectSculpture('wolf_lowpoly', 'Wolf'));
    expect(engine.setBuiltInSculpture).toHaveBeenCalledWith('wolf_lowpoly');
    expect(runtime.latestConfig()).toMatchObject({ scene: 'model_3d', builtInSculpture: 'wolf_lowpoly' });
    expect(runtime.latestConfig().customShader.enabled).toBe(false);
    expect(runtime.stores.ui.store.getState().assetLibraryOpen).toBe(false);

    act(() => actions().onAddSvg3D('Star', '<svg/>', '#f00'));
    expect(runtime.stores.ui.store.getState().gizmoMode).toBe('translate');
    await act(() => actions().onLoadGlbUrl('https://example.test/a.glb', 'Fox'));
    expect(runtime.stores.scene.store.getState().modelLabel).toBe('Fox');

    act(() => actions().onSelectClip(2));
    expect(engine.selectAnimationClip).toHaveBeenCalledWith(2);
    act(() => actions().onResetModel());
    expect(engine.resetOrbit).toHaveBeenCalled();
    expect(runtime.stores.scene.store.getState().activeClipIndex).toBe(-1);
  });

  it('reports invalid SVG, unreadable files, broken models and fonts', async () => {
    const engine = createFakeEngine({ load3DModel: vi.fn(async () => Promise.reject(new Error('bad'))) });
    const { runtime, actions } = setup(engine);
    await act(() => actions().uploadSvgFile(new File(['hello'], 'x.svg')));
    const unreadable = new File(['x'], 'y.svg');
    unreadable.text = () => Promise.reject(new Error('io'));
    await act(() => actions().uploadSvgFile(unreadable));
    await act(() => actions().onModelFile(new File(['m'], 'broken.glb')));
    fonts.load.mockRejectedValue(new Error('font'));
    await act(() => actions().onUploadCustomFont(new File(['f'], 'f.otf')));
    expect(runtime.toast.mock.calls.filter((c) => c[2] === 'error')).toHaveLength(4);
    expect(runtime.stores.scene.store.getState().modelLabel).toBeTruthy();
  });

  it('model actions are no-ops without an engine', async () => {
    const runtime = createTestRuntime(null);
    const { result } = renderHook(() =>
      useSceneAssetActions(runtime, { loadGlyphFile: vi.fn(), audioFile: vi.fn(), mediaFile: vi.fn() })
    );
    await result.current.onModelFile(new File(['m'], 'm.glb'));
    result.current.onResetModel();
    await result.current.onLoadGlbUrl('u', 'n');
    expect(runtime.toast).not.toHaveBeenCalled();
  });
});

describe('useTimelineActions', () => {
  const KF = (id: string, time: number, speed: number): TimelineKeyframe =>
    ({ id, time, easing: 'linear', label: id, trackMask: ['motion'], values: { speed, orbitYaw: time, orbitPitch: 0 } }) as TimelineKeyframe;

  it('seek samples keyframes into the config without history; add keyframe captures config and orbit', () => {
    const runtime = createTestRuntime();
    const { result } = renderHook(() => useTimelineActions(runtime));
    act(() => result.current.addKeyframe('camera'));
    const added = runtime.stores.timeline.store.getState().keyframes[0];
    expect(added).toMatchObject({ label: 'KF 1 [CAMERA]', trackMask: ['camera'] });
    expect(added.values).toMatchObject({ orbitYaw: 0.1, orbitPitch: 0.2, speed: DEFAULT_CONFIG.speed });
    act(() => result.current.addKeyframe());
    expect(runtime.stores.timeline.store.getState().keyframes.at(-1)?.trackMask).toBeUndefined();

    act(() => runtime.stores.timeline.actions.setKeyframes([KF('a', 0, 1), KF('b', 2, 3)]));
    act(() => result.current.seek(1));
    expect(runtime.stores.timeline.store.getState().time).toBe(1);
    expect(runtime.latestConfig().speed).toBeCloseTo(2);
    expect(runtime.stores.config.store.getState().historyPast).toHaveLength(0);
    act(() => runtime.stores.timeline.actions.setKeyframes([]));
    act(() => result.current.evaluateAt(1));
  });

  it('playback advances the playhead every frame while playing with 2+ keyframes', () => {
    const frames: FrameRequestCallback[] = [];
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => frames.push(cb));
    const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
    const runtime = createTestRuntime();
    runtime.stores.timeline.actions.setKeyframes([KF('a', 0, 1), KF('b', 2, 3)]);
    const { unmount } = renderHook(() => useTimelineActions(runtime));
    expect(frames).toHaveLength(0);
    act(() => runtime.stores.timeline.actions.setPlaying(true));
    const start = performance.now();
    act(() => frames.at(-1)!(start + 40));
    expect(runtime.stores.timeline.store.getState().time).toBeGreaterThan(0);
    unmount();
    expect(cancel).toHaveBeenCalled();
  });
});

describe('keyboard shortcuts', () => {
  function key(init: Partial<KeyboardEvent> & { key: string }, target: Element = document.body) {
    return { code: '', metaKey: false, ctrlKey: false, shiftKey: false, altKey: false, target, ...init } as KeyboardEvent;
  }

  it('resolves the shortcut table against the stores', () => {
    const runtime = createTestRuntime();
    const { stores } = runtime;
    const handlers = { save: vi.fn(), undo: vi.fn(), redo: vi.fn(), updateConfig: runtime.updateConfig };
    const run = (e: KeyboardEvent) => resolveShortcut(e, stores, handlers)?.();
    run(key({ key: 'k', ctrlKey: true }));
    expect(stores.ui.store.getState().commandPaletteOpen).toBe(true);
    run(key({ key: 'k', ctrlKey: true })); // close it: an open palette owns the keys
    run(key({ key: 's', metaKey: true }));
    expect(handlers.save).toHaveBeenCalled();
    run(key({ key: 'e', ctrlKey: true }));
    expect(stores.ui.store.getState().exportOpen).toBe(true);
    run(key({ key: 'z', ctrlKey: true }));
    run(key({ key: 'Z', ctrlKey: true, shiftKey: true }));
    run(key({ key: 'y', ctrlKey: true }));
    expect(handlers.undo).toHaveBeenCalledTimes(1);
    expect(handlers.redo).toHaveBeenCalledTimes(2);
    for (const k of ['h', 't', 'g', 'a']) run(key({ key: k }));
    expect(stores.ui.store.getState()).toMatchObject({ zenMode: true, templatesOpen: true, assetLibraryOpen: true });
    expect(stores.gallery.store.getState().open).toBe(true);
    const playing = runtime.latestConfig().playing;
    run(key({ key: ' ', code: 'Space' }));
    expect(runtime.latestConfig().playing).toBe(!playing);
    run(key({ key: '2' }));
    expect(stores.ui.store.getState().workspaceMode).toBe('nodes');
    // Space and single letters do nothing outside Studio; Alt or a modifier blocks letters.
    expect(resolveShortcut(key({ key: ' ', code: 'Space' }), stores, handlers)).toBeNull();
    expect(resolveShortcut(key({ key: 'h', altKey: true }), stores, handlers)).toBeNull();
    expect(resolveShortcut(key({ key: 'q' }), stores, handlers)).toBeNull();
    run(key({ key: '3' }));
    // Paint and GLSL keep their own undo and letters; Cmd+K still works.
    expect(resolveShortcut(key({ key: 'z', ctrlKey: true }), stores, handlers)).toBeNull();
    expect(resolveShortcut(key({ key: 'k', ctrlKey: true }), stores, handlers)).not.toBeNull();
  });

  it('while the palette is open (even before its lazy chunk has focus) page shortcuts do not fire', () => {
    const runtime = createTestRuntime();
    const { stores } = runtime;
    const handlers = { save: vi.fn(), undo: vi.fn(), redo: vi.fn(), updateConfig: runtime.updateConfig };
    stores.ui.actions.setCommandPaletteOpen(true);
    for (const k of ['t', 'g', 'a', 'h', '1', '2', '3', '4']) {
      expect(resolveShortcut(key({ key: k }), stores, handlers)).toBeNull();
    }
    expect(resolveShortcut(key({ key: ' ', code: 'Space' }), stores, handlers)).toBeNull();
    expect(resolveShortcut(key({ key: 'z', ctrlKey: true }), stores, handlers)).toBeNull();
    // Cmd+K still toggles it closed.
    resolveShortcut(key({ key: 'k', ctrlKey: true }), stores, handlers)?.();
    expect(stores.ui.store.getState().commandPaletteOpen).toBe(false);
    expect(resolveShortcut(key({ key: 'h' }), stores, handlers)).not.toBeNull();
  });

  it('Escape closes commandPaletteOpen immediately even before the lazy chunk resolves or Modal attaches (Q4 / TD-059)', () => {
    const runtime = createTestRuntime();
    const { stores } = runtime;
    const handlers = { save: vi.fn(), undo: vi.fn(), redo: vi.fn(), updateConfig: runtime.updateConfig };
    renderHook(() => useKeyboardShortcuts(stores, handlers));

    // When closed, Escape is not intercepted.
    const idleEsc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.body.dispatchEvent(idleEsc);
    expect(idleEsc.defaultPrevented).toBe(false);

    // Open palette (simulating Suspense pending: no Modal or CommandPaletteContainer mounted).
    stores.ui.actions.setCommandPaletteOpen(true);
    const pendingEsc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.body.dispatchEvent(pendingEsc);
    expect(pendingEsc.defaultPrevented).toBe(true);
    expect(stores.ui.store.getState().commandPaletteOpen).toBe(false);

    // Even when an <input> inside a dialog already has DOM focus before Modal's passive effect attaches:
    stores.ui.actions.setCommandPaletteOpen(true);
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    const input = document.createElement('input');
    dialog.appendChild(input);
    document.body.appendChild(dialog);
    const inputEsc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    input.dispatchEvent(inputEsc);
    expect(inputEsc.defaultPrevented).toBe(true);
    expect(stores.ui.store.getState().commandPaletteOpen).toBe(false);
    dialog.remove();

    // Modified Escape (Ctrl+Escape) is ignored.
    stores.ui.actions.setCommandPaletteOpen(true);
    expect(resolveShortcut(key({ key: 'Escape', ctrlKey: true }), stores, handlers)).toBeNull();
    expect(stores.ui.store.getState().commandPaletteOpen).toBe(true);
  });

  it('Escape closes copilotOpen immediately, even from a focused input of the lazy drawer (TD-059)', () => {
    const runtime = createTestRuntime();
    const { stores } = runtime;
    const handlers = { save: vi.fn(), undo: vi.fn(), redo: vi.fn(), updateConfig: runtime.updateConfig };
    renderHook(() => useKeyboardShortcuts(stores, handlers));

    const idleEsc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    document.body.dispatchEvent(idleEsc);
    expect(idleEsc.defaultPrevented).toBe(false);

    stores.ui.actions.setCopilotOpen(true);
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    const input = document.createElement('textarea');
    dialog.appendChild(input);
    document.body.appendChild(dialog);
    const esc = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    input.dispatchEvent(esc);
    expect(esc.defaultPrevented).toBe(true);
    expect(stores.ui.store.getState().copilotOpen).toBe(false);
    dialog.remove();

    stores.ui.actions.setCopilotOpen(true);
    expect(resolveShortcut(key({ key: 'Escape', ctrlKey: true }), stores, handlers)).toBeNull();
    expect(stores.ui.store.getState().copilotOpen).toBe(true);
  });

  it('ignores typing targets and dialogs; prevents the browser default only for handled keys', () => {
    const runtime = createTestRuntime();
    const handlers = { save: vi.fn(), undo: vi.fn(), redo: vi.fn(), updateConfig: runtime.updateConfig };
    renderHook(() => useKeyboardShortcuts(runtime.stores, handlers));
    const input = document.createElement('input');
    document.body.appendChild(input);
    input.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', bubbles: true }));
    expect(runtime.stores.ui.store.getState().zenMode).toBe(false);
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    const button = document.createElement('button');
    dialog.appendChild(button);
    document.body.appendChild(dialog);
    button.dispatchEvent(new KeyboardEvent('keydown', { key: 't', bubbles: true }));
    expect(runtime.stores.ui.store.getState().templatesOpen).toBe(false);

    const save = new KeyboardEvent('keydown', { key: 's', ctrlKey: true, bubbles: true, cancelable: true });
    input.dispatchEvent(save);
    expect(save.defaultPrevented).toBe(true);
    expect(handlers.save).toHaveBeenCalled();
    const letter = new KeyboardEvent('keydown', { key: 'h', bubbles: true, cancelable: true });
    document.body.dispatchEvent(letter);
    expect(letter.defaultPrevented).toBe(false);
    expect(runtime.stores.ui.store.getState().zenMode).toBe(true);
    input.remove();
    dialog.remove();
  });
  it('Space on a focused control neither plays/pauses nor calls preventDefault; body and canvas still do', () => {
    const runtime = createTestRuntime();
    const handlers = { save: vi.fn(), undo: vi.fn(), redo: vi.fn(), updateConfig: runtime.updateConfig };
    renderHook(() => useKeyboardShortcuts(runtime.stores, handlers));
    const space = (target: Element) => {
      const ev = new KeyboardEvent('keydown', { key: ' ', code: 'Space', bubbles: true, cancelable: true });
      target.dispatchEvent(ev);
      return ev;
    };
    const make = (html: string) => {
      const host = document.createElement('div');
      host.innerHTML = html;
      document.body.appendChild(host);
      return host;
    };
    const host = make(
      '<button id="b"><span id="in">x</span></button><a id="a" href="#x">l</a>' +
        '<div id="sw" role="switch" tabindex="0"></div><div id="tb" role="tab"></div><summary id="su">s</summary>' +
        '<canvas id="cv"></canvas>'
    );
    const playing = runtime.latestConfig().playing;
    for (const id of ['b', 'in', 'a', 'sw', 'tb', 'su']) {
      const ev = space(host.querySelector(`#${id}`)!);
      expect(ev.defaultPrevented, id).toBe(false);
      expect(runtime.latestConfig().playing, id).toBe(playing);
    }
    // Text input: unchanged (already ignored by the typing-target guard).
    const input = document.createElement('input');
    host.appendChild(input);
    expect(space(input).defaultPrevented).toBe(false);
    expect(runtime.latestConfig().playing).toBe(playing);
    // Canvas and body: global shortcut fires and prevents the page scroll.
    const onCanvas = space(host.querySelector('#cv')!);
    expect(onCanvas.defaultPrevented).toBe(true);
    expect(runtime.latestConfig().playing).toBe(!playing);
    const onBody = space(document.body);
    expect(onBody.defaultPrevented).toBe(true);
    expect(runtime.latestConfig().playing).toBe(playing);
    host.remove();
  });
});

describe('useShaderActions', () => {
  it('compiles, reports and clears errors; GLSL Lab callbacks keep the config in step', () => {
    const engine = createFakeEngine();
    const runtime = createTestRuntime(engine);
    const { result } = renderHook(() => useShaderActions(runtime));
    engine.compileCustomShader.mockReturnValueOnce({ ok: false, error: 'bad', line: 3 } as never);
    act(() => result.current.compileCustomShader('x'));
    expect(result.current.glslError).toEqual({ error: 'bad', line: 3 });
    act(() => result.current.compileCustomShader('y'));
    expect(result.current.glslError).toBeNull();

    act(() => result.current.lab.onChangeCode('void main(){}'));
    expect(runtime.latestConfig().customShader.code).toBe('void main(){}');
    act(() => result.current.lab.onToggleEnabled(true));
    expect(runtime.latestConfig().customShader.enabled).toBe(true);
    act(() => result.current.lab.onToggleEnabled(false));
    act(() => result.current.lab.onCompileNow('code2'));
    expect(runtime.latestConfig().customShader).toMatchObject({ code: 'code2', enabled: true });
    act(() => result.current.lab.onUniformChange({ u: 1 }));
    expect(engine.setCustomShaderUniforms).toHaveBeenCalledWith({ u: 1 });

    act(() => result.current.compileAppliedShader({ enabled: false, code: 'x' }));
    engine.compileCustomShader.mockReturnValueOnce({ ok: false, error: null, line: null } as never);
    act(() => result.current.compileAppliedShader({ enabled: true, code: 'x' }));
    expect(result.current.glslError?.line).toBeNull();
  });

  it('pending #preset shader: enable compiles and turns it on, an error keeps it off; dismiss drops it', () => {
    const engine = createFakeEngine();
    const runtime = createTestRuntime(engine);
    const { result } = renderHook(() => useShaderActions(runtime));
    act(() => result.current.enablePendingShader());
    expect(engine.compileCustomShader).not.toHaveBeenCalled();
    act(() => runtime.stores.config.actions.setPendingShaderCode('good'));
    act(() => result.current.enablePendingShader());
    expect(runtime.latestConfig().customShader).toMatchObject({ code: 'good', enabled: true });
    expect(runtime.stores.config.store.getState().pendingShaderCode).toBeNull();
    act(() => runtime.stores.config.actions.setPendingShaderCode('bad'));
    engine.compileCustomShader.mockReturnValueOnce({ ok: false, error: null, line: 1 } as never);
    act(() => result.current.enablePendingShader());
    expect(result.current.glslError).toMatchObject({ line: 1 });
    act(() => runtime.stores.config.actions.setPendingShaderCode('again'));
    act(() => result.current.dismissPendingShader());
    expect(runtime.stores.config.store.getState().pendingShaderCode).toBeNull();

    // automation without an engine: accepted as is
    const noEngine = createTestRuntime(null);
    const second = renderHook(() => useShaderActions(noEngine));
    expect(second.result.current.setGlslShader('c', false).ok).toBe(true);
    act(() => second.result.current.compileCustomShader('c'));
    engine.compileCustomShader.mockReturnValueOnce({ ok: false, error: 'e', line: 2 } as never);
    let res: { ok: boolean } | undefined;
    act(() => {
      res = result.current.setGlslShader('broken');
    });
    expect(res?.ok).toBe(false);
  });
});

describe('useProjectIO', () => {
  function setup(engine = createFakeEngine()) {
    const runtime = createTestRuntime(engine);
    const hook = renderHook(() => {
      const shader = useShaderActions(runtime);
      return useProjectIO(runtime, shader);
    });
    return { runtime, engine, actions: () => hook.result.current };
  }

  it('saves a snapshot of every slice (with remix attribution) and round-trips it', () => {
    const { runtime, actions } = setup();
    runtime.paintSnapshotGetterRef.current = () => ({ v: 'paint' }) as never;
    runtime.nodeSnapshotGetterRef.current = () => ({ v: 'nodes' }) as never;
    runtime.stores.gallery.actions.setRemixOf({ id: 'w1', title: 'Work' } as never);
    act(() => actions().saveGlyphProject());
    const [project] = codec.download.mock.calls[0];
    expect(project).toMatchObject({ paint: { v: 'paint' }, nodeGraph: { v: 'nodes' }, remixOf: { id: 'w1' } });
    expect(runtime.toast).toHaveBeenCalled();
    runtime.stores.gallery.actions.setRemixOf(null);
    expect(actions().buildCurrentGlyphProject()).not.toHaveProperty('remixOf');
  });

  it('loads a .glyph (paint + nodes restored with increasing versions), rejects bad files', async () => {
    const { runtime, actions } = setup();
    const proj = {
      ...actions().buildCurrentGlyphProject(),
      config: { ...DEFAULT_CONFIG, scene: 'sdf_torus', customShader: { code: 'c', enabled: true } },
      paint: { frames: [{}], fps: 12, activeFrameIdx: 0 },
      nodeGraph: { nodes: [], edges: [] },
    };
    let err: string | null = 'x';
    act(() => {
      err = actions().loadGlyphRaw(JSON.stringify(proj));
    });
    expect(err).toBeNull();
    expect(runtime.latestConfig().scene).toBe('sdf_torus');
    expect(actions().paintRestored?.version).toBe(1);
    expect(actions().nodeRestored?.version).toBe(2);
    expect(runtime.stores.ui.store.getState()).toMatchObject({ paintMounted: true, nodesMounted: true });

    expect(actions().loadGlyphRaw('not json')).toEqual(expect.any(String));
    expect(await actions().loadGlyphFile(new File(['x'.repeat(10)], 'p.glyph'))).toEqual(expect.any(String));
    const unreadable = new File(['x'], 'p.glyph');
    unreadable.text = () => Promise.reject(new Error('io'));
    expect(await actions().loadGlyphFile(unreadable)).toEqual(expect.any(String));
    const huge = new File(['x'], 'big.glyph');
    Object.defineProperty(huge, 'size', { value: 1e10 });
    expect(await actions().loadGlyphFile(huge)).toEqual(expect.any(String));

    act(() => void actions().restoreProject({ ...proj, config: { ...proj.config, scene: 'curl_aurora' } } as never));
    expect(runtime.latestConfig().scene).toBe('curl_aurora');
    // A legacy config object (no .glyph envelope) goes through the same parser.
    act(() => {
      expect(actions().loadGlyphRaw({ ...DEFAULT_CONFIG, scene: 'sdf_torus' })).toBeNull();
    });
    expect(runtime.latestConfig().scene).toBe('sdf_torus');
  });

  it('templates, presets and reset', async () => {
    const { runtime, engine, actions } = setup();
    const tpl = TEMPLATES.find((t) => t.config.scene === 'model_3d' && t.config.builtInSculpture) ?? TEMPLATES[0];
    runtime.stores.ui.actions.setTemplatesOpen(true);
    act(() => actions().applyTemplate(tpl));
    expect(actions().activeTemplateId).toBe(tpl.id);
    expect(runtime.stores.ui.store.getState().templatesOpen).toBe(false);
    if (tpl.config.builtInSculpture) expect(engine.setBuiltInSculpture).toHaveBeenCalled();

    act(() => actions().loadPreset({ id: 'p', name: 'P', config: { ...DEFAULT_CONFIG, speed: 2.2 } } as never));
    expect(runtime.latestConfig().speed).toBe(2.2);
    act(() => actions().resetAll());
    expect(actions().activeTemplateId).toBeNull();
    expect(runtime.latestConfig()).toEqual(DEFAULT_CONFIG);
    expect(engine.resetOrbit).toHaveBeenCalled();

    expect(await actions().captureGalleryFrame()).toBe('data:image/png;base64,AAAA');
    act(() => actions().onPaintContentChange());
    act(() => actions().onNodeGraphContentChange());
    expect(actions().paintRevision).toBe(1);
    expect(actions().nodeGraphRevision).toBe(1);
  });

  it('gallery capture without an engine is null', async () => {
    const runtime = createTestRuntime(null);
    const { result } = renderHook(() => useProjectIO(runtime, { compileAppliedShader: vi.fn() } as never));
    expect(await result.current.captureGalleryFrame()).toBeNull();
  });
});

describe('automation helpers', () => {
  it('fills the defaults of an automation 3D object', () => {
    expect(createAutomationObject({}, 7, () => 0.5)).toMatchObject({
      id: 'obj_7_500',
      name: 'AI 3D Object',
      kind: 'torus',
      scale: [1, 1, 1],
      visible: true,
    });
    expect(createAutomationObject({ id: 'x', kind: 'text3d', visible: false })).toMatchObject({ id: 'x', kind: 'text3d', visible: false });
  });
});
