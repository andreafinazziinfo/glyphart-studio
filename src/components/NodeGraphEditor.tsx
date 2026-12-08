import React, {
  createContext,
  memo,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  addEdge,
  Background,
  BackgroundVariant,
  type Connection,
  Controls,
  type Edge,
  Handle,
  MarkerType,
  MiniMap,
  type Node,
  type NodeProps,
  type NodeTypes,
  Position,
  ReactFlow,
  ReactFlowProvider,
  reconnectEdge,
  useEdgesState,
  useNodesState,
  useReactFlow,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  Activity,
  Cpu,
  Layers,
  Palette,
  Power,
  Radio,
  RotateCcw,
  Sparkles,
  Terminal,
  Trash2,
  Wand2,
  Waves,
  Workflow,
} from 'lucide-react';
import {
  ASCII_RAMPS,
  DEFAULT_CONFIG,
  PALETTE_PRESETS,
  SCENES,
} from '../data/presets';
import type { AudioLevelStore } from '../state/audioStore';
import type {
  AsciiRampId,
  AudioRouting,
  AudioTarget,
  ColorMode,
  RenderStyleId,
  SceneId,
  StudioConfig,
} from '../types/studio';
import { useI18n } from '../i18n/i18n';
import { dataText } from '../i18n/dataText';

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

type StudioNodeId = 'source' | 'geometry' | 'audio' | 'vfx' | 'ascii' | 'output';
type ToggleableStage = 'geometry' | 'vfx' | 'audio';

type LfoWaveform = 'sine' | 'triangle' | 'saw' | 'square';
type LfoTarget =
  | 'bloom'
  | 'glitch'
  | 'rgbSplit'
  | 'waveWarp'
  | 'scale'
  | 'intensity'
  | 'kaleidoscope';

interface LfoParams {
  waveform: LfoWaveform;
  freq: number;
  amp: number;
  target: LfoTarget;
  enabled: boolean;
}

interface StudioNodeData extends Record<string, unknown> {
  label: string;
  lfo?: LfoParams;
}

type StudioFlowNode = Node<StudioNodeData>;

