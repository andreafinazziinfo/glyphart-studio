// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { ToastViewport } from '../components/ToastViewport';
import { AppStoresContext, createAppStores } from '../state/appStores';
import { DEFAULT_TOAST_MS, createToastSlice } from '../state/toastStore';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('toast slice (TD-001 slice b)', () => {
  it('shows a message and hides it after the default 2800 ms', () => {
    const toast = createToastSlice();
    toast.show('ciao');
    expect(toast.store.getState().message).toBe('ciao');
    vi.advanceTimersByTime(DEFAULT_TOAST_MS - 1);
    expect(toast.store.getState().message).toBe('ciao');
    vi.advanceTimersByTime(1);
    expect(toast.store.getState().message).toBeNull();
    expect(DEFAULT_TOAST_MS).toBe(2800);
  });

  it('honours a custom duration', () => {
    const toast = createToastSlice();
    toast.show('errore', 6000);
    vi.advanceTimersByTime(5999);
    expect(toast.store.getState().message).toBe('errore');
    vi.advanceTimersByTime(1);
    expect(toast.store.getState().message).toBeNull();
  });

  it('a newer toast replaces the current one and restarts the timer', () => {
    const toast = createToastSlice();
    toast.show('primo', 1000);
    vi.advanceTimersByTime(900);
    toast.show('secondo', 1000);
    vi.advanceTimersByTime(900);
    expect(toast.store.getState().message).toBe('secondo'); // the first timer must not hide it
    vi.advanceTimersByTime(100);
    expect(toast.store.getState().message).toBeNull();
  });

  it('clear hides immediately; dispose cancels the pending hide but keeps the store usable', () => {
    const toast = createToastSlice();
    toast.show('a');
    toast.clear();
    expect(toast.store.getState().message).toBeNull();
    toast.show('b');
    toast.dispose();
    vi.advanceTimersByTime(10_000);
    expect(toast.store.getState().message).toBe('b');
    toast.show('c', 10);
    vi.advanceTimersByTime(10);
    expect(toast.store.getState().message).toBeNull();
  });

  it('ToastViewport renders the live region only while a message is set', () => {
    const stores = createAppStores();
    render(
      <AppStoresContext.Provider value={stores}>
        <ToastViewport />
      </AppStoresContext.Provider>
    );
    expect(screen.queryByRole('status')).toBeNull();
    act(() => stores.toast.show('Progetto salvato'));
    expect(screen.getByRole('status').textContent).toBe('Progetto salvato');
    expect(screen.getByRole('status').getAttribute('aria-live')).toBe('polite');
    act(() => {
      vi.advanceTimersByTime(DEFAULT_TOAST_MS);
    });
    expect(screen.queryByRole('status')).toBeNull();
  });
});
