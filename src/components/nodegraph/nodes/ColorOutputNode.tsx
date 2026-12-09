import React, { memo, useEffect, useRef } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Palette } from 'lucide-react';
import { PALETTE_PRESETS } from '../../../data/presets';
import { dataText } from '../../../i18n/dataText';
import { type ColorMode } from '../../../types/studio';
import { useNodeGraph } from '../context';
import { NodeCardShell } from '../controls';
import { clampNum } from '../lfo';
import { type StudioFlowNode } from '../types';

export const ColorOutputNode: React.FC<NodeProps<StudioFlowNode>> = memo(({ selected }) => {
  const {
    config,
    onChange,
    isActive,
    audioLevelRef,
    lfoEnergyRef,
    hasEnabledLfo,
    audioConnected,
  } = useNodeGraph();

  const outAudioBarRef = useRef<HTMLDivElement | null>(null);
  const outLfoBarRef = useRef<HTMLDivElement | null>(null);
  const outMasterBarRef = useRef<HTMLDivElement | null>(null);
  const outReadoutRef = useRef<HTMLSpanElement | null>(null);

  // Lightweight DOM-only RAF loop for Output Live Signal Meters
  useEffect(() => {
    if (!isActive) return;
    let rafId = 0;
    let smoothAudio = 0;
    let smoothLfo = 0;

    const animate = (now: number) => {
      const t = now * 0.003;
      const targetAudio = audioConnected
        ? clampNum(audioLevelRef.current * config.audioGain, 0, 1)
        : clampNum(audioLevelRef.current * 0.4, 0, 1);
      const targetLfo = hasEnabledLfo ? clampNum(lfoEnergyRef.current, 0, 1) : 0;

      smoothAudio += (targetAudio - smoothAudio) * (targetAudio > smoothAudio ? 0.3 : 0.16);
      smoothLfo += (targetLfo - smoothLfo) * 0.25;

      const baseActivity = config.playing ? 0.22 + 0.08 * (0.5 + 0.5 * Math.sin(t)) : 0.06;
      const masterSignal = clampNum(
        Math.max(baseActivity, smoothAudio * 0.85 + smoothLfo * 0.45),
        0.03,
        1
      );

      if (outAudioBarRef.current) {
        outAudioBarRef.current.style.transform = `scaleX(${clampNum(smoothAudio, 0.02, 1).toFixed(3)})`;
      }
      if (outLfoBarRef.current) {
        outLfoBarRef.current.style.transform = `scaleX(${clampNum(smoothLfo, 0.02, 1).toFixed(3)})`;
      }
      if (outMasterBarRef.current) {
        outMasterBarRef.current.style.transform = `scaleX(${masterSignal.toFixed(3)})`;
      }
      if (outReadoutRef.current) {
        outReadoutRef.current.textContent = `${Math.round(masterSignal * 100)}%`;
      }

      rafId = requestAnimationFrame(animate);
    };

    rafId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(rafId);
  }, [
    audioConnected,
    audioLevelRef,
    config.audioGain,
    config.playing,
    hasEnabledLfo,
    isActive,
    lfoEnergyRef,
  ]);

  const gradientPreview = `linear-gradient(90deg, ${config.colors[0]} 0%, ${config.colors[1]} 35%, ${config.colors[2]} 70%, ${config.colors[3]} 100%)`;

  const setColorMode = (colorMode: ColorMode) => {
    onChange({ colorMode });
  };

  return (
    <NodeCardShell
      title="Color & Output"
      subtitle="Grading + Live Display"
      icon={<Palette className="w-3.5 h-3.5" />}
      accent="cyan"
      selected={selected}
      statusControl={
        <span className="flex items-center gap-1 px-1.5 py-0.5 rounded-md bg-emerald-500/15 border border-emerald-400/35 text-[9px] font-mono text-emerald-300">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
          OUT
        </span>
      }
    >
      <Handle
        id="in"
        type="target"
        position={Position.Left}
        className="glyphart-handle glyphart-handle-sky"
      />

      <div className="space-y-1">
        <div className="flex items-center justify-between text-[10px]">
          <span className="text-white/60">Color Mode</span>
          <span className="font-mono text-sky-300 uppercase">{config.colorMode}</span>
        </div>
        <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[#05070e] border border-white/10">
          {(['palette', 'source'] as const).map((mode) => {
            const active = config.colorMode === mode;
            return (
              <button
                key={mode}
                type="button"
                aria-pressed={active}
                onClick={() => setColorMode(mode)}
                onPointerDown={(e) => e.stopPropagation()}
                className={`nodrag nopan py-1 rounded-md text-[10px] font-mono capitalize transition-all cursor-pointer ${
                  active
                    ? 'bg-sky-500/25 text-white border border-sky-400/45 shadow-[0_0_10px_rgba(56,189,248,0.2)]'
                    : 'text-glyph-muted hover:text-white/80 border border-transparent'
                }`}
              >
                {mode === 'palette' ? 'Palette Map' : 'Source RGB'}
              </button>
            );
          })}
        </div>
      </div>

      <div className="space-y-1.5">
        <div className="flex items-center justify-between text-[10px]">
          <span className="text-white/60">Quick Palettes</span>
          <span className="font-mono text-[9px] text-glyph-muted">{PALETTE_PRESETS.length} presets</span>
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {PALETTE_PRESETS.map((preset) => {
            const isSelected =
              config.colorMode === 'palette' && config.paletteId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={isSelected}
                onClick={() =>
                  onChange({
                    paletteId: preset.id,
                    colors: [...preset.colors] as [string, string, string, string],
                    colorMode: 'palette',
                  })
                }
                onPointerDown={(e) => e.stopPropagation()}
                className={`nodrag nopan group p-1.5 rounded-lg border text-left transition-all cursor-pointer ${
                  isSelected
                    ? 'bg-sky-500/15 border-sky-400/60 shadow-[0_0_12px_rgba(56,189,248,0.2)]'
                    : 'bg-white/[0.02] border-white/10 hover:border-white/25 hover:bg-white/[0.05]'
                }`}
              >
                <div
                  className="h-2.5 w-full rounded-sm mb-1"
                  style={{
                    background: `linear-gradient(90deg, ${preset.colors[0]}, ${preset.colors[1]}, ${preset.colors[2]}, ${preset.colors[3]})`,
                  }}
                />
                <div className="text-[9.5px] text-white/80 group-hover:text-white truncate font-medium">
                  {dataText('palette', preset.id, 'name', preset.name)}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      {/* Live Output Signal Meters (Audio + LFO + Master Energy) */}
      <div
        aria-label="Output Live Signal Meter"
        className="pt-1.5 border-t border-white/8 space-y-1.5"
      >
        <div className="flex items-center justify-between text-[9px] font-mono">
          <span className="text-glyph-muted uppercase tracking-wider">LIVE SIGNAL</span>
          <span ref={outReadoutRef} className="text-cyan-300 tabular-nums">
            24%
          </span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden border border-white/10">
          <div
            ref={outMasterBarRef}
            style={{
              background: gradientPreview,
              transform: 'scaleX(0.24)',
              transformOrigin: 'left center',
            }}
            className="h-full w-full rounded-full will-change-transform"
          />
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          <div className="flex items-center gap-1">
            <span className="text-[8px] font-mono text-purple-300/80">AUD</span>
            <div className="h-1 flex-1 rounded-full bg-white/[0.08] overflow-hidden">
              <div
                ref={outAudioBarRef}
                style={{ transform: 'scaleX(0.02)', transformOrigin: 'left center' }}
                className="h-full w-full rounded-full bg-gradient-to-r from-purple-500 to-sky-400 will-change-transform"
              />
            </div>
          </div>
          <div className="flex items-center gap-1">
            <span className="text-[8px] font-mono text-emerald-300/80">LFO</span>
            <div className="h-1 flex-1 rounded-full bg-white/[0.08] overflow-hidden">
              <div
                ref={outLfoBarRef}
                style={{ transform: 'scaleX(0.02)', transformOrigin: 'left center' }}
                className="h-full w-full rounded-full bg-gradient-to-r from-emerald-400 to-cyan-300 will-change-transform"
              />
            </div>
          </div>
        </div>
      </div>

      <div className="pt-1 border-t border-white/8 space-y-1">
        <div className="flex items-center justify-between text-[9.5px] font-mono text-glyph-muted">
          <span>ACTIVE SPECTRUM</span>
          <span className="text-sky-300/80">60 FPS GPU</span>
        </div>
        <div
          className="h-2 w-full rounded-full border border-white/15"
          style={{ background: gradientPreview }}
        />
      </div>
    </NodeCardShell>
  );
});
ColorOutputNode.displayName = 'ColorOutputNode';
