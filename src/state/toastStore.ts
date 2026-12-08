import { createStore, type Store } from './createStore';

/** Transient status message shown in the toast banner (TD-001 slice b). */
export interface ToastState {
  message: string | null;
  /** `error` toasts are announced assertively (role="alert"); `info` ones politely (role="status"). */
  kind: ToastKind;
}

export type ToastKind = 'info' | 'error';

export const DEFAULT_TOAST_MS = 2800;

export interface ToastSlice {
  store: Store<ToastState>;
  /** Shows `message` for `durationMs`; a newer toast replaces the current one and restarts the timer. */
  show: (message: string, durationMs?: number, kind?: ToastKind) => void;
  clear: () => void;
  /** Cancels the pending auto-hide timer (the store stays usable). */
  dispose: () => void;
}

export function createToastSlice(): ToastSlice {
  const store = createStore<ToastState>({ message: null, kind: 'info' });
  let timer: ReturnType<typeof setTimeout> | null = null;

  const cancelTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };

  return {
    store,
    show(message, durationMs = DEFAULT_TOAST_MS, kind = 'info') {
      store.setState({ message, kind });
      cancelTimer();
      timer = setTimeout(() => {
        timer = null;
        store.setState({ message: null, kind: 'info' });
      }, durationMs);
    },
    clear() {
      cancelTimer();
      store.setState({ message: null, kind: 'info' });
    },
    dispose: cancelTimer,
  };
}
