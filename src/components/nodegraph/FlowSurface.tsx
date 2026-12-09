import React from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MiniMap,
  ReactFlow,
  type Connection,
  type Edge,
  type OnNodesChange,
  type OnEdgesChange,
} from '@xyflow/react';
import { NodeGraphContext } from './context';
import type { NodeGraphContextValue } from './context';
import { NODE_TYPES } from './nodeTypes';
import type { StudioFlowNode } from './types';

interface FlowSurfaceProps {
  nodes: StudioFlowNode[];
  edges: Edge[];
  isActive: boolean;
  contextValue: NodeGraphContextValue;
  onNodesChange: OnNodesChange<StudioFlowNode>;
  onEdgesChange: OnEdgesChange<Edge>;
  onConnect: (connection: Connection) => void;
  onReconnectStart: () => void;
  onReconnect: (oldEdge: Edge, newConnection: Connection) => void;
  onReconnectEnd: (event: MouseEvent | TouchEvent, edge: Edge) => void;
  onEdgeDoubleClick: (event: React.MouseEvent, edge: Edge) => void;
}

/** The interactive React Flow viewport (ambient glow, background, controls, minimap). */
export const FlowSurface: React.FC<FlowSurfaceProps> = ({
  nodes,
  edges,
  isActive,
  contextValue,
  onNodesChange,
  onEdgesChange,
  onConnect,
  onReconnectStart,
  onReconnect,
  onReconnectEnd,
  onEdgeDoubleClick,
}) => (
  <>
    {/* Subtle ambient cosmic glow */}
    <div
      className="pointer-events-none absolute inset-0"
      style={{
        background:
          'radial-gradient(circle at 18% 22%, rgba(56,189,248,0.08), transparent 45%), radial-gradient(circle at 78% 76%, rgba(168,85,247,0.09), transparent 48%)',
      }}
    />

    <NodeGraphContext.Provider value={contextValue}>
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        onNodesChange={onNodesChange}
        onEdgesChange={onEdgesChange}
        onConnect={onConnect}
        onReconnectStart={onReconnectStart}
        onReconnect={onReconnect}
        onReconnectEnd={onReconnectEnd}
        onEdgeDoubleClick={onEdgeDoubleClick}
        fitView
        fitViewOptions={{ padding: 0.14 }}
        minZoom={0.35}
        maxZoom={1.55}
        deleteKeyCode={isActive ? ['Backspace', 'Delete'] : null}
        proOptions={{ hideAttribution: true }}
        style={{ background: '#05060a' }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={22}
          size={1.25}
          color="rgba(56, 189, 248, 0.2)"
        />
        <Controls position="bottom-left" showInteractive={false} />
        <MiniMap
          position="bottom-right"
          pannable
          zoomable
          maskColor="rgba(5, 6, 10, 0.72)"
          nodeColor={(node) => {
            if (node.type === 'lfoNode') return '#34d399';
            if (node.id === 'audio' || node.id === 'vfx') return '#a855f7';
            if (node.id === 'output') return '#22d3ee';
            return '#38bdf8';
          }}
        />
      </ReactFlow>
    </NodeGraphContext.Provider>
  </>
);
