// @vitest-environment jsdom
/**
 * Pins the effect order that keeps engine calls unchanged after the App split (Piano v9 M2,
 * ADR-008 step 4): `EngineHost` is App's first child, so the engine exists before the effects of
 * the sibling containers and of App's own hooks (automation bridge) run. Moving `EngineHost` after
 * the containers, or back into a hook of App, fails this test.
 */
import { describe, expect, it, vi } from 'vitest';
import { render, waitFor } from '@testing-library/react';
import { useEffect } from 'react';

const order = vi.hoisted(() => [] as string[]);

vi.mock('../engine/AsciiWebGLEngine', async () => {
  const { createAutoMockClass: make } = await import('./helpers/engineMocks');
  const base = make({
    compileCustomShader: () => ({ ok: true, error: null, line: null }),
    getOrbit: () => ({ yaw: 0, pitch: 0 }),
    getSimTime: () => 0,
  });
  class LoggingEngine extends base.AutoMock {
    constructor(...args: unknown[]) {
      super(...args);
      order.push('engine created');
    }
  }
  return { AsciiWebGLEngine: LoggingEngine };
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

/** Wraps a container so its mount effect is logged (children effects run before the parent's). */
function logged<P extends object>(name: string, Real: (props: P) => React.ReactNode) {
  return function Logged(props: P) {
    useEffect(() => {
      order.push(`${name} effect`);
    }, []);
    return <>{Real(props)}</>;
  };
}
vi.mock('../components/StudioWorkspace', async (importOriginal) => {
  const real = await importOriginal<typeof import('../components/StudioWorkspace')>();
  return { ...real, StudioWorkspace: logged('workspace', real.StudioWorkspace) };
});
vi.mock('../components/StudioModals', async (importOriginal) => {
  const real = await importOriginal<typeof import('../components/StudioModals')>();
  return { ...real, StudioModals: logged('modals', real.StudioModals) };
});
vi.mock('../components/StudioShell', async (importOriginal) => {
  const real = await importOriginal<typeof import('../components/StudioShell')>();
  return { ...real, StudioShell: logged('shell', real.StudioShell) };
});
vi.mock('../hooks/useAiBridge', async (importOriginal) => {
  const real = await importOriginal<typeof import('../hooks/useAiBridge')>();
  return {
    useAiBridge: (hooks: Parameters<typeof real.useAiBridge>[0]) => {
      useEffect(() => {
        order.push('App hook effect');
      }, []);
      real.useAiBridge(hooks);
    },
  };
});

import App from '../App';

describe('EngineHost effect order', () => {
  it('creates the engine before the containers and App hooks run their effects', async () => {
    render(<App />);
    await waitFor(() => expect(order).toContain('App hook effect'));
    expect(order.slice(0, 5)).toEqual([
      'engine created',
      'workspace effect',
      'modals effect',
      'shell effect',
      'App hook effect',
    ]);
  });
});