interface NodeGraphContextValue {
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

const NodeGraphContext = createContext<NodeGraphContextValue | null>(null);

function useNodeGraph(): NodeGraphContextValue {
  const ctx = useContext(NodeGraphContext);
  if (!ctx) {
    throw new Error('NodeGraph components must be rendered within NodeGraphContext');
  }
  return ctx;
}

const MAX_LFO_NODES = 3;

const LFO_WAVEFORMS: { value: LfoWaveform; label: string }[] = [
  { value: 'sine', label: 'Sine' },
  { value: 'triangle', label: 'Triangle' },
  { value: 'saw', label: 'Saw' },
  { value: 'square', label: 'Square' },
];

const LFO_TARGETS: { value: LfoTarget; label: string }[] = [
  { value: 'bloom', label: 'Bloom' },
  { value: 'glitch', label: 'Glitch' },
  { value: 'rgbSplit', label: 'RGB Split' },
  { value: 'waveWarp', label: 'Wave Warp' },
  { value: 'scale', label: 'Scale' },
  { value: 'intensity', label: 'Intensity' },
  { value: 'kaleidoscope', label: 'Kaleidoscope' },
];

const LFO_PRESET_SLOTS: { position: { x: number; y: number }; lfo: LfoParams }[] = [
  {
    position: { x: 24, y: 404 },
    lfo: { waveform: 'sine', freq: 0.65, amp: 0.72, target: 'bloom', enabled: true },
  },
  {
    position: { x: 328, y: 632 },
    lfo: { waveform: 'triangle', freq: 0.45, amp: 0.45, target: 'waveWarp', enabled: true },
  },
  {
    position: { x: 642, y: 540 },
    lfo: { waveform: 'saw', freq: 0.85, amp: 0.55, target: 'rgbSplit', enabled: true },
  },
];

const RENDER_STYLE_OPTIONS: { id: RenderStyleId; label: string }[] = [
  { id: 'ascii', label: 'ASCII' },
  { id: 'halftone', label: 'Halftone' },
  { id: 'pixel', label: 'Pixel' },
  { id: 'atkinson', label: 'Atkinson' },
  { id: 'braille_dots', label: 'Braille' },
];

function clampNum(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function evalLfoWaveform(waveform: LfoWaveform, phase01: number): number {
  const p = ((phase01 % 1) + 1) % 1;
  if (waveform === 'sine') return Math.sin(p * Math.PI * 2);
  if (waveform === 'triangle') {
    return p < 0.25 ? p * 4 : p < 0.75 ? 2 - p * 4 : p * 4 - 4;
  }
  if (waveform === 'saw') return p * 2 - 1;
  return p < 0.5 ? 1 : -1;
}

function buildLfoSparklinePath(
  waveform: LfoWaveform,
  amp: number,
  phaseOffset: number
): { path: string; endY: number } {
  const width = 216;
  const padX = 4;
  const midY = 17;
  const maxHalfH = 12;
  const samples = 54;
  const cycles = 2;
  const segments: string[] = [];
  let endY = midY;

  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const val = evalLfoWaveform(waveform, t * cycles + phaseOffset) * clampNum(amp, 0, 1);
    const px = padX + t * width;
    const py = midY - val * maxHalfH;
    segments.push(`${i === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`);
    if (i === samples) endY = py;
  }

  return { path: segments.join(' '), endY };
}

function isLfoNodeId(id: string): boolean {
  return id.startsWith('lfo-');
}

const VALID_LFO_WAVEFORMS = new Set<LfoWaveform>(['sine', 'triangle', 'saw', 'square']);
const VALID_LFO_TARGETS = new Set<LfoTarget>([
  'bloom',
  'glitch',
  'rgbSplit',
  'waveWarp',
  'scale',
  'intensity',
  'kaleidoscope',
]);

const AUDIO_TARGETS: { value: AudioTarget; label: string }[] = [
  { value: 'none', label: 'None (Off)' },
  { value: 'intensity', label: 'Intensity' },
  { value: 'bloom', label: 'Bloom' },
  { value: 'glitch', label: 'Glitch' },
  { value: 'rgbSplit', label: 'RGB Split' },
  { value: 'scale', label: 'Scale' },
  { value: 'kaleidoscope', label: 'Kaleidoscope' },
];

type GeometrySnapshot = Pick<
  StudioConfig,
  'waveWarp' | 'kaleidoscope' | 'twist' | 'mirrorX' | 'mirrorY'
>;

type VfxSnapshot = Pick<
  StudioConfig,
  'bloom' | 'trails' | 'rgbSplit' | 'glitch' | 'particles' | 'scanlines'
>;

const GEOMETRY_BYPASS: GeometrySnapshot = {
  waveWarp: 0,
  kaleidoscope: 0,
  twist: 0,
  mirrorX: false,
  mirrorY: false,
};

const GEOMETRY_RESTORE_DEFAULTS: GeometrySnapshot = {
  waveWarp: 0.24,
  kaleidoscope: 0,
  twist: 0.3,
  mirrorX: false,
  mirrorY: false,
};

const VFX_BYPASS: VfxSnapshot = {
  bloom: 0,
  trails: 0,
  rgbSplit: 0,
  glitch: 0,
  particles: 0,
  scanlines: 0,
};

const VFX_RESTORE_DEFAULTS: VfxSnapshot = {
  bloom: DEFAULT_CONFIG.bloom,
  trails: DEFAULT_CONFIG.trails,
  rgbSplit: DEFAULT_CONFIG.rgbSplit,
  glitch: DEFAULT_CONFIG.glitch,
  particles: DEFAULT_CONFIG.particles,
  scanlines: DEFAULT_CONFIG.scanlines,
};

const AUDIO_ROUTING_BYPASS: AudioRouting = {
  bass: 'none',
  mid: 'none',
  treble: 'none',
};

const AUDIO_ROUTING_DEFAULTS: AudioRouting = {
  ...DEFAULT_CONFIG.audioRouting,
};

function hasActiveGeometry(cfg: StudioConfig): boolean {
  return (
    cfg.waveWarp > 0.001 ||
    cfg.kaleidoscope > 0 ||
    Math.abs(cfg.twist) > 0.001 ||
    cfg.mirrorX ||
    cfg.mirrorY
  );
}

function hasActiveVfx(cfg: StudioConfig): boolean {
  return (
    cfg.bloom > 0.001 ||
    cfg.trails > 0.001 ||
    cfg.rgbSplit > 0.001 ||
    cfg.glitch > 0.001 ||
    cfg.particles > 0.001 ||
    cfg.scanlines > 0.001
  );
}

function hasActiveAudioRouting(routing: AudioRouting): boolean {
  return routing.bass !== 'none' || routing.mid !== 'none' || routing.treble !== 'none';
}

function makeSignalEdge(
  id: string,
  source: string,
  target: string,
  variant: 'sky' | 'purple' | 'emerald' = 'sky',
  targetHandle = 'in',
  sourceHandle = 'out'
): Edge {
  const stroke =
    variant === 'emerald' ? '#34d399' : variant === 'purple' ? '#a855f7' : '#38bdf8';
  return {
    id,
    source,
    target,
    sourceHandle,
    targetHandle,
    type: 'default',
    animated: true,
    style: {
      stroke,
      strokeWidth: variant === 'sky' ? 2.5 : 2.2,
      strokeDasharray: variant === 'emerald' ? '6 4' : undefined,
      filter:
        variant === 'emerald'
          ? 'drop-shadow(0 0 6px rgba(52, 211, 153, 0.7))'
          : variant === 'purple'
          ? 'drop-shadow(0 0 6px rgba(168, 85, 247, 0.7))'
          : 'drop-shadow(0 0 7px rgba(56, 189, 248, 0.7))',
    },
    markerEnd: {
      type: MarkerType.ArrowClosed,
      color: stroke,
      width: 16,
      height: 16,
    },
  };
}

const INITIAL_NODES: StudioFlowNode[] = [
  {
    id: 'source',
    type: 'sourceNode',
    position: { x: 24, y: 72 },
    deletable: false,
    data: { label: 'Source Generator' },
  },
  {
    id: 'geometry',
    type: 'geometryNode',
    position: { x: 328, y: 18 },
    deletable: false,
    data: { label: 'Geometry Warp' },
  },
  {
    id: 'audio',
    type: 'audioNode',
    position: { x: 328, y: 382 },
    deletable: false,
    data: { label: 'Audio FFT Router' },
  },
  {
    id: 'vfx',
    type: 'vfxNode',
    position: { x: 642, y: 36 },
    deletable: false,
    data: { label: 'Pro VFX Stack' },
  },
  {
    id: 'ascii',
    type: 'asciiNode',
    position: { x: 956, y: 26 },
    deletable: false,
    data: { label: 'ASCII Engine HD' },
  },
  {
    id: 'output',
    type: 'outputNode',
    position: { x: 1272, y: 58 },
    deletable: false,
    data: { label: 'Color & Output' },
  },
];

const FULL_PIPELINE_EDGES: Edge[] = [
  makeSignalEdge('e-source-geometry', 'source', 'geometry', 'sky'),
  makeSignalEdge('e-geometry-vfx', 'geometry', 'vfx', 'sky'),
  makeSignalEdge('e-audio-vfx', 'audio', 'vfx', 'purple', 'audio-in', 'out'),
  makeSignalEdge('e-vfx-ascii', 'vfx', 'ascii', 'sky'),
  makeSignalEdge('e-ascii-output', 'ascii', 'output', 'sky'),
];

const PURE_BYPASS_GEOMETRY_EDGES: Edge[] = [
  makeSignalEdge('e-source-vfx', 'source', 'vfx', 'sky'),
  makeSignalEdge('e-audio-vfx', 'audio', 'vfx', 'purple', 'audio-in', 'out'),
  makeSignalEdge('e-vfx-ascii', 'vfx', 'ascii', 'sky'),
  makeSignalEdge('e-ascii-output', 'ascii', 'output', 'sky'),
];

interface NodeRecipe {
  id: string;
  name: string;
  badge: string;
  accent: string;
  edges: Edge[];
  config: Partial<StudioConfig>;
}

const NODE_RECIPES: NodeRecipe[] = [
  {
    id: 'cosmic_cyber',
    name: 'Cosmic Cyber',
    badge: 'SDF + BLOOM',
    accent: 'from-sky-400 to-purple-500',
    edges: FULL_PIPELINE_EDGES,
    config: {
      scene: 'sdf_torus',
      speed: 1.15,
      intensity: 1.15,
      scale: 1.05,
      waveWarp: 0.18,
      kaleidoscope: 0,
      twist: 0.35,
      mirrorX: false,
      mirrorY: false,
      audioGain: 1.4,
      audioRouting: {
        bass: 'intensity',
        mid: 'bloom',
        treble: 'rgbSplit',
      },
      bloom: 0.72,
      trails: 0.38,
      rgbSplit: 0.22,
      glitch: 0.08,
      particles: 0.55,
      scanlines: 0.12,
      cellSize: 8,
      rampId: 'full_ascii_64',
      edgeDetection: true,
      ansiBg: false,
      dithering: false,
      temporalSmooth: 0.2,
      colorMode: 'palette',
      paletteId: 'glyphart_cosmic',
      colors: ['#1638b8', '#38bdf8', '#a855f7', '#ffffff'],
    },
  },
  {
    id: 'glitch_kaleidoscope',
    name: 'Glitch Kaleidoscope',
    badge: '6x SYM + FX',
    accent: 'from-purple-400 to-fuchsia-500',
    edges: FULL_PIPELINE_EDGES,
    config: {
      scene: 'curl_aurora',
      speed: 1.35,
      intensity: 1.25,
      scale: 1.1,
      waveWarp: 0.42,
      kaleidoscope: 6,
      twist: 0.65,
      mirrorX: true,
      mirrorY: false,
      audioGain: 1.6,
      audioRouting: {
        bass: 'kaleidoscope',
        mid: 'glitch',
        treble: 'rgbSplit',
      },
      bloom: 0.65,
      trails: 0.45,
      rgbSplit: 0.48,
      glitch: 0.55,
      particles: 0.4,
      scanlines: 0.24,
      cellSize: 7,
      rampId: 'tech',
      edgeDetection: false,
      ansiBg: true,
      dithering: true,
      temporalSmooth: 0.08,
      colorMode: 'palette',
      paletteId: 'ultraviolet',
      colors: ['#2e1065', '#7c3aed', '#38bdf8', '#f5f3ff'],
    },
  },
  {
    id: 'liquid_ribbons_pure',
    name: 'Liquid Ribbons Pure',
    badge: 'CLEAN BYPASS',
    accent: 'from-cyan-300 to-sky-500',
    edges: PURE_BYPASS_GEOMETRY_EDGES,
    config: {
      scene: 'ribbons',
      speed: 0.85,
      intensity: 1.0,
      scale: 1.0,
      waveWarp: 0,
      kaleidoscope: 0,
      twist: 0,
      mirrorX: false,
      mirrorY: false,
      audioGain: 1.1,
      audioRouting: {
        bass: 'scale',
        mid: 'bloom',
        treble: 'none',
      },
      bloom: 0.48,
      trails: 0.32,
      rgbSplit: 0.06,
      glitch: 0,
      particles: 0.2,
      scanlines: 0,
      cellSize: 8,
      rampId: 'detailed',
      edgeDetection: false,
      ansiBg: false,
      dithering: false,
      temporalSmooth: 0.3,
      colorMode: 'palette',
      paletteId: 'ice_chrome',
      colors: ['#0f296b', '#0284c7', '#7dd3fc', '#ffffff'],
    },
  },
  {
    id: 'humanoid_edge_pro',
    name: 'Humanoid Edge Pro',
    badge: '3D + SOBEL',
    accent: 'from-amber-400 to-sky-400',
    edges: FULL_PIPELINE_EDGES,
    config: {
      scene: 'humanoid_3d',
      speed: 0.95,
      intensity: 1.15,
      scale: 1.0,
      waveWarp: 0.06,
      kaleidoscope: 0,
      twist: 0,
      mirrorX: false,
      mirrorY: false,
      audioGain: 1.3,
      audioRouting: {
        bass: 'intensity',
        mid: 'bloom',
        treble: 'rgbSplit',
      },
      bloom: 0.62,
      trails: 0.22,
      rgbSplit: 0.14,
      glitch: 0,
      particles: 0.42,
      scanlines: 0.08,
      cellSize: 6,
      rampId: 'full_ascii_64',
      edgeDetection: true,
      ansiBg: false,
      dithering: false,
      temporalSmooth: 0.22,
      colorMode: 'palette',
      paletteId: 'molten_glass',
      colors: ['#1e3a8a', '#ea580c', '#fbbf24', '#ffffff'],
    },
  },
];

function computePipelineConnectivity(edges: Edge[]) {
  const geometryHasIn = edges.some((e) => e.target === 'geometry' && !isLfoNodeId(e.source));
  const geometryHasOut = edges.some((e) => e.source === 'geometry');
  const vfxHasMainIn = edges.some(
    (e) => e.target === 'vfx' && e.targetHandle !== 'audio-in' && !isLfoNodeId(e.source)
  );
  const vfxHasOut = edges.some((e) => e.source === 'vfx');
  const audioHasOut = edges.some((e) => e.source === 'audio');

  return {
    geometryConnected: geometryHasIn && geometryHasOut,
    vfxConnected: vfxHasMainIn && vfxHasOut,
    audioConnected: audioHasOut,
  };
}

/* -------------------------------------------------------------------------- */
/*  Compact Reusable Node Controls                                            */
/* -------------------------------------------------------------------------- */

interface NodeSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display?: string;
  disabled?: boolean;
  accent?: 'sky' | 'purple' | 'emerald';
  onChange: (val: number) => void;
}

