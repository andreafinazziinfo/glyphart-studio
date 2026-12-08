import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { DEFAULT_COLS, DEFAULT_ROWS } from './constants';
import { replaceFrameLayers, replaceLayerGrid } from './layerOps';
import { getMaxNumericIdSuffix, sanitizePaintSnapshot, serializePaintSnapshot } from './snapshot';
import { createStarterFrame } from './starterFrame';
import type {
  AsciiPaintRestoredSnapshot,
  AsciiPaintSnapshot,
  FpsOption,
  GridPoint,
  PaintCell,
  PaintFrame,
  PaintLayer,
} from './types';
import { usePaintHistory } from './usePaintHistory';

type SnapshotGetterRef = React.MutableRefObject<(() => AsciiPaintSnapshot) | null>;

export interface PaintDocumentOptions {
  palette: [string, string, string, string];
  isActive: boolean;
  initialSnapshot?: AsciiPaintSnapshot | null;
  restoredSnapshot?: AsciiPaintRestoredSnapshot | null;
  snapshotGetterRef?: SnapshotGetterRef;
  getSnapshotRef?: SnapshotGetterRef;
  onSnapshotChange?: (snapshot: AsciiPaintSnapshot) => void;
  onContentChange?: () => void;
}

/** Mirrors of the committed state for 60 fps pointer painting and event handlers (no re-render per cell). */
export interface PaintLiveRefs {
  frames: React.MutableRefObject<PaintFrame[]>;
  activeFrameIdx: React.MutableRefObject<number>;
  activeLayerId: React.MutableRefObject<string>;
  soloLayerId: React.MutableRefObject<string | null>;
  textCursor: React.MutableRefObject<GridPoint | null>;
  fps: React.MutableRefObject<FpsOption>;
  gridCols: React.MutableRefObject<number>;
  gridRows: React.MutableRefObject<number>;
}

/**
 * The Paint document: grid size, frames and layers, selection, solo, fps, playback flag, text cursor and
 * the undo history, plus the snapshot contract (getter refs, `onSnapshotChange`, `onContentChange`) and
 * the re-hydration from `restoredSnapshot`.
 */
export function usePaintDocument(opts: PaintDocumentOptions) {
  const { palette, isActive, initialSnapshot, restoredSnapshot } = opts;
  const [hydrated] = useState(() => sanitizePaintSnapshot(initialSnapshot ?? restoredSnapshot?.data));

  const [gridCols, setGridCols] = useState<number>(hydrated ? hydrated.cols : DEFAULT_COLS);
  const [gridRows, setGridRows] = useState<number>(hydrated ? hydrated.rows : DEFAULT_ROWS);
  const [frames, setFrames] = useState<PaintFrame[]>(() =>
    hydrated ? hydrated.frames : [createStarterFrame(palette)]
  );
  const [activeFrameIdx, setActiveFrameIdx] = useState<number>(hydrated ? hydrated.activeFrameIdx : 0);
  const [activeLayerId, setActiveLayerId] = useState<string>(hydrated ? hydrated.activeLayerId : 'layer_2');
  const [soloLayerId, setSoloLayerId] = useState<string | null>(null);
  const [fps, setFps] = useState<FpsOption>(hydrated ? hydrated.fps : 8);
  const [playing, setPlaying] = useState<boolean>(false);
  const [textCursor, setTextCursor] = useState<GridPoint | null>(null);

  // Monotonic ID counter incremented ONLY in event handlers
  const idCounterRef = useRef<number>(10);
  const makeId = useCallback((prefix: string): string => {
    idCounterRef.current += 1;
    return `${prefix}_${idCounterRef.current}`;
  }, []);

  // Mirrors of the committed state, grouped in one stable object for the other Paint hooks.
  const framesRef = useRef<PaintFrame[]>(frames);
  const activeFrameIdxRef = useRef<number>(activeFrameIdx);
  const activeLayerIdRef = useRef<string>(activeLayerId);
  const soloLayerIdRef = useRef<string | null>(soloLayerId);
  const textCursorRef = useRef<GridPoint | null>(textCursor);
  const fpsRef = useRef<FpsOption>(fps);
  const gridColsRef = useRef<number>(gridCols);
  const gridRowsRef = useRef<number>(gridRows);
  const refs = useMemo<PaintLiveRefs>(
    () => ({
      frames: framesRef,
      activeFrameIdx: activeFrameIdxRef,
      activeLayerId: activeLayerIdRef,
      soloLayerId: soloLayerIdRef,
      textCursor: textCursorRef,
      fps: fpsRef,
      gridCols: gridColsRef,
      gridRows: gridRowsRef,
    }),
    []
  );

  const commitActiveLayerGrid = useCallback((nextGrid: PaintCell[][]) => {
    const targetFrameIdx = activeFrameIdxRef.current;
    const targetLayerId = activeLayerIdRef.current;
    setFrames((prev) => replaceLayerGrid(prev, targetFrameIdx, targetLayerId, nextGrid));
  }, []);

  const commitFrameLayers = useCallback((nextLayers: PaintLayer[]) => {
    const targetFrameIdx = activeFrameIdxRef.current;
    setFrames((prev) => replaceFrameLayers(prev, targetFrameIdx, nextLayers));
  }, []);

  const history = usePaintHistory({
    framesRef,
    activeFrameIdxRef,
    commitFrameLayers,
  });

  // Pause animation playback immediately when leaving the Paint tab
  const [prevIsActive, setPrevIsActive] = useState<boolean>(isActive);
  if (prevIsActive !== isActive) {
    setPrevIsActive(isActive);
    if (!isActive && playing) {
      setPlaying(false);
    }
  }

  // Re-hydrate frames/layers cleanly when a .glyph project snapshot is restored without unmounting
  const [appliedRestoreVersion, setAppliedRestoreVersion] = useState<number | null>(
    () => (restoredSnapshot ? restoredSnapshot.version : null)
  );
  if (restoredSnapshot && restoredSnapshot.version !== appliedRestoreVersion) {
    setAppliedRestoreVersion(restoredSnapshot.version);
    const restored = sanitizePaintSnapshot(restoredSnapshot.data);
    if (restored) {
      setGridCols(restored.cols);
      setGridRows(restored.rows);
      setFrames(restored.frames);
      setActiveFrameIdx(restored.activeFrameIdx);
      setActiveLayerId(restored.activeLayerId);
      setFps(restored.fps);
      setPlaying(false);
      setSoloLayerId(null);
      setTextCursor(null);
      history.clearHistory();
    }
  }

  const activeFrame = frames[activeFrameIdx] ?? frames[0];

  const resolvedActiveLayerId = useMemo(() => {
    if (activeFrame.layers.some((l) => l.id === activeLayerId)) {
      return activeLayerId;
    }
    return activeFrame.layers[activeFrame.layers.length - 1]?.id ?? '';
  }, [activeFrame.layers, activeLayerId]);

  const activeLayer = useMemo(
    () => activeFrame.layers.find((l) => l.id === resolvedActiveLayerId) ?? activeFrame.layers[0],
    [activeFrame.layers, resolvedActiveLayerId]
  );

  const effectiveSoloId = useMemo(() => {
    if (soloLayerId && activeFrame.layers.some((l) => l.id === soloLayerId)) {
      return soloLayerId;
    }
    return null;
  }, [activeFrame.layers, soloLayerId]);

  useEffect(() => {
    framesRef.current = frames;
    activeFrameIdxRef.current = activeFrameIdx;
    activeLayerIdRef.current = resolvedActiveLayerId;
    soloLayerIdRef.current = effectiveSoloId;
    textCursorRef.current = textCursor;
    fpsRef.current = fps;
    gridColsRef.current = gridCols;
    gridRowsRef.current = gridRows;
    const maxSuffix = getMaxNumericIdSuffix(frames);
    if (maxSuffix > idCounterRef.current) {
      idCounterRef.current = maxSuffix;
    }
  }, [frames, activeFrameIdx, resolvedActiveLayerId, effectiveSoloId, textCursor, fps, gridCols, gridRows]);

  useSnapshotContract(opts, refs, { frames, fps, activeFrameIdx, gridCols, gridRows });

  return {
    gridCols,
    setGridCols,
    gridRows,
    setGridRows,
    frames,
    setFrames,
    activeFrameIdx,
    setActiveFrameIdx,
    setActiveLayerId,
    soloLayerId,
    setSoloLayerId,
    fps,
    setFps,
    playing,
    setPlaying,
    textCursor,
    setTextCursor,
    activeFrame,
    prevFrame: activeFrameIdx > 0 ? frames[activeFrameIdx - 1] : null,
    nextFrame: activeFrameIdx < frames.length - 1 ? frames[activeFrameIdx + 1] : null,
    resolvedActiveLayerId,
    activeLayer,
    effectiveSoloId,
    refs,
    makeId,
    commitActiveLayerGrid,
    commitFrameLayers,
    ...history,
  };
}

