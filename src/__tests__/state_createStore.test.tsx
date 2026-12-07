// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { createStore, fieldSetter, useStore } from '../state/createStore';

describe('createStore', () => {
  it('returns the initial state and merges patches into a new object', () => {
    const store = createStore({ a: 1, b: 'x' });
    const first = store.getState();
    expect(first).toEqual({ a: 1, b: 'x' });
    store.setState({ a: 2 });
    expect(store.getState()).toEqual({ a: 2, b: 'x' });
    expect(store.getState()).not.toBe(first);
    expect(first).toEqual({ a: 1, b: 'x' }); // previous snapshot is never mutated
  });

  it('accepts an updater that receives the current state', () => {
    const store = createStore({ n: 1 });
    store.setState((s) => ({ n: s.n + 1 }));
    store.setState((s) => ({ n: s.n * 10 }));
    expect(store.getState().n).toBe(20);
  });

  it('bails out (same object, no notification) when every patched field is Object.is-equal', () => {
    const store = createStore({ a: 1, list: [1] as number[], nan: Number.NaN });
    const listener = vi.fn();
    store.subscribe(listener);
    const before = store.getState();
    store.setState({ a: 1 });
    store.setState({ list: before.list, nan: Number.NaN });
    store.setState({});
    expect(listener).not.toHaveBeenCalled();
    expect(store.getState()).toBe(before);
    store.setState({ list: [1] }); // new reference = change
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('notifies every subscriber once per change and stops after unsubscribe', () => {
    const store = createStore({ v: 0 });
    const l1 = vi.fn();
    const l2 = vi.fn();
    const off1 = store.subscribe(l1);
    store.subscribe(l2);
    store.setState({ v: 1 });
    off1();
    store.setState({ v: 2 });
    expect(l1).toHaveBeenCalledTimes(1);
    expect(l2).toHaveBeenCalledTimes(2);
  });

  it('a listener unsubscribing another during notification does not skip it in that round', () => {
    const store = createStore({ v: 0 });
    const late = vi.fn();
    let offLate = () => {};
    store.subscribe(() => offLate());
    offLate = store.subscribe(late);
    store.setState({ v: 1 });
    expect(late).toHaveBeenCalledTimes(1);
    store.setState({ v: 2 });
    expect(late).toHaveBeenCalledTimes(1);
  });
});

describe('fieldSetter', () => {
  it('behaves like a useState setter: value or updater on a single field', () => {
    const store = createStore({ open: false, other: 1 });
    const setOpen = fieldSetter(store, 'open');
    setOpen(true);
    expect(store.getState()).toEqual({ open: true, other: 1 });
    setOpen((v) => !v);
    expect(store.getState().open).toBe(false);
  });

  it('does not notify when the value does not change', () => {
    const store = createStore({ open: false });
    const listener = vi.fn();
    store.subscribe(listener);
    fieldSetter(store, 'open')(false);
    expect(listener).not.toHaveBeenCalled();
  });
});

describe('useStore', () => {
  it('re-renders the subscribed component on change and selects a slice', () => {
    const store = createStore({ count: 0, label: 'a' });
    const renders = vi.fn();
    function Counter() {
      const count = useStore(store, (s) => s.count);
      renders();
      return <span data-testid="count">{count}</span>;
    }
    function Whole() {
      const { label } = useStore(store);
      return <span data-testid="label">{label}</span>;
    }
    render(
      <>
        <Counter />
        <Whole />
      </>
    );
    expect(screen.getByTestId('count').textContent).toBe('0');
    act(() => store.setState({ count: 3 }));
    expect(screen.getByTestId('count').textContent).toBe('3');
    const rendersAfterCount = renders.mock.calls.length;
    act(() => store.setState({ label: 'b' }));
    expect(screen.getByTestId('label').textContent).toBe('b');
    // The selector returned the same primitive, so Counter did not re-render for an unrelated field.
    expect(renders.mock.calls.length).toBe(rendersAfterCount);
  });

  it('unsubscribes on unmount', () => {
    const store = createStore({ v: 0 });
    const subscribe = vi.spyOn(store, 'subscribe');
    function View() {
      return <span>{useStore(store, (s) => s.v)}</span>;
    }
    const { unmount } = render(<View />);
    expect(subscribe).toHaveBeenCalled();
    unmount();
    expect(() => store.setState({ v: 1 })).not.toThrow();
  });
});
