import React, { memo, useMemo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Terminal } from 'lucide-react';
import { ASCII_RAMPS } from '../../../data/presets';
import { useI18n } from '../../../i18n/i18n';
import { dataText } from '../../../i18n/dataText';
import { type AsciiRampId, type RenderStyleId } from '../../../types/studio';
import { useNodeGraph } from '../context';
import { NodeSlider, NodeTogglePill, NodeCardShell } from '../controls';
import { type StudioFlowNode } from '../types';

export const RENDER_STYLE_OPTIONS: { id: RenderStyleId; label: string }[] = [
  { id: 'ascii', label: 'ASCII' },
  { id: 'halftone', label: 'Halftone' },
  { id: 'pixel', label: 'Pixel' },
  { id: 'atkinson', label: 'Atkinson' },
  { id: 'braille_dots', label: 'Braille' },
  { id: 'native', label: '4K Native' },
  { id: 'crt_vhs', label: 'CRT/VHS' },
  { id: 'liquid_glass', label: 'Glass' },
  { id: 'contour_ink', label: 'Contour' },
  { id: 'risograph', label: 'Riso' },
  { id: 'stipple_dither', label: 'Stipple' },
  { id: 'edge', label: 'Edge' },
];

export const AsciiEngineNode: React.FC<NodeProps<StudioFlowNode>> = memo(({ selected }) => {
  const { t } = useI18n();
  const { config, onChange } = useNodeGraph();

  const rampEntries = useMemo(
    () =>
      Object.entries(ASCII_RAMPS) as [
        Exclude<AsciiRampId, 'custom'>,
        { name: string; preview: string; chars: string }
      ][],
    []
  );

  const rampPreview =
    config.rampId === 'custom'
      ? config.customRamp
      : ASCII_RAMPS[config.rampId]?.preview ?? '';

  return (
    <NodeCardShell
      title="ASCII Engine HD"
      subtitle="64-Level Atlas & Multi-Style"
      icon={<Terminal className="w-3.5 h-3.5" />}
      accent="sky"
      selected={selected}
      statusControl={
        <span className="px-1.5 py-0.5 rounded-md bg-sky-500/15 border border-sky-400/35 text-[9px] font-mono text-sky-300">
          {config.cellSize}px
        </span>
      }
    >
      <Handle
        id="in"
        type="target"
        position={Position.Left}
        className="glyphart-handle glyphart-handle-sky"
      />

      {/* v4.0 Motore Stile GPU Quick Selector */}
      <div className="space-y-1">
        <div className="flex items-center justify-between text-[10px]">
          <span className="text-white/60">{t('nodes.styleEngine')}</span>
          <span className="font-mono text-[9px] text-sky-300 uppercase">
            {RENDER_STYLE_OPTIONS.find((s) => s.id === config.renderStyle)?.label ?? 'ASCII'}
          </span>
        </div>
        <div className="grid grid-cols-4 gap-1">
          {RENDER_STYLE_OPTIONS.map((style) => {
            const active = config.renderStyle === style.id;
            return (
              <button
                key={style.id}
                type="button"
                aria-pressed={active}
                onClick={() => onChange({ renderStyle: style.id })}
                onPointerDown={(e) => e.stopPropagation()}
                title={t('nodes.gpuStyle', { name: style.label })}
                className={`nodrag nopan py-1 px-0.5 rounded-md text-[8.5px] font-mono border transition-all cursor-pointer truncate ${
                  active
                    ? 'bg-sky-500/25 border-sky-400/60 text-white shadow-[0_0_10px_rgba(56,189,248,0.25)]'
                    : 'bg-[#05070e] border-white/10 text-white/55 hover:text-white/85 hover:border-white/25'
                }`}
              >
                {style.label}
              </button>
            );
          })}
        </div>
      </div>

      <NodeSlider
        label="Cell Size"
        value={config.cellSize}
        min={4}
        max={20}
        step={1}
        display={`${config.cellSize}px`}
        onChange={(cellSize) => onChange({ cellSize })}
      />

      <div className="space-y-1">
        <label htmlFor="ng-char-ramp" className="block text-[10px] text-white/60">Character Ramp</label>
        <select
          id="ng-char-ramp"
          value={config.rampId}
          onChange={(e) => onChange({ rampId: e.target.value as AsciiRampId })}
          onPointerDown={(e) => e.stopPropagation()}
          className="nodrag nopan w-full px-2.5 py-1.5 rounded-lg bg-[#05070e] border border-white/15 hover:border-sky-400/50 focus:border-sky-400 outline-none text-[11px] text-white transition-colors"
        >
          {rampEntries.map(([id, info]) => (
            <option key={id} value={id} className="bg-[#0a0d16] text-white">
              {dataText('ramp', id, 'name', info.name)}
            </option>
          ))}
          <option value="custom" className="bg-[#0a0d16] text-white">
            Custom Ramp
          </option>
        </select>
        <div className="px-2 py-1 rounded-md bg-black/50 border border-white/8 font-mono text-[9.5px] text-sky-300/80 tracking-widest truncate">
          {rampPreview}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        <NodeTogglePill
          label="Edge"
          checked={config.edgeDetection}
          onChange={(edgeDetection) => onChange({ edgeDetection })}
        />
        <NodeTogglePill
          label="ANSI"
          checked={config.ansiBg}
          onChange={(ansiBg) => onChange({ ansiBg })}
        />
        <NodeTogglePill
          label="Dither"
          checked={config.dithering}
          onChange={(dithering) => onChange({ dithering })}
        />
      </div>

      {/* v4.0 / v5.0 Inverti & Seamless Loop Controls */}
      <div className="grid grid-cols-2 gap-1.5">
        <NodeTogglePill
          label={t('nodes.invert')}
          checked={config.invert}
          onChange={(invert) => onChange({ invert })}
        />
        <NodeTogglePill
          label="Seamless Loop"
          checked={config.seamlessLoop}
          accent="purple"
          onChange={(seamlessLoop) => onChange({ seamlessLoop })}
        />
      </div>

      <NodeSlider
        label="Temporal Smooth"
        value={config.temporalSmooth}
        min={0}
        max={0.85}
        step={0.01}
        onChange={(temporalSmooth) => onChange({ temporalSmooth })}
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
AsciiEngineNode.displayName = 'AsciiEngineNode';
