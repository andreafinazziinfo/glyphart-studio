import { useEffect } from 'react';
import { useAppStores } from '../state/appStores';
import { useStore } from '../state/createStore';

/**
 * Toast banner, extracted verbatim from `App.tsx` (TD-001). It subscribes to the toast slice on
 * its own, so showing or hiding a toast no longer re-renders the whole `App`.
 */
export function ToastViewport() {
  const { toast } = useAppStores();
  const message = useStore(toast.store, (s) => s.message);
  const kind = useStore(toast.store, (s) => s.kind);
  useEffect(() => toast.dispose, [toast]);
  if (!message) return null;
  return (
    <div
      role={kind === 'error' ? 'alert' : 'status'}
      aria-live={kind === 'error' ? 'assertive' : 'polite'}
      className="pointer-events-none fixed top-14 left-1/2 -translate-x-1/2 z-50 max-w-[90vw] px-3.5 py-2 rounded-xl bg-[#090d18]/95 border border-sky-400/40 shadow-[0_8px_32px_rgba(0,0,0,0.7)] font-mono text-xs text-sky-100">
      {message}
    </div>
  );
}
