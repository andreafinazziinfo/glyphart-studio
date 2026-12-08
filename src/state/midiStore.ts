import type { MidiMapping, MidiTargetParam } from '../types/studio';
import { createStore, fieldSetter, type Store } from './createStore';

/**
 * WebMIDI controller state shown in the left panel (TD-001 step 3, ADR-008). Formerly four
 * `useState` in `App`; the `MidiEngine` instance stays in an `App` ref (not state).
 */
export interface MidiState {
  connected: boolean;
  inputs: string[];
  mappings: MidiMapping[];
  /** Parameter waiting for a knob/fader move in MIDI Learn, or null. */
  learningTarget: MidiTargetParam | null;
}

export function initialMidiState(): MidiState {
  return { connected: false, inputs: [], mappings: [], learningTarget: null };
}

export function createMidiActions(store: Store<MidiState>) {
  return {
    setConnected: fieldSetter(store, 'connected'),
    setInputs: fieldSetter(store, 'inputs'),
    setMappings: fieldSetter(store, 'mappings'),
    setLearningTarget: fieldSetter(store, 'learningTarget'),
  };
}

export type MidiActions = ReturnType<typeof createMidiActions>;

export interface MidiSlice {
  store: Store<MidiState>;
  actions: MidiActions;
}

export function createMidiSlice(initial: MidiState = initialMidiState()): MidiSlice {
  const store = createStore(initial);
  return { store, actions: createMidiActions(store) };
}
