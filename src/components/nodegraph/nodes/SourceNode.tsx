import React, { memo, useMemo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Layers } from 'lucide-react';
import { SCENES } from '../../../data/presets';
import { dataText } from '../../../i18n/dataText';
import { type SceneId } from '../../../types/studio';
import { useNodeGraph } from '../context';
import { NodeSlider, NodeCardShell } from '../controls';
import { type StudioFlowNode } from '../types';

export const SourceNode: React.FC<NodeProps<StudioFlowNode>> = memo(({ selected }) => {
  const { config, onChange } = useNodeGraph();
  const activeScene = useMemo(
    () => SCENES.find((s) => s.id === config.scene) ?? SCENES[0],
    [config.scene]
  );

  return (
    <NodeCardShell
      title="Source Generator"
      subtitle={activeScene.category}
      icon={<Layers className="w-3.5 h-3.5" />}
      accent="sky"
      selected={selected}
      statusControl={
        <span className="px-1.5 py-0.5 rounded-md bg-sky-500/20 border border-sky-400/40 text-[9px] font-mono text-sky-300">
          {activeScene.tag}
        </span>
      }
    >
      <div className="space-y-1">
        <label htmlFor="ng-active-scene" className="block text-[10px] text-white/60">Active Scene</label>
        <select
          id="ng-active-scene"
          value={config.scene}
          onChange={(e) => onChange({ scene: e.target.value as SceneId })}
          onPointerDown={(e) => e.stopPropagation()}
          className="nodrag nopan w-full px-2.5 py-1.5 rounded-lg bg-[#05070e] border border-white/15 hover:border-sky-400/50 focus:border-sky-400 outline-none text-[11px] text-white font-medium transition-colors"
        >
          {SCENES.map((s) => (
            <option key={s.id} value={s.id} className="bg-[#0a0d16] text-white">
              [{s.tag}] {dataText('scene', s.id, 'name', s.name)}
            </option>
          ))}
        </select>
        <p className="text-[9.5px] text-glyph-muted leading-snug line-clamp-2 pt-0.5">
          {dataText('scene', activeScene.id, 'description', activeScene.description)}
        </p>
      </div>

      <NodeSlider
        label="Speed"
        value={config.speed}
        min={0.1}
        max={3.0}
        step={0.05}
        display={`${config.speed.toFixed(2)}x`}
        onChange={(speed) => onChange({ speed })}
      />
      <NodeSlider
        label="Intensity"
        value={config.intensity}
        min={0.2}
        max={2.5}
        step={0.05}
        onChange={(intensity) => onChange({ intensity })}
      />
      <NodeSlider
        label="Scale"
        value={config.scale}
        min={0.4}
        max={2.5}
        step={0.05}
        onChange={(scale) => onChange({ scale })}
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
SourceNode.displayName = 'SourceNode';
