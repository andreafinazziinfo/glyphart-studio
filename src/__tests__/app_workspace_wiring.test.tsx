// @vitest-environment jsdom
/**
 * Wiring of StudioWorkspace (Piano v9 M2): the panels receive the handlers App passes, the async
 * ones run through `runAsync` (a rejection is logged, never unhandled), and the panel-local
 * callbacks (back to Studio, open GLSL Lab, clear font) act on the stores. Panels are replaced by
 * prop-capturing stubs: their own behaviour is covered by their own suites.
 */
import { describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { createTestRuntime } from './helpers/studioRuntime';

const captured = vi.hoisted(() => ({} as Record<string, Record<string, unknown>>));
function stub(name: string) {
  return (props: Record<string, unknown>) => {
    captured[name] = props;
    return <div data-testid={`stub-${name}`} />;
  };
}
vi.mock('../components/StudioLeftSidebar', () => ({ StudioLeftSidebar: stub('left') }));
vi.mock('../components/RightInspector', () => ({ RightInspector: stub('inspector') }));
vi.mock('../components/NodeGraphEditor', () => ({ NodeGraphEditor: stub('nodes') }));
vi.mock('../components/AsciiPaintStudio', () => ({ AsciiPaintStudio: stub('paint') }));
vi.mock('../components/GlslLabEditor', () => ({ GlslLabEditor: stub('glsl') }));
vi.mock('../components/StudioTimelineDock', () => ({ StudioTimelineDock: stub('dock') }));

import { StudioWorkspace, type StudioWorkspaceProps } from '../components/StudioWorkspace';
import { AppStoresContext } from '../state/appStores';
import type { AsciiWebGLEngine } from '../engine/AsciiWebGLEngine';

type Fn = (...args: unknown[]) => unknown;

describe('StudioWorkspace wiring', () => {
  it('passes the handlers through and runs the async ones with runAsync', async () => {
    const runtime = createTestRuntime();
    const failing = vi.fn(async () => Promise.reject(new Error('boom')));
    const ok = vi.fn(async () => undefined);
    const props: StudioWorkspaceProps = {
      canvasRef: runtime.canvasRef,
      engineRef: runtime.engineRef as { current: AsciiWebGLEngine | null },
      leftSidebar: {
        onMediaFile: vi.fn(),
        onToggleWebcam: failing,
        onClearMedia: vi.fn(),
        onModelFile: ok,
        onResetModel: vi.fn(),
        onSelectClip: vi.fn(),
        onToggleAudioMic: ok,
        onAudioFile: ok,
        onStopAudio: vi.fn(),
        onConnectMidi: ok,
      },
      glsl: { compileError: null, onChangeCode: vi.fn(), onUniformChange: vi.fn(), onToggleEnabled: vi.fn(), onCompileNow: vi.fn() },
      nodes: { snapshotGetterRef: { current: null }, restored: null, onContentChange: vi.fn() },
      paint: { snapshotGetterRef: { current: null }, restored: null, onContentChange: vi.fn(), onSendToGpu: vi.fn() },
      inspector: { onReset: vi.fn(), onUploadCustomFont: failing },
      timeline: { onSeek: vi.fn(), onAddKeyframe: vi.fn(), onLoadPreset: vi.fn() },
      projectScenes: {} as StudioWorkspaceProps['projectScenes'],
      onToggleSequence: vi.fn(),
    };
    const wrapper = ({ children }: { children: ReactNode }) => (
      <AppStoresContext.Provider value={runtime.stores}>{children}</AppStoresContext.Provider>
    );
    render(<StudioWorkspace {...props} />, { wrapper });

    const left = captured.left;
    const file = new File(['x'], 'x.bin');
    (left.onToggleWebcam as Fn)();
    (left.onModelFile as Fn)(file);
    (left.onToggleAudioMic as Fn)();
    (left.onAudioFile as Fn)(file);
    (left.onConnectMidi as Fn)();
    expect(failing).toHaveBeenCalledTimes(1);
    expect(ok).toHaveBeenCalledTimes(4);
    expect(left.onChange).toBe(runtime.stores.config.actions.update);

    const inspector = captured.inspector;
    (inspector.onUploadCustomFont as Fn)(file);
    expect(failing).toHaveBeenCalledTimes(2);
    act(() => runtime.updateConfig({ customFontName: 'X' }));
    act(() => {
      (inspector.onClearCustomFont as Fn)();
    });
    expect(runtime.latestConfig().customFontName).toBeNull();
    act(() => {
      (inspector.onOpenGlslLab as Fn)();
    });
    expect(runtime.stores.ui.store.getState().workspaceMode).toBe('glsl');

    await screen.findByTestId('stub-glsl');
    act(() => {
      (captured.glsl.onBackToStudio as Fn)();
    });
    expect(runtime.stores.ui.store.getState().workspaceMode).toBe('studio');

    act(() => runtime.stores.ui.actions.switchWorkspace('paint'));
    await screen.findByTestId('stub-paint');
    expect(captured.paint.isActive).toBe(true);
    act(() => {
      (captured.paint.onBackToStudio as Fn)();
    });
    expect(runtime.stores.ui.store.getState().workspaceMode).toBe('studio');

    act(() => runtime.stores.ui.actions.switchWorkspace('nodes'));
    await screen.findByTestId('stub-nodes');
    expect(captured.nodes.isActive).toBe(true);
    expect(captured.nodes.onChange).toBe(runtime.stores.config.actions.update);
    // Rejections were logged by runAsync, not left unhandled.
    await new Promise((r) => setTimeout(r, 0));
  });
});
