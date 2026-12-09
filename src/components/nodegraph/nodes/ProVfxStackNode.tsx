import React, { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Power, Sparkles } from 'lucide-react';
import { useNodeGraph } from '../context';
import { NodeSlider, NodeCardShell } from '../controls';
import { type StudioFlowNode } from '../types';

export const ProVfxStackNode: React.FC<NodeProps<StudioFlowNode>> = memo(({ selected }) => {
  const { config, onChange, vfxConnected, onToggleStage } = useNodeGraph();

  return (
    <NodeCardShell
      title="Pro VFX Stack"
      subtitle="Multi-Pass GPU Shaders"
      icon={<Sparkles className="w-3.5 h-3.5" />}
      accent="purple"
      selected={selected}
      bypassed={!vfxConnected}
      statusControl={
        <button
          type="button"
          onClick={() => onToggleStage('vfx')}
          onPointerDown={(e) => e.stopPropagation()}
          title={
            vfxConnected
              ? 'Click to bypass Pro VFX Stack (zeros uniforms)'
              : 'Click to reconnect Pro VFX Stack'
          }
          className={`nodrag nopan flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[9px] font-mono border transition-all cursor-pointer ${
            vfxConnected
              ? 'bg-purple-500/25 border-purple-400/50 text-purple-200 hover:bg-purple-500/35'
              : 'bg-amber-500/15 border-amber-400/40 text-amber-300 hover:bg-amber-500/25'
          }`}
        >
          <Power className="w-2.5 h-2.5" />
          <span>{vfxConnected ? 'ACTIVE' : 'BYPASS'}</span>
        </button>
      }
    >
      <Handle
        id="in"
        type="target"
        position={Position.Left}
        style={{ top: '34%' }}
        className="glyphart-handle glyphart-handle-sky"
      />
      <Handle
        id="audio-in"
        type="target"
        position={Position.Left}
        style={{ top: '78%' }}
        className="glyphart-handle glyphart-handle-purple"
      />

      {!vfxConnected && (
        <div className="px-2 py-1 rounded-lg bg-amber-500/10 border border-amber-400/25 text-[9.5px] font-mono text-amber-200/85">
          VFX bypassed · shader passes zeroed. Rewire to restore.
        </div>
      )}

      <NodeSlider
        label="Unreal Bloom"
        value={config.bloom}
        min={0}
        max={1}
        step={0.01}
        accent="purple"
        disabled={!vfxConnected}
        onChange={(bloom) => onChange({ bloom })}
      />
      <NodeSlider
        label="Motion Trails"
        value={config.trails}
        min={0}
        max={0.92}
        step={0.01}
        accent="purple"
        disabled={!vfxConnected}
        onChange={(trails) => onChange({ trails })}
      />
      <NodeSlider
        label="RGB Split"
        value={config.rgbSplit}
        min={0}
        max={1}
        step={0.01}
        accent="purple"
        disabled={!vfxConnected}
        onChange={(rgbSplit) => onChange({ rgbSplit })}
      />
      <NodeSlider
        label="ASCII Glitch"
        value={config.glitch}
        min={0}
        max={1}
        step={0.01}
        accent="purple"
        disabled={!vfxConnected}
        onChange={(glitch) => onChange({ glitch })}
      />
      <NodeSlider
        label="3D Particles"
        value={config.particles}
        min={0}
        max={1}
        step={0.01}
        accent="purple"
        disabled={!vfxConnected}
        onChange={(particles) => onChange({ particles })}
      />
      <NodeSlider
        label="CRT Scanlines"
        value={config.scanlines}
        min={0}
        max={0.6}
        step={0.01}
        accent="purple"
        disabled={!vfxConnected}
        onChange={(scanlines) => onChange({ scanlines })}
      />

      <Handle
        id="out"
        type="source"
        position={Position.Right}
        className="glyphart-handle glyphart-handle-sky"
      />
    </NodeCardShell>
  );
});
ProVfxStackNode.displayName = 'ProVfxStackNode';
