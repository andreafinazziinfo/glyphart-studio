import React, { memo, useEffect, useMemo, useRef } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Power, Radio, Trash2 } from 'lucide-react';
import { useI18n } from '../../../i18n/i18n';
import { useNodeGraph } from '../context';
import { NodeSlider, NodeCardShell } from '../controls';
import { LFO_WAVEFORMS, LFO_TARGETS, DEFAULT_LFO_PARAMS, buildLfoSparklinePath, evalLfoWaveform, clampNum } from '../lfo';
import { type StudioFlowNode, type LfoTarget } from '../types';

export const LfoOscillatorNode: React.FC<NodeProps<StudioFlowNode>> = memo(
  ({ id, data, selected }) => {
    const { t } = useI18n();
    const { isActive, onUpdateLfo, onDeleteLfo } = useNodeGraph();
    const lfo = data.lfo ?? DEFAULT_LFO_PARAMS;

    const pathRef = useRef<SVGPathElement | null>(null);
    const dotRef = useRef<SVGCircleElement | null>(null);
    const lfoMeterBarRef = useRef<HTMLDivElement | null>(null);
    const lfoMeterReadoutRef = useRef<HTMLSpanElement | null>(null);

    const staticWave = useMemo(
      () => buildLfoSparklinePath(lfo.waveform, lfo.amp, 0),
      [lfo.waveform, lfo.amp]
    );

    // Lightweight DOM-only RAF loop for live sparkline + LFO phase signal meter while visible & enabled
    useEffect(() => {
      if (!lfo.enabled || !isActive) {
        if (lfoMeterBarRef.current) {
          lfoMeterBarRef.current.style.transform = 'scaleX(0.02)';
        }
        if (lfoMeterReadoutRef.current) {
          lfoMeterReadoutRef.current.textContent = '0%';
        }
        return;
      }
      let rafId = 0;
      const startTime = performance.now();

      const animate = (now: number) => {
        const elapsedSec = (now - startTime) / 1000;
        const phaseOffset = -(elapsedSec * lfo.freq);
        const { path, endY } = buildLfoSparklinePath(lfo.waveform, lfo.amp, phaseOffset);
        if (pathRef.current) {
          pathRef.current.setAttribute('d', path);
        }
        if (dotRef.current) {
          dotRef.current.setAttribute('cy', endY.toFixed(1));
        }

        const phase01 = (elapsedSec * lfo.freq) % 1;
        const bipolar = evalLfoWaveform(lfo.waveform, phase01);
        const uniLevel = clampNum(((bipolar + 1) * 0.5) * clampNum(lfo.amp, 0, 1), 0, 1);

        if (lfoMeterBarRef.current) {
          lfoMeterBarRef.current.style.transform = `scaleX(${Math.max(0.02, uniLevel).toFixed(3)})`;
        }
        if (lfoMeterReadoutRef.current) {
          lfoMeterReadoutRef.current.textContent = `${Math.round(uniLevel * 100)}%`;
        }

        rafId = requestAnimationFrame(animate);
      };

      rafId = requestAnimationFrame(animate);
      return () => cancelAnimationFrame(rafId);
    }, [isActive, lfo.amp, lfo.enabled, lfo.freq, lfo.waveform]);

    const gradId = `lfo-spark-${id}`;

    return (
      <NodeCardShell
        title={data.label || 'LFO Oscillator'}
        subtitle={`MOD → ${lfo.target.toUpperCase()}`}
        icon={<Radio className="w-3.5 h-3.5" />}
        accent="emerald"
        selected={selected}
        bypassed={!lfo.enabled}
        statusControl={
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => onUpdateLfo(id, { enabled: !lfo.enabled })}
              onPointerDown={(e) => e.stopPropagation()}
              title={lfo.enabled ? t('nodes.lfoDisable') : t('nodes.lfoEnable')}
              className={`nodrag nopan flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[9px] font-mono border transition-all cursor-pointer ${
                lfo.enabled
                  ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30'
                  : 'bg-amber-500/15 border-amber-400/40 text-amber-300 hover:bg-amber-500/25'
              }`}
            >
              <Power className="w-2.5 h-2.5" />
              <span>{lfo.enabled ? 'ON' : 'OFF'}</span>
            </button>
            <button
              type="button"
              onClick={() => onDeleteLfo(id)}
              onPointerDown={(e) => e.stopPropagation()}
              title={t('nodes.lfoRemove')}
              aria-label={t('nodes.lfoRemove')}
              className="nodrag nopan p-1 rounded-md bg-red-500/10 hover:bg-red-500/25 border border-red-400/25 text-red-300 transition-colors cursor-pointer"
            >
              <Trash2 className="w-2.5 h-2.5" />
            </button>
          </div>
        }
      >
        {/* Live Animated Mini SVG Sparkline + Live Phase Signal Meter */}
        <div
          className={`rounded-lg bg-[#04070d] border px-1.5 py-1 space-y-1 transition-opacity ${
            lfo.enabled ? 'border-emerald-400/25 opacity-100' : 'border-white/10 opacity-45'
          }`}
        >
          <svg
            viewBox="0 0 224 34"
            className="w-full h-[34px] block overflow-visible"
            aria-label={`Forma d'onda LFO ${lfo.waveform}`}
          >
            <defs>
              <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
                <stop offset="0%" stopColor="#38bdf8" />
                <stop offset="55%" stopColor="#34d399" />
                <stop offset="100%" stopColor="#a7f3d0" />
              </linearGradient>
            </defs>
            <line
              x1="4"
              y1="17"
              x2="220"
              y2="17"
              stroke="rgba(255,255,255,0.12)"
              strokeWidth="0.8"
              strokeDasharray="3 3"
            />
            <path
              ref={pathRef}
              d={staticWave.path}
              fill="none"
              stroke={`url(#${gradId})`}
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle
              ref={dotRef}
              cx="220"
              cy={staticWave.endY}
              r="2.6"
              fill={lfo.enabled ? '#34d399' : '#64748b'}
            />
          </svg>

          <div
            aria-label="LFO Live Signal Meter"
            className="flex items-center gap-1.5 pt-0.5 border-t border-white/[0.06]"
          >
            <span className="text-[8.5px] font-mono text-emerald-300/80 uppercase tracking-wider shrink-0">
              PHASE
            </span>
            <div className="h-1.5 flex-1 rounded-full bg-white/[0.08] overflow-hidden">
              <div
                ref={lfoMeterBarRef}
                style={{ transform: 'scaleX(0.02)', transformOrigin: 'left center' }}
                className="h-full w-full rounded-full bg-gradient-to-r from-sky-400 via-emerald-400 to-teal-200 will-change-transform"
              />
            </div>
            <span
              ref={lfoMeterReadoutRef}
              className="text-[8.5px] font-mono text-emerald-200 tabular-nums w-7 text-right shrink-0"
            >
              0%
            </span>
          </div>
        </div>

        {/* Waveform Selector */}
        <div className="space-y-1">
          <div className="flex items-center justify-between text-[10px]">
            <span className="text-white/60">Waveform</span>
            <span className="font-mono text-[9px] text-emerald-300 uppercase">
              {lfo.waveform}
            </span>
          </div>
          <div className="grid grid-cols-4 gap-1">
            {LFO_WAVEFORMS.map((wf) => {
              const active = lfo.waveform === wf.value;
              return (
                <button
                  key={wf.value}
                  type="button"
                  aria-pressed={active}
                  onClick={() => onUpdateLfo(id, { waveform: wf.value })}
                  onPointerDown={(e) => e.stopPropagation()}
                  className={`nodrag nopan py-1 rounded-md text-[9.5px] font-mono border transition-all cursor-pointer ${
                    active
                      ? 'bg-emerald-500/20 border-emerald-400/55 text-emerald-200 shadow-[0_0_10px_rgba(52,211,153,0.2)]'
                      : 'bg-[#05070e] border-white/10 text-white/55 hover:text-white/85 hover:border-white/25'
                  }`}
                >
                  {wf.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Target Parameter Selector */}
        <div className="flex items-center justify-between gap-2">
          <span className="text-[10px] text-white/65 shrink-0">Target</span>
          <select
            aria-label={t('nodes.lfoTarget')}
            value={lfo.target}
            onChange={(e) => onUpdateLfo(id, { target: e.target.value as LfoTarget })}
            onPointerDown={(e) => e.stopPropagation()}
            className="nodrag nopan w-[148px] px-2 py-1 rounded-lg bg-[#05070e] border border-emerald-400/30 hover:border-emerald-400/60 focus:border-emerald-400 outline-none text-[10px] font-mono text-emerald-100 transition-colors"
          >
            {LFO_TARGETS.map((opt) => (
              <option key={opt.value} value={opt.value} className="bg-[#0a0d16] text-white">
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <NodeSlider
          label="Frequency"
          value={lfo.freq}
          min={0.1}
          max={4.0}
          step={0.05}
          display={`${lfo.freq.toFixed(2)} Hz`}
          accent="emerald"
          disabled={!lfo.enabled}
          onChange={(freq) => onUpdateLfo(id, { freq })}
        />

        <NodeSlider
          label="Amplitude"
          value={lfo.amp}
          min={0}
          max={1}
          step={0.01}
          display={`${Math.round(lfo.amp * 100)}%`}
          accent="emerald"
          disabled={!lfo.enabled}
          onChange={(amp) => onUpdateLfo(id, { amp })}
        />

        <Handle
          id="out"
          type="source"
          position={Position.Right}
          className="glyphart-handle glyphart-handle-emerald"
        />
      </NodeCardShell>
    );
  }
);
LfoOscillatorNode.displayName = 'LfoOscillatorNode';
