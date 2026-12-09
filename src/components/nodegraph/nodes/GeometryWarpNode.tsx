import React, { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Power, Waves } from 'lucide-react';
import { useNodeGraph } from '../context';
import { NodeSlider, NodeTogglePill, NodeCardShell } from '../controls';
import { type StudioFlowNode } from '../types';

export const GeometryWarpNode: React.FC<NodeProps<StudioFlowNode>> = memo(({ selected }) => {
  const { config, onChange, geometryConnected, onToggleStage } = useNodeGraph();

  return (
    <NodeCardShell
      title="Geometry Warp"
      subtitle="UV Domain Modifiers"
      icon={<Waves className="w-3.5 h-3.5" />}
      accent="sky"
      selected={selected}
      bypassed={!geometryConnected}
      statusControl={
        <button
          type="button"
          onClick={() => onToggleStage('geometry')}
          onPointerDown={(e) => e.stopPropagation()}
          title={
            geometryConnected
              ? 'Click to bypass Geometry Warp (zeros uniforms)'
              : 'Click to reconnect Geometry Warp'
          }
          className={`nodrag nopan flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[9px] font-mono border transition-all cursor-pointer ${
            geometryConnected
              ? 'bg-sky-500/20 border-sky-400/45 text-sky-300 hover:bg-sky-500/30'
              : 'bg-amber-500/15 border-amber-400/40 text-amber-300 hover:bg-amber-500/25'
          }`}
        >
          <Power className="w-2.5 h-2.5" />
          <span>{geometryConnected ? 'ACTIVE' : 'BYPASS'}</span>
        </button>
      }
    >
      <Handle
        id="in"
        type="target"
        position={Position.Left}
        className="glyphart-handle glyphart-handle-sky"
      />

      {!geometryConnected && (
        <div className="px-2 py-1 rounded-lg bg-amber-500/10 border border-amber-400/25 text-[9.5px] font-mono text-amber-200/85">
          Stage bypassed · uniforms zeroed. Rewire in &amp; out to enable.
        </div>
      )}

      <NodeSlider
        label="Wave Warp"
        value={config.waveWarp}
        min={0}
        max={1}
        step={0.01}
        disabled={!geometryConnected}
        onChange={(waveWarp) => onChange({ waveWarp })}
      />
      <NodeSlider
        label="Kaleidoscope"
        value={Math.min(10, Math.max(0, config.kaleidoscope))}
        min={0}
        max={10}
        step={1}
        display={config.kaleidoscope === 0 ? 'OFF' : `${config.kaleidoscope} seg`}
        disabled={!geometryConnected}
        onChange={(kaleidoscope) => onChange({ kaleidoscope })}
      />
      <NodeSlider
        label="Spiral Twist"
        value={config.twist}
        min={-2}
        max={2}
        step={0.05}
        disabled={!geometryConnected}
        onChange={(twist) => onChange({ twist })}
      />

      <div className="grid grid-cols-2 gap-1.5 pt-0.5">
        <NodeTogglePill
          label="Mirror X"
          checked={config.mirrorX}
          disabled={!geometryConnected}
          onChange={(mirrorX) => onChange({ mirrorX })}
        />
        <NodeTogglePill
          label="Mirror Y"
          checked={config.mirrorY}
          disabled={!geometryConnected}
          onChange={(mirrorY) => onChange({ mirrorY })}
        />
      </div>

      <Handle
        id="out"
        type="source"
        position={Position.Right}
        className="glyphart-handle glyphart-handle-sky"
      />
    </NodeCardShell>
  );
});
GeometryWarpNode.displayName = 'GeometryWarpNode';
