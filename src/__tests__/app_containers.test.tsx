// @vitest-environment jsdom
/**
 * Store-fed containers extracted from App (Piano v9 M2): the viewport pointer (orbit / gizmo drag),
 * workspace layout per mode and the command palette actions.
 */
import { describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { createFakeEngine, createTestRuntime } from './helpers/studioRuntime';
import { StudioViewport } from '../components/StudioViewport';
import { StudioShell } from '../components/StudioShell';
import { preloadCommandPalette, preloadExportModal, whenIdle } from '../components/StudioModals';
import { StudioWorkspace, type StudioWorkspaceProps } from '../components/StudioWorkspace';
import { useCommandPaletteActions } from '../app/useCommandPaletteActions';
import { AppStoresContext } from '../state/appStores';
import type { AsciiWebGLEngine } from '../engine/AsciiWebGLEngine';
import type { SceneObject3D } from '../types/studio';

function wrap(runtime: ReturnType<typeof createTestRuntime>) {
  return ({ children }: { children: ReactNode }) => (
    <AppStoresContext.Provider value={runtime.stores}>{children}</AppStoresContext.Provider>
  );
}

const OBJ = { id: 'o1', name: 'Cube', kind: 'box', position: [0, 0, 0], rotation: [0, 0, 0], scale: [1, 1, 1], color: '#fff', emissive: true, visible: true } as unknown as SceneObject3D;

function renderViewport(runtime: ReturnType<typeof createTestRuntime>, zenMode = false, workspaceMode: 'studio' | 'paint' | 'nodes' = 'studio') {
  const view = render(
    <StudioViewport
      canvasRef={runtime.canvasRef}
      engineRef={runtime.engineRef as { current: AsciiWebGLEngine | null }}
      workspaceMode={workspaceMode}
      zenMode={zenMode}
    />,
    { wrapper: wrap(runtime) }
  );
  const canvas = view.container.querySelector('canvas')!;
  canvas.setPointerCapture = vi.fn();
  canvas.getBoundingClientRect = () => ({ left: 0, top: 0, width: 200, height: 100 }) as DOMRect;
  return { view, canvas };
}

describe('StudioViewport pointer', () => {
  it('drag orbits the camera, pointer up stores the orbit readout, double click resets', () => {
    const engine = createFakeEngine();
    const runtime = createTestRuntime(engine);
    const { canvas } = renderViewport(runtime);
    fireEvent.pointerDown(canvas, { clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 30, clientY: 20 });
    expect(engine.setPointer).toHaveBeenCalledWith(0.15, 0.8);
    expect(engine.addOrbitDelta).toHaveBeenCalledWith(20 * 0.0085, 10 * 0.0065);
    fireEvent.pointerUp(canvas);
    expect(runtime.stores.timeline.store.getState().orbitReadout).toEqual({ yaw: 0.1, pitch: 0.2 });
    fireEvent.doubleClick(canvas);
    expect(engine.resetOrbit).toHaveBeenCalled();
    expect(runtime.stores.timeline.store.getState().orbitReadout).toEqual({ yaw: 0, pitch: 0 });
  });

  it('with an active object and a gizmo mode in model_3d, the drag moves the object instead', () => {
    const engine = createFakeEngine();
    const runtime = createTestRuntime(engine);
    runtime.updateConfig({ scene: 'model_3d' });
    runtime.stores.scene.actions.setSceneObjects([OBJ]);
    runtime.stores.ui.actions.setGizmoMode('translate');
    const { canvas } = renderViewport(runtime);
    fireEvent.pointerDown(canvas, { clientX: 100, clientY: 50, pointerId: 1 });
    expect(engine.pickGizmoAxis.mock.calls[0].map((n) => Math.abs(n as number))).toEqual([0, 0]);
    expect(engine.setGizmoActiveAxis).toHaveBeenCalledWith('x');
    fireEvent.pointerMove(canvas, { clientX: 110, clientY: 50 });
    expect(engine.applyViewportGizmoDrag).toHaveBeenCalledWith('o1', 10, 0, 'translate', OBJ, 'x');
    expect(runtime.stores.scene.store.getState().sceneObjects[0].position).toEqual([1, 0, 0]);
    expect(engine.addOrbitDelta).not.toHaveBeenCalled();
    expect(screen.getAllByRole('button').length).toBeGreaterThan(0); // gizmo toolbar
  });

  it('a non-interactive config ignores drags; zen mode shows the exit button and hides split labels', () => {
    const engine = createFakeEngine();
    const runtime = createTestRuntime(engine);
    runtime.updateConfig({ interactive: false, splitView: true, aspectRatio: '16:9' });
    runtime.stores.ui.actions.setShowTelemetry(true);
    const { canvas, view } = renderViewport(runtime, true);
    fireEvent.pointerDown(canvas, { clientX: 0, clientY: 0, pointerId: 1 });
    fireEvent.pointerMove(canvas, { clientX: 50, clientY: 50 });
    expect(engine.addOrbitDelta).not.toHaveBeenCalled();
    expect(view.container.querySelector('main')!.className).toContain('flex-1 min-w-0');
    view.unmount();
    const second = renderViewport(runtime, false, 'paint');
    expect(second.view.container.querySelector('main')!.className).toContain('hidden');
    second.view.unmount();
    const third = renderViewport(runtime, false, 'nodes');
    expect(third.view.container.querySelector('main')!.className).toContain('min-w-[300px]');
  });
});

describe('StudioWorkspace layout', () => {
  function props(runtime: ReturnType<typeof createTestRuntime>): StudioWorkspaceProps {
    const noop = vi.fn();
    const asyncNoop = vi.fn(async () => {});
    return {
      canvasRef: runtime.canvasRef,
      engineRef: runtime.engineRef as { current: AsciiWebGLEngine | null },
      leftSidebar: {
        onMediaFile: noop,
        onToggleWebcam: asyncNoop,
        onClearMedia: noop,
        onModelFile: asyncNoop,
        onResetModel: noop,
        onSelectClip: noop,
        onToggleAudioMic: asyncNoop,
        onAudioFile: asyncNoop,
        onStopAudio: noop,
        onConnectMidi: asyncNoop,
      },
      glsl: { compileError: null, onChangeCode: noop, onUniformChange: noop, onToggleEnabled: noop, onCompileNow: noop },
      nodes: { snapshotGetterRef: { current: null }, restored: null, onContentChange: noop },
      paint: { snapshotGetterRef: { current: null }, restored: null, onContentChange: noop, onSendToGpu: noop },
      inspector: { onReset: noop, onUploadCustomFont: asyncNoop },
      timeline: { onSeek: noop, onAddKeyframe: noop, onLoadPreset: noop },
      projectScenes: {} as StudioWorkspaceProps['projectScenes'],
      onToggleSequence: vi.fn(),
    };
  }

  it('Studio shows both side panels and the dock; zen mode hides them', () => {
    const runtime = createTestRuntime();
    const view = render(<StudioWorkspace {...props(runtime)} />, { wrapper: wrap(runtime) });
    const root = view.container.querySelector('#workspace-root')!;
    expect(root.children.length).toBe(3); // left panel, viewport, inspector
    act(() => runtime.stores.ui.actions.setZenMode(true));
    expect(view.container.querySelector('#workspace-root')!.children.length).toBe(1);
  });

  it('async left-panel actions are run and their rejections logged, not thrown', async () => {
    const runtime = createTestRuntime();
    const p = props(runtime);
    const failing = vi.fn(async () => Promise.reject(new Error('mic')));
    p.leftSidebar.onToggleAudioMic = failing;
    render(<StudioWorkspace {...p} />, { wrapper: wrap(runtime) });
    fireEvent.click(screen.getByRole('button', { name: /^Mic$/ }));
    expect(failing).toHaveBeenCalled();
    await new Promise((r) => setTimeout(r, 0));
  });
});

describe('StudioWorkspace panels', () => {
  it('GLSL Lab, Node Graph and Paint mount in their workspaces (lazy chunks)', async () => {
    const runtime = createTestRuntime();
    const p = {
      ...((): StudioWorkspaceProps => {
        const noop = vi.fn();
        const asyncNoop = vi.fn(async () => {});
        return {
          canvasRef: runtime.canvasRef,
          engineRef: runtime.engineRef as { current: AsciiWebGLEngine | null },
          leftSidebar: { onMediaFile: noop, onToggleWebcam: asyncNoop, onClearMedia: noop, onModelFile: asyncNoop, onResetModel: noop, onSelectClip: noop, onToggleAudioMic: asyncNoop, onAudioFile: asyncNoop, onStopAudio: noop, onConnectMidi: asyncNoop },
          glsl: { compileError: { error: 'bad', line: 1 }, onChangeCode: noop, onUniformChange: noop, onToggleEnabled: noop, onCompileNow: noop },
          nodes: { snapshotGetterRef: { current: null }, restored: null, onContentChange: noop },
          paint: { snapshotGetterRef: { current: null }, restored: null, onContentChange: noop, onSendToGpu: noop },
          inspector: { onReset: noop, onUploadCustomFont: asyncNoop },
          timeline: { onSeek: noop, onAddKeyframe: noop, onLoadPreset: noop },
          projectScenes: {} as StudioWorkspaceProps['projectScenes'],
          onToggleSequence: vi.fn(),
        };
      })(),
    };
    render(<StudioWorkspace {...p} />, { wrapper: wrap(runtime) });
    act(() => runtime.stores.ui.actions.switchWorkspace('glsl'));
    // The lazy GLSL Lab shows the compile error it receives.
    expect((await screen.findAllByText(/bad/, {}, { timeout: 10_000 })).length).toBeGreaterThan(0);
    act(() => runtime.stores.ui.actions.switchWorkspace('nodes'));
    act(() => runtime.stores.ui.actions.switchWorkspace('paint'));
    expect(runtime.stores.ui.store.getState()).toMatchObject({ nodesMounted: true, paintMounted: true });
    // Back to Studio: Node Graph and Paint stay mounted but hidden.
    act(() => runtime.stores.ui.actions.switchWorkspace('studio'));
    expect(document.querySelectorAll('.hidden').length).toBeGreaterThanOrEqual(2);
  });
});

describe('StudioShell', () => {
  it('drag over shows the drop overlay; drop routes the first file; drag leave hides it', () => {
    const runtime = createTestRuntime();
    const onDropFile = vi.fn();
    const view = render(
      <StudioShell
        onDropFile={onDropFile}
        onEnablePendingShader={vi.fn()}
        onDismissPendingShader={vi.fn()}
        autosave={{ buildProject: vi.fn(), paintRevision: 0, nodeGraphRevision: 0, onRestore: vi.fn(() => null) }}
        onToggleRecord={vi.fn()}
        onSaveGlyphProject={vi.fn()}
      >
        <div id="workspace-root" tabIndex={-1} />
      </StudioShell>,
      { wrapper: wrap(runtime) }
    );
    const root = view.container.firstElementChild as HTMLElement;
    const file = new File(['x'], 'a.glyph');
    fireEvent.dragOver(root, { dataTransfer: { types: ['Text'] } });
    expect(runtime.stores.ui.store.getState().globalDragActive).toBe(false);
    fireEvent.dragOver(root, { dataTransfer: { types: ['Files'] } });
    fireEvent.dragOver(root, { dataTransfer: { types: ['Files'] } });
    expect(runtime.stores.ui.store.getState().globalDragActive).toBe(true);
    fireEvent.dragLeave(root);
    expect(runtime.stores.ui.store.getState().globalDragActive).toBe(false);
    fireEvent.drop(root, { dataTransfer: { types: ['Files'], files: [file] } });
    expect(onDropFile).toHaveBeenCalledWith(file);
    fireEvent.drop(root, { dataTransfer: { types: ['Files'], files: [] } });
    expect(onDropFile).toHaveBeenCalledTimes(1);

    // Skip link focuses the workspace when the main region is not laid out (jsdom: no offsetParent).
    fireEvent.click(view.getByText((_, el) => el?.tagName === 'A'));
    expect(document.activeElement?.id).toBe('workspace-root');
    // Zen mode hides the header.
    expect(view.queryByRole('banner')).not.toBeNull();
    act(() => runtime.stores.ui.actions.setZenMode(true));
    expect(view.queryByRole('banner')).toBeNull();
  });
});

describe('useCommandPaletteActions', () => {
  it('every action runs against the stores; toggles read the config at call time', () => {
    const runtime = createTestRuntime();
    const handlers = { saveGlyphProject: vi.fn(), resetAll: vi.fn(), applyTemplate: vi.fn(), activeTemplateId: null };
    const { result } = renderHook(() => useCommandPaletteActions(runtime.stores, handlers), { wrapper: wrap(runtime) });
    const byId = (id: string) => result.current.find((a) => a.id === id)!;
    const run = (id: string) => act(() => byId(id).onSelect());

    run('ws_nodes');
    expect(runtime.stores.ui.store.getState().workspaceMode).toBe('nodes');
    run('ws_paint');
    run('ws_glsl');
    run('ws_studio');
    run('proj_assets');
    run('proj_templates');
    run('proj_gallery');
    run('proj_export');
    expect(runtime.stores.ui.store.getState()).toMatchObject({ assetLibraryOpen: true, templatesOpen: true, exportOpen: true });
    expect(runtime.stores.gallery.store.getState().open).toBe(true);
    run('proj_save');
    run('fx_reset');
    expect(handlers.saveGlyphProject).toHaveBeenCalled();
    expect(handlers.resetAll).toHaveBeenCalled();

    const split = runtime.latestConfig().splitView;
    run('fx_split');
    run('fx_loop');
    run('fx_overlay');
    expect(runtime.latestConfig().splitView).toBe(!split);
    expect(byId('fx_split').active).toBe(!split);
    const telemetryShown = runtime.stores.ui.store.getState().showTelemetry;
    run('fx_zen');
    run('fx_telemetry');
    expect(runtime.stores.ui.store.getState()).toMatchObject({ zenMode: true, showTelemetry: !telemetryShown });
    run('fx_undo');
    run('fx_redo');

    const style = result.current.find((a) => a.category === 'style')!;
    act(() => style.onSelect());
    expect(runtime.latestConfig().renderStyle).toBe(style.id.replace('style_', ''));
    act(() => runtime.stores.ui.actions.switchWorkspace('nodes'));
    const scene = result.current.find((a) => a.category === 'scene')!;
    act(() => scene.onSelect());
    expect(runtime.latestConfig().scene).toBe(scene.id.replace('scene_', ''));
    expect(runtime.stores.ui.store.getState().workspaceMode).toBe('studio');
    const tpl = result.current.find((a) => a.category === 'template')!;
    act(() => tpl.onSelect());
    expect(handlers.applyTemplate).toHaveBeenCalled();
    expect(byId('lang_switch')).toBeTruthy();
  });

  it('the telemetry subtitle follows the engine only while the palette is open', () => {
    const runtime = createTestRuntime();
    const handlers = { saveGlyphProject: vi.fn(), resetAll: vi.fn(), applyTemplate: vi.fn(), activeTemplateId: 'x' };
    const { result } = renderHook(() => useCommandPaletteActions(runtime.stores, handlers), { wrapper: wrap(runtime) });
    const subtitle = () => result.current.find((a) => a.id === 'fx_telemetry')!.subtitle;
    const tel = { fps: 12, frameMs: 1, passes: 3, width: 1, height: 1, vramMb: 1, pausedOffscreen: false };
    act(() => runtime.stores.telemetry.actions.setTelemetry(tel));
    const closed = subtitle();
    act(() => runtime.stores.ui.actions.setCommandPaletteOpen(true));
    act(() => runtime.stores.telemetry.actions.setTelemetry({ ...tel, fps: 48 }));
    expect(subtitle()).not.toBe(closed);
    expect(subtitle()).toContain('48');
  });
});

describe('command palette preload (lazy chunk)', () => {
  it('whenIdle uses requestIdleCallback when present, a timeout otherwise, and both can be cancelled', () => {
    const ric = vi.fn(() => 7);
    const cic = vi.fn();
    const w = window as unknown as Record<string, unknown>;
    const saved = [w.requestIdleCallback, w.cancelIdleCallback];
    w.requestIdleCallback = ric;
    w.cancelIdleCallback = cic;
    const job = vi.fn();
    whenIdle(job)();
    expect(ric).toHaveBeenCalledWith(job, { timeout: 3000 });
    expect(cic).toHaveBeenCalledWith(7);
    w.requestIdleCallback = undefined;
    vi.useFakeTimers();
    const cancel = whenIdle(job);
    vi.advanceTimersByTime(1500);
    expect(job).toHaveBeenCalledTimes(1);
    cancel();
    vi.useRealTimers();
    [w.requestIdleCallback, w.cancelIdleCallback] = saved;
  });

  it('the chunk is fetched once and shared with the lazy component', async () => {
    const first = preloadCommandPalette();
    expect(preloadCommandPalette()).toBe(first);
    const mod = await first;
    expect(typeof mod.CommandPaletteContainer).toBe('function');
  });

  it('preloadExportModal fetches the ExportModal chunk once and shares the promise', async () => {
    const first = preloadExportModal();
    expect(preloadExportModal()).toBe(first);
    const mod = await first;
    expect(typeof mod.ExportModal).toBe('function');
  });
});