const NodeSlider: React.FC<NodeSliderProps> = ({
  label,
  value,
  min,
  max,
  step,
  display,
  disabled = false,
  accent = 'sky',
  onChange,
}) => (
  <div className={`space-y-1 ${disabled ? 'opacity-35 pointer-events-none' : ''}`}>
    <div className="flex items-center justify-between text-[10px] leading-none">
      <span className="text-white/65 tracking-wide">{label}</span>
      <span
        className={`font-mono tabular-nums ${
          accent === 'emerald'
            ? 'text-emerald-300'
            : accent === 'purple'
            ? 'text-purple-300'
            : 'text-sky-300'
        }`}
      >
        {display ?? value.toFixed(step < 1 ? 2 : 0)}
      </span>
    </div>
    <input
      type="range"
      aria-label={label}
      aria-valuetext={display ?? value.toFixed(step < 1 ? 2 : 0)}
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(Number(e.target.value))}
      onPointerDown={(e) => e.stopPropagation()}
      className={`nodrag nopan studio-slider ${
        accent === 'emerald'
          ? 'node-slider-emerald'
          : accent === 'purple'
          ? 'node-slider-purple'
          : ''
      }`}
    />
  </div>
);

interface NodeTogglePillProps {
  label: string;
  checked: boolean;
  disabled?: boolean;
  accent?: 'sky' | 'purple';
  onChange: (checked: boolean) => void;
}

const NodeTogglePill: React.FC<NodeTogglePillProps> = ({
  label,
  checked,
  disabled = false,
  accent = 'sky',
  onChange,
}) => (
  <button
    type="button"
    aria-pressed={checked}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    onPointerDown={(e) => e.stopPropagation()}
    className={`nodrag nopan flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg text-[10px] font-mono border transition-all ${
      disabled ? 'opacity-35 pointer-events-none' : 'cursor-pointer'
    } ${
      checked
        ? accent === 'purple'
          ? 'bg-purple-500/20 border-purple-400/50 text-purple-200 shadow-[0_0_12px_rgba(168,85,247,0.2)]'
          : 'bg-sky-500/20 border-sky-400/50 text-sky-200 shadow-[0_0_12px_rgba(56,189,248,0.2)]'
        : 'bg-white/[0.03] border-white/10 text-glyph-muted hover:text-white/80 hover:border-white/20'
    }`}
  >
    <span className="truncate">{label}</span>
    <span
      className={`w-2 h-2 rounded-full shrink-0 transition-colors ${
        checked
          ? accent === 'purple'
            ? 'bg-purple-400 shadow-[0_0_6px_#c084fc]'
            : 'bg-sky-400 shadow-[0_0_6px_#38bdf8]'
          : 'bg-white/20'
      }`}
    />
  </button>
);

interface NodeCardShellProps {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  accent: 'sky' | 'purple' | 'cyan' | 'emerald';
  selected?: boolean;
  bypassed?: boolean;
  statusControl?: React.ReactNode;
  children: React.ReactNode;
}

const NodeCardShell: React.FC<NodeCardShellProps> = ({
  title,
  subtitle,
  icon,
  accent,
  selected,
  bypassed = false,
  statusControl,
  children,
}) => {
  const accentRing = bypassed
    ? 'border-amber-400/35 shadow-[0_12px_35px_rgba(0,0,0,0.75)]'
    : selected
    ? accent === 'emerald'
      ? 'border-emerald-400/80 shadow-[0_0_28px_rgba(52,211,153,0.32),0_12px_35px_rgba(0,0,0,0.8)]'
      : accent === 'purple'
      ? 'border-purple-400/80 shadow-[0_0_28px_rgba(168,85,247,0.32),0_12px_35px_rgba(0,0,0,0.8)]'
      : 'border-sky-400/80 shadow-[0_0_28px_rgba(56,189,248,0.3),0_12px_35px_rgba(0,0,0,0.8)]'
    : accent === 'emerald'
    ? 'border-emerald-500/35 shadow-[0_0_20px_rgba(52,211,153,0.12),0_12px_35px_rgba(0,0,0,0.75)]'
    : accent === 'purple'
    ? 'border-purple-500/30 shadow-[0_0_20px_rgba(168,85,247,0.1),0_12px_35px_rgba(0,0,0,0.75)]'
    : 'border-sky-500/25 shadow-[0_0_20px_rgba(56,189,248,0.1),0_12px_35px_rgba(0,0,0,0.75)]';

  const headerBg = bypassed
    ? 'from-amber-500/15 via-amber-500/5 to-transparent border-amber-400/20'
    : accent === 'emerald'
    ? 'from-emerald-500/20 via-teal-500/10 to-transparent border-emerald-400/25'
    : accent === 'purple'
    ? 'from-purple-500/20 via-fuchsia-500/10 to-transparent border-purple-400/20'
    : accent === 'cyan'
    ? 'from-cyan-400/20 via-sky-500/10 to-transparent border-cyan-400/20'
    : 'from-sky-500/20 via-blue-500/10 to-transparent border-sky-400/20';

  const iconColor = bypassed
    ? 'text-amber-300 bg-amber-500/15 border-amber-400/30'
    : accent === 'emerald'
    ? 'text-emerald-300 bg-emerald-500/20 border-emerald-400/35'
    : accent === 'purple'
    ? 'text-purple-300 bg-purple-500/20 border-purple-400/35'
    : 'text-sky-300 bg-sky-500/20 border-sky-400/35';

  return (
    <div
      className={`w-[262px] rounded-2xl bg-[#0b0f1b] border transition-all duration-200 select-none ${accentRing}`}
    >
      <div
        className={`px-3 py-2.5 rounded-t-2xl bg-gradient-to-r border-b flex items-center justify-between gap-2 ${headerBg}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 ${iconColor}`}
          >
            {icon}
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-white tracking-tight truncate">
              {title}
            </div>
            <div className="text-[9px] font-mono uppercase tracking-wider text-glyph-muted truncate">
              {subtitle}
            </div>
          </div>
        </div>
        {statusControl}
      </div>
      <div className="p-3 space-y-2.5">{children}</div>
    </div>
  );
};

