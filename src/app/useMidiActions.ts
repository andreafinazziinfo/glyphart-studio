import { useCallback, useEffect } from 'react';
import { MidiEngine } from '../engine/MidiEngine';
import { t } from '../i18n/i18n';
import type { MidiTargetParam } from '../types/studio';
import type { StudioRuntime } from './useStudioRuntime';

/** Value range each MIDI CC (0..127) is mapped to, per target parameter. */
export const MIDI_RANGES: Record<MidiTargetParam, [number, number]> = {
  speed: [0.1, 2.5],
  intensity: [0.3, 2.0],
  scale: [0.5, 2.0],
  bloom: [0, 1],
  trails: [0, 0.92],
  glitch: [0, 1],
  rgbSplit: [0, 1],
  cellSize: [6, 18],
  waveWarp: [0, 1],
  kaleidoscope: [0, 10],
  overlayOpacity: [0, 1],
};

export interface MidiActions {
  onConnectMidi: () => Promise<void>;
  onStartMidiLearn: (target: MidiTargetParam) => void;
  onCancelMidiLearn: () => void;
  onRemoveMidiMapping: (id: string) => void;
}

/**
 * WebMIDI live VJ domain of `App` (TD-001, Piano v9 M2). The `MidiEngine` is created on the first
 * connect and kept in a ref; connection, inputs, mappings and the learn target live in the MIDI
 * slice (read by the left panel only). CC changes skip the undo history, as before.
 */
export function useMidiActions(runtime: StudioRuntime): MidiActions {
  const { stores, midiEngineRef, updateConfig, showToast } = runtime;
  const midiState = stores.midi.actions;
  const { setConfig } = stores.config.actions;

  // Dispose the MIDI engine on unmount
  useEffect(() => () => midiEngineRef.current?.dispose(), [midiEngineRef]);

  const onConnectMidi = useCallback(async () => {
    if (!midiEngineRef.current) {
      const midi = new MidiEngine();
      midi.onParamChange = (target, value) => {
        if (target === 'overlayOpacity') {
          setConfig((prev) => ({ ...prev, overlay: { ...prev.overlay, opacity: value } }));
        } else if (target === 'cellSize' || target === 'kaleidoscope') {
          updateConfig({ [target]: Math.round(value) }, false);
        } else {
          updateConfig({ [target]: value }, false);
        }
      };
      midi.onLearnComplete = (mapping) => {
        midiState.setLearningTarget(null);
        midiState.setMappings(midi.getMappings());
        showToast(t('app.midiMapped', { cc: String(mapping.cc), target: mapping.target }));
      };
      midi.onDevicesChange = (inputs) => midiState.setInputs(inputs);
      midiEngineRef.current = midi;
    }
    const res = await midiEngineRef.current.connect();
    if (res.ok) {
      midiState.setConnected(true);
      midiState.setInputs(res.inputs);
      showToast(
        res.inputs.length > 0
          ? t('app.midiConnected', { count: res.inputs.length })
          : t('app.midiActive')
      );
    } else {
      showToast(res.error ?? t('app.midiUnsupported'));
    }
  }, [updateConfig, setConfig, showToast, midiState, midiEngineRef]);

  const onStartMidiLearn = useCallback(
    (target: MidiTargetParam) => {
      const midi = midiEngineRef.current;
      if (!midi) return;
      const [min, max] = MIDI_RANGES[target];
      midi.startLearn(target, min, max);
      midiState.setLearningTarget(target);
      showToast(t('app.midiLearn', { target }));
    },
    [showToast, midiState, midiEngineRef]
  );

  const onCancelMidiLearn = useCallback(() => {
    midiEngineRef.current?.cancelLearn();
    midiState.setLearningTarget(null);
  }, [midiState, midiEngineRef]);

  const onRemoveMidiMapping = useCallback(
    (id: string) => {
      const midi = midiEngineRef.current;
      if (!midi) return;
      midi.removeMapping(id);
      midiState.setMappings(midi.getMappings());
    },
    [midiState, midiEngineRef]
  );

  return { onConnectMidi, onStartMidiLearn, onCancelMidiLearn, onRemoveMidiMapping };
}
