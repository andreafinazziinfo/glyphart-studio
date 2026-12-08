import { useEffect, useId, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

// Elements with tabindex="-1" (roving-tabindex tabs, listbox options) are not tab stops: leaving them in
// the list would make "last focusable" wrong and let focus escape the dialog.
const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled]):not([type="hidden"])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]',
  '[contenteditable="true"]',
]
  .map((sel) => `${sel}:not([tabindex="-1"])`)
  .join(',');

function getFocusable(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)).filter(
    (el) => !el.closest('[inert]') && el.getClientRects().length > 0
  );
}

/** Number of open modals currently inerting each background node (supports stacked dialogs). */
const inertCounts = new WeakMap<Element, number>();

function setBackgroundInert(portalHost: Element, on: boolean) {
  Array.from(document.body.children).forEach((el) => {
    if (el === portalHost || el.tagName === 'SCRIPT') return;
    const count = inertCounts.get(el) ?? 0;
    if (on) {
      inertCounts.set(el, count + 1);
      if (count === 0) {
        el.setAttribute('inert', '');
        el.setAttribute('aria-hidden', 'true');
      }
    } else {
      const next = Math.max(0, count - 1);
      inertCounts.set(el, next);
      if (next === 0) {
        el.removeAttribute('inert');
        el.removeAttribute('aria-hidden');
      }
    }
  });
}

export interface ModalProps {
  open: boolean;
  onClose: () => void;
  /** Accessible name when there is no visible heading (otherwise prefer `labelledBy`). */
  label?: string;
  /** id of the visible heading that names the dialog. Use `useId()` in the caller. */
  labelledBy?: string;
  /** Fixed-position backdrop classes (layout of the panel inside the viewport). */
  overlayClassName?: string;
  /** Classes applied to the dialog panel itself. */
  panelClassName?: string;
  /** Escape and backdrop click close the dialog. Set false while a job is running. */
  dismissible?: boolean;
  /** Element to focus on open. Default: `[data-autofocus]`, then the first focusable, then the panel. */
  initialFocusRef?: React.RefObject<HTMLElement | null>;
  /** Selector focused on close when the opener is gone or was the body (e.g. opened via keyboard shortcut). */
  fallbackFocusSelector?: string;
  children: ReactNode;
}

/**
 * Accessible modal dialog: role="dialog" + aria-modal, labelled, focus trap, initial focus,
 * Escape to close, focus restore and inert background (rendered in a body portal).
 */
export function Modal({
  open,
  onClose,
  label,
  labelledBy,
  overlayClassName = 'fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/85',
  panelClassName,
  dismissible = true,
  initialFocusRef,
  fallbackFocusSelector,
  children,
}: ModalProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const fallbackId = useId();
  const onCloseRef = useRef(onClose);
  const dismissibleRef = useRef(dismissible);
  useEffect(() => {
    onCloseRef.current = onClose;
    dismissibleRef.current = dismissible;
  });

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const host = hostRef.current;
    if (host) setBackgroundInert(host, true);

    const panel = panelRef.current;
    if (panel) {
      const target =
        initialFocusRef?.current ??
        panel.querySelector<HTMLElement>('[data-autofocus]') ??
        getFocusable(panel)[0] ??
        panel;
      target.focus({ preventScroll: true });
    }

    const onKeyDown = (e: KeyboardEvent) => {
      const p = panelRef.current;
      if (!p) return;
      // Only the top-most dialog reacts (stacked dialogs).
      const dialogs = document.querySelectorAll('[data-modal-panel]');
      if (dialogs[dialogs.length - 1] !== p) return;
      if (e.key === 'Escape' && dismissibleRef.current) {
        e.preventDefault();
        e.stopPropagation();
        onCloseRef.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const items = getFocusable(p);
      if (items.length === 0) {
        e.preventDefault();
        p.focus();
        return;
      }
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement as HTMLElement | null;
      if (!active || !p.contains(active)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      } else if (e.shiftKey && (active === first || active === p)) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && active === last) {
        e.preventDefault();
        first.focus();
      }
    };
    const onFocusIn = (e: FocusEvent) => {
      const p = panelRef.current;
      if (p && e.target instanceof Node && !p.contains(e.target)) {
        const dialogs = document.querySelectorAll('[data-modal-panel]');
        if (dialogs[dialogs.length - 1] === p) (getFocusable(p)[0] ?? p).focus();
      }
    };
    document.addEventListener('keydown', onKeyDown, true);
    document.addEventListener('focusin', onFocusIn);

    return () => {
      document.removeEventListener('keydown', onKeyDown, true);
      document.removeEventListener('focusin', onFocusIn);
      if (host) setBackgroundInert(host, false);
      let back: HTMLElement | null = opener && opener !== document.body && opener.isConnected ? opener : null;
      if (!back && fallbackFocusSelector) {
        back =
          Array.from(document.querySelectorAll<HTMLElement>(fallbackFocusSelector)).find(
            (el) => el.getClientRects().length > 0
          ) ?? null;
      }
      back?.focus({ preventScroll: true });
    };
    // initialFocusRef/fallbackFocusSelector are read only when the dialog opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div ref={hostRef} data-modal-host={fallbackId}>
      <div
        className={overlayClassName}
        onMouseDown={(e) => {
          if (e.target === e.currentTarget && dismissible) onClose();
        }}
      >
        <div
          ref={panelRef}
          data-modal-panel=""
          role="dialog"
          aria-modal="true"
          aria-label={labelledBy ? undefined : label}
          aria-labelledby={labelledBy}
          tabIndex={-1}
          className={`${panelClassName ?? ''} focus:outline-none`}
        >
          {children}
        </div>
      </div>
    </div>,
    document.body
  );
}
