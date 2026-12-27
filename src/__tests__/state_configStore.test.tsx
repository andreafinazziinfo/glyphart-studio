// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { act, render } from '@testing-library/react';
import { DEFAULT_CONFIG } from '../data/presets';
import { useStore } from '../state/createStore';
import { createAppStores } from '../state/appStores';
import {
  createConfigSlice,
  HISTORY_LIMIT,
  HISTORY_MERGE_MS,
  type ConfigState,
} from '../state/configStore';

/** Slice with a manual clock: `tick()` moves past the history merge window. */
function setup() {
  let t = 1000;
  const slice = createConfigSlice(undefined, () => t);
  return {
    ...slice,
    state: () => slice.store.getState(),
    advance: (ms: number) => {
      t += ms;
    },
    tick: () => {
      t += HISTORY_MERGE_MS + 1;
    },
  };
}

describe('config slice (TD-001 step 2)', () => {
  it('clearHistory empties both stacks and touches nothing else', () => {
    const { actions, state, tick } = setup();
    actions.update({ speed: 2 });
    tick();
    actions.update({ speed: 3 });
    actions.undo();
    expect(state().historyPast.length).toBeGreaterThan(0);
    expect(state().historyFuture.length).toBeGreaterThan(0);
    const before = state();
    actions.clearHistory();
    expect(state().historyPast).toEqual([]);
    expect(state().historyFuture).toEqual([]);
    expect(state().config).toBe(before.config);
    expect(state().pendingShaderCode).toBe(before.pendingShaderCode);
    actions.undo();
    actions.redo();
    expect(state().config).toBe(before.config);
  });

  it('starts from DEFAULT_CONFIG with empty history, or from an initial #preset load', () => {
    const { state } = setup();
    expect(state()).toEqual({ config: DEFAULT_CONFIG, historyPast: [], historyFuture: [], pendingShaderCode: null });
    const custom = { ...DEFAULT_CONFIG, scene: 'ribbons' as const };
    const loaded = createConfigSlice({ config: custom, pendingShaderCode: 'void main(){}' }).store.getState();
    expect(loaded.config).toBe(custom);
    expect(loaded.pendingShaderCode).toBe('void main(){}');
  });

  it('update shallow-merges and records the previous config for undo', () => {
    const { actions, state } = setup();
    const before = state().config;
    actions.update({ bloom: 0.9 });
    expect(state().config).toEqual({ ...before, bloom: 0.9 });
    expect(state().historyPast).toEqual([before]);
    expect(state().historyFuture).toEqual([]);
  });

  it('recorded updates inside the merge window share one undo step', () => {
    const { actions, state, advance, tick } = setup();
    actions.update({ bloom: 0.1 });
    advance(HISTORY_MERGE_MS - 1);
    actions.update({ bloom: 0.2 });
    advance(1); // exactly HISTORY_MERGE_MS after the last push: still merged (strictly greater is required)
    actions.update({ bloom: 0.3 });
    expect(state().historyPast).toHaveLength(1);
    advance(1); // the window is measured from the last push, not from the last update
    actions.update({ bloom: 0.3 });
    expect(state().historyPast).toHaveLength(2);
    tick();
    actions.update({ bloom: 0.4 });
    expect(state().historyPast).toHaveLength(3);
    expect(state().historyPast[2].bloom).toBe(0.3);
  });

  it('recordHistory=false never touches history (timeline, MIDI)', () => {
    const { actions, state } = setup();
    actions.update({ speed: 2 }, false);
    expect(state().config.speed).toBe(2);
    expect(state().historyPast).toEqual([]);
  });

  it('keeps at most HISTORY_LIMIT undo steps, dropping the oldest', () => {
    const { actions, state, tick } = setup();
    for (let i = 1; i <= HISTORY_LIMIT + 5; i += 1) {
      tick();
      actions.update({ cellSize: i });
    }
    const past = state().historyPast;
    expect(past).toHaveLength(HISTORY_LIMIT);
    expect(past[0].cellSize).toBe(5);
    expect(past.at(-1)!.cellSize).toBe(HISTORY_LIMIT + 4);
  });

  it('undo / redo walk the stacks and a new recorded update clears redo', () => {
    const { actions, state, tick } = setup();
    const c0 = state().config;
    tick();
    actions.update({ scene: 'ribbons' });
    const c1 = state().config;
    tick();
    actions.update({ scene: 'fluid_swirl' });
    const c2 = state().config;

    actions.undo();
    expect(state().config).toBe(c1);
    actions.undo();
    expect(state().config).toBe(c0);
    expect(state().historyFuture).toEqual([c1, c2]);

    actions.redo();
    expect(state().config).toBe(c1);
    expect(state().historyPast).toEqual([c0]);

    tick();
    actions.update({ scene: 'topo_waves' });
    expect(state().historyFuture).toEqual([]);
    expect(state().historyPast).toEqual([c0, c1]);
  });

  it('redo stack is capped at HISTORY_LIMIT too', () => {
    const { actions, state, tick } = setup();
    for (let i = 1; i <= HISTORY_LIMIT + 3; i += 1) {
      tick();
      actions.update({ cellSize: i });
    }
    for (let i = 0; i < HISTORY_LIMIT + 3; i += 1) actions.undo();
    expect(state().historyPast).toEqual([]);
    expect(state().historyFuture).toHaveLength(HISTORY_LIMIT);
  });

  it('undo / redo on an empty stack are no-ops without notification', () => {
    const { actions, store } = setup();
    const listener = vi.fn();
    store.subscribe(listener);
    const before = store.getState();
    actions.undo();
    actions.redo();
    expect(store.getState()).toBe(before);
    expect(listener).not.toHaveBeenCalled();
  });

  it('every update produces a new config object, even an empty patch (engine push / autosave key rely on it)', () => {
    const { actions, store } = setup();
    const listener = vi.fn();
    store.subscribe(listener);
    const before = store.getState().config;
    actions.update({}, false);
    expect(store.getState().config).not.toBe(before);
    expect(store.getState().config).toEqual(before);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('setConfig is a raw setter (value or updater) outside history', () => {
    const { actions, state } = setup();
    actions.setConfig((prev) => ({ ...prev, pose: { ...prev.pose, headYaw: 0.4 } }));
    expect(state().config.pose.headYaw).toBe(0.4);
    expect(state().historyPast).toEqual([]);
    actions.setPendingShaderCode('x');
    expect(state().pendingShaderCode).toBe('x');
    actions.setPendingShaderCode(null);
    expect(state().pendingShaderCode).toBeNull();
  });

  it('batches: several updates in one React event commit a single render with the final config', () => {
    const { store, actions } = setup();
    const seen: ConfigState['config'][] = [];
    function Probe() {
      const config = useStore(store, (s) => s.config);
      seen.push(config);
      return null;
    }
    render(<Probe />);
    seen.length = 0;
    act(() => {
      actions.update({ bloom: 0.1 });
      actions.update({ speed: 2 }, false);
      actions.update({ scene: 'ribbons' });
    });
    expect(seen).toHaveLength(1);
    expect(seen[0]).toMatchObject({ bloom: 0.1, speed: 2, scene: 'ribbons' });
    expect(store.getState().historyPast).toHaveLength(1);
  });

  it('discrete edits on separate turns within HISTORY_MERGE_MS record separate undo steps (Q4 / TD-059)', async () => {
    const { actions, state, advance } = setup();
    actions.update({ scene: 'ribbons', renderStyle: 'ascii', playing: false });
    await Promise.resolve(); // next turn (simulates a subsequent user click)
    advance(120); // well inside HISTORY_MERGE_MS (350 ms)
    actions.update({ scene: 'fluid_swirl' });
    expect(state().historyPast).toHaveLength(2);
    actions.undo();
    expect(state().config.scene).toBe('ribbons');
    expect(state().config.playing).toBe(false);
  });

  it('different numeric sliders on separate turns do not merge; undo/redo resets the merge window', async () => {
    const { actions, state, advance } = setup();
    actions.update({ bloom: 0.2 });
    await Promise.resolve();
    advance(100);
    actions.update({ contrast: 1.5 });
    expect(state().historyPast).toHaveLength(2);

    // Undo resets the merge window so an immediate follow-up drag on the same key records history.
    actions.undo();
    expect(state().config.bloom).toBe(0.2);
    advance(50);
    actions.update({ bloom: 0.8 });
    expect(state().historyPast).toHaveLength(2);
    expect(state().historyPast[1].bloom).toBe(0.2);
  });

  it('createAppStores wires per-instance config and telemetry slices', () => {
    const a = createAppStores();
    const b = createAppStores({ config: { ...DEFAULT_CONFIG, bloom: 0.2 }, pendingShaderCode: null });
    a.config.actions.update({ bloom: 0.9 });
    expect(b.config.store.getState().config.bloom).toBe(0.2);
    a.telemetry.actions.setFps(30);
    expect(b.telemetry.store.getState().fps).toBe(60);
  });
});

describe('telemetry slice', () => {
  it('setFps bails out on an equal value (no notification), like the former useState', () => {
    const { telemetry } = createAppStores();
    const listener = vi.fn();
    telemetry.store.subscribe(listener);
    telemetry.actions.setFps(60);
    expect(listener).not.toHaveBeenCalled();
    telemetry.actions.setFps(59);
    expect(listener).toHaveBeenCalledTimes(1);
    const t = { ...telemetry.store.getState().telemetry, passes: 9 };
    telemetry.actions.setTelemetry(t);
    expect(telemetry.store.getState().telemetry).toBe(t);
  });
});
