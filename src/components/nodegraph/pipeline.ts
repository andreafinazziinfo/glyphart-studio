import { MarkerType, type Connection, type Edge } from '@xyflow/react';
import { DEFAULT_CONFIG } from '../../data/presets';
import type { AudioRouting, StudioConfig } from '../../types/studio';
import { isLfoNodeId } from './lfo';
import type { GeometrySnapshot, StudioFlowNode, StudioNodeId, ToggleableStage, VfxSnapshot } from './types';

export const GEOMETRY_BYPASS: GeometrySnapshot = {
  waveWarp: 0,
  kaleidoscope: 0,
  twist: 0,
  mirrorX: false,
  mirrorY: false,
};

export const GEOMETRY_RESTORE_DEFAULTS: GeometrySnapshot = {
  waveWarp: 0.24,
  kaleidoscope: 0,
  twist: 0.3,
  mirrorX: false,
  mirrorY: false,
};

export const VFX_BYPASS: VfxSnapshot = {
  bloom: 0,
  trails: 0,
  rgbSplit: 0,
  glitch: 0,
  particles: 0,
  scanlines: 0,
};

export const VFX_RESTORE_DEFAULTS: VfxSnapshot = {
  bloom: DEFAULT_CONFIG.bloom,
  trails: DEFAULT_CONFIG.trails,
  rgbSplit: DEFAULT_CONFIG.rgbSplit,
  glitch: DEFAULT_CONFIG.glitch,
  particles: DEFAULT_CONFIG.particles,
  scanlines: DEFAULT_CONFIG.scanlines,
};

export const AUDIO_ROUTING_BYPASS: AudioRouting = {
  bass: 'none',
  mid: 'none',
  treble: 'none',
};

export const AUDIO_ROUTING_DEFAULTS: AudioRouting = {
  ...DEFAULT_CONFIG.audioRouting,
};

export function hasActiveGeometry(cfg: StudioConfig): boolean {
  return (
    cfg.waveWarp > 0.001 ||
    cfg.kaleidoscope > 0 ||
    Math.abs(cfg.twist) > 0.001 ||
    cfg.mirrorX ||
    cfg.mirrorY
  );
}

export function hasActiveVfx(cfg: StudioConfig): boolean {
  return (
    cfg.bloom > 0.001 ||
    cfg.trails > 0.001 ||
    cfg.rgbSplit > 0.001 ||
    cfg.glitch > 0.001 ||
    cfg.particles > 0.001 ||
    cfg.scanlines > 0.001
  );
}

export function hasActiveAudioRouting(routing: AudioRouting): boolean {
  return routing.bass !== 'none' || routing.mid !== 'none' || routing.treble !== 'none';
}

