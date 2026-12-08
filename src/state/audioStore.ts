import type { AudioTelemetry } from '../types/studio';
import { createStore, fieldSetter, type ReadableStore, type Store } from './createStore';

export type AudioMode = 'off' | 'mic' | 'file';

/**
 * Audio-reactive input (TD-001 step 3, ADR-008). Formerly four `useState` in `App`.
 *
 * Two fields change continuously while audio is on and must never re-render `App`:
 * - `level`: pushed by the engine every third frame (~20/s);
 * - `telemetry` (BPM, beat, spectrum, transport): polled every 85 ms (~12/s).
 * Only the meters subscribe to them (left panel, timeline spectrum, Node Graph through a ref).
 */
export interface AudioState {
  mode: AudioMode;
  label: string | null;
  /** 0..1 RMS level of the current input. */
  level: number;
  telemetry: AudioTelemetry | null;
}

export function initialAudioState(): AudioState {
  return { mode: 'off', label: null, level: 0, telemetry: null };
}

/** Read-only view of the level for components that only need to follow it (meters). */
export type AudioLevelStore = ReadableStore<AudioState>;

export const selectAudioLevel = (s: AudioState) => s.level;

export function createAudioActions(store: Store<AudioState>) {
  return {
    /** Stable callback handed to the engine constructor. */
    setLevel: fieldSetter(store, 'level'),
    setTelemetry: fieldSetter(store, 'telemetry'),
    setLabel: fieldSetter(store, 'label'),
    /** An input started (`label` from the audio engine). */
    started(mode: Exclude<AudioMode, 'off'>, label: string | null) {
      store.setState({ mode, label });
    },
    /** The microphone was toggled off: mode and label reset, the last level/telemetry stay. */
    micStopped() {
      store.setState({ mode: 'off', label: null });
    },
    /** Every input stopped: back to the initial state. */
    reset() {
      store.setState(initialAudioState());
    },
  };
}

export type AudioActions = ReturnType<typeof createAudioActions>;

export interface AudioSlice {
  store: Store<AudioState>;
  actions: AudioActions;
}

export function createAudioSlice(initial: AudioState = initialAudioState()): AudioSlice {
  const store = createStore(initial);
  return { store, actions: createAudioActions(store) };
}
