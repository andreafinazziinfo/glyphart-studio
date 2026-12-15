/**
 * Pure Browser WebMIDI API Engine for GlyphArt Studio.
 * Zero external dependencies. Supports MIDI Control Change (CC) knob/fader mapping,
 * Note On velocity trigger pulses, live MIDI Learn, hot-plug device detection,
 * and clean listener teardown.
 */

import type { MidiMapping, MidiTargetParam } from '../types/studio';
import { logger } from '../utils/logger';

const log = logger.scope('midi');

interface PendingLearnState {
  target: MidiTargetParam;
  min: number;
  max: number;
}

export interface MidiConnectResult {
  ok: boolean;
  inputs: string[];
  error?: string;
}

const MIDI_NOTE_OFF = 0x80;
const MIDI_NOTE_ON = 0x90;
const MIDI_CONTROL_CHANGE = 0xb0;

function formatMidiError(err: unknown, fallback: string): string {
  if (err instanceof DOMException) {
    if (err.name === 'SecurityError') return 'WebMIDI access denied by browser permissions or insecure context.';
    if (err.name === 'NotSupportedError') return 'WebMIDI API is not supported in this browser.';
    return err.message ? `${err.name}: ${err.message}` : err.name;
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  if (typeof err === 'string' && err.trim().length > 0) {
    return err;
  }
  return fallback;
}

function getInputDisplayName(input: MIDIInput, index: number): string {
  const name = input.name?.trim();
  if (name) return name;
  const manufacturer = input.manufacturer?.trim();
  if (manufacturer) return `${manufacturer} MIDI ${index + 1}`;
  return input.id || `MIDI Input ${index + 1}`;
}

export class MidiEngine {
  private midiAccess: MIDIAccess | null = null;
  private boundInputs = new Set<MIDIInput>();
  private mappings: MidiMapping[] = [];
  private noteMappingIds = new Set<string>();
  private learnState: PendingLearnState | null = null;

  public onParamChange?: (target: MidiTargetParam, value: number, cc: number) => void;
  public onLearnComplete?: (mapping: MidiMapping) => void;
  public onDevicesChange?: (inputs: string[]) => void;

  private handleControlChange(channel: number, cc: number, rawValue: number): void {
    const normalized = rawValue / 127;

    if (this.learnState) {
      const mapping = this.commitLearnMapping(channel, cc, false);
      const mappedValue = mapping.min + normalized * (mapping.max - mapping.min);
      this.onParamChange?.(mapping.target, mappedValue, cc);
      return;
    }

    for (const mapping of this.mappings) {
      if (
        !this.noteMappingIds.has(mapping.id) &&
        mapping.channel === channel &&
        mapping.cc === cc
      ) {
        const mappedValue = mapping.min + normalized * (mapping.max - mapping.min);
        this.onParamChange?.(mapping.target, mappedValue, cc);
      }
    }
  }

  private handleNoteMessage(command: number, channel: number, note: number, velocity: number): void {
    const isNoteOn = command === MIDI_NOTE_ON && velocity > 0;

    if (isNoteOn && this.learnState) {
      const mapping = this.commitLearnMapping(channel, note, true);
      const pulseValue = mapping.min + (velocity / 127) * (mapping.max - mapping.min);
      this.onParamChange?.(mapping.target, pulseValue, note);
      return;
    }

    for (const mapping of this.mappings) {
      if (
        this.noteMappingIds.has(mapping.id) &&
        mapping.channel === channel &&
        mapping.cc === note
      ) {
        const value = isNoteOn
          ? mapping.min + (velocity / 127) * (mapping.max - mapping.min)
          : mapping.min;
        this.onParamChange?.(mapping.target, value, note);
      }
    }
  }

  private readonly handleMidiMessage = (event: MIDIMessageEvent): void => {
    const data = event.data;
    if (!data || data.length < 3) return;

    const status = data[0];
    const command = status & 0xf0;
    const channel = status & 0x0f;

    if (command === MIDI_CONTROL_CHANGE) {
      this.handleControlChange(channel, data[1] & 0x7f, data[2] & 0x7f);
      return;
    }

    if (command === MIDI_NOTE_ON || command === MIDI_NOTE_OFF) {
      this.handleNoteMessage(command, channel, data[1] & 0x7f, data[2] & 0x7f);
    }
  };

  private readonly handleStateChange = (): void => {
    const inputs = this.syncInputs();
    this.onDevicesChange?.(inputs);
  };

  public isSupported(): boolean {
    return (
      typeof navigator !== 'undefined' &&
      'requestMIDIAccess' in navigator &&
      typeof navigator.requestMIDIAccess === 'function'
    );
  }

  public async connect(): Promise<MidiConnectResult> {
    if (!this.isSupported()) {
      return {
        ok: false,
        inputs: [],
        error: 'WebMIDI API is not supported in this browser.',
      };
    }

    try {
      this.detachListeners();
      const access = await navigator.requestMIDIAccess({ sysex: false });
      this.midiAccess = access;
      access.addEventListener('statechange', this.handleStateChange);

      const inputs = this.syncInputs();
      return { ok: true, inputs };
    } catch (err) {
      log.warn('WebMIDI access failed', err);
      this.detachListeners();
      return {
        ok: false,
        inputs: [],
        error: formatMidiError(err, 'Failed to connect to WebMIDI devices.'),
      };
    }
  }

  public startLearn(target: MidiTargetParam, min: number, max: number): void {
    this.learnState = {
      target,
      min: Number.isFinite(min) ? min : 0,
      max: Number.isFinite(max) ? max : 1,
    };
  }

  public cancelLearn(): void {
    this.learnState = null;
  }

  public getMappings(): MidiMapping[] {
    return this.mappings.map((m) => ({ ...m }));
  }

  public removeMapping(id: string): void {
    this.mappings = this.mappings.filter((m) => m.id !== id);
    this.noteMappingIds.delete(id);
  }

  public clearMappings(): void {
    this.mappings = [];
    this.noteMappingIds.clear();
  }

  public dispose(): void {
    this.detachListeners();
    this.learnState = null;
    this.onParamChange = undefined;
    this.onLearnComplete = undefined;
    this.onDevicesChange = undefined;
  }

  private commitLearnMapping(channel: number, cc: number, isNote: boolean): MidiMapping {
    const pending = this.learnState!;
    this.learnState = null;

    // Replace any existing mapping targeting the same parameter so re-learning is clean
    const replaced = this.mappings.filter((m) => m.target === pending.target);
    for (const old of replaced) {
      this.noteMappingIds.delete(old.id);
    }
    this.mappings = this.mappings.filter((m) => m.target !== pending.target);

    const prefix = isNote ? 'note' : 'cc';
    const id = `${prefix}-ch${channel}-${cc}-${pending.target}`;
    const mapping: MidiMapping = {
      id,
      cc,
      channel,
      target: pending.target,
      min: pending.min,
      max: pending.max,
    };

    this.mappings.push(mapping);
    if (isNote) {
      this.noteMappingIds.add(id);
    }

    this.onLearnComplete?.({ ...mapping });
    return mapping;
  }

  private syncInputs(): string[] {
    if (!this.midiAccess) return [];

    const activeInputs = new Set<MIDIInput>();
    const names: string[] = [];
    let index = 0;

    this.midiAccess.inputs.forEach((input) => {
      if (input.state === 'disconnected') return;
      activeInputs.add(input);
      names.push(getInputDisplayName(input, index));
      index++;

      if (!this.boundInputs.has(input)) {
        input.addEventListener('midimessage', this.handleMidiMessage);
        this.boundInputs.add(input);
      }
    });

    // Remove listeners from any inputs that were disconnected
    for (const input of Array.from(this.boundInputs)) {
      if (!activeInputs.has(input)) {
        input.removeEventListener('midimessage', this.handleMidiMessage);
        this.boundInputs.delete(input);
      }
    }

    return names;
  }

  private detachListeners(): void {
    for (const input of this.boundInputs) {
      input.removeEventListener('midimessage', this.handleMidiMessage);
    }
    this.boundInputs.clear();

    if (this.midiAccess) {
      this.midiAccess.removeEventListener('statechange', this.handleStateChange);
      this.midiAccess = null;
    }
  }
}
