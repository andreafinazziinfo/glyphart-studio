// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  nextZoom,
  resolveViewportKey,
  ORBIT_KEY_SHIFT_FACTOR,
  ORBIT_KEY_STEP,
  useViewportKeyboard,
  VIEWPORT_KEYS_HINT_ID,
} from '../components/viewportKeyboard';
import { AppStoresContext, createAppStores } from '../state/appStores';
import { DEFAULT_CONFIG } from '../data/presets';
import type { AsciiWebGLEngine } from '../engine/AsciiWebGLEngine';

const key = (k: string, extra: Partial<KeyboardEvent> = {}) =>
  ({ key: k, ctrlKey: false, metaKey: false, altKey: false, shiftKey: false, ...extra }) as KeyboardEvent;

afterEach(() => vi.unstubAllGlobals());

describe('resolveViewportKey', () => {
  it('maps arrows to orbit, +/-/PageUp/PageDown to zoom and Home to reset', () => {
    expect(resolveViewportKey(key('ArrowRight'))).toEqual({ kind: 'orbit', dYaw: ORBIT_KEY_STEP.yaw, dPitch: 0 });
    expect(resolveViewportKey(key('ArrowLeft'))).toEqual({ kind: 'orbit', dYaw: -ORBIT_KEY_STEP.yaw, dPitch: 0 });
    expect(resolveViewportKey(key('ArrowDown'))).toEqual({ kind: 'orbit', dYaw: 0, dPitch: ORBIT_KEY_STEP.pitch });
    expect(resolveViewportKey(key('ArrowUp'))).toEqual({ kind: 'orbit', dYaw: 0, dPitch: -ORBIT_KEY_STEP.pitch });
    for (const k of ['+', '=', 'PageUp']) expect(resolveViewportKey(key(k))).toEqual({ kind: 'zoom', dir: 1 });
    for (const k of ['-', '_', 'PageDown']) expect(resolveViewportKey(key(k))).toEqual({ kind: 'zoom', dir: -1 });
    expect(resolveViewportKey(key('Home'))).toEqual({ kind: 'reset' });
  });

  it('Shift enlarges the orbit step; Ctrl/Meta/Alt chords and other keys are never handled', () => {
    expect(resolveViewportKey(key('ArrowRight', { shiftKey: true }))).toEqual({
      kind: 'orbit',
      dYaw: ORBIT_KEY_STEP.yaw * ORBIT_KEY_SHIFT_FACTOR,
      dPitch: 0,
    });
    for (const mod of ['ctrlKey', 'metaKey', 'altKey'] as const) {
      expect(resolveViewportKey(key('ArrowLeft', { [mod]: true }))).toBeNull();
      expect(resolveViewportKey(key('-', { [mod]: true }))).toBeNull();
    }
    for (const k of ['k', 's', ' ', 'Tab', 'Escape', 'Enter', '1', 'h']) expect(resolveViewportKey(key(k))).toBeNull();
  });

  it('zoom stays inside the slider range', () => {
    expect(nextZoom(1, 1)).toBe(1.1);
    expect(nextZoom(2, 1)).toBe(2);
    expect(nextZoom(0.5, -1)).toBe(0.5);
  });
});

