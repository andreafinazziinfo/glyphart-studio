import React, { memo, useEffect, useRef } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import { Activity, Power } from 'lucide-react';
import { type AudioRouting, type AudioTarget } from '../../../types/studio';
import { useNodeGraph } from '../context';
import { NodeSlider, NodeCardShell } from '../controls';
import { clampNum } from '../lfo';
import { type StudioFlowNode } from '../types';

export const AUDIO_TARGETS: { value: AudioTarget; label: string }[] = [
  { value: 'none', label: 'None (Off)' },
  { value: 'intensity', label: 'Intensity' },
  { value: 'bloom', label: 'Bloom' },
  { value: 'glitch', label: 'Glitch' },
  { value: 'rgbSplit', label: 'RGB Split' },
  { value: 'scale', label: 'Scale' },
  { value: 'kaleidoscope', label: 'Kaleidoscope' },
];

export const AudioFftRouterNode: React.FC<NodeProps<StudioFlowNode>> = memo(({ selected }) => {
  const { config, onChange, isActive, audioLevelRef, audioConnected, onToggleStage } =
    useNodeGraph();

  const masterBarRef = useRef<HTMLDivElement | null>(null);
  const bassBarRef = useRef<HTMLDivElement | null>(null);
  const midBarRef = useRef<HTMLDivElement | null>(null);
  const trebleBarRef = useRef<HTMLDivElement | null>(null);
  const levelReadoutRef = useRef<HTMLSpanElement | null>(null);

  // Lightweight DOM-only RAF signal meter (zero React re-renders / zero node array recreations)
  useEffect(() => {
    if (!isActive) return;
    let rafId = 0;
    let smoothed = 0;

    const animate = (now: number) => {
      const t = now * 0.004;
      const raw = audioConnected ? clampNum(audioLevelRef.current * config.audioGain, 0, 1) : 0;
      const target =
        raw > 0.005
          ? raw
          : audioConnected && config.audioReactive
          ? 0.04 + 0.03 * (0.5 + 0.5 * Math.sin(t * 1.4))
          : 0;
      smoothed += (target - smoothed) * (target > smoothed ? 0.32 : 0.16);

      const bassLvl = clampNum(smoothed * (0.94 + 0.14 * Math.sin(t * 1.1)), 0.02, 1);
      const midLvl = clampNum(smoothed * (0.82 + 0.18 * Math.sin(t * 1.9 + 1.1)), 0.02, 1);
      const trebleLvl = clampNum(smoothed * (0.72 + 0.22 * Math.sin(t * 2.8 + 2.3)), 0.02, 1);
      const displayMaster = audioConnected ? clampNum(smoothed, 0.02, 1) : 0.02;

      if (masterBarRef.current) {
        masterBarRef.current.style.transform = `scaleX(${displayMaster.toFixed(3)})`;
      }
      if (bassBarRef.current) {
        bassBarRef.current.style.transform = `scaleX(${(audioConnected ? bassLvl : 0.02).toFixed(3)})`;
      }
      if (midBarRef.current) {
        midBarRef.current.style.transform = `scaleX(${(audioConnected ? midLvl : 0.02).toFixed(3)})`;
      }
      if (trebleBarRef.current) {
        trebleBarRef.current.style.transform = `scaleX(${(audioConnected ? trebleLvl : 0.02).toFixed(3)})`;
      }
      if (levelReadoutRef.current) {
        levelReadoutRef.current.textContent = `${Math.round(smoothed * 100)}%`;
      }

      rafId = requestAnimationFrame(animate);
    };

    rafId = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(rafId);
  }, [audioConnected, audioLevelRef, config.audioGain, config.audioReactive, isActive]);

  const updateRoute = (band: keyof AudioRouting, target: AudioTarget) => {
    onChange({
      audioRouting: {
        ...config.audioRouting,
        [band]: target,
      },
    });
  };

  return (
    <NodeCardShell
      title="Audio FFT Router"
      subtitle="3-Band Modulation Bus"
      icon={<Activity className="w-3.5 h-3.5" />}
      accent="purple"
      selected={selected}
      bypassed={!audioConnected}
      statusControl={
        <button
          type="button"
          onClick={() => onToggleStage('audio')}
          onPointerDown={(e) => e.stopPropagation()}
          title={audioConnected ? 'Disconnect Audio FFT bus' : 'Reconnect Audio FFT bus'}
          className={`nodrag nopan flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[9px] font-mono border transition-all cursor-pointer ${
            audioConnected
              ? 'bg-purple-500/25 border-purple-400/50 text-purple-200 hover:bg-purple-500/35'
              : 'bg-amber-500/15 border-amber-400/40 text-amber-300 hover:bg-amber-500/25'
          }`}
        >
          <Power className="w-2.5 h-2.5" />
          <span>{audioConnected ? (config.audioReactive ? 'LIVE' : 'WIRED') : 'BYPASS'}</span>
        </button>
      }
    >
      {/* Live Audio Reactive Signal Meter */}
      <div
        aria-label="Audio Live Signal Meter"
        className={`rounded-lg bg-[#05070e] border px-2 py-1.5 space-y-1.5 transition-opacity ${
          audioConnected ? 'border-purple-400/25 opacity-100' : 'border-white/10 opacity-40'
        }`}
      >
        <div className="flex items-center justify-between text-[9px] font-mono">
          <span className="text-purple-200/80 uppercase tracking-wider flex items-center gap-1">
            <span className="w-1.5 h-1.5 rounded-full bg-purple-400 animate-pulse" />
            Audio Energy
          </span>
          <span ref={levelReadoutRef} className="text-sky-300 tabular-nums">
            0%
          </span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-white/[0.08] overflow-hidden">
          <div
            ref={masterBarRef}
            style={{ transform: 'scaleX(0.02)', transformOrigin: 'left center' }}
            className="h-full w-full rounded-full bg-gradient-to-r from-purple-500 via-fuchsia-400 to-sky-400 will-change-transform"
          />
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {[
            { label: 'B', ref: bassBarRef, grad: 'from-purple-500 to-violet-300' },
            { label: 'M', ref: midBarRef, grad: 'from-fuchsia-500 to-pink-300' },
            { label: 'T', ref: trebleBarRef, grad: 'from-sky-500 to-cyan-200' },
          ].map((meter) => (
            <div key={meter.label} className="flex items-center gap-1">
              <span className="text-[8px] font-mono text-glyph-muted">{meter.label}</span>
              <div className="h-1 flex-1 rounded-full bg-white/[0.08] overflow-hidden">
                <div
                  ref={meter.ref}
                  style={{ transform: 'scaleX(0.02)', transformOrigin: 'left center' }}
                  className={`h-full w-full rounded-full bg-gradient-to-r ${meter.grad} will-change-transform`}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className={`space-y-2 ${!audioConnected ? 'opacity-35 pointer-events-none' : ''}`}>
        {(
          [
            { key: 'bass', label: 'Bass (20-250Hz)', dot: 'bg-purple-400' },
            { key: 'mid', label: 'Mid (250Hz-2kHz)', dot: 'bg-fuchsia-400' },
            { key: 'treble', label: 'Treble (2k-16kHz)', dot: 'bg-sky-400' },
          ] as const
        ).map((band) => (
          <div key={band.key} className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5 text-[10px] text-white/70 shrink-0">
              <span className={`w-1.5 h-1.5 rounded-full ${band.dot}`} />
              {band.label.split(' ')[0]}
            </span>
            <select
              aria-label={`Destinazione audio ${band.label.split(' ')[0]}`}
              value={config.audioRouting[band.key]}
              disabled={!audioConnected}
              onChange={(e) => updateRoute(band.key, e.target.value as AudioTarget)}
              onPointerDown={(e) => e.stopPropagation()}
              className="nodrag nopan w-[136px] px-2 py-1 rounded-lg bg-[#05070e] border border-purple-400/25 hover:border-purple-400/55 focus:border-purple-400 outline-none text-[10px] font-mono text-purple-100 transition-colors"
            >
              {AUDIO_TARGETS.map((opt) => (
                <option key={opt.value} value={opt.value} className="bg-[#0a0d16] text-white">
                  {opt.label}
                </option>
              ))}
            </select>
          </div>
        ))}
      </div>

      <NodeSlider
        label="Audio Gain"
        value={config.audioGain}
        min={0.2}
        max={3.0}
        step={0.05}
        display={`${config.audioGain.toFixed(2)}x`}
        accent="purple"
        disabled={!audioConnected}
        onChange={(audioGain) => onChange({ audioGain })}
      />

      <Handle
        id="out"
        type="source"
        position={Position.Right}
        className="glyphart-handle glyphart-handle-purple"
      />
    </NodeCardShell>
  );
});
AudioFftRouterNode.displayName = 'AudioFftRouterNode';
