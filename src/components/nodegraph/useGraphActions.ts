import { useCallback, useRef, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { addEdge, reconnectEdge, type Connection, type Edge } from '@xyflow/react';
import type { StudioConfig } from '../../types/studio';
import {
  DEFAULT_LFO_PARAMS,
  LFO_PRESET_SLOTS,
  MAX_LFO_NODES,
} from './lfo';
import { isLfoNodeId } from './lfo';
import {
  buildConnectionEdge,
  cloneFullPipelineEdges,
  cloneInitialNodes,
  computePipelineConnectivity,
  makeSignalEdge,
  toggleStageEdges,
  type PipelineConnectivity,
} from './pipeline';
import type { NodeRecipe } from './recipes';
import type { LfoParams, StudioFlowNode, ToggleableStage } from './types';

interface GraphActionsOptions {
  setNodes: Dispatch<SetStateAction<StudioFlowNode[]>>;
  setEdges: Dispatch<SetStateAction<Edge[]>>;
  nodesRef: MutableRefObject<StudioFlowNode[]>;
  prevConnectivityRef: MutableRefObject<PipelineConnectivity>;
  setActiveRecipeId: (id: string | null) => void;
  onChange: (patch: Partial<StudioConfig>) => void;
  fitView: (options: { padding: number; duration: number }) => unknown;
}

/** User edits of the graph: LFO nodes, wiring, stage toggles, recipes and reset. */
export function useGraphActions({
  setNodes,
  setEdges,
  nodesRef,
  prevConnectivityRef,
  setActiveRecipeId,
  onChange,
  fitView,
}: GraphActionsOptions) {
  const edgeReconnectSuccessful = useRef(true);

  const handleAddLfoNode = useCallback(() => {
    const existingLfoIds = new Set(nodesRef.current.filter((n) => n.type === 'lfoNode').map((n) => n.id));
    if (existingLfoIds.size >= MAX_LFO_NODES) return;

    let slotIdx = 0;
    while (slotIdx < MAX_LFO_NODES && existingLfoIds.has(`lfo-${slotIdx + 1}`)) {
      slotIdx++;
    }
    if (slotIdx >= MAX_LFO_NODES) return;

    const id = `lfo-${slotIdx + 1}`;
    const preset = LFO_PRESET_SLOTS[slotIdx] ?? LFO_PRESET_SLOTS[0];
    const newNode: StudioFlowNode = {
      id,
      type: 'lfoNode',
      position: { ...preset.position },
      deletable: true,
      data: {
        label: `LFO Oscillator ${slotIdx + 1}`,
        lfo: { ...preset.lfo },
      },
    };

    setNodes((prev) => [...prev, newNode]);
    setEdges((prev) => [...prev, makeSignalEdge(`e-${id}-vfx`, id, 'vfx', 'emerald', 'audio-in', 'out')]);
    setActiveRecipeId(null);
  }, [nodesRef, setEdges, setNodes, setActiveRecipeId]);

  const handleUpdateLfo = useCallback(
    (nodeId: string, patch: Partial<LfoParams>) => {
      setNodes((prev) =>
        prev.map((node) => {
          if (node.id !== nodeId || node.type !== 'lfoNode') return node;
          const prevLfo = node.data.lfo ?? DEFAULT_LFO_PARAMS;
          return {
            ...node,
            data: {
              ...node.data,
              lfo: { ...prevLfo, ...patch },
            },
          };
        })
      );
    },
    [setNodes]
  );

  const handleDeleteLfo = useCallback(
    (nodeId: string) => {
      setNodes((prev) => prev.filter((n) => n.id !== nodeId));
      setEdges((prev) => prev.filter((e) => e.source !== nodeId && e.target !== nodeId));
    },
    [setEdges, setNodes]
  );

  const handleConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target || connection.source === connection.target) {
        return;
      }
      setEdges((eds) => addEdge(buildConnectionEdge(connection), eds));
      setActiveRecipeId(null);
    },
    [setEdges, setActiveRecipeId]
  );

  const handleReconnectStart = useCallback(() => {
    edgeReconnectSuccessful.current = false;
  }, []);

  const handleReconnect = useCallback(
    (oldEdge: Edge, newConnection: Connection) => {
      edgeReconnectSuccessful.current = true;
      setEdges((els) => reconnectEdge(oldEdge, newConnection, els));
      setActiveRecipeId(null);
    },
    [setEdges, setActiveRecipeId]
  );

  const handleReconnectEnd = useCallback(
    (_event: MouseEvent | TouchEvent, edge: Edge) => {
      if (!edgeReconnectSuccessful.current) {
        setEdges((eds) => eds.filter((e) => e.id !== edge.id));
        setActiveRecipeId(null);
      }
      edgeReconnectSuccessful.current = true;
    },
    [setEdges, setActiveRecipeId]
  );

  const handleEdgeDoubleClick = useCallback(
    (_event: React.MouseEvent, edge: Edge) => {
      setEdges((eds) => eds.filter((e) => e.id !== edge.id));
      setActiveRecipeId(null);
    },
    [setEdges, setActiveRecipeId]
  );

  const handleToggleStage = useCallback(
    (stage: ToggleableStage) => {
      setActiveRecipeId(null);
      setEdges((prev) => toggleStageEdges(prev, stage));
    },
    [setEdges, setActiveRecipeId]
  );

  const applyRecipe = useCallback(
    (recipe: NodeRecipe) => {
      const nextEdges = recipe.edges.map((e) => ({ ...e }));
      prevConnectivityRef.current = computePipelineConnectivity(nextEdges);
      setActiveRecipeId(recipe.id);
      setEdges((prev) => [...nextEdges, ...prev.filter((e) => isLfoNodeId(e.source))]);
      onChange(recipe.config);
      requestAnimationFrame(() => {
        void fitView({ padding: 0.14, duration: 320 });
      });
    },
    [fitView, onChange, setEdges, prevConnectivityRef, setActiveRecipeId]
  );

  const handleResetGraph = useCallback(() => {
    setNodes(cloneInitialNodes());
    setEdges(cloneFullPipelineEdges());
    setActiveRecipeId(null);
    requestAnimationFrame(() => {
      void fitView({ padding: 0.14, duration: 320 });
    });
  }, [fitView, setEdges, setNodes, setActiveRecipeId]);

  return {
    handleAddLfoNode,
    handleUpdateLfo,
    handleDeleteLfo,
    handleConnect,
    handleReconnectStart,
    handleReconnect,
    handleReconnectEnd,
    handleEdgeDoubleClick,
    handleToggleStage,
    applyRecipe,
    handleResetGraph,
  };
}
