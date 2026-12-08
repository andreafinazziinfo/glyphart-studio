import { useCallback, useState } from 'react';
import { peekHistory, popHistory, pushHistory, type LayerHistory } from './history';
import type { PaintFrame, PaintLayer } from './types';

interface HistoryDeps {
  framesRef: React.MutableRefObject<PaintFrame[]>;
  activeFrameIdxRef: React.MutableRefObject<number>;
  commitFrameLayers: (layers: PaintLayer[]) => void;
}

/**
 * Undo / redo of the active frame's layer stack (30 steps per stack). The stacks are React state so
 * the toolbar buttons enable / disable on change; the current layers are read from the live refs.
 */
export function usePaintHistory({ framesRef, activeFrameIdxRef, commitFrameLayers }: HistoryDeps) {
  const [undoStack, setUndoStack] = useState<LayerHistory>([]);
  const [redoStack, setRedoStack] = useState<LayerHistory>([]);

  const pushUndoSnapshot = useCallback((layers: PaintLayer[]) => {
    setUndoStack((prev) => pushHistory(prev, layers));
    setRedoStack([]);
  }, []);

  const clearHistory = useCallback(() => {
    setUndoStack([]);
    setRedoStack([]);
  }, []);

  const handleUndo = useCallback(() => {
    const prevLayers = peekHistory(undoStack);
    if (!prevLayers) return;
    const currentLayers = framesRef.current[activeFrameIdxRef.current]?.layers;
    if (currentLayers) {
      setRedoStack((r) => pushHistory(r, currentLayers));
    }
    setUndoStack(popHistory);
    commitFrameLayers(prevLayers);
  }, [activeFrameIdxRef, commitFrameLayers, framesRef, undoStack]);

  const handleRedo = useCallback(() => {
    const nextLayers = peekHistory(redoStack);
    if (!nextLayers) return;
    const currentLayers = framesRef.current[activeFrameIdxRef.current]?.layers;
    if (currentLayers) {
      setUndoStack((u) => pushHistory(u, currentLayers));
    }
    setRedoStack(popHistory);
    commitFrameLayers(nextLayers);
  }, [activeFrameIdxRef, commitFrameLayers, framesRef, redoStack]);

  return {
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    pushUndoSnapshot,
    clearHistory,
    handleUndo,
    handleRedo,
  };
}
