import React, { useCallback, useMemo, useRef, useState } from 'react';
import {
  BookmarkPlus,
  Camera,
  ChevronDown,
  ChevronUp,
  Copy,
  Palette,
  Pause,
  Play,
  Plus,
  Sparkles,
  Trash2,
  Waves,
  X,
} from 'lucide-react';
import {
  EasingType,
  SavedPreset,
  StudioConfig,
  TimelineKeyframe,
  TimelineTrackId,
} from '../types/studio';
import { useI18n } from '../i18n/i18n';

export interface MultiTrackTimelineProps {
  config: StudioConfig;
  orbit: { yaw: number; pitch: number };
  keyframes: TimelineKeyframe[];
  duration: number;
  currentTime: number;
  playingTimeline: boolean;
  onDurationChange: (sec: number) => void;
  onSeek: (time: number) => void;
  onTogglePlay: () => void;
  onAddKeyframe?: (track?: TimelineTrackId) => void;
  onDeleteKeyframe: (id: string) => void;
  onUpdateKeyframeEasing: (id: string, easing: EasingType) => void;
  onUpdateKeyframeTracks?: (id: string, tracks: TimelineTrackId[]) => void;
  onUpdateKeyframeBezier?: (id: string, bezier: [number, number, number, number]) => void;
  onMoveKeyframe?: (id: string, newTime: number) => void;
  onDuplicateKeyframe?: (id: string) => void;
  audioSpectrum?: number[];
  presets: SavedPreset[];
  onSavePreset: (name: string) => void;
  onLoadPreset: (preset: SavedPreset) => void;
  onDeletePreset: (id: string) => void;
}

const ALL_TRACK_IDS: TimelineTrackId[] = ['camera', 'motion', 'vfx', 'palette'];

const TRACK_PILL_META: {
  id: TimelineTrackId;
  label: string;
  activeClass: string;
}[] = [
  {
    id: 'camera',
    label: 'Camera',
    activeClass: 'bg-sky-500/25 border-sky-400/60 text-sky-100',
  },
  {
    id: 'motion',
    label: 'Motion',
    activeClass: 'bg-blue-500/25 border-blue-400/60 text-blue-100',
  },
  {
    id: 'vfx',
    label: 'VFX',
    activeClass: 'bg-purple-500/25 border-purple-400/60 text-purple-100',
  },
  {
    id: 'palette',
    label: 'Palette',
    activeClass: 'bg-cyan-500/25 border-cyan-400/60 text-cyan-100',
  },
];

const DEFAULT_CUBIC_BEZIER: [number, number, number, number] = [0.22, 1, 0.36, 1];

const BEZIER_PRESETS: {
  id: string;
  label: string;
  value: [number, number, number, number];
}[] = [
  { id: 'easeOutExpo', label: 'Ease Out Expo', value: [0.16, 1, 0.3, 1] },
  { id: 'overshoot', label: 'Overshoot', value: [0.34, 1.35, 0.64, 1] },
  { id: 'snappy', label: 'Snappy', value: [0.2, 0.9, 0.2, 1] },
];

const EASING_OPTIONS: { value: EasingType; label: string; short: string }[] = [
  { value: 'linear', label: 'Linear', short: 'LIN' },
  { value: 'easeInOut', label: 'Ease In/Out', short: 'EIO' },
  { value: 'elastic', label: 'Elastic', short: 'ELA' },
  { value: 'spring', label: 'Spring', short: 'SPR' },
  { value: 'bezier', label: 'Cubic Bézier', short: 'BZR' },
];

const DURATION_OPTIONS = [4, 8, 12, 16, 24, 30];
const SPECTRUM_BAR_COUNT = 16;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function formatTime(sec: number): string {
  const safe = Number.isFinite(sec) ? Math.max(0, sec) : 0;
  return `${safe.toFixed(1).padStart(4, '0')}s`;
}

const FALLBACK_KEYFRAME_COLORS: [string, string, string, string] = ['#05060a', '#38bdf8', '#a78bfa', '#f8fafc'];

function isRenderableKeyframe(kf: unknown): kf is TimelineKeyframe {
  if (typeof kf !== 'object' || kf === null) return false;
  const k = kf as Partial<TimelineKeyframe>;
  return typeof k.id === 'string' && typeof k.time === 'number' && Number.isFinite(k.time);
}

function numOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Returns the keyframe itself when `values` is complete, otherwise a copy with defaults filled in. */
function withSafeValues(kf: TimelineKeyframe): TimelineKeyframe {
  const v = (typeof kf.values === 'object' && kf.values !== null ? kf.values : {}) as Partial<
    TimelineKeyframe['values']
  >;
  const colorsOk =
    Array.isArray(v.colors) && v.colors.length >= 4 && v.colors.every((c) => typeof c === 'string');
  const numbersOk = [
    v.speed, v.intensity, v.scale, v.cellSize, v.bloom, v.trails,
    v.glitch, v.rgbSplit, v.kaleidoscope, v.waveWarp, v.orbitYaw, v.orbitPitch,
  ].every((n) => typeof n === 'number' && Number.isFinite(n));
  const labelOk = typeof kf.label === 'string' && typeof kf.easing === 'string';
  if (colorsOk && numbersOk && labelOk) return kf;
  return {
    ...kf,
    label: typeof kf.label === 'string' ? kf.label : kf.id,
    easing: typeof kf.easing === 'string' ? kf.easing : 'linear',
    values: {
      speed: numOr(v.speed, 1),
      intensity: numOr(v.intensity, 1),
      scale: numOr(v.scale, 1),
      cellSize: numOr(v.cellSize, 8),
      bloom: numOr(v.bloom, 0),
      trails: numOr(v.trails, 0),
      glitch: numOr(v.glitch, 0),
      rgbSplit: numOr(v.rgbSplit, 0),
      kaleidoscope: numOr(v.kaleidoscope, 0),
      waveWarp: numOr(v.waveWarp, 0),
      orbitYaw: numOr(v.orbitYaw, 0),
      orbitPitch: numOr(v.orbitPitch, 0),
      colors: colorsOk
        ? ([v.colors![0], v.colors![1], v.colors![2], v.colors![3]] as [string, string, string, string])
        : FALLBACK_KEYFRAME_COLORS,
    },
  };
}

function keyframeAppliesToTrack(kf: TimelineKeyframe, trackId: TimelineTrackId): boolean {
  if (!Array.isArray(kf.trackMask) || kf.trackMask.length === 0) return true;
  return kf.trackMask.includes(trackId);
}

function getEffectiveTracks(kf: TimelineKeyframe): TimelineTrackId[] {
  if (!Array.isArray(kf.trackMask) || kf.trackMask.length === 0) return ALL_TRACK_IDS;
  return kf.trackMask;
}

function sampleCubicCoord(u: number, p1: number, p2: number): number {
  const inv = 1 - u;
  return 3 * inv * inv * u * p1 + 3 * inv * u * u * p2 + u * u * u;
}

function sampleCubicDeriv(u: number, p1: number, p2: number): number {
  const inv = 1 - u;
  return 3 * inv * inv * p1 + 6 * inv * u * (p2 - p1) + 3 * u * u * (1 - p2);
}

