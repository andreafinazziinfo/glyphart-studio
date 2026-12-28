import { useEffect } from 'react';
import type { AppStores } from '../state/appStores';

export interface KeyboardShortcutHandlers {
  save: () => void;
  undo: () => void;
  redo: () => void;
  updateConfig: AppStores['config']['actions']['update'];
}

/** True when the event target edits text or sits in a dialog/menu: single-letter keys stay there. */
function isTypingTarget(target: HTMLElement | null): boolean {
  const tag = target?.tagName;
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target?.isContentEditable) return true;
  return Boolean(target?.closest('[role="dialog"], [role="menu"]'));
}

const INTERACTIVE_SELECTOR = [
  'button',
  'a[href]',
  'input',
  'select',
  'textarea',
  'summary',
  '[contenteditable]:not([contenteditable="false"])',
  '[role="button"]',
  '[role="switch"]',
  '[role="checkbox"]',
  '[role="menuitem"]',
  '[role="tab"]',
  '[role="option"]',
].join(',');

/** True when the target is a native or ARIA control that Space activates itself (WCAG 2.1.1). */
function isInteractiveTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(INTERACTIVE_SELECTOR) !== null;
}

/** True when plain Escape is pressed while the Command Palette is open (even while its lazy chunk or Modal effect is still pending). */
function isPaletteEscape(
  e: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey'>,
  stores: AppStores
): boolean {
  return (
    e.key === 'Escape' &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.altKey &&
    stores.ui.store.getState().commandPaletteOpen
  );
}

/** Same as the palette, for the AI Copilot drawer (lazy chunk: its own Escape listener may not be attached yet). */
function isCopilotEscape(
  e: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey'>,
  stores: AppStores
): boolean {
  return (
    e.key === 'Escape' &&
    !e.metaKey &&
    !e.ctrlKey &&
    !e.altKey &&
    stores.ui.store.getState().copilotOpen
  );
}

/** Escape action for the overlays that load lazily (palette first, then the Copilot drawer), or null. */
function resolveOverlayEscape(
  e: Pick<KeyboardEvent, 'key' | 'metaKey' | 'ctrlKey' | 'altKey'>,
  stores: AppStores
): (() => void) | null {
  if (isPaletteEscape(e, stores)) return () => stores.ui.actions.setCommandPaletteOpen(false);
  if (isCopilotEscape(e, stores)) return () => stores.ui.actions.setCopilotOpen(false);
  return null;
}

/**
 * Returns the action of a global shortcut, or null. Pure (reads the stores only through `stores`)
 * so the whole table is unit-testable without mounting `App`.
 */
export function resolveShortcut(
  e: Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey' | 'shiftKey' | 'altKey' | 'target'>,
  stores: AppStores,
  handlers: KeyboardShortcutHandlers
): (() => void) | null {
  const mod = e.metaKey || e.ctrlKey;
  const keyLower = e.key.toLowerCase();
  const ui = stores.ui.actions;

  // Always allow Cmd/Ctrl+K (Command Palette), Cmd/Ctrl+S (Save .glyph) and Cmd/Ctrl+E (Export)
  if (mod && keyLower === 'k') return () => ui.setCommandPaletteOpen((v) => !v);
  if (mod && keyLower === 's') return handlers.save;
  if (mod && keyLower === 'e') return () => ui.setExportOpen(true);

  // Close the Command Palette on Escape immediately, even before its lazy chunk resolves or
  // Modal's passive useEffect attaches its capture-phase listener (Q4 / TD-059).
  // Same for the AI Copilot drawer (TD-059): the E2E "main flows" Escape raced its lazy chunk.
  const escapeAction = resolveOverlayEscape(e, stores);
  if (escapeAction) return escapeAction;

  if (isTypingTarget(e.target as HTMLElement | null)) return null;
  // While the palette is open (including the moment its lazy chunk is still loading and its input
  // has no focus yet) keys belong to it: no page shortcut may fire.
  if (stores.ui.store.getState().commandPaletteOpen) return null;

  // Never steal Undo/Redo or single-letter shortcuts from Paint Pro or GLSL Lab!
  const workspaceMode = stores.ui.store.getState().workspaceMode;
  if (workspaceMode === 'paint' || workspaceMode === 'glsl') return null;

  if (mod && keyLower === 'z') return e.shiftKey ? handlers.redo : handlers.undo;
  if (mod && keyLower === 'y') return handlers.redo;
  if (mod || e.altKey) return null;
  return resolveSingleKey(e, stores, handlers, workspaceMode);
}

/** Single-key shortcuts (no modifier): panels, workspaces 1-4, Space = play/pause in Studio. */
function resolveSingleKey(
  e: Pick<KeyboardEvent, 'key' | 'code' | 'target'>,
  stores: AppStores,
  handlers: KeyboardShortcutHandlers,
  workspaceMode: string
): (() => void) | null {
  const ui = stores.ui.actions;
  const keyLower = e.key.toLowerCase();
  const letters: Record<string, () => void> = {
    h: () => ui.setZenMode((z) => !z),
    t: () => ui.setTemplatesOpen((v) => !v),
    g: () => stores.gallery.actions.setOpen((v) => !v),
    a: () => ui.setAssetLibraryOpen((v) => !v),
  };
  if (Object.prototype.hasOwnProperty.call(letters, keyLower)) return letters[keyLower];
  const workspaces = { '1': 'studio', '2': 'nodes', '3': 'paint', '4': 'glsl' } as const;
  if (Object.prototype.hasOwnProperty.call(workspaces, e.key)) {
    const ws = workspaces[e.key as keyof typeof workspaces];
    return () => ui.switchWorkspace(ws);
  }
  if (e.code === 'Space' && workspaceMode === 'studio') {
    // Space must keep activating the focused control (button, switch, link...): no global play/pause.
    if (isInteractiveTarget(e.target)) return null;
    return () =>
      handlers.updateConfig({ playing: !stores.config.store.getState().config.playing }, false);
  }
  return null;
}

/** Shortcuts that call preventDefault (the browser default would save the page, find, scroll...). */
function preventsDefault(e: Pick<KeyboardEvent, 'key' | 'code' | 'metaKey' | 'ctrlKey'>): boolean {
  const mod = e.metaKey || e.ctrlKey;
  const keyLower = e.key.toLowerCase();
  return (mod && ['k', 's', 'e', 'z', 'y'].includes(keyLower)) || e.code === 'Space' || e.key === 'Escape';
}

/**
 * Collision-free global keyboard shortcuts of `App` (TD-001, Piano v9 M2). The workspace is read at
 * key time from the UI slice, so the listener is installed once and never re-bound.
 */
export function useKeyboardShortcuts(stores: AppStores, handlers: KeyboardShortcutHandlers): void {
  const { save, undo, redo, updateConfig } = handlers;
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const action = resolveShortcut(e, stores, { save, undo, redo, updateConfig });
      if (!action) return;
      if (preventsDefault(e)) e.preventDefault();
      action();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [stores, save, undo, redo, updateConfig]);
}
