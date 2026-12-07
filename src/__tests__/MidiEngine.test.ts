// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MidiEngine } from '../engine/MidiEngine';

type Listener = (e: unknown) => void;

function fakeInput(name: string, state: 'connected' | 'disconnected' = 'connected') {
  const listeners = new Map<string, Set<Listener>>();
  return {
    id: name,
    name,
    manufacturer: '',
    state,
    addEventListener: (t: string, l: Listener) => {
      if (!listeners.has(t)) listeners.set(t, new Set());
      listeners.get(t)!.add(l);
    },
    removeEventListener: (t: string, l: Listener) => listeners.get(t)?.delete(l),
    send: (data: number[]) => listeners.get('midimessage')?.forEach((l) => l({ data: new Uint8Array(data) })),
    count: () => listeners.get('midimessage')?.size ?? 0,
  };
}

function installMidi(inputs: ReturnType<typeof fakeInput>[]) {
  const access = {
    inputs: { forEach: (cb: (i: unknown) => void) => inputs.forEach(cb) },
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
  Object.defineProperty(navigator, 'requestMIDIAccess', {
    configurable: true,
    value: vi.fn(async () => access),
  });
  return access;
}

describe('MidiEngine', () => {
  beforeEach(() => {
    delete (navigator as unknown as Record<string, unknown>).requestMIDIAccess;
  });
  afterEach(() => {
    delete (navigator as unknown as Record<string, unknown>).requestMIDIAccess;
  });

  it('reports unsupported browsers without throwing', async () => {
    const e = new MidiEngine();
    expect(e.isSupported()).toBe(false);
    expect(await e.connect()).toMatchObject({ ok: false, inputs: [] });
  });

  it('connects, lists connected inputs only and binds a single listener per input', async () => {
    const a = fakeInput('Launchpad');
    const b = fakeInput('Ghost', 'disconnected');
    installMidi([a, b]);
    const e = new MidiEngine();
    const res = await e.connect();
    expect(res).toEqual({ ok: true, inputs: ['Launchpad'] });
    await e.connect(); // reconnect must not double-bind
    expect(a.count()).toBe(1);
    expect(b.count()).toBe(0);
  });

  it('MIDI learn maps the next CC, replaces older mappings of the same target and scales the value', async () => {
    const input = fakeInput('K');
    installMidi([input]);
    const e = new MidiEngine();
    await e.connect();
    const changes: [string, number, number][] = [];
    const learned: unknown[] = [];
    e.onParamChange = (t, v, cc) => changes.push([t, v, cc]);
    e.onLearnComplete = (m) => learned.push(m);

    e.startLearn('bloom', 0, 2);
    input.send([0xb0, 21, 127]);
    expect(learned).toHaveLength(1);
    expect(e.getMappings()).toEqual([expect.objectContaining({ cc: 21, channel: 0, target: 'bloom', min: 0, max: 2 })]);
    expect(changes.at(-1)).toEqual(['bloom', 2, 21]);

    input.send([0xb0, 21, 0]);
    expect(changes.at(-1)).toEqual(['bloom', 0, 21]);
    input.send([0xb0, 22, 64]); // unmapped CC
    expect(changes).toHaveLength(2);
    input.send([0xb1, 21, 100]); // other channel
    expect(changes).toHaveLength(2);

    e.startLearn('bloom', 0, 1);
    input.send([0xb0, 30, 127]);
    expect(e.getMappings()).toHaveLength(1);
    expect(e.getMappings()[0].cc).toBe(30);
  });

  it('note mappings pulse on note-on and reset to min on note-off; CC mappings ignore notes', async () => {
    const input = fakeInput('Pads');
    installMidi([input]);
    const e = new MidiEngine();
    await e.connect();
    const seen: number[] = [];
    e.onParamChange = (_t, v) => seen.push(Number(v.toFixed(3)));
    e.startLearn('glitch', 0, 1);
    input.send([0x90, 36, 127]);
    input.send([0x80, 36, 0]);
    input.send([0x90, 36, 0]); // note-on with velocity 0 is a note-off
    expect(seen).toEqual([1, 0, 0]);
  });

  it('cancelLearn, removeMapping, clearMappings and ignoring short/garbage frames', async () => {
    const input = fakeInput('K');
    installMidi([input]);
    const e = new MidiEngine();
    await e.connect();
    const spy = vi.fn();
    e.onParamChange = spy;
    e.startLearn('speed', 0, 1);
    e.cancelLearn();
    input.send([0xb0, 1, 10]);
    expect(spy).not.toHaveBeenCalled();
    input.send([0xb0, 1]); // too short
    input.send([0xf8, 0, 0]); // clock
    expect(spy).not.toHaveBeenCalled();

    e.startLearn('speed', 0, 1);
    input.send([0xb0, 1, 10]);
    const id = e.getMappings()[0].id;
    e.removeMapping(id);
    expect(e.getMappings()).toEqual([]);
    e.startLearn('scale', 0, 1);
    input.send([0xb0, 2, 10]);
    e.clearMappings();
    expect(e.getMappings()).toEqual([]);
  });

  it('dispose detaches listeners and clears callbacks', async () => {
    const input = fakeInput('K');
    const access = installMidi([input]);
    const e = new MidiEngine();
    await e.connect();
    e.dispose();
    expect(input.count()).toBe(0);
    expect(access.removeEventListener).toHaveBeenCalled();
    expect(e.onParamChange).toBeUndefined();
  });

  it('connect failure is converted to an error result', async () => {
    Object.defineProperty(navigator, 'requestMIDIAccess', {
      configurable: true,
      value: vi.fn(async () => {
        throw new DOMException('nope', 'SecurityError');
      }),
    });
    const res = await new MidiEngine().connect();
    expect(res.ok).toBe(false);
    expect(res.error).toMatch(/denied|insecure/i);
  });
});