function evalCubicBezier(t: number, bezier: [number, number, number, number]): number {
  const x = clamp(t, 0, 1);
  if (x === 0 || x === 1) return x;
  const [x1, y1, x2, y2] = bezier;

  // Newton-Raphson solve for parameter u where X(u) = x
  let u = x;
  for (let i = 0; i < 6; i++) {
    const err = sampleCubicCoord(u, x1, x2) - x;
    if (Math.abs(err) < 1e-4) break;
    const deriv = sampleCubicDeriv(u, x1, x2);
    if (Math.abs(deriv) < 1e-5) break;
    u = clamp(u - err / deriv, 0, 1);
  }

  // Fallback bisection if residual is still noticeable
  if (Math.abs(sampleCubicCoord(u, x1, x2) - x) > 1e-3) {
    let lo = 0;
    let hi = 1;
    for (let i = 0; i < 12; i++) {
      const mid = (lo + hi) * 0.5;
      if (sampleCubicCoord(mid, x1, x2) < x) {
        lo = mid;
      } else {
        hi = mid;
      }
    }
    u = (lo + hi) * 0.5;
  }

  return sampleCubicCoord(u, y1, y2);
}

function evalEasingCurve(
  t: number,
  easing: EasingType,
  cubicBezier?: [number, number, number, number]
): number {
  const x = clamp(t, 0, 1);
  if (easing === 'linear') return x;
  if (easing === 'easeInOut') {
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }
  if (easing === 'elastic') {
    if (x === 0 || x === 1) return x;
    return Math.pow(2, -8 * x) * Math.sin((x * 8 - 0.75) * ((2 * Math.PI) / 3)) + 1;
  }
  if (easing === 'bezier') {
    return evalCubicBezier(x, cubicBezier ?? DEFAULT_CUBIC_BEZIER);
  }
  const s = 1 - Math.exp(-6 * x) * Math.cos(10 * x);
  return Math.max(0, Math.min(1.08, s));
}

const EasingCurvePreview: React.FC<{
  easing: EasingType;
  cubicBezier?: [number, number, number, number];
  active?: boolean;
  onClick?: () => void;
}> = ({ easing, cubicBezier, active = false, onClick }) => {
  const { t } = useI18n();
  const { strokePath, areaPath } = useMemo(() => {
    const samples = 28;
    const padX = 4;
    const width = 48;
    const baseY = 19;
    const scaleY = 14;
    const pts: { x: number; y: number }[] = [];

    for (let i = 0; i <= samples; i++) {
      const t = i / samples;
      const val = evalEasingCurve(t, easing, cubicBezier);
      const px = padX + t * width;
      const py = clamp(baseY - val * scaleY, 1.5, 22.5);
      pts.push({ x: px, y: py });
    }

    const line = pts
      .map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(' ');
    const area = `${line} L${(padX + width).toFixed(1)},${baseY} L${padX},${baseY} Z`;

    return { strokePath: line, areaPath: area };
  }, [easing, cubicBezier]);

  const gradId = `easing-curve-grad-${easing}`;
  const fillId = `easing-curve-fill-${easing}`;

  return (
    <button
      type="button"
      onClick={onClick}
      className={`h-6 w-[56px] shrink-0 rounded-md bg-black/85 border overflow-hidden flex items-center justify-center transition-colors cursor-pointer ${
        active
          ? 'border-sky-400 ring-1 ring-sky-400/50 shadow-[0_0_10px_rgba(56,189,248,0.3)]'
          : 'border-purple-400/30 hover:border-purple-300/60'
      }`}
      title={t('timeline.easingCurveTitle', { easing })}
      aria-label={t('timeline.easingCurveTitle', { easing })}
    >
      <svg
        width="56"
        height="24"
        viewBox="0 0 56 24"
        className="block overflow-visible"
        aria-label={t('timeline.easingCurve', { easing })}
      >
        <defs>
          <linearGradient id={gradId} x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#38bdf8" />
            <stop offset="100%" stopColor="#c084fc" />
          </linearGradient>
          <linearGradient id={fillId} x1="0%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor="#a855f7" stopOpacity="0.28" />
            <stop offset="100%" stopColor="#38bdf8" stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <line
          x1="4"
          y1="5"
          x2="52"
          y2="5"
          stroke="rgba(255,255,255,0.12)"
          strokeWidth="0.75"
          strokeDasharray="2 2"
        />
        <line
          x1="4"
          y1="19"
          x2="52"
          y2="19"
          stroke="rgba(255,255,255,0.12)"
          strokeWidth="0.75"
          strokeDasharray="2 2"
        />
        <path d={areaPath} fill={`url(#${fillId})`} />
        <path
          d={strokePath}
          fill="none"
          stroke={`url(#${gradId})`}
          strokeWidth="1.65"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="4" cy="19" r="1.5" fill="#38bdf8" />
        <circle cx="52" cy="5" r="1.5" fill="#c084fc" />
      </svg>
    </button>
  );
};

interface CubicBezierEditorProps {
  value: [number, number, number, number];
  onChange: (next: [number, number, number, number]) => void;
  onClose: () => void;
}

const BEZIER_SVG_W = 140;
const BEZIER_SVG_H = 96;
const BEZIER_PAD_X = 14;
const BEZIER_PLOT_W = 112;
const BEZIER_Y_BOTTOM = 74;
const BEZIER_Y_TOP = 22;
const BEZIER_PLOT_H = BEZIER_Y_BOTTOM - BEZIER_Y_TOP;

