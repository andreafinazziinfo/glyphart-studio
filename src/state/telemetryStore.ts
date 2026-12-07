import type { GpuTelemetry } from '../types/studio';
import { createStore, fieldSetter, type Store } from './createStore';

/**
 * Engine telemetry (TD-001 step 2, ADR-008): fps every 500 ms and GPU telemetry every 400 ms while
 * the engine plays. Only the HUD subscribes (header FPS badge, telemetry overlay, command palette
 * while open), so these reports no longer re-render the whole `App`.
 */
export interface TelemetryState {
  fps: number;
  telemetry: GpuTelemetry;
}

export function initialTelemetryState(): TelemetryState {
  return {
    fps: 60,
    telemetry: {
      fps: 60,
      frameMs: 16.6,
      passes: 5,
      width: 1280,
      height: 720,
      vramMb: 18,
      pausedOffscreen: false,
    },
  };
}

export interface TelemetrySlice {
  store: Store<TelemetryState>;
  actions: {
    /** Stable callbacks handed to the engine constructor. */
    setFps: (fps: number) => void;
    setTelemetry: (telemetry: GpuTelemetry) => void;
  };
}

export function createTelemetrySlice(): TelemetrySlice {
  const store = createStore(initialTelemetryState());
  return {
    store,
    actions: {
      setFps: fieldSetter(store, 'fps'),
      setTelemetry: fieldSetter(store, 'telemetry'),
    },
  };
}
