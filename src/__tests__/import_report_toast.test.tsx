// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useProjectIO } from '../app/useProjectIO';
import { DEFAULT_CONFIG } from '../data/presets';
import { createFakeEngine, createTestRuntime } from './helpers/studioRuntime';

function setup() {
  const runtime = createTestRuntime(createFakeEngine());
  const hook = renderHook(() => useProjectIO(runtime, { compileAppliedShader: vi.fn() } as never));
  return { runtime, io: () => hook.result.current };
}

const project = (config: Record<string, unknown>) =>
  JSON.stringify({ format: 'glyphart-project', version: 1, name: 'p', config });

describe('loadGlyphRaw import report (TD-049 d)', () => {
  it('names the ignored fields in the toast, and still applies the sanitized config', () => {
    const { runtime, io } = setup();
    let err: string | null = 'x';
    act(() => {
      err = io().loadGlyphRaw(project({ ...DEFAULT_CONFIG, scene: 'bogus_scene', mystery: 1 }));
    });
    expect(err).toBeNull();
    const [message] = runtime.toast.mock.calls.at(-1)!;
    expect(message).toContain('scene');
    expect(message).toContain('mystery');
    expect(runtime.stores.config.store.getState().config.scene).toBe(DEFAULT_CONFIG.scene);
  });

  it('keeps the plain toast when nothing was ignored', () => {
    const { runtime, io } = setup();
    act(() => {
      io().loadGlyphRaw(project({ ...DEFAULT_CONFIG }));
    });
    const [message] = runtime.toast.mock.calls.at(-1)!;
    expect(message).not.toMatch(/mystery|ignor/i);
  });
});