const CubicBezierEditor: React.FC<CubicBezierEditorProps> = ({ value, onChange, onClose }) => {
  const { t } = useI18n();
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [draggingHandle, setDraggingHandle] = useState<'p1' | 'p2' | null>(null);

  const [x1, y1, x2, y2] = value;

  const toSvgX = (nx: number) => BEZIER_PAD_X + nx * BEZIER_PLOT_W;
  const toSvgY = (ny: number) => BEZIER_Y_BOTTOM - ny * BEZIER_PLOT_H;

  const p0x = toSvgX(0);
  const p0y = toSvgY(0);
  const p3x = toSvgX(1);
  const p3y = toSvgY(1);
  const p1x = toSvgX(x1);
  const p1y = toSvgY(y1);
  const p2x = toSvgX(x2);
  const p2y = toSvgY(y2);

  const updateHandleFromClient = useCallback(
    (handle: 'p1' | 'p2', clientX: number, clientY: number) => {
      const svgEl = svgRef.current;
      if (!svgEl) return;
      const rect = svgEl.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;

      const svgX = ((clientX - rect.left) / rect.width) * BEZIER_SVG_W;
      const svgY = ((clientY - rect.top) / rect.height) * BEZIER_SVG_H;
      const nx = Number(clamp((svgX - BEZIER_PAD_X) / BEZIER_PLOT_W, 0, 1).toFixed(2));
      const ny = Number(clamp((BEZIER_Y_BOTTOM - svgY) / BEZIER_PLOT_H, -0.38, 1.38).toFixed(2));

      if (handle === 'p1') {
        onChange([nx, ny, x2, y2]);
      } else {
        onChange([x1, y1, nx, ny]);
      }
    },
    [onChange, x1, y1, x2, y2]
  );

  const handlePointerDown = (
    e: React.PointerEvent<SVGCircleElement>,
    handle: 'p1' | 'p2'
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setDraggingHandle(handle);
    updateHandleFromClient(handle, e.clientX, e.clientY);
  };

  const handlePointerMove = (
    e: React.PointerEvent<SVGCircleElement>,
    handle: 'p1' | 'p2'
  ) => {
    if (draggingHandle !== handle) return;
    e.stopPropagation();
    updateHandleFromClient(handle, e.clientX, e.clientY);
  };

  const handlePointerUp = (e: React.PointerEvent<SVGCircleElement>) => {
    if (!draggingHandle) return;
    e.stopPropagation();
    setDraggingHandle(null);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  return (
    <div
      role="dialog"
      aria-label="Cubic Bézier Curve Editor"
      className="absolute bottom-full left-3 mb-2 z-50 w-[264px] rounded-xl bg-[#080b13]/98 border border-purple-400/40 shadow-[0_14px_40px_rgba(0,0,0,0.85),0_0_24px_rgba(168,85,247,0.2)] backdrop-blur-xl p-2.5"
    >
      <div className="flex items-center justify-between gap-2 mb-2">
        <span className="font-mono text-[10px] uppercase tracking-wider text-purple-200 font-semibold">
          Cubic Bézier Curve
        </span>
        <button
          type="button"
          onClick={onClose}
          className="p-0.5 rounded bg-white/5 hover:bg-white/15 text-white/60 hover:text-white transition-colors"
          title={t('timeline.closeBezier')}
          aria-label={t('timeline.closeBezier')}
        >
          <X className="w-3 h-3" />
        </button>
      </div>

      <div className="flex items-start gap-2.5">
        <svg
          ref={svgRef}
          width={BEZIER_SVG_W}
          height={BEZIER_SVG_H}
          viewBox={`0 0 ${BEZIER_SVG_W} ${BEZIER_SVG_H}`}
          className="shrink-0 rounded-lg bg-[#04060b] border border-white/10 touch-none select-none overflow-visible"
          aria-label="Interactive Cubic Bézier Graph"
        >
          <defs>
            <linearGradient id="bezier-editor-stroke" x1="0%" y1="100%" x2="100%" y2="0%">
              <stop offset="0%" stopColor="#38bdf8" />
              <stop offset="100%" stopColor="#c084fc" />
            </linearGradient>
          </defs>

          {/* Normalized [0..1] unit square guide */}
          <rect
            x={BEZIER_PAD_X}
            y={BEZIER_Y_TOP}
            width={BEZIER_PLOT_W}
            height={BEZIER_PLOT_H}
            fill="rgba(255,255,255,0.025)"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="0.75"
            strokeDasharray="2 2"
          />
          <line
            x1={p0x}
            y1={p0y}
            x2={p3x}
            y2={p3y}
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="0.8"
            strokeDasharray="3 3"
          />

          {/* Tangent Handle Lines */}
          <line
            x1={p0x}
            y1={p0y}
            x2={p1x}
            y2={p1y}
            stroke="rgba(56,189,248,0.65)"
            strokeWidth="1.2"
          />
          <line
            x1={p3x}
            y1={p3y}
            x2={p2x}
            y2={p2y}
            stroke="rgba(192,132,252,0.65)"
            strokeWidth="1.2"
          />

          {/* Cubic Bézier Curve */}
          <path
            d={`M ${p0x},${p0y} C ${p1x.toFixed(1)},${p1y.toFixed(1)} ${p2x.toFixed(1)},${p2y.toFixed(1)} ${p3x},${p3y}`}
            fill="none"
            stroke="url(#bezier-editor-stroke)"
            strokeWidth="2.2"
            strokeLinecap="round"
          />

          {/* Fixed Endpoints P0 and P3 */}
          <circle cx={p0x} cy={p0y} r="2.6" fill="#38bdf8" />
          <circle cx={p3x} cy={p3y} r="2.6" fill="#c084fc" />

          {/* Draggable Control Handle P1 */}
          <circle
            cx={p1x}
            cy={p1y}
            r="4.6"
            fill={draggingHandle === 'p1' ? '#ffffff' : '#38bdf8'}
            stroke="#ffffff"
            strokeWidth="1.4"
            className="pointer-events-none"
          />
          <circle
            cx={p1x}
            cy={p1y}
            r="11"
            fill="transparent"
            className={draggingHandle === 'p1' ? 'cursor-grabbing' : 'cursor-grab'}
            onPointerDown={(e) => handlePointerDown(e, 'p1')}
            onPointerMove={(e) => handlePointerMove(e, 'p1')}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            aria-label={`Control point P1 (${x1.toFixed(2)}, ${y1.toFixed(2)})`}
          />

          {/* Draggable Control Handle P2 */}
          <circle
            cx={p2x}
            cy={p2y}
            r="4.6"
            fill={draggingHandle === 'p2' ? '#ffffff' : '#c084fc'}
            stroke="#ffffff"
            strokeWidth="1.4"
            className="pointer-events-none"
          />
          <circle
            cx={p2x}
            cy={p2y}
            r="11"
            fill="transparent"
            className={draggingHandle === 'p2' ? 'cursor-grabbing' : 'cursor-grab'}
            onPointerDown={(e) => handlePointerDown(e, 'p2')}
            onPointerMove={(e) => handlePointerMove(e, 'p2')}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            aria-label={`Control point P2 (${x2.toFixed(2)}, ${y2.toFixed(2)})`}
          />
        </svg>

        {/* Quick Presets */}
        <div className="flex-1 min-w-0 flex flex-col gap-1">
          <span className="font-mono text-[8.5px] uppercase tracking-wider text-glyph-muted">
            Presets
          </span>
          {BEZIER_PRESETS.map((preset) => {
            const isMatch =
              Math.abs(preset.value[0] - x1) < 0.015 &&
              Math.abs(preset.value[1] - y1) < 0.015 &&
              Math.abs(preset.value[2] - x2) < 0.015 &&
              Math.abs(preset.value[3] - y2) < 0.015;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => onChange([...preset.value] as [number, number, number, number])}
                className={`w-full text-left px-1.5 py-1 rounded-md font-mono text-[9.5px] border transition-colors cursor-pointer truncate ${
                  isMatch
                    ? 'bg-purple-500/25 border-purple-400/60 text-white'
                    : 'bg-white/[0.04] hover:bg-white/10 border-white/10 text-white/70 hover:text-white'
                }`}
              >
                {preset.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Live CSS cubic-bezier readout */}
      <div className="mt-2 px-2 py-1 rounded-md bg-black/75 border border-white/10 font-mono text-[9.5px] text-sky-200 tabular-nums text-center">
        cubic-bezier({x1.toFixed(2)}, {y1.toFixed(2)}, {x2.toFixed(2)}, {y2.toFixed(2)})
      </div>
    </div>
  );
};

interface KeyframeDragState {
  kfId: string;
  startX: number;
  moved: boolean;
  lastSnapped: number;
  container: HTMLDivElement | null;
}

export const MultiTrackTimeline: React.FC<MultiTrackTimelineProps> = ({
  config,
  orbit,
  keyframes,
  duration,
  currentTime,
  playingTimeline,
  onDurationChange,
  onSeek,
  onTogglePlay,
  onAddKeyframe,
  onDeleteKeyframe,
  onUpdateKeyframeEasing,
  onUpdateKeyframeTracks,
  onUpdateKeyframeBezier,
  onMoveKeyframe,
  onDuplicateKeyframe,
  audioSpectrum,
  presets,
  onSavePreset,
  onLoadPreset,
  onDeletePreset,
}) => {
  const { t } = useI18n();
  const [expanded, setExpanded] = useState<boolean>(false);
  const [selectedKfId, setSelectedKfId] = useState<string | null>(null);
  const [draggingKfId, setDraggingKfId] = useState<string | null>(null);
  const [nameInput, setNameInput] = useState<string>('');
  const [scrubbing, setScrubbing] = useState<boolean>(false);
  const [bezierEditorOpen, setBezierEditorOpen] = useState<boolean>(false);
  const [localBezierFallback, setLocalBezierFallback] = useState<{
    kfId: string;
    value: [number, number, number, number];
  } | null>(null);

  const trackAreaRef = useRef<HTMLDivElement | null>(null);
  const compactBarRef = useRef<HTMLDivElement | null>(null);
  const kfDragRef = useRef<KeyframeDragState | null>(null);

  const safeDuration = Number.isFinite(duration) ? Math.max(0.5, duration) : 0.5;

  // Defence in depth (TD-031): project import already normalizes keyframes, but a render crash here
  // unmounts the whole panel, so entries without usable `values` are repaired or skipped locally.
  const sortedKeyframes = useMemo(
    () => keyframes.filter(isRenderableKeyframe).map(withSafeValues).sort((a, b) => a.time - b.time),
    [keyframes]
  );

  const selectedKf = useMemo(() => {
    if (sortedKeyframes.length === 0) return null;
    if (selectedKfId) {
      const match = sortedKeyframes.find((k) => k.id === selectedKfId);
      if (match) return match;
    }
    return sortedKeyframes[sortedKeyframes.length - 1];
  }, [sortedKeyframes, selectedKfId]);

  const activeSelectedId = selectedKf?.id ?? null;

  const spectrumBars = useMemo(() => {
    if (!audioSpectrum || audioSpectrum.length === 0) return null;
    const len = audioSpectrum.length;
    const bars: number[] = [];
    for (let i = 0; i < SPECTRUM_BAR_COUNT; i++) {
      const start = Math.floor((i * len) / SPECTRUM_BAR_COUNT);
      const end = Math.max(start + 1, Math.floor(((i + 1) * len) / SPECTRUM_BAR_COUNT));
      let sum = 0;
      let count = 0;
      for (let j = start; j < end && j < len; j++) {
        const raw = audioSpectrum[j];
        if (Number.isFinite(raw)) {
          sum += raw;
          count++;
        }
      }
      const avg = count > 0 ? sum / count : 0;
      const normalized = avg > 1 ? avg / 255 : avg;
      bars.push(clamp(normalized, 0.04, 1));
    }
    return bars;
  }, [audioSpectrum]);

  const playheadPct = clamp((currentTime / safeDuration) * 100, 0, 100);

  const seekFromClientX = useCallback(
    (clientX: number, container: HTMLDivElement | null) => {
      if (!container) return;
      const rect = container.getBoundingClientRect();
      if (rect.width <= 0) return;
      const ratio = clamp((clientX - rect.left) / rect.width, 0, 1);
      onSeek(Number((ratio * safeDuration).toFixed(2)));
    },
    [onSeek, safeDuration]
  );

  const handleTrackPointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    targetRef: React.RefObject<HTMLDivElement | null>
  ) => {
    if (e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setScrubbing(true);
    seekFromClientX(e.clientX, targetRef.current);
  };

  const handleTrackPointerMove = (
    e: React.PointerEvent<HTMLDivElement>,
    targetRef: React.RefObject<HTMLDivElement | null>
  ) => {
    if (!scrubbing) return;
    seekFromClientX(e.clientX, targetRef.current);
  };

  const handleTrackPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!scrubbing) return;
    setScrubbing(false);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
  };

  const handleKeyframePointerDown = (
    e: React.PointerEvent<HTMLButtonElement>,
    kf: TimelineKeyframe,
    containerRef: React.RefObject<HTMLDivElement | null>
  ) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setSelectedKfId(kf.id);
    kfDragRef.current = {
      kfId: kf.id,
      startX: e.clientX,
      moved: false,
      lastSnapped: kf.time,
      container: containerRef.current,
    };
  };

  const handleKeyframePointerMove = (
    e: React.PointerEvent<HTMLButtonElement>,
    kf: TimelineKeyframe
  ) => {
    const drag = kfDragRef.current;
    if (!drag || drag.kfId !== kf.id) return;
    e.stopPropagation();

    if (!drag.moved && Math.abs(e.clientX - drag.startX) > 3) {
      drag.moved = true;
      setDraggingKfId(kf.id);
    }

    if (!drag.moved || !drag.container) return;
    const rect = drag.container.getBoundingClientRect();
    if (rect.width <= 0) return;

    const ratio = clamp((e.clientX - rect.left) / rect.width, 0, 1);
    const snappedTime = clamp(Math.round(ratio * safeDuration * 10) / 10, 0, safeDuration);

    if (snappedTime !== drag.lastSnapped) {
      drag.lastSnapped = snappedTime;
      onMoveKeyframe?.(kf.id, snappedTime);
    }
  };

  const handleKeyframePointerUp = (
    e: React.PointerEvent<HTMLButtonElement>,
    kf: TimelineKeyframe
  ) => {
    const drag = kfDragRef.current;
    if (!drag || drag.kfId !== kf.id) return;
    e.stopPropagation();

    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }

    const wasMoved = drag.moved;
    kfDragRef.current = null;
    setDraggingKfId(null);

    if (!wasMoved) {
      setSelectedKfId(kf.id);
      onSeek(kf.time);
    }
  };

  const handleKeyframeKeyClick = (
    e: React.MouseEvent<HTMLButtonElement>,
    kf: TimelineKeyframe
  ) => {
    e.stopPropagation();
    // Keyboard activation (Enter / Space) has detail === 0; pointer clicks are handled in pointerUp
    if (e.detail === 0) {
      setSelectedKfId(kf.id);
      onSeek(kf.time);
    }
  };

  /**
   * Keyboard alternative to dragging a keyframe: Arrow Left/Right nudge it by 0.1 s (Shift: 1 s),
   * Delete / Backspace removes it. Focus moves to the "KF" button after a delete.
   */
  const handleKeyframeKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>, kf: TimelineKeyframe) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      e.stopPropagation();
      const step = (e.shiftKey ? 1 : 0.1) * (e.key === 'ArrowLeft' ? -1 : 1);
      const next = clamp(Math.round((kf.time + step) * 10) / 10, 0, safeDuration);
      setSelectedKfId(kf.id);
      onMoveKeyframe?.(kf.id, next);
      onSeek(next);
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      e.stopPropagation();
      onDeleteKeyframe(kf.id);
      requestAnimationFrame(() => document.querySelector<HTMLElement>('[data-add-keyframe]')?.focus());
    }
  };

  const handleSavePreset = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = nameInput.trim();
    if (!trimmed) return;
    onSavePreset(trimmed);
    setNameInput('');
  };

  // Generate ruler ticks cleanly based on duration
  const rulerTicks = useMemo(() => {
    const step = safeDuration <= 6 ? 1 : safeDuration <= 16 ? 2 : 4;
    const ticks: { time: number; pct: number; major: boolean }[] = [];
    const subStep = step / 2;
    for (let t = 0; t <= safeDuration + 0.001; t += subStep) {
      const clampedT = Math.min(t, safeDuration);
      const major = Math.abs(clampedT % step) < 0.01 || clampedT === safeDuration;
      ticks.push({
        time: clampedT,
        pct: (clampedT / safeDuration) * 100,
        major,
      });
    }
    return ticks;
  }, [safeDuration]);

  // Gradient bar for Palette Colors track across keyframes scoped to palette
  const paletteTrackGradient = useMemo(() => {
    const paletteKfs = sortedKeyframes.filter((kf) => keyframeAppliesToTrack(kf, 'palette'));
    if (paletteKfs.length >= 2) {
      const stops = paletteKfs.map((kf) => {
        const pct = clamp((kf.time / safeDuration) * 100, 0, 100).toFixed(1);
        const accent = kf.values.colors[1] || kf.values.colors[2] || '#38bdf8';
        return `${accent} ${pct}%`;
      });
      return `linear-gradient(90deg, ${stops.join(', ')})`;
    }
    return `linear-gradient(90deg, ${config.colors[0]}, ${config.colors[1]}, ${config.colors[2]}, ${config.colors[3]})`;
  }, [sortedKeyframes, safeDuration, config.colors]);

  // Independent span line between first and last keyframe per track
  const keyframeSpanByTrack = useMemo(() => {
    const result: Record<TimelineTrackId, { left: number; width: number } | null> = {
      camera: null,
      motion: null,
      vfx: null,
      palette: null,
    };
    for (const trackId of ALL_TRACK_IDS) {
      const laneKfs = sortedKeyframes.filter((kf) => keyframeAppliesToTrack(kf, trackId));
      if (laneKfs.length < 2) continue;
      const firstPct = clamp((laneKfs[0].time / safeDuration) * 100, 0, 100);
      const lastPct = clamp((laneKfs[laneKfs.length - 1].time / safeDuration) * 100, 0, 100);
      result[trackId] = { left: firstPct, width: Math.max(0, lastPct - firstPct) };
    }
    return result;
  }, [sortedKeyframes, safeDuration]);

  const activeSelectedBezier = useMemo<[number, number, number, number]>(() => {
    if (!selectedKf) return DEFAULT_CUBIC_BEZIER;
    if (selectedKf.cubicBezier) return selectedKf.cubicBezier;
    if (localBezierFallback && localBezierFallback.kfId === selectedKf.id) {
      return localBezierFallback.value;
    }
    return DEFAULT_CUBIC_BEZIER;
  }, [localBezierFallback, selectedKf]);

  const activeSelectedTracks = useMemo<TimelineTrackId[]>(
    () => (selectedKf ? getEffectiveTracks(selectedKf) : ALL_TRACK_IDS),
    [selectedKf]
  );

  const handleToggleKeyframeTrack = useCallback(
    (trackId: TimelineTrackId) => {
      if (!selectedKf) return;
      const current = getEffectiveTracks(selectedKf);
      const hasTrack = current.includes(trackId);
      if (hasTrack && current.length <= 1) return;
      const next = hasTrack
        ? current.filter((id) => id !== trackId)
        : ALL_TRACK_IDS.filter((id) => id === trackId || current.includes(id));
      onUpdateKeyframeTracks?.(selectedKf.id, next);
    },
    [onUpdateKeyframeTracks, selectedKf]
  );

  const handleBezierChange = useCallback(
    (nextBezier: [number, number, number, number]) => {
      if (!selectedKf) return;
      setLocalBezierFallback({ kfId: selectedKf.id, value: nextBezier });
      if (selectedKf.easing !== 'bezier') {
        onUpdateKeyframeEasing(selectedKf.id, 'bezier');
      }
      onUpdateKeyframeBezier?.(selectedKf.id, nextBezier);
    },
    [onUpdateKeyframeBezier, onUpdateKeyframeEasing, selectedKf]
  );

  const tracks = useMemo<
    {
      id: TimelineTrackId;
      label: string;
      shortLabel: string;
      readout: string;
      icon: React.ReactNode;
      lineClass: string;
      diamondClass: string;
      selectedClass: string;
      addBtnClass: string;
      tooltipFor: (kf: TimelineKeyframe) => string;
    }[]
  >(
    () => [
      {
        id: 'camera',
        label: 'Camera & Scene',
        shortLabel: 'Camera',
        readout: `Y${Math.round((orbit.yaw * 180) / Math.PI)}° S${config.speed.toFixed(1)}`,
        icon: <Camera className="w-2.5 h-2.5 text-sky-400 shrink-0" />,
        lineClass: 'bg-sky-400/35',
        diamondClass: 'bg-sky-400 border-sky-200',
        selectedClass:
          'bg-white border-sky-300 ring-2 ring-white/95 shadow-[0_0_12px_rgba(255,255,255,0.9),0_0_10px_rgba(56,189,248,0.95)]',
        addBtnClass: 'hover:bg-sky-500/25 hover:border-sky-400/50 hover:text-sky-200',
        tooltipFor: (kf: TimelineKeyframe) =>
          `${kf.label} (${formatTime(kf.time)}, ${kf.easing}) — Speed ${kf.values.speed.toFixed(2)}, Scale ${kf.values.scale.toFixed(2)}, Yaw ${kf.values.orbitYaw.toFixed(2)} · ${t('timeline.dragToMove')}`,
      },
      {
        id: 'motion',
        label: 'Motion & Warp',
        shortLabel: 'Motion',
        readout: `${config.cellSize}px W${Math.round(config.waveWarp * 100)}%`,
        icon: <Waves className="w-2.5 h-2.5 text-blue-400 shrink-0" />,
        lineClass: 'bg-blue-400/35',
        diamondClass: 'bg-blue-400 border-blue-200',
        selectedClass:
          'bg-white border-blue-300 ring-2 ring-white/95 shadow-[0_0_12px_rgba(255,255,255,0.9),0_0_10px_rgba(96,165,250,0.95)]',
        addBtnClass: 'hover:bg-blue-500/25 hover:border-blue-400/50 hover:text-blue-200',
        tooltipFor: (kf: TimelineKeyframe) =>
          `${kf.label} (${formatTime(kf.time)}, ${kf.easing}) — Cell ${kf.values.cellSize}px, Warp ${kf.values.waveWarp.toFixed(2)}, Kaleid ${kf.values.kaleidoscope} · ${t('timeline.dragToMove')}`,
      },
      {
        id: 'vfx',
        label: 'Pro VFX',
        shortLabel: 'VFX',
        readout: `B${Math.round(config.bloom * 100)} G${Math.round(config.glitch * 100)}`,
        icon: <Sparkles className="w-2.5 h-2.5 text-purple-400 shrink-0" />,
        lineClass: 'bg-purple-400/35',
        diamondClass: 'bg-purple-400 border-purple-200',
        selectedClass:
          'bg-white border-purple-300 ring-2 ring-white/95 shadow-[0_0_12px_rgba(255,255,255,0.9),0_0_10px_rgba(192,132,252,0.95)]',
        addBtnClass: 'hover:bg-purple-500/25 hover:border-purple-400/50 hover:text-purple-200',
        tooltipFor: (kf: TimelineKeyframe) =>
          `${kf.label} (${formatTime(kf.time)}, ${kf.easing}) — Bloom ${kf.values.bloom.toFixed(2)}, Trails ${kf.values.trails.toFixed(2)}, Glitch ${kf.values.glitch.toFixed(2)} · ${t('timeline.dragToMove')}`,
      },
      {
        id: 'palette',
        label: 'Palette Colors',
        shortLabel: 'Palette',
        readout: '',
        icon: <Palette className="w-2.5 h-2.5 text-sky-300 shrink-0" />,
        lineClass: '',
        diamondClass: 'border-white/90',
        selectedClass:
          'border-white ring-2 ring-white/95 shadow-[0_0_12px_rgba(255,255,255,0.95),0_0_10px_rgba(56,189,248,0.85)]',
        addBtnClass: 'hover:bg-cyan-500/25 hover:border-cyan-400/50 hover:text-cyan-200',
        tooltipFor: (kf: TimelineKeyframe) =>
          `${kf.label} (${formatTime(kf.time)}, ${kf.easing}) — Colors ${kf.values.colors.join(', ')} · ${t('timeline.dragToMove')}`,
      },
    ],
    [config.bloom, config.cellSize, config.glitch, config.speed, config.waveWarp, orbit.yaw, t]
  );

  return (
    <footer aria-label={t('timeline.region')}
      className={`relative shrink-0 border-t border-white/10 bg-[#05060a]/95 backdrop-blur-xl flex flex-col transition-[height] duration-200 select-none ${
        expanded ? 'h-[145px]' : 'h-12'
      }`}
    >
      {/* Floating Interactive 140x96 SVG Cubic Bézier Curve Editor */}
      {bezierEditorOpen && selectedKf && (
        <CubicBezierEditor
          value={activeSelectedBezier}
          onChange={handleBezierChange}
          onClose={() => setBezierEditorOpen(false)}
        />
      )}

      {/* Top Bar (48px in compact mode, 36px in expanded mode) */}
      <div
        className={`relative shrink-0 px-3 flex items-center justify-between gap-2.5 overflow-x-auto overflow-y-hidden studio-scroll ${
          expanded ? 'h-9 border-b border-white/[0.08]' : 'h-12'
        }`}
      >
        {/* Subtle 16-Bar Live Audio Spectrum Visualizer in Header Background (Expanded Mode) */}
        {expanded && spectrumBars && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-0 h-full flex items-end gap-[2px] px-3 opacity-25 overflow-hidden"
          >
            {spectrumBars.map((level, idx) => (
              <div
                key={`hdr-spec-${idx}`}
                style={{ height: `${Math.round(level * 100)}%` }}
                className="flex-1 rounded-t-sm bg-gradient-to-t from-sky-500/70 via-blue-400/60 to-purple-400/80 transition-[height] duration-75"
              />
            ))}
          </div>
        )}

        {/* Left: Collapse Toggle + Transport + Duration + Add KF */}
        <div className="relative z-10 flex items-center gap-1.5 shrink-0">
          <TimelineTransportControls
            expanded={expanded}
            keyframeCount={sortedKeyframes.length}
            playingTimeline={playingTimeline}
            currentTime={currentTime}
            onToggleExpanded={() => setExpanded((e) => !e)}
            onTogglePlay={onTogglePlay}
          />

          <select
            value={duration}
            onChange={(e) => onDurationChange(Number(e.target.value))}
            className="bg-black border border-white/10 rounded-md px-1.5 py-1 font-mono text-[10px] text-white/70 focus:border-sky-400 focus:outline-none"
            title={t('timeline.duration')}
            aria-label={t('timeline.duration')}
          >
            {DURATION_OPTIONS.map((sec) => (
              <option key={sec} value={sec}>
                {sec}s
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => onAddKeyframe?.()}
            data-add-keyframe=""
            aria-label={t('timeline.addKfLabel')}
            className="px-2 py-1 rounded-md bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/45 font-mono text-[10px] text-sky-100 flex items-center gap-1 transition-colors"
            title={t('timeline.addKfTitle')}
          >
            <Plus className="w-3 h-3" />
            <span>KF</span>
          </button>

          {/* Selected Keyframe Easing, Live Curve Preview, Track Scope Pills, Duplicate & Delete Controls */}
          {selectedKf && (
            <div className="flex items-center gap-1.5 pl-1.5 ml-0.5 border-l border-white/10">
              <span
                className="w-2 h-2 rotate-45 bg-white border border-sky-300 ring-1 ring-white/80 shadow-[0_0_8px_rgba(56,189,248,0.9)] shrink-0"
                title={t('timeline.selectedKf', { label: selectedKf.label, time: formatTime(selectedKf.time) })}
              />
              <span className="font-mono text-[9.5px] text-sky-200 tabular-nums hidden xl:inline">
                {formatTime(selectedKf.time)}
              </span>

              <select
                aria-label="Easing keyframe"
                value={selectedKf.easing}
                onChange={(e) => {
                  const nextEasing = e.target.value as EasingType;
                  onUpdateKeyframeEasing(selectedKf.id, nextEasing);
                  if (nextEasing === 'bezier') {
                    setBezierEditorOpen(true);
                    if (!selectedKf.cubicBezier) {
                      onUpdateKeyframeBezier?.(selectedKf.id, activeSelectedBezier);
                    }
                  }
                }}
                className="bg-black border border-purple-400/35 rounded-md px-1.5 py-0.5 font-mono text-[10px] text-purple-200 focus:border-purple-400 focus:outline-none"
                title={t('timeline.easingCurveSelected')}
              >
                {EASING_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>

              <EasingCurvePreview
                easing={selectedKf.easing}
                cubicBezier={activeSelectedBezier}
                active={bezierEditorOpen}
                onClick={() => setBezierEditorOpen((open) => !open)}
              />

              {/* Track-Scope Toggle Pills (Camera, Motion, VFX, Palette) */}
              <div
                className="flex items-center gap-0.5 px-1 py-0.5 rounded-md bg-white/[0.03] border border-white/10 shrink-0"
                role="group"
                aria-label={t('timeline.trackScope')}
              >
                {TRACK_PILL_META.map((pill) => {
                  const isActive = activeSelectedTracks.includes(pill.id);
                  return (
                    <button
                      key={pill.id}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => handleToggleKeyframeTrack(pill.id)}
                      className={`px-1.5 py-0.5 rounded font-mono text-[9px] border transition-colors cursor-pointer ${
                        isActive
                          ? pill.activeClass
                          : 'bg-transparent border-transparent text-glyph-muted hover:text-white/70 hover:bg-white/[0.05]'
                      }`}
                      title={isActive ? t('timeline.trackOn', { track: pill.label }) : t('timeline.trackOff', { track: pill.label })}
                    >
                      {pill.label}
                    </button>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => onDuplicateKeyframe?.(selectedKf.id)}
                className="px-1.5 py-0.5 rounded-md bg-sky-500/15 hover:bg-sky-500/30 border border-sky-400/35 font-mono text-[9.5px] text-sky-200 flex items-center gap-1 transition-colors shrink-0"
                title={t('timeline.duplicate')}
              >
                <Copy className="w-2.5 h-2.5" />
                <span>{t('timeline.copyKf')}</span>
              </button>

              <button
                type="button"
                onClick={() => onDeleteKeyframe(selectedKf.id)}
                className="p-1 rounded-md bg-red-500/10 hover:bg-red-500/25 border border-red-400/25 text-red-300 transition-colors"
                title={t('timeline.deleteKf')}
                aria-label={t('timeline.deleteKf')}
              >
                <Trash2 className="w-2.5 h-2.5" />
              </button>
            </div>
          )}
        </div>

        {/* Center (Compact Mode only): Inline Scrubbable Mini-Track */}
        {!expanded && (
          <div className="relative z-10 flex-1 min-w-[140px] max-w-md px-2">
            <div
              ref={compactBarRef}
              onPointerDown={(e) => handleTrackPointerDown(e, compactBarRef)}
              onPointerMove={(e) => handleTrackPointerMove(e, compactBarRef)}
              onPointerUp={handleTrackPointerUp}
              onPointerCancel={handleTrackPointerUp}
              className="relative h-7 flex items-center cursor-ew-resize group"
              title={t('timeline.scrubHint')}
            >
              {/* Subtle 16-Bar Live Audio Spectrum Mini-Track */}
              {spectrumBars && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 bottom-0.5 top-0.5 flex items-end gap-[2px] opacity-40"
                >
                  {spectrumBars.map((level, idx) => (
                    <div
                      key={`cmp-spec-${idx}`}
                      style={{ height: `${Math.round(level * 100)}%` }}
                      className="flex-1 rounded-t-[2px] bg-gradient-to-t from-sky-400/75 via-blue-400/65 to-purple-500/80 transition-[height] duration-75"
                    />
                  ))}
                </div>
              )}

              {/* Track rail */}
              <div className="w-full h-1.5 rounded-full bg-white/10 overflow-hidden relative z-[5]">
                <div
                  className="h-full bg-gradient-to-r from-blue-500/70 via-sky-400/75 to-purple-500/75"
                  style={{ width: `${playheadPct}%` }}
                />
              </div>

              {/* Draggable Diamond Keyframe Markers */}
              {sortedKeyframes.map((kf) => {
                const leftPct = clamp((kf.time / safeDuration) * 100, 0, 100);
                const isSelected = kf.id === activeSelectedId;
                const isDragging = kf.id === draggingKfId;
                const scopeLabel =
                  kf.trackMask && kf.trackMask.length > 0 && kf.trackMask.length < 4
                    ? ` [${kf.trackMask.join(', ')}]`
                    : '';
                return (
                  <button
                    key={kf.id}
                    type="button"
                    aria-pressed={isSelected}
                    aria-keyshortcuts="ArrowLeft ArrowRight Delete"
                    onKeyDown={(e) => handleKeyframeKeyDown(e, kf)}
                    onClick={(e) => handleKeyframeKeyClick(e, kf)}
                    onPointerDown={(e) => handleKeyframePointerDown(e, kf, compactBarRef)}
                    onPointerMove={(e) => handleKeyframePointerMove(e, kf)}
                    onPointerUp={(e) => handleKeyframePointerUp(e, kf)}
                    onPointerCancel={(e) => handleKeyframePointerUp(e, kf)}
                    style={{ left: `${leftPct}%` }}
                    className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rotate-45 border transition-transform ${
                      isDragging ? 'cursor-grabbing scale-135' : 'cursor-grab'
                    } ${
                      isSelected
                        ? 'bg-white border-sky-300 ring-2 ring-white/95 scale-125 z-20 shadow-[0_0_12px_rgba(255,255,255,0.95),0_0_10px_rgba(56,189,248,0.9)]'
                        : 'bg-purple-400 border-purple-200 hover:scale-125 z-10'
                    }`}
                    title={`${kf.label} (${formatTime(kf.time)} • ${kf.easing})${scopeLabel} · ${t('timeline.kfHint')}`}
                    aria-label={t('timeline.kfAt', { label: kf.label, time: formatTime(kf.time) })}
                  />
                );
              })}

              {/* Playhead Handle */}
              <div
                style={{ left: `${playheadPct}%` }}
                className="pointer-events-none absolute top-0.5 bottom-0.5 -translate-x-1/2 w-0.5 bg-sky-300 shadow-[0_0_8px_rgba(56,189,248,0.9)] z-30"
              >
                <div className="w-2 h-2 rounded-full bg-white border border-sky-400 -translate-x-[3px] -translate-y-0.5" />
              </div>
            </div>
          </div>
        )}

        {/* Right: Saved Presets Chips + Save Form */}
        <div className="relative z-10 flex items-center gap-1.5 shrink-0">
          <div className="flex items-center gap-1 max-w-[260px] overflow-x-auto studio-scroll">
            {presets.map((p) => (
              <div
                key={p.id}
                className="inline-flex items-center rounded-md bg-white/[0.04] border border-white/10 overflow-hidden shrink-0"
              >
                <button
                  type="button"
                  onClick={() => onLoadPreset(p)}
                  className="px-2 py-0.5 text-[10px] font-mono text-sky-200 hover:bg-sky-500/20 flex items-center gap-1.5 transition-colors"
                  title={t('timeline.loadPreset', { name: p.name })}
                >
                  <span
                    className="w-2 h-2 rounded-full shrink-0"
                    style={{
                      background: `linear-gradient(135deg, ${p.config.colors[1]}, ${p.config.colors[2]})`,
                    }}
                  />
                  <span>{p.name}</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDeletePreset(p.id)}
                  className="px-1 py-0.5 text-glyph-muted hover:text-red-300 hover:bg-red-500/15 transition-colors"
                  title={t('timeline.deletePreset')}
                  aria-label={t('timeline.deletePreset')}
                >
                  <Trash2 className="w-2.5 h-2.5" />
                </button>
              </div>
            ))}
          </div>

          <form onSubmit={handleSavePreset} className="flex items-center gap-1">
            <input aria-label={t('timeline.presetName')}
              type="text"
              maxLength={18}
              value={nameInput}
              onChange={(e) => setNameInput(e.target.value)}
              placeholder={t('timeline.savePresetPlaceholder')}
              className="w-24 px-2 py-0.5 rounded-md bg-black border border-white/15 focus:border-sky-400 font-mono text-[10px] text-white placeholder:text-glyph-muted focus:outline-none"
            />
            <button
              type="submit"
              disabled={!nameInput.trim()}
              className="p-1 rounded-md bg-white/10 hover:bg-sky-500/30 disabled:opacity-30 text-sky-200 transition-colors"
              title={t('timeline.savePreset')}
              aria-label={t('timeline.savePreset')}
            >
              <BookmarkPlus className="w-3.5 h-3.5" />
            </button>
          </form>
        </div>
      </div>

      {/* Expanded Multi-Track Panel (remaining 109px = 21px ruler + 4 x 22px tracks) */}
      {expanded && (
        <div className="flex-1 min-h-0 flex overflow-hidden">
          {/* Left Track Headers Column */}
          <div className="w-48 shrink-0 border-r border-white/10 bg-[#070910] flex flex-col">
            {/* Ruler Header Cell */}
            <div className="h-[21px] px-2.5 border-b border-white/[0.08] flex items-center justify-between font-mono text-[9px] uppercase tracking-wider text-glyph-muted">
              <span className="truncate">{config.scene.replace('_', ' ')}</span>
              <span className="text-sky-300/80 tabular-nums">
                P{Math.round((orbit.pitch * 180) / Math.PI)}°
              </span>
            </div>

            {/* 4 Track Label Rows with Per-Lane + Keyframe Buttons */}
            <div className="flex-1 grid grid-rows-4">
              {tracks.map((track) => (
                <div
                  key={track.id}
                  className="px-2 border-b border-white/[0.05] last:border-b-0 flex items-center justify-between gap-1"
                >
                  <div className="flex items-center gap-1.5 min-w-0">
                    {track.icon}
                    <span className="font-mono text-[9.5px] text-white/80 truncate">
                      {track.label}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    {track.id === 'palette' ? (
                      <div className="flex items-center gap-0.5 shrink-0">
                        {config.colors.map((hex, i) => (
                          <span
                            key={`dot-${i}`}
                            className="w-2 h-2 rounded-full border border-white/25"
                            style={{ backgroundColor: hex }}
                          />
                        ))}
                      </div>
                    ) : (
                      <span className="font-mono text-[8.5px] text-glyph-muted tabular-nums shrink-0">
                        {track.readout}
                      </span>
                    )}

                    <button
                      type="button"
                      onClick={() => onAddKeyframe?.(track.id)}
                      className={`w-4 h-4 rounded flex items-center justify-center bg-white/[0.04] border border-white/10 text-white/55 transition-colors cursor-pointer shrink-0 ${track.addBtnClass}`}
                      title={t('timeline.addTrackKf', { track: track.shortLabel })}
                      aria-label={`Add ${track.shortLabel} keyframe`}
                    >
                      <Plus className="w-2.5 h-2.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Right Scrubbable Ruler + 4 Visual Lanes */}
          <div
            ref={trackAreaRef}
            onPointerDown={(e) => handleTrackPointerDown(e, trackAreaRef)}
            onPointerMove={(e) => handleTrackPointerMove(e, trackAreaRef)}
            onPointerUp={handleTrackPointerUp}
            onPointerCancel={handleTrackPointerUp}
            className="flex-1 min-w-0 relative flex flex-col cursor-ew-resize bg-[#030407]"
          >
            {/* Scrubbable Time Ruler */}
            <div className="h-[21px] border-b border-white/10 bg-[#080b14] relative overflow-hidden">
              {spectrumBars && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 flex items-end gap-[3px] px-1 opacity-30"
                >
                  {spectrumBars.map((level, idx) => (
                    <div
                      key={`ruler-spec-${idx}`}
                      style={{ height: `${Math.round(level * 100)}%` }}
                      className="flex-1 rounded-t-[2px] bg-gradient-to-t from-sky-400/75 via-blue-400/65 to-purple-500/80 transition-[height] duration-75"
                    />
                  ))}
                </div>
              )}

              {rulerTicks.map((tick, idx) => (
                <div
                  key={`tick-${idx}`}
                  style={{ left: `${tick.pct}%` }}
                  className="pointer-events-none absolute top-0 bottom-0"
                >
                  <div
                    className={`w-px ${
                      tick.major ? 'h-2.5 bg-white/30' : 'h-1.5 bg-white/12'
                    }`}
                  />
                  {tick.major && tick.pct < 96 && (
                    <span className="absolute top-1.5 left-1 font-mono text-[8.5px] text-glyph-muted tabular-nums">
                      {Number.isInteger(tick.time) ? `${tick.time}s` : `${tick.time.toFixed(1)}s`}
                    </span>
                  )}
                </div>
              ))}
            </div>

            {/* 4 Visual Track Lanes (Independent Track Keyframes) */}
            <div className="flex-1 grid grid-rows-4 relative">
              {tracks.map((track) => {
                const trackSpan = keyframeSpanByTrack[track.id];
                const laneKeyframes = sortedKeyframes.filter((kf) =>
                  keyframeAppliesToTrack(kf, track.id)
                );

                return (
                  <div
                    key={track.id}
                    className="relative border-b border-white/[0.05] last:border-b-0 flex items-center"
                  >
                    {/* Background interpolation rail */}
                    {track.id === 'palette' ? (
                      <div
                        className="absolute inset-x-0 top-1/2 -translate-y-1/2 h-1.5 opacity-60"
                        style={{ background: paletteTrackGradient }}
                      />
                    ) : (
                      trackSpan && (
                        <div
                          style={{
                            left: `${trackSpan.left}%`,
                            width: `${trackSpan.width}%`,
                          }}
                          className={`absolute top-1/2 -translate-y-1/2 h-[2px] rounded-full ${track.lineClass}`}
                        />
                      )
                    )}

                    {/* Draggable Diamond Keyframe Markers (scoped to this track lane) */}
                    {laneKeyframes.map((kf) => {
                      const leftPct = clamp((kf.time / safeDuration) * 100, 0, 100);
                      const isSelected = kf.id === activeSelectedId;
                      const isDragging = kf.id === draggingKfId;
                      const paletteBg =
                        track.id === 'palette'
                          ? kf.values.colors[1] || kf.values.colors[2] || '#38bdf8'
                          : undefined;

                      return (
                        <button
                          key={`${track.id}-${kf.id}`}
                          type="button"
                          aria-label={t('timeline.kfOnTrack', { label: kf.label, track: track.id, time: formatTime(kf.time) })}
                          aria-pressed={isSelected}
                          aria-keyshortcuts="ArrowLeft ArrowRight Delete"
                          onKeyDown={(e) => handleKeyframeKeyDown(e, kf)}
                          onClick={(e) => handleKeyframeKeyClick(e, kf)}
                          onPointerDown={(e) => handleKeyframePointerDown(e, kf, trackAreaRef)}
                          onPointerMove={(e) => handleKeyframePointerMove(e, kf)}
                          onPointerUp={(e) => handleKeyframePointerUp(e, kf)}
                          onPointerCancel={(e) => handleKeyframePointerUp(e, kf)}
                          style={{
                            left: `${leftPct}%`,
                            backgroundColor: paletteBg,
                          }}
                          className={`absolute top-1/2 -translate-x-1/2 -translate-y-1/2 w-2.5 h-2.5 rotate-45 border transition-transform ${
                            isDragging ? 'cursor-grabbing scale-135' : 'cursor-grab'
                          } ${
                            isSelected
                              ? `${track.selectedClass} scale-125 z-20`
                              : `${track.diamondClass} opacity-85 hover:opacity-100 hover:scale-125 z-10`
                          }`}
                          title={track.tooltipFor(kf)}
                        />
                      );
                    })}
                  </div>
                );
              })}
            </div>

            {/* Draggable Playhead Indicator spanning Ruler + all 4 Tracks */}
            <div
              style={{ left: `${playheadPct}%` }}
              className="pointer-events-none absolute top-0 bottom-0 -translate-x-1/2 z-30 flex flex-col items-center"
            >
              {/* Playhead Cap on Ruler */}
              <div className="w-2.5 h-2.5 bg-sky-400 border border-white rotate-45 -mt-1 shadow-[0_0_10px_rgba(56,189,248,0.95)]" />
              {/* Vertical Playhead Line */}
              <div className="w-[1.5px] flex-1 bg-sky-400/90 shadow-[0_0_8px_rgba(56,189,248,0.8)]" />
            </div>
          </div>
        </div>
      )}
    </footer>
  );
};

interface TimelineTransportControlsProps {
  expanded: boolean;
  keyframeCount: number;
  playingTimeline: boolean;
  currentTime: number;
  onToggleExpanded: () => void;
  onTogglePlay: () => void;
}

const TimelineTransportControls: React.FC<TimelineTransportControlsProps> = ({
  expanded,
  keyframeCount,
  playingTimeline,
  currentTime,
  onToggleExpanded,
  onTogglePlay,
}) => {
  const { t } = useI18n();
  return (
    <>
      <button
        type="button"
        onClick={onToggleExpanded}
        className={`px-2 py-1 rounded-md border font-mono text-[10px] flex items-center gap-1 transition-colors ${
          expanded
            ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
            : 'bg-white/[0.05] border-white/10 text-white/75 hover:text-white hover:border-white/20'
        }`}
        title={expanded ? t('timeline.collapse') : t('timeline.expand')}
        aria-expanded={expanded}
      >
        {expanded ? (
          <ChevronDown className="w-3 h-3" />
        ) : (
          <ChevronUp className="w-3 h-3" />
        )}
        <span>Tracks</span>
        <span className="px-1 rounded bg-white/10 text-[9px] text-sky-300">
          {keyframeCount}
        </span>
      </button>

      <button
        type="button"
        onClick={onTogglePlay}
        className={`px-2 py-1 rounded-md border font-mono text-[10px] flex items-center gap-1 transition-all ${
          playingTimeline
            ? 'bg-gradient-to-r from-sky-500/30 to-purple-500/30 border-sky-400/60 text-white shadow-[0_0_12px_rgba(56,189,248,0.25)]'
            : 'bg-white/[0.05] border-white/10 text-white/80 hover:text-white'
        }`}
        title={playingTimeline ? t('timeline.pause') : t('timeline.play')}
        aria-label={`${playingTimeline ? t('timeline.pause') : t('timeline.play')} ${formatTime(currentTime)}`}
      >
        {playingTimeline ? (
          <Pause className="w-2.5 h-2.5 fill-current" />
        ) : (
          <Play className="w-2.5 h-2.5 fill-current" />
        )}
        <span className="tabular-nums">{formatTime(currentTime)}</span>
      </button>
    </>
  );
};