describe('useViewportKeyboard', () => {
  function setup(opts: { interactive?: boolean; reduced?: boolean } = {}) {
    vi.stubGlobal('matchMedia', (q: string) => ({
      matches: Boolean(opts.reduced) && q.includes('reduce'),
      media: q,
      addEventListener: () => {},
      removeEventListener: () => {},
    }));
    const stores = createAppStores();
    let orbit = { yaw: 0, pitch: 0 };
    const engine = {
      addOrbitDelta: vi.fn((y: number, p: number) => {
        orbit = { yaw: orbit.yaw + y, pitch: orbit.pitch + p };
      }),
      setOrbit: vi.fn((y: number, p: number) => {
        orbit = { yaw: y, pitch: p };
      }),
      resetOrbit: vi.fn(() => {
        orbit = { yaw: 0, pitch: 0 };
      }),
      getOrbit: vi.fn(() => orbit),
    };
    const engineRef = { current: engine as unknown as AsciiWebGLEngine };
    function Harness() {
      const kb = useViewportKeyboard(engineRef, opts.interactive ?? true);
      return (
        <AppStoresContext.Provider value={stores}>
          <canvas data-testid="cv" tabIndex={0} onKeyDown={kb.onKeyDown} aria-describedby={VIEWPORT_KEYS_HINT_ID} />
          <input data-testid="in" />
          <div role="status">{kb.announcement}</div>
        </AppStoresContext.Provider>
      );
    }
    render(
      <AppStoresContext.Provider value={stores}>
        <Harness />
      </AppStoresContext.Provider>
    );
    return { stores, engine };
  }

  it('orbits with the arrows, announces the new view and prevents the default scroll', () => {
    const { engine, stores } = setup();
    const cv = screen.getByTestId('cv');
    expect(fireEvent.keyDown(cv, { key: 'ArrowRight' })).toBe(false);
    expect(engine.addOrbitDelta).toHaveBeenCalledWith(ORBIT_KEY_STEP.yaw, 0);
    expect(engine.setOrbit).not.toHaveBeenCalled();
    expect(stores.timeline.store.getState().orbitReadout.yaw).toBeCloseTo(ORBIT_KEY_STEP.yaw);
    expect(screen.getByRole('status')).toHaveTextContent(/7°/);
  });

  it('zooms through config.scale (no history entry) and Home resets orbit and zoom', () => {
    const { engine, stores } = setup();
    const cv = screen.getByTestId('cv');
    fireEvent.keyDown(cv, { key: '+' });
    expect(stores.config.store.getState().config.scale).toBeCloseTo(DEFAULT_CONFIG.scale + 0.1);
    fireEvent.keyDown(cv, { key: 'PageDown' });
    fireEvent.keyDown(cv, { key: 'PageDown' });
    expect(stores.config.store.getState().config.scale).toBeCloseTo(DEFAULT_CONFIG.scale - 0.1);
    fireEvent.keyDown(cv, { key: 'Home' });
    expect(engine.resetOrbit).toHaveBeenCalled();
    expect(stores.config.store.getState().config.scale).toBe(DEFAULT_CONFIG.scale);
  });

  it('with prefers-reduced-motion the view is set at once (no damped easing)', () => {
    const { engine } = setup({ reduced: true });
    const cv = screen.getByTestId('cv');
    fireEvent.keyDown(cv, { key: 'ArrowDown' });
    expect(engine.setOrbit).toHaveBeenCalledWith(0, ORBIT_KEY_STEP.pitch);
    fireEvent.keyDown(cv, { key: 'Home' });
    expect(engine.setOrbit).toHaveBeenLastCalledWith(0, 0);
    expect(engine.resetOrbit).not.toHaveBeenCalled();
  });

  it('does not steal keys: bubbling from another element, modified chords, non-interactive scenes', () => {
    const { engine } = setup();
    const cv = screen.getByTestId('cv');
    // The handler is on the canvas only; a key typed in an input never reaches it.
    expect(fireEvent.keyDown(screen.getByTestId('in'), { key: 'ArrowLeft' })).toBe(true);
    expect(fireEvent.keyDown(cv, { key: 'k', ctrlKey: true })).toBe(true);
    expect(fireEvent.keyDown(cv, { key: 'ArrowLeft', altKey: true })).toBe(true);
    expect(engine.addOrbitDelta).not.toHaveBeenCalled();
  });

  it('ignores keys when the scene is not interactive', () => {
    const { engine } = setup({ interactive: false });
    expect(fireEvent.keyDown(screen.getByTestId('cv'), { key: 'ArrowLeft' })).toBe(true);
    expect(engine.addOrbitDelta).not.toHaveBeenCalled();
  });
});
