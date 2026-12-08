import { useCallback, useEffect, useImperativeHandle, useRef, type MutableRefObject } from 'react';
import type { Edge } from '@xyflow/react';
import { serializeNodeGraphSnapshot } from './snapshot';
import type { NodeGraphSnapshot, StudioFlowNode } from './types';

interface SnapshotSyncOptions {
  nodes: StudioFlowNode[];
  edges: Edge[];
  onSnapshotChange?: (snapshot: NodeGraphSnapshot) => void;
  /** Lightweight dirty signal (no serialization) fired after nodes/edges change; used to trigger autosave. */
  onContentChange?: () => void;
  snapshotGetterRef?: MutableRefObject<(() => NodeGraphSnapshot) | null>;
  getSnapshotRef?: MutableRefObject<(() => NodeGraphSnapshot) | null>;
}

/** Keeps live node/edge refs, publishes snapshots to the host and exposes the snapshot getters. */
export function useGraphSnapshotSync({
  nodes,
  edges,
  onSnapshotChange,
  onContentChange,
  snapshotGetterRef,
  getSnapshotRef,
}: SnapshotSyncOptions) {
  const nodesRef = useRef<StudioFlowNode[]>(nodes);
  const edgesRef = useRef<Edge[]>(edges);
  const onSnapshotChangeRef = useRef(onSnapshotChange);
  const onContentChangeRef = useRef(onContentChange);
  const contentChangeSkippedRef = useRef(false);

  useEffect(() => {
    onSnapshotChangeRef.current = onSnapshotChange;
  }, [onSnapshotChange]);

  useEffect(() => {
    onContentChangeRef.current = onContentChange;
  }, [onContentChange]);

  useEffect(() => {
    nodesRef.current = nodes;
    edgesRef.current = edges;
    if (onSnapshotChangeRef.current) {
      onSnapshotChangeRef.current(serializeNodeGraphSnapshot(nodes, edges));
    }
    // Skip the initial mount: only real edits mark the project dirty.
    if (!contentChangeSkippedRef.current) {
      contentChangeSkippedRef.current = true;
      return;
    }
    onContentChangeRef.current?.();
  }, [nodes, edges]);

  const getSnapshot = useCallback(
    (): NodeGraphSnapshot => serializeNodeGraphSnapshot(nodesRef.current, edgesRef.current),
    []
  );

  useImperativeHandle(snapshotGetterRef, () => getSnapshot, [getSnapshot]);
  useImperativeHandle(getSnapshotRef, () => getSnapshot, [getSnapshot]);

  return { nodesRef, edgesRef };
}