/* -------------------------------------------------------------------------- */
/*  6 Custom React Flow Studio Nodes                                          */
/* -------------------------------------------------------------------------- */

const SourceNode: React.FC<NodeProps<StudioFlowNode>> = memo(({ selected }) => {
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

const GeometryWarpNode: React.FC<NodeProps<StudioFlowNode>> = memo(({ selected }) => {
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

const AudioFftRouterNode: React.FC<NodeProps<StudioFlowNode>> = memo(({ selected }) => {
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

const ProVfxStackNode: React.FC<NodeProps<StudioFlowNode>> = memo(({ selected }) => {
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

const AsciiEngineNode: React.FC<NodeProps<StudioFlowNode>> = memo(({ selected }) => {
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
        <div className="grid grid-cols-5 gap-1">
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

const ColorOutputNode: React.FC<NodeProps<StudioFlowNode>> = memo(({ selected }) => {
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

const DEFAULT_LFO_PARAMS: LfoParams = {
  waveform: 'sine',
  freq: 0.65,
  amp: 0.72,
  target: 'bloom',
  enabled: true,
};

const LfoOscillatorNode: React.FC<NodeProps<StudioFlowNode>> = memo(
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

const NODE_TYPES: NodeTypes = {
  sourceNode: SourceNode,
  geometryNode: GeometryWarpNode,
  audioNode: AudioFftRouterNode,
  vfxNode: ProVfxStackNode,
  asciiNode: AsciiEngineNode,
  outputNode: ColorOutputNode,
  lfoNode: LfoOscillatorNode,
};

const VALID_STUDIO_NODE_IDS = new Set<StudioNodeId>([
  'source',
  'geometry',
  'audio',
  'vfx',
  'ascii',
  'output',
]);

function isStudioNodeId(value: unknown): value is StudioNodeId {
  return typeof value === 'string' && VALID_STUDIO_NODE_IDS.has(value as StudioNodeId);
}

function sanitizeLfoParams(raw: unknown): LfoParams {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_LFO_PARAMS };
  const obj = raw as Record<string, unknown>;
  const waveform: LfoWaveform =
    typeof obj.waveform === 'string' && VALID_LFO_WAVEFORMS.has(obj.waveform as LfoWaveform)
      ? (obj.waveform as LfoWaveform)
      : DEFAULT_LFO_PARAMS.waveform;
  const target: LfoTarget =
    typeof obj.target === 'string' && VALID_LFO_TARGETS.has(obj.target as LfoTarget)
      ? (obj.target as LfoTarget)
      : DEFAULT_LFO_PARAMS.target;
  const freq =
    typeof obj.freq === 'number' && Number.isFinite(obj.freq)
      ? clampNum(obj.freq, 0.1, 4.0)
      : DEFAULT_LFO_PARAMS.freq;
  const amp =
    typeof obj.amp === 'number' && Number.isFinite(obj.amp)
      ? clampNum(obj.amp, 0, 1)
      : DEFAULT_LFO_PARAMS.amp;
  const enabled = typeof obj.enabled === 'boolean' ? obj.enabled : true;

  return { waveform, freq, amp, target, enabled };
}

function sanitizeNodeGraphSnapshot(
  snapshot: NodeGraphSnapshot | null | undefined
): { nodes: StudioFlowNode[]; edges: Edge[] } | null {
  if (!snapshot || typeof snapshot !== 'object') return null;
  const hasNodes = Array.isArray(snapshot.nodes);
  const hasEdges = Array.isArray(snapshot.edges);
  if (!hasNodes && !hasEdges) return null;

  const positionById = new Map<string, { x: number; y: number }>();
  const restoredLfoNodes: StudioFlowNode[] = [];
  const validLfoIds = new Set<string>();

  if (hasNodes) {
    for (const rawNode of snapshot.nodes) {
      if (!rawNode || typeof rawNode !== 'object') continue;
      const nodeObj = rawNode as Record<string, unknown>;
      if (typeof nodeObj.id !== 'string') continue;
      const pos = nodeObj.position;
      if (!pos || typeof pos !== 'object') continue;
      const posObj = pos as Record<string, unknown>;
      if (
        typeof posObj.x === 'number' &&
        Number.isFinite(posObj.x) &&
        typeof posObj.y === 'number' &&
        Number.isFinite(posObj.y)
      ) {
        positionById.set(nodeObj.id, { x: posObj.x, y: posObj.y });

        if (
          nodeObj.type === 'lfoNode' &&
          isLfoNodeId(nodeObj.id) &&
          restoredLfoNodes.length < MAX_LFO_NODES &&
          !validLfoIds.has(nodeObj.id)
        ) {
          validLfoIds.add(nodeObj.id);
          const dataObj =
            nodeObj.data && typeof nodeObj.data === 'object'
              ? (nodeObj.data as Record<string, unknown>)
              : {};
          const label =
            typeof dataObj.label === 'string' && dataObj.label.trim().length > 0
              ? dataObj.label
              : `LFO Oscillator ${restoredLfoNodes.length + 1}`;
          restoredLfoNodes.push({
            id: nodeObj.id,
            type: 'lfoNode',
            position: { x: posObj.x, y: posObj.y },
            deletable: true,
            data: {
              label,
              lfo: sanitizeLfoParams(dataObj.lfo),
            },
          });
        }
      }
    }
  }

  const nodes: StudioFlowNode[] = [
    ...INITIAL_NODES.map((base) => {
      const restoredPos = positionById.get(base.id);
      return {
        ...base,
        position: restoredPos ? { ...restoredPos } : { ...base.position },
        data: { ...base.data },
      };
    }),
    ...restoredLfoNodes,
  ];

  const isValidNodeRef = (value: unknown): value is string =>
    isStudioNodeId(value) || (typeof value === 'string' && validLfoIds.has(value));

  let edges: Edge[];
  if (hasEdges) {
    edges = [];
    const seenIds = new Set<string>();
    for (let i = 0; i < snapshot.edges.length; i++) {
      const rawEdge = snapshot.edges[i];
      if (!rawEdge || typeof rawEdge !== 'object') continue;
      const edgeObj = rawEdge as Record<string, unknown>;
      if (!isValidNodeRef(edgeObj.source) || !isValidNodeRef(edgeObj.target)) continue;
      if (edgeObj.source === edgeObj.target) continue;

      const sourceHandle =
        typeof edgeObj.sourceHandle === 'string' && edgeObj.sourceHandle.length > 0
          ? edgeObj.sourceHandle
          : 'out';
      const targetHandle =
        typeof edgeObj.targetHandle === 'string' && edgeObj.targetHandle.length > 0
          ? edgeObj.targetHandle
          : edgeObj.source === 'audio' || isLfoNodeId(edgeObj.source)
          ? 'audio-in'
          : 'in';
      const rawId =
        typeof edgeObj.id === 'string' && edgeObj.id.length > 0
          ? edgeObj.id
          : `e-${edgeObj.source}-${edgeObj.target}-${targetHandle}-${i}`;
      const id = seenIds.has(rawId) ? `${rawId}-${i}` : rawId;
      seenIds.add(id);

      const variant: 'sky' | 'purple' | 'emerald' = isLfoNodeId(edgeObj.source)
        ? 'emerald'
        : edgeObj.source === 'audio' || targetHandle === 'audio-in'
        ? 'purple'
        : 'sky';
      edges.push(
        makeSignalEdge(
          id,
          edgeObj.source,
          edgeObj.target,
          variant,
          targetHandle,
          sourceHandle
        )
      );
    }
  } else {
    edges = FULL_PIPELINE_EDGES.map((e) => ({ ...e }));
  }

  return { nodes, edges };
}

function serializeNodeGraphSnapshot(
  nodes: StudioFlowNode[],
  edges: Edge[]
): NodeGraphSnapshot {
  return {
    nodes: nodes.map((n) => ({
      id: n.id,
      type: n.type,
      position: {
        x: Math.round(n.position.x * 100) / 100,
        y: Math.round(n.position.y * 100) / 100,
      },
      data: { ...n.data },
    })),
    edges: edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: e.sourceHandle ?? 'out',
      targetHandle: e.targetHandle ?? 'in',
    })),
  };
}

/* -------------------------------------------------------------------------- */
/*  Inner Graph Canvas with Edge Wiring & Bypass Automation                   */
/* -------------------------------------------------------------------------- */

const NodeGraphCanvas: React.FC<NodeGraphEditorProps> = ({
  config,
  onChange,
  isActive = true,
  audioLevel = 0,
  audioLevelStore,
  initialSnapshot,
  snapshotGetterRef,
  getSnapshotRef,
  onSnapshotChange,
  onContentChange,
  restoredSnapshot,
}) => {
  const { t } = useI18n();
  const { fitView } = useReactFlow();

  const [initialGraph] = useState(() => {
    const hydrated = sanitizeNodeGraphSnapshot(
      initialSnapshot ?? restoredSnapshot?.data
    );
    return (
      hydrated ?? {
        nodes: INITIAL_NODES.map((n) => ({ ...n, position: { ...n.position } })),
        edges: FULL_PIPELINE_EDGES.map((e) => ({ ...e })),
      }
    );
  });

  const [nodes, setNodes, onNodesChange] = useNodesState<StudioFlowNode>(initialGraph.nodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge>(initialGraph.edges);
  const [activeRecipeId, setActiveRecipeId] = useState<string | null>(null);
  const [restoreSyncToken, setRestoreSyncToken] = useState<number>(0);

  // Re-hydrate nodes/edges cleanly when a .glyph project snapshot is restored without unmounting
  const [appliedRestoreVersion, setAppliedRestoreVersion] = useState<number | null>(
    () => (restoredSnapshot ? restoredSnapshot.version : null)
  );
  if (restoredSnapshot && restoredSnapshot.version !== appliedRestoreVersion) {
    setAppliedRestoreVersion(restoredSnapshot.version);
    const hydrated = sanitizeNodeGraphSnapshot(restoredSnapshot.data);
    if (hydrated) {
      setNodes(hydrated.nodes);
      setEdges(hydrated.edges);
      setActiveRecipeId(null);
      setRestoreSyncToken((t) => t + 1);
    }
  }

  const configRef = useRef<StudioConfig>(config);
  const onChangeRef = useRef(onChange);
  const onSnapshotChangeRef = useRef(onSnapshotChange);
  const nodesRef = useRef<StudioFlowNode[]>(nodes);
  const edgesRef = useRef<Edge[]>(edges);
  const hasFittedWhenActiveRef = useRef<boolean>(isActive);
  const audioLevelRef = useRef<number>(
    Number.isFinite(audioLevel) ? clampNum(audioLevel, 0, 1) : 0
  );
  const lfoEnergyRef = useRef<number>(0);

  useEffect(() => {
    if (audioLevelStore) return;
    audioLevelRef.current = Number.isFinite(audioLevel) ? clampNum(audioLevel, 0, 1) : 0;
  }, [audioLevel, audioLevelStore]);

  useEffect(() => {
    if (!audioLevelStore) return;
    const sync = () => {
      const level = audioLevelStore.getState().level;
      audioLevelRef.current = Number.isFinite(level) ? clampNum(level, 0, 1) : 0;
    };
    sync();
    return audioLevelStore.subscribe(sync);
  }, [audioLevelStore]);

  useEffect(() => {
    configRef.current = config;
    onChangeRef.current = onChange;
  }, [config, onChange]);

  useEffect(() => {
    onSnapshotChangeRef.current = onSnapshotChange;
  }, [onSnapshotChange]);

  const onContentChangeRef = useRef(onContentChange);
  const contentChangeSkippedRef = useRef(false);
  useEffect(() => {
    onContentChangeRef.current = onContentChange;
  }, [onContentChange]);

  useEffect(() => {
    nodesRef.current = nodes;
    edgesRef.current = edges;
    if (onSnapshotChangeRef.current) {
      onSnapshotChangeRef.current(serializeNodeGraphSnapshot(nodes, edges));
    }
    // Skip the initial mount: only real edits mark the project dirty.
    if (!contentChangeSkippedRef.current) {
      contentChangeSkippedRef.current = true;
      return;
    }
    onContentChangeRef.current?.();
  }, [nodes, edges]);

  const getSnapshot = useCallback(
    (): NodeGraphSnapshot =>
      serializeNodeGraphSnapshot(nodesRef.current, edgesRef.current),
    []
  );

  useImperativeHandle(snapshotGetterRef, () => getSnapshot, [getSnapshot]);
  useImperativeHandle(getSnapshotRef, () => getSnapshot, [getSnapshot]);

  // If mounted while hidden (0x0 container), fit the viewport once the first time the tab becomes active
  useEffect(() => {
    if (!isActive || hasFittedWhenActiveRef.current) return;
    hasFittedWhenActiveRef.current = true;
    const rafId = requestAnimationFrame(() => {
      void fitView({ padding: 0.14, duration: 0 });
    });
    return () => cancelAnimationFrame(rafId);
  }, [isActive, fitView]);

  const edgeReconnectSuccessful = useRef(true);
  const savedGeometryRef = useRef<GeometrySnapshot | null>(null);
  const savedVfxRef = useRef<VfxSnapshot | null>(null);
  const savedAudioRoutingRef = useRef<AudioRouting | null>(null);

  const connectivity = useMemo(() => computePipelineConnectivity(edges), [edges]);

  const prevConnectivityRef = useRef(connectivity);
  const lastRestoreSyncTokenRef = useRef<number>(restoreSyncToken);

  // Automatically bypass (zero out) or restore uniforms when stage edges are disconnected/reconnected
  useEffect(() => {
    if (lastRestoreSyncTokenRef.current !== restoreSyncToken) {
      lastRestoreSyncTokenRef.current = restoreSyncToken;
      prevConnectivityRef.current = connectivity;
      return;
    }

    const prev = prevConnectivityRef.current;
    prevConnectivityRef.current = connectivity;

    const patch: Partial<StudioConfig> = {};
    let hasPatch = false;
    const current = configRef.current;

    // Geometry Warp bypass / restore
    if (prev.geometryConnected && !connectivity.geometryConnected) {
      if (hasActiveGeometry(current)) {
        savedGeometryRef.current = {
          waveWarp: current.waveWarp,
          kaleidoscope: current.kaleidoscope,
          twist: current.twist,
          mirrorX: current.mirrorX,
          mirrorY: current.mirrorY,
        };
      }
      Object.assign(patch, GEOMETRY_BYPASS);
      hasPatch = true;
    } else if (!prev.geometryConnected && connectivity.geometryConnected) {
      Object.assign(patch, savedGeometryRef.current ?? GEOMETRY_RESTORE_DEFAULTS);
      hasPatch = true;
    }

    // Pro VFX Stack bypass / restore
    if (prev.vfxConnected && !connectivity.vfxConnected) {
      if (hasActiveVfx(current)) {
        savedVfxRef.current = {
          bloom: current.bloom,
          trails: current.trails,
          rgbSplit: current.rgbSplit,
          glitch: current.glitch,
          particles: current.particles,
          scanlines: current.scanlines,
        };
      }
      Object.assign(patch, VFX_BYPASS);
      hasPatch = true;
    } else if (!prev.vfxConnected && connectivity.vfxConnected) {
      Object.assign(patch, savedVfxRef.current ?? VFX_RESTORE_DEFAULTS);
      hasPatch = true;
    }

    // Audio FFT Router bypass / restore
    if (prev.audioConnected && !connectivity.audioConnected) {
      if (hasActiveAudioRouting(current.audioRouting)) {
        savedAudioRoutingRef.current = { ...current.audioRouting };
      }
      patch.audioRouting = { ...AUDIO_ROUTING_BYPASS };
      hasPatch = true;
    } else if (!prev.audioConnected && connectivity.audioConnected) {
      patch.audioRouting = {
        ...(savedAudioRoutingRef.current ?? AUDIO_ROUTING_DEFAULTS),
      };
      hasPatch = true;
    }

    if (hasPatch) {
      onChangeRef.current(patch);
    }
  }, [connectivity, restoreSyncToken]);

  const lfoNodes = useMemo(
    () => nodes.filter((n) => n.type === 'lfoNode'),
    [nodes]
  );
  const enabledLfoCount = useMemo(
    () => lfoNodes.filter((n) => Boolean(n.data.lfo?.enabled)).length,
    [lfoNodes]
  );
  const hasEnabledLfo = enabledLfoCount > 0;

  // Lightweight ~30fps LFO modulation loop whenever any LFO node is enabled (persists across Studio switch)
  useEffect(() => {
    if (!hasEnabledLfo) {
      lfoEnergyRef.current = 0;
      return;
    }
    let rafId = 0;
    const startTime = performance.now();
    let lastPush = 0;

    const tick = (now: number) => {
      if (now - lastPush >= 33) {
        lastPush = now;
        const elapsedSec = (now - startTime) / 1000;
        const patch: Partial<StudioConfig> = {};
        let hasPatch = false;
        let peakLfoEnergy = 0;

        for (const node of nodesRef.current) {
          if (node.type !== 'lfoNode') continue;
          const lfo = node.data.lfo;
          if (!lfo || !lfo.enabled) continue;

          const phase01 = (elapsedSec * lfo.freq) % 1;
          const bipolar = evalLfoWaveform(lfo.waveform, phase01);
          const uni = (bipolar + 1) * 0.5;
          const amp = clampNum(lfo.amp, 0, 1);
          peakLfoEnergy = Math.max(peakLfoEnergy, uni * amp);

          switch (lfo.target) {
            case 'bloom':
              patch.bloom = clampNum(Math.round(uni * amp * 100) / 100, 0, 1);
              hasPatch = true;
              break;
            case 'glitch':
              patch.glitch = clampNum(Math.round(uni * amp * 100) / 100, 0, 1);
              hasPatch = true;
              break;
            case 'rgbSplit':
              patch.rgbSplit = clampNum(Math.round(uni * amp * 100) / 100, 0, 1);
              hasPatch = true;
              break;
            case 'waveWarp':
              patch.waveWarp = clampNum(Math.round(uni * amp * 100) / 100, 0, 1);
              hasPatch = true;
              break;
            case 'scale':
              patch.scale = clampNum(
                Math.round((1.0 + bipolar * amp * 0.75) * 100) / 100,
                0.4,
                2.5
              );
              hasPatch = true;
              break;
            case 'intensity':
              patch.intensity = clampNum(
                Math.round((1.0 + bipolar * amp * 0.9) * 100) / 100,
                0.2,
                2.5
              );
              hasPatch = true;
              break;
            case 'kaleidoscope': {
              const rawK = Math.round(uni * amp * 10);
              patch.kaleidoscope = rawK === 1 ? 2 : clampNum(rawK, 0, 10);
              hasPatch = true;
              break;
            }
          }
        }

        lfoEnergyRef.current = peakLfoEnergy;

        if (hasPatch) {
          onChangeRef.current(patch);
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      lfoEnergyRef.current = 0;
    };
  }, [hasEnabledLfo]);

  const handleAddLfoNode = useCallback(() => {
    const existingLfoIds = new Set(
      nodesRef.current.filter((n) => n.type === 'lfoNode').map((n) => n.id)
    );
    if (existingLfoIds.size >= MAX_LFO_NODES) return;

    let slotIdx = 0;
    while (slotIdx < MAX_LFO_NODES && existingLfoIds.has(`lfo-${slotIdx + 1}`)) {
      slotIdx++;
    }
    if (slotIdx >= MAX_LFO_NODES) return;

    const id = `lfo-${slotIdx + 1}`;
    const preset = LFO_PRESET_SLOTS[slotIdx] ?? LFO_PRESET_SLOTS[0];
    const newNode: StudioFlowNode = {
      id,
      type: 'lfoNode',
      position: { ...preset.position },
      deletable: true,
      data: {
        label: `LFO Oscillator ${slotIdx + 1}`,
        lfo: { ...preset.lfo },
      },
    };

    setNodes((prev) => [...prev, newNode]);
    setEdges((prev) => [
      ...prev,
      makeSignalEdge(`e-${id}-vfx`, id, 'vfx', 'emerald', 'audio-in', 'out'),
    ]);
    setActiveRecipeId(null);
  }, [setEdges, setNodes]);

  const handleUpdateLfo = useCallback(
    (nodeId: string, patch: Partial<LfoParams>) => {
      setNodes((prev) =>
        prev.map((node) => {
          if (node.id !== nodeId || node.type !== 'lfoNode') return node;
          const prevLfo = node.data.lfo ?? DEFAULT_LFO_PARAMS;
          return {
            ...node,
            data: {
              ...node.data,
              lfo: { ...prevLfo, ...patch },
            },
          };
        })
      );
    },
    [setNodes]
  );

  const handleDeleteLfo = useCallback(
    (nodeId: string) => {
      setNodes((prev) => prev.filter((n) => n.id !== nodeId));
      setEdges((prev) => prev.filter((e) => e.source !== nodeId && e.target !== nodeId));
    },
    [setEdges, setNodes]
  );

  const handleConnect = useCallback(
    (connection: Connection) => {
      if (!connection.source || !connection.target || connection.source === connection.target) {
        return;
      }
      const isLfo = isLfoNodeId(connection.source);
      const isAudio =
        !isLfo && (connection.source === 'audio' || connection.targetHandle === 'audio-in');
      const stroke = isLfo ? '#34d399' : isAudio ? '#a855f7' : '#38bdf8';

      setEdges((eds) =>
        addEdge(
          {
            ...connection,
            id: `e-${connection.source}-${connection.target}-${connection.targetHandle ?? 'in'}`,
            type: 'default',
            animated: true,
            style: {
              stroke,
              strokeWidth: isLfo || isAudio ? 2.2 : 2.5,
              strokeDasharray: isLfo ? '6 4' : undefined,
              filter: isLfo
                ? 'drop-shadow(0 0 6px rgba(52, 211, 153, 0.7))'
                : isAudio
                ? 'drop-shadow(0 0 6px rgba(168, 85, 247, 0.7))'
                : 'drop-shadow(0 0 7px rgba(56, 189, 248, 0.7))',
            },
            markerEnd: {
              type: MarkerType.ArrowClosed,
              color: stroke,
              width: 16,
              height: 16,
            },
          },
          eds
        )
      );
      setActiveRecipeId(null);
    },
    [setEdges]
  );

  const handleReconnectStart = useCallback(() => {
    edgeReconnectSuccessful.current = false;
  }, []);

  const handleReconnect = useCallback(
    (oldEdge: Edge, newConnection: Connection) => {
      edgeReconnectSuccessful.current = true;
      setEdges((els) => reconnectEdge(oldEdge, newConnection, els));
      setActiveRecipeId(null);
    },
    [setEdges]
  );

  const handleReconnectEnd = useCallback(
    (_event: MouseEvent | TouchEvent, edge: Edge) => {
      if (!edgeReconnectSuccessful.current) {
        setEdges((eds) => eds.filter((e) => e.id !== edge.id));
        setActiveRecipeId(null);
      }
      edgeReconnectSuccessful.current = true;
    },
    [setEdges]
  );

  const handleEdgeDoubleClick = useCallback(
    (_event: React.MouseEvent, edge: Edge) => {
      setEdges((eds) => eds.filter((e) => e.id !== edge.id));
      setActiveRecipeId(null);
    },
    [setEdges]
  );

  const handleToggleStage = useCallback(
    (stage: ToggleableStage) => {
      setActiveRecipeId(null);
      setEdges((prev) => {
        const currentConn = computePipelineConnectivity(prev);

        if (stage === 'geometry') {
          if (currentConn.geometryConnected) {
            const withoutGeom = prev.filter(
              (e) => e.source !== 'geometry' && e.target !== 'geometry'
            );
            const hasDirect = withoutGeom.some(
              (e) => e.source === 'source' && (e.target === 'vfx' || e.target === 'ascii')
            );
            if (!hasDirect) {
              const downstream: StudioNodeId = currentConn.vfxConnected ? 'vfx' : 'ascii';
              withoutGeom.push(
                makeSignalEdge(`e-source-${downstream}`, 'source', downstream, 'sky')
              );
            }
            return withoutGeom;
          } else {
            const cleaned = prev.filter(
              (e) =>
                !(e.source === 'source' && (e.target === 'vfx' || e.target === 'ascii')) &&
                e.source !== 'geometry' &&
                e.target !== 'geometry'
            );
            const downstream: StudioNodeId = currentConn.vfxConnected ? 'vfx' : 'ascii';
            return [
              ...cleaned,
              makeSignalEdge('e-source-geometry', 'source', 'geometry', 'sky'),
              makeSignalEdge(`e-geometry-${downstream}`, 'geometry', downstream, 'sky'),
            ];
          }
        }

        if (stage === 'vfx') {
          if (currentConn.vfxConnected) {
            const withoutVfxMain = prev.filter(
              (e) =>
                e.source !== 'vfx' &&
                !(e.target === 'vfx' && e.targetHandle !== 'audio-in')
            );
            const upstream: StudioNodeId = currentConn.geometryConnected
              ? 'geometry'
              : 'source';
            const hasBypass = withoutVfxMain.some(
              (e) => e.source === upstream && e.target === 'ascii'
            );
            if (!hasBypass) {
              withoutVfxMain.push(
                makeSignalEdge(`e-${upstream}-ascii`, upstream, 'ascii', 'sky')
              );
            }
            return withoutVfxMain;
          } else {
            const upstream: StudioNodeId = currentConn.geometryConnected
              ? 'geometry'
              : 'source';
            const cleaned = prev.filter(
              (e) =>
                !(e.source === upstream && e.target === 'ascii') &&
                e.source !== 'vfx' &&
                !(e.target === 'vfx' && e.targetHandle !== 'audio-in')
            );
            return [
              ...cleaned,
              makeSignalEdge(`e-${upstream}-vfx`, upstream, 'vfx', 'sky'),
              makeSignalEdge('e-vfx-ascii', 'vfx', 'ascii', 'sky'),
            ];
          }
        }

        // stage === 'audio'
        if (currentConn.audioConnected) {
          return prev.filter((e) => e.source !== 'audio');
        }
        return [
          ...prev,
          makeSignalEdge('e-audio-vfx', 'audio', 'vfx', 'purple', 'audio-in', 'out'),
        ];
      });
    },
    [setEdges]
  );

  const applyRecipe = useCallback(
    (recipe: NodeRecipe) => {
      const nextEdges = recipe.edges.map((e) => ({ ...e }));
      prevConnectivityRef.current = computePipelineConnectivity(nextEdges);
      setActiveRecipeId(recipe.id);
      setEdges((prev) => [
        ...nextEdges,
        ...prev.filter((e) => isLfoNodeId(e.source)),
      ]);
      onChange(recipe.config);
      requestAnimationFrame(() => {
        void fitView({ padding: 0.14, duration: 320 });
      });
    },
    [fitView, onChange, setEdges]
  );

  const handleResetGraph = useCallback(() => {
    setNodes(INITIAL_NODES.map((n) => ({ ...n, position: { ...n.position } })));
    setEdges(FULL_PIPELINE_EDGES.map((e) => ({ ...e })));
    setActiveRecipeId(null);
    requestAnimationFrame(() => {
      void fitView({ padding: 0.14, duration: 320 });
    });
  }, [fitView, setEdges, setNodes]);

  const contextValue = useMemo<NodeGraphContextValue>(
    () => ({
      config,
      onChange,
      isActive,
      audioLevelRef,
      lfoEnergyRef,
      hasEnabledLfo,
      geometryConnected: connectivity.geometryConnected,
      vfxConnected: connectivity.vfxConnected,
      audioConnected: connectivity.audioConnected,
      onToggleStage: handleToggleStage,
      onUpdateLfo: handleUpdateLfo,
      onDeleteLfo: handleDeleteLfo,
    }),
    [
      config,
      onChange,
      isActive,
      hasEnabledLfo,
      connectivity,
      handleToggleStage,
      handleUpdateLfo,
      handleDeleteLfo,
    ]
  );

  return (
    <div className="relative w-full h-full bg-[#05060a] flex flex-col overflow-hidden select-none">
      {/* Scoped dark React Flow theme & glowing handle/edge aesthetics */}
      <style>{`
        .glyphart-node-flow .react-flow__node {
          background: transparent;
          border: none;
          padding: 0;
        }
        .glyphart-node-flow .react-flow__handle.glyphart-handle {
          width: 12px;
          height: 12px;
          border-radius: 999px;
          border: 2px solid #05060a;
          transition: transform 150ms ease, box-shadow 150ms ease;
        }
        .glyphart-node-flow .react-flow__handle.glyphart-handle-sky {
          background: #38bdf8;
          box-shadow: 0 0 12px rgba(56, 189, 248, 0.9), 0 0 4px #ffffff;
        }
        .glyphart-node-flow .react-flow__handle.glyphart-handle-purple {
          background: #a855f7;
          box-shadow: 0 0 12px rgba(168, 85, 247, 0.9), 0 0 4px #ffffff;
        }
        .glyphart-node-flow .react-flow__handle.glyphart-handle-emerald {
          background: #34d399;
          box-shadow: 0 0 12px rgba(52, 211, 153, 0.9), 0 0 4px #ffffff;
        }
        .glyphart-node-flow .react-flow__handle.glyphart-handle:hover {
          transform: scale(1.3);
        }
        .glyphart-node-flow .react-flow__edge.selected .react-flow__edge-path {
          stroke: #ffffff !important;
          stroke-width: 3.2px !important;
          filter: drop-shadow(0 0 10px rgba(255, 255, 255, 0.9)) !important;
        }
        .glyphart-node-flow .react-flow__connection-path {
          stroke: #38bdf8;
          stroke-width: 2.5;
          filter: drop-shadow(0 0 8px rgba(56, 189, 248, 0.85));
        }
        .glyphart-node-flow .react-flow__controls {
          background: rgba(10, 13, 22, 0.92);
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: 12px;
          overflow: hidden;
          box-shadow: 0 8px 24px rgba(0, 0, 0, 0.65);
        }
        .glyphart-node-flow .react-flow__controls-button {
          background: transparent;
          border-bottom: 1px solid rgba(255, 255, 255, 0.08);
          color: rgba(255, 255, 255, 0.72);
          fill: rgba(255, 255, 255, 0.72);
        }
        .glyphart-node-flow .react-flow__controls-button:hover {
          background: rgba(56, 189, 248, 0.16);
          color: #ffffff;
          fill: #ffffff;
        }
        .glyphart-node-flow .react-flow__minimap {
          background: rgba(8, 10, 18, 0.92);
          border: 1px solid rgba(255, 255, 255, 0.12);
          border-radius: 12px;
          overflow: hidden;
        }
        input[type="range"].studio-slider.node-slider-purple::-webkit-slider-thumb {
          background: #a855f7;
          box-shadow: 0 0 10px rgba(168, 85, 247, 0.75);
        }
        input[type="range"].studio-slider.node-slider-purple::-moz-range-thumb {
          background: #a855f7;
          box-shadow: 0 0 10px rgba(168, 85, 247, 0.75);
        }
        input[type="range"].studio-slider.node-slider-emerald::-webkit-slider-thumb {
          background: #34d399;
          box-shadow: 0 0 10px rgba(52, 211, 153, 0.75);
        }
        input[type="range"].studio-slider.node-slider-emerald::-moz-range-thumb {
          background: #34d399;
          box-shadow: 0 0 10px rgba(52, 211, 153, 0.75);
        }
      `}</style>

      {/* Top Visual Recipe Bar */}
      <div className="shrink-0 px-3.5 py-2.5 border-b border-white/10 bg-[#070911]/95 backdrop-blur-xl flex flex-wrap items-center justify-between gap-2 z-10">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-sky-500/25 to-purple-500/25 border border-sky-400/35 flex items-center justify-center text-sky-300 shadow-[0_0_16px_rgba(56,189,248,0.2)]">
            <Workflow className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <span className="text-xs font-semibold text-white tracking-tight">
                Visual Node Graph &amp; FX Composer
              </span>
              <span className="hidden sm:inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-sky-500/15 border border-sky-400/30 text-[9px] font-mono text-sky-300">
                <Cpu className="w-2.5 h-2.5" />
                NO-CODE GPU
              </span>
            </div>
            <p className="text-[10px] text-glyph-muted hidden md:block">
              {t('nodes.wireHint')}
            </p>
          </div>
        </div>

        {/* One-Click Recipe Presets + Modular LFO Spawner */}
        <div className="flex items-center flex-wrap gap-1.5">
          <button
            type="button"
            onClick={handleAddLfoNode}
            disabled={lfoNodes.length >= MAX_LFO_NODES}
            title={
              lfoNodes.length >= MAX_LFO_NODES
                ? t('nodes.lfoLimit', { max: MAX_LFO_NODES })
                : t('nodes.lfoAddHint')
            }
            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-mono border transition-all ${
              lfoNodes.length >= MAX_LFO_NODES
                ? 'bg-emerald-500/5 border-white/10 text-glyph-muted cursor-not-allowed'
                : 'bg-emerald-500/15 hover:bg-emerald-500/25 border-emerald-400/45 text-emerald-200 hover:text-white shadow-[0_0_14px_rgba(52,211,153,0.18)] cursor-pointer'
            }`}
          >
            <Radio className="w-3 h-3" />
            <span>{t('nodes.addLfo')}</span>
            <span className="px-1 py-0.5 rounded bg-black/40 text-[9px] text-emerald-300">
              {lfoNodes.length}/{MAX_LFO_NODES}
            </span>
          </button>

          <span className="hidden xl:inline-flex items-center gap-1 text-[10px] font-mono uppercase tracking-wider text-glyph-muted mx-0.5">
            <Wand2 className="w-3 h-3 text-purple-400" />
            Recipes:
          </span>
          {NODE_RECIPES.map((recipe) => {
            const isRecipeActive = activeRecipeId === recipe.id;
            return (
              <button
                key={recipe.id}
                type="button"
                aria-pressed={isRecipeActive}
                onClick={() => applyRecipe(recipe)}
                className={`group flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-medium border transition-all cursor-pointer ${
                  isRecipeActive
                    ? 'bg-gradient-to-r from-sky-500/25 to-purple-500/25 border-sky-400/60 text-white shadow-[0_0_16px_rgba(56,189,248,0.25)]'
                    : 'bg-white/[0.03] border-white/10 text-white/75 hover:text-white hover:bg-white/[0.07] hover:border-sky-400/40'
                }`}
              >
                <span
                  className={`w-2 h-2 rounded-full bg-gradient-to-r ${recipe.accent} shrink-0`}
                />
                <span>{recipe.name}</span>
                <span className="hidden lg:inline text-[9px] font-mono text-glyph-muted group-hover:text-sky-300/80">
                  {recipe.badge}
                </span>
              </button>
            );
          })}

          <button
            type="button"
            onClick={handleResetGraph}
            title="Reset node layout & rewire all stages"
            className="flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-white/[0.04] hover:bg-white/[0.09] border border-white/10 hover:border-white/25 text-[11px] font-mono text-white/70 hover:text-white transition-all cursor-pointer"
          >
            <RotateCcw className="w-3 h-3" />
            <span className="hidden sm:inline">Rewire All</span>
          </button>
        </div>
      </div>

      {/* Interactive Node Flow Canvas */}
      <div className="relative flex-1 min-h-0 glyphart-node-flow">
        {/* Subtle ambient cosmic glow */}
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 18% 22%, rgba(56,189,248,0.08), transparent 45%), radial-gradient(circle at 78% 76%, rgba(168,85,247,0.09), transparent 48%)',
          }}
        />

        <NodeGraphContext.Provider value={contextValue}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={handleConnect}
            onReconnectStart={handleReconnectStart}
            onReconnect={handleReconnect}
            onReconnectEnd={handleReconnectEnd}
            onEdgeDoubleClick={handleEdgeDoubleClick}
            fitView
            fitViewOptions={{ padding: 0.14 }}
            minZoom={0.35}
            maxZoom={1.55}
            deleteKeyCode={isActive ? ['Backspace', 'Delete'] : null}
            proOptions={{ hideAttribution: true }}
            style={{ background: '#05060a' }}
          >
            <Background
              variant={BackgroundVariant.Dots}
              gap={22}
              size={1.25}
              color="rgba(56, 189, 248, 0.2)"
            />
            <Controls position="bottom-left" showInteractive={false} />
            <MiniMap
              position="bottom-right"
              pannable
              zoomable
              maskColor="rgba(5, 6, 10, 0.72)"
              nodeColor={(node) => {
                if (node.type === 'lfoNode') return '#34d399';
                if (node.id === 'audio' || node.id === 'vfx') return '#a855f7';
                if (node.id === 'output') return '#22d3ee';
                return '#38bdf8';
              }}
            />
          </ReactFlow>
        </NodeGraphContext.Provider>

        {/* Bottom Signal Pipeline Status Pill */}
        <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 z-10 hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#090c14]/90 border border-white/10 backdrop-blur-md text-[10px] font-mono">
          <span className="text-sky-300">SRC</span>
          <span className="text-glyph-muted">→</span>
          <span
            className={
              connectivity.geometryConnected ? 'text-sky-300' : 'text-amber-300 line-through'
            }
          >
            WARP
          </span>
          <span className="text-glyph-muted">→</span>
          <span
            className={
              connectivity.vfxConnected ? 'text-purple-300' : 'text-amber-300 line-through'
            }
          >
            VFX
          </span>
          <span className="text-glyph-muted">→</span>
          <span className="text-sky-300">ASCII HD</span>
          <span className="text-glyph-muted">→</span>
          <span className="text-emerald-300">OUT</span>
          <span className="mx-1 text-glyph-muted">|</span>
          <span className={connectivity.audioConnected ? 'text-purple-300' : 'text-glyph-muted'}>
            FFT {connectivity.audioConnected ? 'ON' : 'OFF'}
          </span>
          {lfoNodes.length > 0 && (
            <>
              <span className="mx-1 text-glyph-muted">|</span>
              <span className={hasEnabledLfo ? 'text-emerald-300' : 'text-glyph-muted'}>
                LFO {enabledLfoCount}/{lfoNodes.length}
              </span>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

export const NodeGraphEditor: React.FC<NodeGraphEditorProps> = (props) => (
  <ReactFlowProvider>
    <NodeGraphCanvas {...props} />
  </ReactFlowProvider>
);

export default NodeGraphEditor;
