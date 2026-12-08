import { createContext, useContext } from 'react';
import type React from 'react';
import type { StudioConfig } from '../../types/studio';
import type { LfoParams, ToggleableStage } from './types';

export interface NodeGraphContextValue {
  config: StudioConfig;
  onChange: (patch: Partial<StudioConfig>) => void;
  isActive: boolean;
  audioLevelRef: React.MutableRefObject<number>;
  lfoEnergyRef: React.MutableRefObject<number>;
  hasEnabledLfo: boolean;
  geometryConnected: boolean;
  vfxConnected: boolean;
  audioConnected: boolean;
  onToggleStage: (stage: ToggleableStage) => void;
  onUpdateLfo: (nodeId: string, patch: Partial<LfoParams>) => void;
  onDeleteLfo: (nodeId: string) => void;
}

export const NodeGraphContext = createContext<NodeGraphContextValue | null>(null);

export function useNodeGraph(): NodeGraphContextValue {
  const ctx = useContext(NodeGraphContext);
  if (!ctx) {
    throw new Error('NodeGraph components must be rendered within NodeGraphContext');
  }
  return ctx;
}
