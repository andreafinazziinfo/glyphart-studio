import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useEdgesState, useNodesState, useReactFlow, type Edge } from '@xyflow/react';
import type { NodeGraphContextValue } from './context';
import { FlowSurface } from './FlowSurface';
import { NODE_FLOW_STYLES } from './graphStyles';
import { cloneFullPipelineEdges, cloneInitialNodes } from './pipeline';
import { PipelineStatusPill } from './PipelineStatusPill';
import { RecipeBar } from './RecipeBar';
import { sanitizeNodeGraphSnapshot } from './snapshot';
import type { NodeGraphEditorProps, StudioFlowNode } from './types';
import { useAudioLevelRef } from './useAudioLevelRef';
import { useGraphActions } from './useGraphActions';
import { useGraphSnapshotSync } from './useGraphSnapshotSync';
import { useLfoModulation } from './useLfoModulation';
import { useStageBypass } from './useStageBypass';

/** Inner graph canvas: wiring, bypass automation, LFO modulation and snapshot sync around React Flow. */
export const NodeGraphCanvas: React.FC<NodeGraphEditorProps> = ({
  config,
  onChange,
  isActive = true,
  audioLevel = 0,
  audioLevelStore,
  initialSnapshot,
  snapshotGetterRef,
  getSnapshotRef,
  onSnapshotChange,
  onContentChange,
  restoredSnapshot,
}) => {
  const { fitView } = useReactFlow();

  const [initialGraph] = useState(() => {
    const hydrated = sanitizeNodeGraphSnapshot(initialSnapshot ?? restoredSnapshot?.data);
    return hydrated ?? { nodes: cloneInitialNodes(), edges: cloneFullPipelineEdges() };
  });

  const [nodes, setNodes, onNodesChange] = useNodesState<StudioFlowNode>(initialGraph.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(initialGraph.edges);
  const [activeRecipeId, setActiveRecipeId] = useState<string | null>(null);
  const [restoreSyncToken, setRestoreSyncToken] = useState<number>(0);

  // Re-hydrate nodes/edges cleanly when a .glyph project snapshot is restored without unmounting
  const [appliedRestoreVersion, setAppliedRestoreVersion] = useState<number | null>(
    () => (restoredSnapshot ? restoredSnapshot.version : null)
  );
  if (restoredSnapshot && restoredSnapshot.version !== appliedRestoreVersion) {
    setAppliedRestoreVersion(restoredSnapshot.version);
    const hydrated = sanitizeNodeGraphSnapshot(restoredSnapshot.data);
    if (hydrated) {
      setNodes(hydrated.nodes);
      setEdges(hydrated.edges);
      setActiveRecipeId(null);
      setRestoreSyncToken((t) => t + 1);
    }
  }

  const configRef = useRef(config);
  const onChangeRef = useRef(onChange);
  const hasFittedWhenActiveRef = useRef<boolean>(isActive);
  const audioLevelRef = useAudioLevelRef(audioLevel, audioLevelStore);

  // Must stay before the hooks below: their effects read these refs in the same commit.
  useEffect(() => {
    configRef.current = config;
    onChangeRef.current = onChange;
  }, [config, onChange]);

  const { nodesRef } = useGraphSnapshotSync({
    nodes,
    edges,
    onSnapshotChange,
    onContentChange,
    snapshotGetterRef,
    getSnapshotRef,
  });

  // If mounted while hidden (0x0 container), fit the viewport once the first time the tab becomes active
  useEffect(() => {
    if (!isActive || hasFittedWhenActiveRef.current) return;
    hasFittedWhenActiveRef.current = true;
    const rafId = requestAnimationFrame(() => {
      void fitView({ padding: 0.14, duration: 0 });
    });
    return () => cancelAnimationFrame(rafId);
  }, [isActive, fitView]);

  const { connectivity, prevConnectivityRef } = useStageBypass(edges, restoreSyncToken, configRef, onChangeRef);

  const lfoNodes = useMemo(() => nodes.filter((n) => n.type === 'lfoNode'), [nodes]);
  const enabledLfoCount = useMemo(() => lfoNodes.filter((n) => Boolean(n.data.lfo?.enabled)).length, [lfoNodes]);
  const hasEnabledLfo = enabledLfoCount > 0;
  const lfoEnergyRef = useLfoModulation(nodesRef, hasEnabledLfo, onChangeRef);

  const actions = useGraphActions({
    setNodes,
    setEdges,
    nodesRef,
    prevConnectivityRef,
    setActiveRecipeId,
    onChange,
    fitView,
  });

  const { handleToggleStage, handleUpdateLfo, handleDeleteLfo } = actions;
  const contextValue = useMemo<NodeGraphContextValue>(
    () => ({
      config,
      onChange,
      isActive,
      audioLevelRef,
      lfoEnergyRef,
      hasEnabledLfo,
      geometryConnected: connectivity.geometryConnected,
      vfxConnected: connectivity.vfxConnected,
      audioConnected: connectivity.audioConnected,
      onToggleStage: handleToggleStage,
      onUpdateLfo: handleUpdateLfo,
      onDeleteLfo: handleDeleteLfo,
    }),
    [
      config,
      onChange,
      isActive,
      audioLevelRef,
      lfoEnergyRef,
      hasEnabledLfo,
      connectivity,
      handleToggleStage,
      handleUpdateLfo,
      handleDeleteLfo,
    ]
  );

  return (
    <div className="relative w-full h-full bg-[#05060a] flex flex-col overflow-hidden select-none">
      {/* Scoped dark React Flow theme & glowing handle/edge aesthetics */}
      <style>{NODE_FLOW_STYLES}</style>

      {/* Top Visual Recipe Bar */}
      <RecipeBar
        lfoCount={lfoNodes.length}
        activeRecipeId={activeRecipeId}
        onAddLfo={actions.handleAddLfoNode}
        onApplyRecipe={actions.applyRecipe}
        onResetGraph={actions.handleResetGraph}
      />

      {/* Interactive Node Flow Canvas */}
      <div className="relative flex-1 min-h-0 glyphart-node-flow">
        <FlowSurface
          nodes={nodes}
          edges={edges}
          isActive={isActive}
          contextValue={contextValue}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={actions.handleConnect}
          onReconnectStart={actions.handleReconnectStart}
          onReconnect={actions.handleReconnect}
          onReconnectEnd={actions.handleReconnectEnd}
          onEdgeDoubleClick={actions.handleEdgeDoubleClick}
        />

        {/* Bottom Signal Pipeline Status Pill */}
        <PipelineStatusPill
          connectivity={connectivity}
          lfoCount={lfoNodes.length}
          enabledLfoCount={enabledLfoCount}
          hasEnabledLfo={hasEnabledLfo}
        />
      </div>
    </div>
  );
};

