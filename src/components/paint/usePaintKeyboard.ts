import { useEffect } from 'react';
import { cloneGrid, createEmptyCell, inBounds } from './grid';
import { historyShortcut, textKeyAction, toolForHotkey, type TextKeyAction } from './keyboard';
import type { PaintInteraction } from './usePaintCanvas';
import type { PaintDocument } from './usePaintDocument';
import type { BrushSettings } from './usePaintSettings';

function isEditableTarget(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLInputElement ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLSelectElement ||
    (target instanceof HTMLElement && target.isContentEditable)
  );
}

/**
 * Keyboard shortcuts while Paint is active: undo / redo, direct typing in Text mode and single-key tool
 * selection. Keys typed into form fields are ignored.
 */
export function usePaintKeyboard(
  doc: PaintDocument,
  brush: BrushSettings,
  interaction: PaintInteraction,
  isActive: boolean
) {
  const { handleUndo, handleRedo, pushUndoSnapshot, commitActiveLayerGrid, setTextCursor, refs } = doc;
  const { tool, setTool, activeColor, activeBgColor } = brush;

  useEffect(() => {
    if (!isActive) return;

    /** Writes (or clears) one cell of the active layer as its own undo step. */
    const editCell = (action: Extract<TextKeyAction, { kind: 'erase' | 'write' }>) => {
      const curFrame = refs.frames.current[refs.activeFrameIdx.current];
      const layer = curFrame?.layers.find((l) => l.id === refs.activeLayerId.current);
      if (!curFrame || !layer) return;
      pushUndoSnapshot(curFrame.layers);
      const nextGrid = cloneGrid(layer.grid);
      const { col, row } = action.at;
      if (inBounds(col, row, refs.gridCols.current, refs.gridRows.current)) {
        nextGrid[row][col] =
          action.kind === 'erase' ? createEmptyCell() : { char: action.char, color: activeColor, bg: activeBgColor };
      }
      commitActiveLayerGrid(nextGrid);
      if (action.cursor) setTextCursor(action.cursor);
    };

    const applyTextAction = (action: TextKeyAction) => {
      if (action.kind === 'exit') setTextCursor(null);
      else if (action.kind === 'move') setTextCursor(action.cursor);
      else editCell(action);
    };

    /** Text mode with an active cursor: true when the key was consumed. */
    const handleTextKey = (e: KeyboardEvent): boolean => {
      const cur = refs.textCursor.current;
      if (tool !== 'text' || !cur) return false;
      const action = textKeyAction(
        e,
        cur,
        refs.gridCols.current,
        refs.gridRows.current,
        interaction.textLineStartColRef.current
      );
      if (!action) return false;
      e.preventDefault();
      applyTextAction(action);
      return true;
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (isEditableTarget(e.target)) return;

      const historyAction = historyShortcut(e);
      if (historyAction) {
        e.preventDefault();
        if (historyAction === 'redo') handleRedo();
        else handleUndo();
        return;
      }
      if (handleTextKey(e)) return;

      // Tool hotkeys when not typing text
      const hotkeyTool = toolForHotkey(e);
      if (hotkeyTool) setTool(hotkeyTool);
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isActive,
    activeBgColor,
    activeColor,
    commitActiveLayerGrid,
    handleRedo,
    handleUndo,
    interaction,
    pushUndoSnapshot,
    refs,
    setTextCursor,
    setTool,
    tool,
  ]);
}
