import type React from 'react';
import type { Node } from '@xyflow/react';
import type { AudioLevelStore } from '../../state/audioStore';
import type { StudioConfig } from '../../types/studio';

export interface NodeGraphSnapshot {
  nodes: unknown[];
  edges: unknown[];
}

export interface NodeGraphRestoredSnapshot {
  version: number;
  data: NodeGraphSnapshot;
}

export interface NodeGraphEditorProps {
  config: StudioConfig;
  onChange: (patch: Partial<StudioConfig>) => void;
  isActive?: boolean;
  audioLevel?: number;
  /** Live level: followed through a ref (subscription), so level updates never re-render the graph. */
  audioLevelStore?: AudioLevelStore;
  initialSnapshot?: NodeGraphSnapshot | null;
  snapshotGetterRef?: React.MutableRefObject<(() => NodeGraphSnapshot) | null>;
  getSnapshotRef?: React.MutableRefObject<(() => NodeGraphSnapshot) | null>;
  onSnapshotChange?: (snapshot: NodeGraphSnapshot) => void;
  /** Lightweight dirty signal (no serialization) fired after nodes/edges change; used to trigger autosave. */
  onContentChange?: () => void;
  restoredSnapshot?: NodeGraphRestoredSnapshot | null;
}

export type StudioNodeId = 'source' | 'geometry' | 'audio' | 'vfx' | 'ascii' | 'output';

export type ToggleableStage = 'geometry' | 'vfx' | 'audio';

export type LfoWaveform = 'sine' | 'triangle' | 'saw' | 'square';

export type LfoTarget =
  | 'bloom'
  | 'glitch'
  | 'rgbSplit'
  | 'waveWarp'
  | 'scale'
  | 'intensity'
  | 'kaleidoscope';

export interface LfoParams {
  waveform: LfoWaveform;
  freq: number;
  amp: number;
  target: LfoTarget;
  enabled: boolean;
}

export interface StudioNodeData extends Record<string, unknown> {
  label: string;
  lfo?: LfoParams;
}

export type StudioFlowNode = Node<StudioNodeData>;

export type GeometrySnapshot = Pick<
  StudioConfig,
  'waveWarp' | 'kaleidoscope' | 'twist' | 'mirrorX' | 'mirrorY'
>;

export type VfxSnapshot = Pick<
  StudioConfig,
  'bloom' | 'trails' | 'rgbSplit' | 'glitch' | 'particles' | 'scanlines'
>;
