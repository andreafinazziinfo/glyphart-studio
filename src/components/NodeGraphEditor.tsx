import React from 'react';
import { ReactFlowProvider } from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { NodeGraphCanvas } from './nodegraph/NodeGraphCanvas';
import type { NodeGraphEditorProps } from './nodegraph/types';

// Pure graph logic, node components, hooks and panels live in `./nodegraph/` (TD-042, like Paint in TD-002).
export type { NodeGraphEditorProps, NodeGraphRestoredSnapshot, NodeGraphSnapshot } from './nodegraph/types';

export const NodeGraphEditor: React.FC<NodeGraphEditorProps> = (props) => (
  <ReactFlowProvider>
    <NodeGraphCanvas {...props} />
  </ReactFlowProvider>
);

export default NodeGraphEditor;
