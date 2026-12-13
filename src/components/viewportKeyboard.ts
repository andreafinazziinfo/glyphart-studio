import { useCallback, useState, type KeyboardEvent as ReactKeyboardEvent, type MutableRefObject } from 'react';
import { DEFAULT_CONFIG } from '../data/presets';
import type { AsciiWebGLEngine } from '../engine/AsciiWebGLEngine';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion';
import { t } from '../i18n/i18n';
import { useAppStores } from '../state/appStores';

export const VIEWPORT_KEYS_HINT_ID = 'viewport-keys-hint';

/** Radians per key press (the pointer drag uses 0.0085 / 0.0065 per pixel); Shift multiplies it. */
export const ORBIT_KEY_STEP = { yaw: 0.12, pitch: 0.09 } as const;
export const ORBIT_KEY_SHIFT_FACTOR = 3;
export const ZOOM_KEY_STEP = 0.1;
/** Same range as the "Scale / 3D zoom" slider of the inspector. */
export const ZOOM_MIN = 0.5;
export const ZOOM_MAX = 2.0;

export type ViewportKeyAction =
  | { kind: 'orbit'; dYaw: number; dPitch: number }
  | { kind: 'zoom'; dir: 1 | -1 }
  | { kind: 'reset' };

type KeyLike = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>;

/**
 * Pure key map of the focused 3D viewport. Arrows orbit (same direction as the pointer drag:
 * Right = +yaw, Down = +pitch), `+`/`=`/PageUp zoom in, `-`/`_`/PageDown zoom out, Home resets.
 * Any Ctrl/Meta/Alt chord returns null so browser and app shortcuts (Ctrl+K, Ctrl+S, Alt+Arrow...) are untouched.
 */
export function resolveViewportKey(e: KeyLike): ViewportKeyAction | null {
  if (e.ctrlKey || e.metaKey || e.altKey) return null;
  const f = e.shiftKey ? ORBIT_KEY_SHIFT_FACTOR : 1;
  switch (e.key) {
    case 'ArrowLeft':
      return { kind: 'orbit', dYaw: -ORBIT_KEY_STEP.yaw * f, dPitch: 0 };
    case 'ArrowRight':
      return { kind: 'orbit', dYaw: ORBIT_KEY_STEP.yaw * f, dPitch: 0 };
    case 'ArrowUp':
      return { kind: 'orbit', dYaw: 0, dPitch: -ORBIT_KEY_STEP.pitch * f };
    case 'ArrowDown':
      return { kind: 'orbit', dYaw: 0, dPitch: ORBIT_KEY_STEP.pitch * f };
    case '+':
    case '=':
    case 'PageUp':
      return { kind: 'zoom', dir: 1 };
    case '-':
    case '_':
    case 'PageDown':
      return { kind: 'zoom', dir: -1 };
    case 'Home':
      return { kind: 'reset' };
    default:
      return null;
  }
}

/** Clamps a zoom value to the slider range, rounded to the 0.05 slider step. */
export function nextZoom(current: number, dir: 1 | -1): number {
  const next = Math.round((current + dir * ZOOM_KEY_STEP) / 0.05) * 0.05;
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, Number(next.toFixed(2))));
}

const toDeg = (rad: number) => Math.round((rad * 180) / Math.PI);

/** Screen reader text after a key action (polite live region next to the canvas). */
export function describeViewport(orbit: { yaw: number; pitch: number }, zoom: number): string {
  return t('viewport.keyStatus', { yaw: String(toDeg(orbit.yaw)), pitch: String(toDeg(orbit.pitch)), zoom: String(Math.round(zoom * 100)) });
}

/**
 * Keyboard orbit/zoom of the canvas (WCAG 2.1.1). Only reacts to keys whose target is the canvas itself,
 * so inputs, the command palette and dialogs never lose a key. With `prefers-reduced-motion` the orbit
 * is applied at once (`setOrbit` skips the damped easing of `addOrbitDelta`).
 */
export function useViewportKeyboard(
  engineRef: MutableRefObject<AsciiWebGLEngine | null>,
  interactive: boolean
) {
  const stores = useAppStores();
  const reduced = usePrefersReducedMotion();
  const [announcement, setAnnouncement] = useState('');

  const onKeyDown = useCallback(
    (e: ReactKeyboardEvent<HTMLCanvasElement>) => {
      if (e.defaultPrevented || e.target !== e.currentTarget || !interactive) return;
      const action = resolveViewportKey(e);
      const engine = engineRef.current;
      if (!action || !engine) return;
      e.preventDefault();
      const config = stores.config.actions;
      let zoom = stores.config.store.getState().config.scale;
      if (action.kind === 'reset') {
        if (reduced) engine.setOrbit(0, 0);
        else engine.resetOrbit();
        zoom = DEFAULT_CONFIG.scale;
        config.update({ scale: zoom }, false);
      } else if (action.kind === 'zoom') {
        zoom = nextZoom(zoom, action.dir);
        config.update({ scale: zoom }, false);
      } else {
        engine.addOrbitDelta(action.dYaw, action.dPitch);
        if (reduced) {
          const o = engine.getOrbit();
          engine.setOrbit(o.yaw, o.pitch);
        }
      }
      const orbit = engine.getOrbit();
      stores.timeline.actions.setOrbitReadout(orbit);
      setAnnouncement(action.kind === 'reset' ? t('viewport.keyReset') : describeViewport(orbit, zoom));
    },
    [engineRef, interactive, reduced, stores]
  );

  return { onKeyDown, announcement };
}
