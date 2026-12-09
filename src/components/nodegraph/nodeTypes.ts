import type { NodeTypes } from '@xyflow/react';
import { AsciiEngineNode } from './nodes/AsciiEngineNode';
import { AudioFftRouterNode } from './nodes/AudioFftRouterNode';
import { ColorOutputNode } from './nodes/ColorOutputNode';
import { GeometryWarpNode } from './nodes/GeometryWarpNode';
import { LfoOscillatorNode } from './nodes/LfoOscillatorNode';
import { ProVfxStackNode } from './nodes/ProVfxStackNode';
import { SourceNode } from './nodes/SourceNode';

export const NODE_TYPES: NodeTypes = {
  sourceNode: SourceNode,
  geometryNode: GeometryWarpNode,
  audioNode: AudioFftRouterNode,
  vfxNode: ProVfxStackNode,
  asciiNode: AsciiEngineNode,
  outputNode: ColorOutputNode,
  lfoNode: LfoOscillatorNode,
};
