import { describe, expect, it } from 'vitest';
import { createMidiSlice } from '../state/midiStore';

describe('MIDI slice (TD-001 step 3)', () => {
  it('starts disconnected and sets each field', () => {
    const m = createMidiSlice();
    expect(m.store.getState()).toEqual({ connected: false, inputs: [], mappings: [], learningTarget: null });
    m.actions.setConnected(true);
    m.actions.setInputs(['nanoKONTROL2']);
    m.actions.setLearningTarget('bloom');
    m.actions.setMappings([{ id: 'm1', cc: 7, channel: 0, target: 'bloom', min: 0, max: 1 } as never]);
    expect(m.store.getState()).toMatchObject({ connected: true, inputs: ['nanoKONTROL2'], learningTarget: 'bloom' });
    expect(m.store.getState().mappings).toHaveLength(1);
  });
});