export function makeSignalEdge(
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

export const INITIAL_NODES: StudioFlowNode[] = [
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

export const FULL_PIPELINE_EDGES: Edge[] = [
  makeSignalEdge('e-source-geometry', 'source', 'geometry', 'sky'),
  makeSignalEdge('e-geometry-vfx', 'geometry', 'vfx', 'sky'),
  makeSignalEdge('e-audio-vfx', 'audio', 'vfx', 'purple', 'audio-in', 'out'),
  makeSignalEdge('e-vfx-ascii', 'vfx', 'ascii', 'sky'),
  makeSignalEdge('e-ascii-output', 'ascii', 'output', 'sky'),
];

export const PURE_BYPASS_GEOMETRY_EDGES: Edge[] = [
  makeSignalEdge('e-source-vfx', 'source', 'vfx', 'sky'),
  makeSignalEdge('e-audio-vfx', 'audio', 'vfx', 'purple', 'audio-in', 'out'),
  makeSignalEdge('e-vfx-ascii', 'vfx', 'ascii', 'sky'),
  makeSignalEdge('e-ascii-output', 'ascii', 'output', 'sky'),
];

export function computePipelineConnectivity(edges: Edge[]) {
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

export type PipelineConnectivity = ReturnType<typeof computePipelineConnectivity>;

/** Fresh copy of the six studio nodes in their default layout. */
export function cloneInitialNodes(): StudioFlowNode[] {
  return INITIAL_NODES.map((n) => ({ ...n, position: { ...n.position } }));
}

/** Fresh copy of the default full pipeline wiring. */
export function cloneFullPipelineEdges(): Edge[] {
  return FULL_PIPELINE_EDGES.map((e) => ({ ...e }));
}

/* -------------------------------------------------------------------------- */
/*  Stage toggles (Geometry Warp / Pro VFX Stack / Audio FFT bus)             */
/* -------------------------------------------------------------------------- */

function bypassGeometryEdges(prev: Edge[], conn: PipelineConnectivity): Edge[] {
  const withoutGeom = prev.filter((e) => e.source !== 'geometry' && e.target !== 'geometry');
  const hasDirect = withoutGeom.some(
    (e) => e.source === 'source' && (e.target === 'vfx' || e.target === 'ascii')
  );
  if (!hasDirect) {
    const downstream: StudioNodeId = conn.vfxConnected ? 'vfx' : 'ascii';
    withoutGeom.push(makeSignalEdge(`e-source-${downstream}`, 'source', downstream, 'sky'));
  }
  return withoutGeom;
}

function reconnectGeometryEdges(prev: Edge[], conn: PipelineConnectivity): Edge[] {
  const cleaned = prev.filter(
    (e) =>
      !(e.source === 'source' && (e.target === 'vfx' || e.target === 'ascii')) &&
      e.source !== 'geometry' &&
      e.target !== 'geometry'
  );
  const downstream: StudioNodeId = conn.vfxConnected ? 'vfx' : 'ascii';
  return [
    ...cleaned,
    makeSignalEdge('e-source-geometry', 'source', 'geometry', 'sky'),
    makeSignalEdge(`e-geometry-${downstream}`, 'geometry', downstream, 'sky'),
  ];
}

/** Edges without the main (non-audio) input and the output of the VFX stack. */
const withoutVfxMainEdges = (edges: Edge[]) =>
  edges.filter((e) => e.source !== 'vfx' && !(e.target === 'vfx' && e.targetHandle !== 'audio-in'));

function bypassVfxEdges(prev: Edge[], conn: PipelineConnectivity): Edge[] {
  const withoutVfxMain = withoutVfxMainEdges(prev);
  const upstream: StudioNodeId = conn.geometryConnected ? 'geometry' : 'source';
  const hasBypass = withoutVfxMain.some((e) => e.source === upstream && e.target === 'ascii');
  if (!hasBypass) {
    withoutVfxMain.push(makeSignalEdge(`e-${upstream}-ascii`, upstream, 'ascii', 'sky'));
  }
  return withoutVfxMain;
}

function reconnectVfxEdges(prev: Edge[], conn: PipelineConnectivity): Edge[] {
  const upstream: StudioNodeId = conn.geometryConnected ? 'geometry' : 'source';
  const cleaned = withoutVfxMainEdges(prev.filter((e) => !(e.source === upstream && e.target === 'ascii')));
  return [
    ...cleaned,
    makeSignalEdge(`e-${upstream}-vfx`, upstream, 'vfx', 'sky'),
    makeSignalEdge('e-vfx-ascii', 'vfx', 'ascii', 'sky'),
  ];
}

function toggleAudioEdges(prev: Edge[], conn: PipelineConnectivity): Edge[] {
  if (conn.audioConnected) return prev.filter((e) => e.source !== 'audio');
  return [...prev, makeSignalEdge('e-audio-vfx', 'audio', 'vfx', 'purple', 'audio-in', 'out')];
}

const STAGE_TOGGLES: Record<
  ToggleableStage,
  { isConnected: (c: PipelineConnectivity) => boolean; bypass: typeof bypassGeometryEdges; reconnect: typeof bypassGeometryEdges }
> = {
  geometry: { isConnected: (c) => c.geometryConnected, bypass: bypassGeometryEdges, reconnect: reconnectGeometryEdges },
  vfx: { isConnected: (c) => c.vfxConnected, bypass: bypassVfxEdges, reconnect: reconnectVfxEdges },
  audio: { isConnected: (c) => c.audioConnected, bypass: toggleAudioEdges, reconnect: toggleAudioEdges },
};

/** Edges after the user clicks the power button of `stage`: bypass it when connected, rewire it otherwise. */
export function toggleStageEdges(prev: Edge[], stage: ToggleableStage): Edge[] {
  const conn = computePipelineConnectivity(prev);
  const toggle = STAGE_TOGGLES[stage];
  return toggle.isConnected(conn) ? toggle.bypass(prev, conn) : toggle.reconnect(prev, conn);
}

/* -------------------------------------------------------------------------- */
/*  Automatic bypass / restore of uniforms when stage wiring changes          */
/* -------------------------------------------------------------------------- */

/** Values captured when a stage is bypassed, so reconnecting restores what the user had. */
export interface SavedStageValues {
  geometry: GeometrySnapshot | null;
  vfx: VfxSnapshot | null;
  audioRouting: AudioRouting | null;
}

export const emptySavedStageValues = (): SavedStageValues => ({ geometry: null, vfx: null, audioRouting: null });

function pickGeometry(cfg: StudioConfig): GeometrySnapshot {
  return {
    waveWarp: cfg.waveWarp,
    kaleidoscope: cfg.kaleidoscope,
    twist: cfg.twist,
    mirrorX: cfg.mirrorX,
    mirrorY: cfg.mirrorY,
  };
}

function pickVfx(cfg: StudioConfig): VfxSnapshot {
  return {
    bloom: cfg.bloom,
    trails: cfg.trails,
    rgbSplit: cfg.rgbSplit,
    glitch: cfg.glitch,
    particles: cfg.particles,
    scanlines: cfg.scanlines,
  };
}

/**
 * Config patch for a stage whose connection changed (null when it did not): bypass zeroes the uniforms
 * (remembering the active ones), reconnect restores the remembered values or the defaults.
 */
function geometryTransition(was: boolean, now: boolean, cfg: StudioConfig, saved: SavedStageValues): Partial<StudioConfig> | null {
  if (was && !now) {
    if (hasActiveGeometry(cfg)) saved.geometry = pickGeometry(cfg);
    return { ...GEOMETRY_BYPASS };
  }
  if (!was && now) return { ...(saved.geometry ?? GEOMETRY_RESTORE_DEFAULTS) };
  return null;
}

function vfxTransition(was: boolean, now: boolean, cfg: StudioConfig, saved: SavedStageValues): Partial<StudioConfig> | null {
  if (was && !now) {
    if (hasActiveVfx(cfg)) saved.vfx = pickVfx(cfg);
    return { ...VFX_BYPASS };
  }
  if (!was && now) return { ...(saved.vfx ?? VFX_RESTORE_DEFAULTS) };
  return null;
}

function audioTransition(was: boolean, now: boolean, cfg: StudioConfig, saved: SavedStageValues): Partial<StudioConfig> | null {
  if (was && !now) {
    if (hasActiveAudioRouting(cfg.audioRouting)) saved.audioRouting = { ...cfg.audioRouting };
    return { audioRouting: { ...AUDIO_ROUTING_BYPASS } };
  }
  if (!was && now) return { audioRouting: { ...(saved.audioRouting ?? AUDIO_ROUTING_DEFAULTS) } };
  return null;
}

/** Combined config patch for a connectivity change, or null when nothing changed. Updates `saved`. */
export function planStageTransitions(
  prev: PipelineConnectivity,
  next: PipelineConnectivity,
  cfg: StudioConfig,
  saved: SavedStageValues
): Partial<StudioConfig> | null {
  const patches = [
    geometryTransition(prev.geometryConnected, next.geometryConnected, cfg, saved),
    vfxTransition(prev.vfxConnected, next.vfxConnected, cfg, saved),
    audioTransition(prev.audioConnected, next.audioConnected, cfg, saved),
  ];
  const active = patches.filter((p): p is Partial<StudioConfig> => p !== null);
  return active.length > 0 ? Object.assign({}, ...active) : null;
}

type ConnectionKind = 'lfo' | 'audio' | 'signal';

const CONNECTION_STYLES: Record<
  ConnectionKind,
  { stroke: string; strokeWidth: number; strokeDasharray?: string; filter: string }
> = {
  lfo: {
    stroke: '#34d399',
    strokeWidth: 2.2,
    strokeDasharray: '6 4',
    filter: 'drop-shadow(0 0 6px rgba(52, 211, 153, 0.7))',
  },
  audio: { stroke: '#a855f7', strokeWidth: 2.2, filter: 'drop-shadow(0 0 6px rgba(168, 85, 247, 0.7))' },
  signal: { stroke: '#38bdf8', strokeWidth: 2.5, filter: 'drop-shadow(0 0 7px rgba(56, 189, 248, 0.7))' },
};

function connectionKind(connection: Connection): ConnectionKind {
  if (connection.source && isLfoNodeId(connection.source)) return 'lfo';
  return connection.source === 'audio' || connection.targetHandle === 'audio-in' ? 'audio' : 'signal';
}

/** Styled edge for a connection the user just drew (LFO = dashed emerald, audio = purple, else sky). */
export function buildConnectionEdge(connection: Connection): Edge {
  const { stroke, strokeWidth, strokeDasharray, filter } = CONNECTION_STYLES[connectionKind(connection)];
  return {
    ...connection,
    id: `e-${connection.source}-${connection.target}-${connection.targetHandle ?? 'in'}`,
    type: 'default',
    animated: true,
    style: { stroke, strokeWidth, strokeDasharray, filter },
    markerEnd: { type: MarkerType.ArrowClosed, color: stroke, width: 16, height: 16 },
  };
}
