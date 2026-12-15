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

function resolveRovingTargetIndex(
  key: string,
  current: number,
  count: number,
  horizontal: boolean,
  vertical: boolean
): number {
  switch (key) {
    case 'ArrowRight':
      return horizontal ? (current + 1) % count : -1;
    case 'ArrowLeft':
      return horizontal ? (current - 1 + count) % count : -1;
    case 'ArrowDown':
      return vertical ? (current + 1) % count : -1;
    case 'ArrowUp':
      return vertical ? (current - 1 + count) % count : -1;
    case 'Home':
      return 0;
    case 'End':
      return count - 1;
    default:
      return -1;
  }
}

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
  const next = resolveRovingTargetIndex(e.key, current, items.length, horizontal, vertical);
  if (next < 0) return;
  e.preventDefault();
  items[next].focus();
  if (activate) items[next].click();
}
