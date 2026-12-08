import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { MoreHorizontal } from 'lucide-react';
import { useI18n } from '../i18n/i18n';

export interface HeaderMenuItem {
  id: string;
  label: string;
  icon?: ReactNode;
  onSelect: () => void;
  /** When defined the item is a toggle (menuitemcheckbox). */
  checked?: boolean;
  disabled?: boolean;
  shortcut?: string;
}

interface HeaderOverflowMenuProps {
  items: HeaderMenuItem[];
  /** Accessible name of the trigger. */
  label?: string;
  className?: string;
  /** DOM id of the trigger button (used as modal focus-return fallback). */
  triggerId?: string;
}

/**
 * Overflow ("more actions") menu for the narrow header. Keyboard: Enter/Space/ArrowDown open,
 * arrows/Home/End move, Escape closes and returns focus to the trigger, Tab closes.
 */
export function HeaderOverflowMenu({ items, label: labelProp, className = '', triggerId }: HeaderOverflowMenuProps) {
  const { t } = useI18n();
  const label = labelProp ?? t('lang.moreActions');
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const close = useCallback((restoreFocus: boolean) => {
    setOpen(false);
    if (restoreFocus) triggerRef.current?.focus();
  }, []);

  const enabledItems = () =>
    Array.from(menuRef.current?.querySelectorAll<HTMLElement>('[role^="menuitem"]:not([disabled])') ?? []);

  // Focus the first item when the menu opens.
  useEffect(() => {
    if (open) enabledItems()[0]?.focus();
  }, [open]);

  // Dismiss on outside pointer.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      const t = e.target as Node;
      if (menuRef.current?.contains(t) || triggerRef.current?.contains(t)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', onDown);
    return () => document.removeEventListener('mousedown', onDown);
  }, [open]);

  const onMenuKeyDown = (e: React.KeyboardEvent) => {
    const els = enabledItems();
    const idx = els.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      close(true);
    } else if (e.key === 'ArrowDown') {
      e.preventDefault();
      els[(idx + 1) % els.length]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      els[(idx - 1 + els.length) % els.length]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      els[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      els[els.length - 1]?.focus();
    } else if (e.key === 'Tab') {
      close(false);
    }
  };

  return (
    <div className={`relative ${className}`}>
      <button
        ref={triggerRef}
        type="button"
        id={triggerId ?? `${menuId}-trigger`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        aria-label={label}
        title={label}
        onClick={() => setOpen((v) => !v)}
        onKeyDown={(e) => {
          if (e.key === 'ArrowDown' && !open) {
            e.preventDefault();
            setOpen(true);
          }
        }}
        className={`p-1.5 rounded-lg border transition-colors ${
          open ? 'bg-white/10 border-white/15 text-white' : 'bg-white/[0.04] border-white/10 text-white/75 hover:text-white'
        }`}
      >
        <MoreHorizontal className="w-4 h-4" aria-hidden="true" />
      </button>

      {open && (
        <div
          ref={menuRef}
          id={menuId}
          role="menu"
          aria-label={label}
          onKeyDown={onMenuKeyDown}
          className="absolute right-0 top-full mt-2 z-40 w-64 max-h-[calc(100vh-4rem)] overflow-y-auto studio-scroll rounded-xl bg-[#090d18] border border-white/15 shadow-[0_16px_48px_rgba(0,0,0,0.85)] p-1"
        >
          {items.map((item) => {
            const common = {
              type: 'button' as const,
              disabled: item.disabled,
              tabIndex: -1,
              onClick: () => {
                close(true);
                item.onSelect();
              },
              className:
                'w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-left text-xs text-white/85 hover:bg-white/10 focus:bg-white/10 disabled:opacity-40 transition-colors',
            };
            const body = (
              <>
                <span className="w-4 h-4 flex items-center justify-center shrink-0 text-sky-300" aria-hidden="true">
                  {item.icon}
                </span>
                <span className="flex-1">{item.label}</span>
                {item.checked !== undefined && (
                  <span className="text-[10px] font-mono text-white/60" aria-hidden="true">
                    {item.checked ? 'ON' : 'OFF'}
                  </span>
                )}
                {item.shortcut && (
                  <kbd className="px-1.5 py-0.5 rounded bg-white/[0.06] border border-white/10 text-[10px] font-mono text-white/65">
                    {item.shortcut}
                  </kbd>
                )}
              </>
            );
            return item.checked !== undefined ? (
              <button key={item.id} role="menuitemcheckbox" aria-checked={item.checked} {...common}>
                {body}
              </button>
            ) : (
              <button key={item.id} role="menuitem" {...common}>
                {body}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
