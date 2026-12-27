import { useState } from 'react';
import { cloneGrid, cloneLayers, createEmptyGrid, resizeGrid } from './grid';
import {
  clampLayerOpacity,
  createBlankLayer,
  duplicateLayer,
  insertFrameAt,
  insertLayerAbove,
  mergeLayerDown,
  moveLayer,
  removeLayer,
  replaceFrameLayers,
  resizeAllFrames,
  topLayerId,
  updateLayer,
} from './layerOps';
import type { PaintFrame, PaintLayer } from './types';
import type { PaintDocument } from './usePaintDocument';
import { useFlash } from './usePaintSettings';
import { t } from '../../i18n/i18n';
import { PROJECT_LIMITS } from '../../utils/projectCodec';

/** Layer stack actions on the active frame (add, duplicate, merge, delete, reorder, visibility, opacity, rename). */
export function useLayerActions(doc: PaintDocument) {
  const { frames, activeFrameIdx, gridCols, gridRows, resolvedActiveLayerId, activeLayer, soloLayerId } = doc;
  const { pushUndoSnapshot, commitFrameLayers, setActiveLayerId, setSoloLayerId, makeId } = doc;
  const [renamingLayerId, setRenamingLayerId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState<string>('');
  const curFrame = frames[activeFrameIdx] as PaintFrame | undefined;

  const handleAddLayer = () => {
    if (!curFrame || curFrame.layers.length >= PROJECT_LIMITS.MAX_PAINT_LAYERS) return;
    pushUndoSnapshot(curFrame.layers);
    const newId = makeId('layer');
    const newLayer = createBlankLayer(newId, t('paint.layerN', { n: String(curFrame.layers.length + 1) }), gridCols, gridRows);
    commitFrameLayers(insertLayerAbove(curFrame.layers, resolvedActiveLayerId, newLayer));
    setActiveLayerId(newId);
    if (doc.effectiveSoloId) setSoloLayerId(null);
  };

  const handleDuplicateLayer = () => {
    if (!curFrame || !activeLayer || curFrame.layers.length >= PROJECT_LIMITS.MAX_PAINT_LAYERS) return;
    pushUndoSnapshot(curFrame.layers);
    const newId = makeId('layer');
    commitFrameLayers(insertLayerAbove(curFrame.layers, activeLayer.id, duplicateLayer(activeLayer, newId)));
    setActiveLayerId(newId);
  };

  const handleMergeDownLayer = () => {
    if (!curFrame) return;
    const idx = curFrame.layers.findIndex((l) => l.id === resolvedActiveLayerId);
    if (idx <= 0) return;
    pushUndoSnapshot(curFrame.layers);
    const merged = mergeLayerDown(curFrame.layers, resolvedActiveLayerId, gridCols, gridRows);
    if (!merged) return;
    commitFrameLayers(merged.layers);
    setActiveLayerId(merged.lower.id);
    if (soloLayerId === merged.upper.id) {
      setSoloLayerId(merged.lower.id);
    }
  };

  const handleDeleteLayer = (layerId: string) => {
    if (!curFrame || curFrame.layers.length <= 1) return;
    pushUndoSnapshot(curFrame.layers);
    const { layers: nextLayers, fallbackId } = removeLayer(curFrame.layers, layerId);
    commitFrameLayers(nextLayers);
    if (resolvedActiveLayerId === layerId && fallbackId) {
      setActiveLayerId(fallbackId);
    }
    if (soloLayerId === layerId) {
      setSoloLayerId(null);
    }
  };

  const handleMoveLayer = (layerId: string, delta: 1 | -1) => {
    if (!curFrame) return;
    const nextLayers = moveLayer(curFrame.layers, layerId, delta);
    if (!nextLayers) return;
    pushUndoSnapshot(curFrame.layers);
    commitFrameLayers(nextLayers);
  };

  const handleToggleLayerVisibility = (layerId: string) => {
    if (!curFrame) return;
    commitFrameLayers(updateLayer(curFrame.layers, layerId, (l) => ({ visible: !l.visible })));
  };

  const handleToggleSoloLayer = (layerId: string) => {
    setSoloLayerId((prev) => (prev === layerId ? null : layerId));
  };

  const handleLayerOpacityChange = (layerId: string, opacity: number) => {
    if (!curFrame) return;
    const clamped = clampLayerOpacity(opacity);
    commitFrameLayers(updateLayer(curFrame.layers, layerId, () => ({ opacity: clamped })));
  };

  const startRenameLayer = (layer: PaintLayer) => {
    setRenamingLayerId(layer.id);
    setRenameDraft(layer.name);
  };

  const commitRenameLayer = () => {
    if (!renamingLayerId) return;
    const trimmed = renameDraft.trim();
    if (trimmed && curFrame) {
      commitFrameLayers(updateLayer(curFrame.layers, renamingLayerId, () => ({ name: trimmed })));
    }
    setRenamingLayerId(null);
  };

  const cancelRenameLayer = () => setRenamingLayerId(null);

  return {
    renamingLayerId,
    renameDraft,
    setRenameDraft,
    handleAddLayer,
    handleDuplicateLayer,
    handleMergeDownLayer,
    handleDeleteLayer,
    handleMoveLayer,
    handleToggleLayerVisibility,
    handleToggleSoloLayer,
    handleLayerOpacityChange,
    startRenameLayer,
    commitRenameLayer,
    cancelRenameLayer,
  };
}

export type LayerActions = ReturnType<typeof useLayerActions>;

/** Frame list actions (add, duplicate, copy / paste, clear, delete, select) and grid resize. */
export function useFrameActions(doc: PaintDocument, setHoverCell: (cell: null) => void) {
  const { frames, activeFrameIdx, gridCols, gridRows, resolvedActiveLayerId, refs, makeId } = doc;
  const { setFrames, setActiveFrameIdx, setActiveLayerId, setSoloLayerId, setTextCursor, setPlaying } = doc;
  const { pushUndoSnapshot, clearHistory, commitActiveLayerGrid } = doc;
  const [copiedFrameLayers, setCopiedFrameLayers] = useState<PaintLayer[] | null>(null);
  const [frameCopyFeedback, flashFrameCopy] = useFlash(1200);
  const [framePasteFeedback, flashFramePaste] = useFlash(1200);

  const selectFrame = (idx: number, preferredLayerId?: string) => {
    setActiveFrameIdx(idx);
    clearHistory();
    setSoloLayerId(null);
    setTextCursor(null);
    const layerId = preferredLayerId || topLayerId(refs.frames.current[idx]);
    if (layerId) setActiveLayerId(layerId);
  };

  const handleResizeGrid = (nextCols: number, nextRows: number) => {
    if (nextCols === gridCols && nextRows === gridRows) return;
    setPlaying(false);
    setFrames((prev) => resizeAllFrames(prev, nextCols, nextRows));
    doc.setGridCols(nextCols);
    doc.setGridRows(nextRows);
    setTextCursor(null);
    setHoverCell(null);
    clearHistory();
  };

  const handleAddFrame = () => {
    setPlaying(false);
    const newLayerId = makeId('layer');
    const newFrame: PaintFrame = {
      id: makeId('frame'),
      layers: [createBlankLayer(newLayerId, t('paint.layerN', { n: '1' }), gridCols, gridRows)],
    };
    const insertIdx = activeFrameIdx + 1;
    setFrames((prev) => insertFrameAt(prev, insertIdx, newFrame));
    selectFrame(insertIdx, newLayerId);
  };

  const handleDuplicateFrame = () => {
    setPlaying(false);
    const current = frames[activeFrameIdx];
    if (!current) return;
    const clonedLayers = current.layers.map((l) => ({ ...l, id: makeId('layer'), grid: cloneGrid(l.grid) }));
    const activeLayerPos = Math.max(0, current.layers.findIndex((l) => l.id === resolvedActiveLayerId));
    const dup: PaintFrame = { id: makeId('frame'), layers: clonedLayers };
    const insertIdx = activeFrameIdx + 1;
    setFrames((prev) => insertFrameAt(prev, insertIdx, dup));
    selectFrame(insertIdx, clonedLayers[activeLayerPos]?.id ?? clonedLayers[0].id);
  };

  const handleCopyFrame = () => {
    const current = frames[activeFrameIdx];
    if (!current) return;
    setCopiedFrameLayers(cloneLayers(current.layers));
    flashFrameCopy();
  };

  const handlePasteFrame = () => {
    if (!copiedFrameLayers || copiedFrameLayers.length === 0) return;
    const current = frames[activeFrameIdx];
    if (!current) return;
    setPlaying(false);
    pushUndoSnapshot(current.layers);
    const pastedLayers: PaintLayer[] = copiedFrameLayers.map((layer) => ({
      ...layer,
      id: makeId('layer'),
      grid: resizeGrid(layer.grid, gridCols, gridRows),
    }));
    setFrames((prev) => replaceFrameLayers(prev, activeFrameIdx, pastedLayers));
    setSoloLayerId(null);
    setTextCursor(null);
    setActiveLayerId(pastedLayers[pastedLayers.length - 1]?.id ?? pastedLayers[0].id);
    flashFramePaste();
  };

  const handleClearLayer = () => {
    const current = frames[activeFrameIdx];
    if (!current) return;
    pushUndoSnapshot(current.layers);
    commitActiveLayerGrid(createEmptyGrid(gridCols, gridRows));
  };

  const handleDeleteFrame = () => {
    setPlaying(false);
    if (frames.length <= 1) {
      handleClearLayer();
      return;
    }
    const nextIdx = Math.max(0, activeFrameIdx - 1);
    const remaining = frames.filter((_, i) => i !== activeFrameIdx);
    setFrames(remaining);
    selectFrame(nextIdx, topLayerId(remaining[nextIdx]));
  };

  const stepFrame = (delta: 1 | -1) => selectFrame((activeFrameIdx + delta + frames.length) % frames.length);

  return {
    copiedFrameLayers,
    frameCopyFeedback,
    framePasteFeedback,
    selectFrame,
    stepFrame,
    handleResizeGrid,
    handleAddFrame,
    handleDuplicateFrame,
    handleCopyFrame,
    handlePasteFrame,
    handleClearLayer,
    handleDeleteFrame,
  };
}

export type FrameActions = ReturnType<typeof useFrameActions>;