export type PaintDocument = ReturnType<typeof usePaintDocument>;

interface SnapshotState {
  frames: PaintFrame[];
  fps: FpsOption;
  activeFrameIdx: number;
  gridCols: number;
  gridRows: number;
}

/** Publishes the document: snapshot getters (used by `.glyph` export), change callback and autosave dirty signal. */
function useSnapshotContract(opts: PaintDocumentOptions, refs: PaintLiveRefs, state: SnapshotState) {
  const { onSnapshotChange, onContentChange, snapshotGetterRef, getSnapshotRef } = opts;
  const { frames, fps, activeFrameIdx, gridCols, gridRows } = state;
  const {
    frames: framesRef,
    fps: fpsRef,
    activeFrameIdx: activeFrameIdxRef,
    gridCols: gridColsRef,
    gridRows: gridRowsRef,
  } = refs;

  const onSnapshotChangeRef = useRef(onSnapshotChange);
  useEffect(() => {
    onSnapshotChangeRef.current = onSnapshotChange;
  }, [onSnapshotChange]);

  const onContentChangeRef = useRef(onContentChange);
  const contentChangeSkippedRef = useRef(false);
  useEffect(() => {
    onContentChangeRef.current = onContentChange;
  }, [onContentChange]);

  useEffect(() => {
    if (onSnapshotChangeRef.current) {
      onSnapshotChangeRef.current(serializePaintSnapshot(frames, fps, activeFrameIdx, gridCols, gridRows));
    }
    // Skip the initial mount: only real edits mark the project dirty.
    if (!contentChangeSkippedRef.current) {
      contentChangeSkippedRef.current = true;
      return;
    }
    onContentChangeRef.current?.();
  }, [frames, fps, activeFrameIdx, gridCols, gridRows]);

  const getSnapshot = useCallback(
    (): AsciiPaintSnapshot =>
      serializePaintSnapshot(
        framesRef.current,
        fpsRef.current,
        activeFrameIdxRef.current,
        gridColsRef.current,
        gridRowsRef.current
      ),
    [activeFrameIdxRef, fpsRef, framesRef, gridColsRef, gridRowsRef]
  );

  useImperativeHandle(snapshotGetterRef, () => getSnapshot, [getSnapshot]);
  useImperativeHandle(getSnapshotRef, () => getSnapshot, [getSnapshot]);
}
