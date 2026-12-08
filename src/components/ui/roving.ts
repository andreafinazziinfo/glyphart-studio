import type { KeyboardEvent } from 'react';

export interface RovingOptions {
  /** CSS selector of the focusable items inside the container. */
  selector?: string;
  /** Arrow Left/Right move focus (default true). */
  horizontal?: boolean;
  /** Arrow Up/Down move focus (default false). */
  vertical?: boolean;
  /** Click the newly focused item (automatic activation, used by tabs). */
  activate?: boolean;
}

const DEFAULT_SELECTOR = 'button:not([disabled]), [role="tab"]:not([disabled])';

/**
 * Roving-focus keyboard handling for toolbars and tab lists (WAI-ARIA authoring practices): the
 * container keeps a single tab stop (callers set `tabIndex` 0 on the current item and -1 on the others),
 * Arrow keys move between items, Home/End jump to the first/last one. Attach it to the container's
 * `onKeyDown`. Items are looked up in the DOM, so any markup works without refs.
 */
export function handleRovingKeyDown(e: KeyboardEvent<HTMLElement>, options: RovingOptions = {}): void {
  const { selector = DEFAULT_SELECTOR, horizontal = true, vertical = false, activate = false } = options;
  if (e.altKey || e.ctrlKey || e.metaKey) return;
  const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>(selector)).filter(
    (el) => el.getClientRects().length > 0
  );
  if (items.length === 0) return;
  const current = items.findIndex((el) => el === document.activeElement || el.contains(document.activeElement));
  if (current < 0) return;
  let next = -1;
  switch (e.key) {
    case 'ArrowRight':
      if (horizontal) next = (current + 1) % items.length;
      break;
    case 'ArrowLeft':
      if (horizontal) next = (current - 1 + items.length) % items.length;
      break;
    case 'ArrowDown':
      if (vertical) next = (current + 1) % items.length;
      break;
    case 'ArrowUp':
      if (vertical) next = (current - 1 + items.length) % items.length;
      break;
    case 'Home':
      next = 0;
      break;
    case 'End':
      next = items.length - 1;
      break;
    default:
      return;
  }
  if (next < 0) return;
  e.preventDefault();
  items[next].focus();
  if (activate) items[next].click();
}
