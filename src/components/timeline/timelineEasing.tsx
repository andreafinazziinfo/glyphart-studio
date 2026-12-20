import React, { useCallback, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import type { EasingType, TimelineKeyframe, TimelineTrackId } from '../../types/studio';
import { useI18n } from '../../i18n/i18n';

// Moved verbatim from MultiTrackTimeline.tsx (Piano v10 Q7): keyframe sanitizing helpers,
// easing math and the two easing editors.

export const ALL_TRACK_IDS: TimelineTrackId[] = ['camera', 'motion', 'vfx', 'palette'];

export const DEFAULT_CUBIC_BEZIER: [number, number, number, number] = [0.22, 1, 0.36, 1];

export const BEZIER_PRESETS: {
  id: string;
  label: string;
  value: [number, number, number, number];
}[] = [
  { id: 'easeOutExpo', label: 'Ease Out Expo', value: [0.16, 1, 0.3, 1] },
  { id: 'overshoot', label: 'Overshoot', value: [0.34, 1.35, 0.64, 1] },
  { id: 'snappy', label: 'Snappy', value: [0.2, 0.9, 0.2, 1] },
];

export const EASING_OPTIONS: { value: EasingType; label: string; short: string }[] = [
  { value: 'linear', label: 'Linear', short: 'LIN' },
  { value: 'easeInOut', label: 'Ease In/Out', short: 'EIO' },
  { value: 'elastic', label: 'Elastic', short: 'ELA' },
  { value: 'spring', label: 'Spring', short: 'SPR' },
  { value: 'bezier', label: 'Cubic Bézier', short: 'BZR' },
];

export const DURATION_OPTIONS = [4, 8, 12, 16, 24, 30];
export const SPECTRUM_BAR_COUNT = 16;

export function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function formatTime(sec: number): string {
  const safe = Number.isFinite(sec) ? Math.max(0, sec) : 0;
  return `${safe.toFixed(1).padStart(4, '0')}s`;
}

export const FALLBACK_KEYFRAME_COLORS: [string, string, string, string] = ['#05060a', '#38bdf8', '#a78bfa', '#f8fafc'];

export function isRenderableKeyframe(kf: unknown): kf is TimelineKeyframe {
  if (typeof kf !== 'object' || kf === null) return false;
  const k = kf as Partial<TimelineKeyframe>;
  return typeof k.id === 'string' && typeof k.time === 'number' && Number.isFinite(k.time);
}

export function numOr(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

/** Returns the keyframe itself when `values` is complete, otherwise a copy with defaults filled in. */
export function withSafeValues(kf: TimelineKeyframe): TimelineKeyframe {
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

export function keyframeAppliesToTrack(kf: TimelineKeyframe, trackId: TimelineTrackId): boolean {
  if (!Array.isArray(kf.trackMask) || kf.trackMask.length === 0) return true;
  return kf.trackMask.includes(trackId);
}

export function getEffectiveTracks(kf: TimelineKeyframe): TimelineTrackId[] {
  if (!Array.isArray(kf.trackMask) || kf.trackMask.length === 0) return ALL_TRACK_IDS;
  return kf.trackMask;
}

export function sampleCubicCoord(u: number, p1: number, p2: number): number {
  const inv = 1 - u;
  return 3 * inv * inv * u * p1 + 3 * inv * u * u * p2 + u * u * u;
}

export function sampleCubicDeriv(u: number, p1: number, p2: number): number {
  const inv = 1 - u;
  return 3 * inv * inv * p1 + 6 * inv * u * (p2 - p1) + 3 * u * u * (1 - p2);
}

export function evalCubicBezier(t: number, bezier: [number, number, number, number]): number {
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

export function evalEasingCurve(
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

export const EasingCurvePreview: React.FC<{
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

export interface CubicBezierEditorProps {
  value: [number, number, number, number];
  onChange: (next: [number, number, number, number]) => void;
  onClose: () => void;
}

export const BEZIER_SVG_W = 140;
export const BEZIER_SVG_H = 96;
export const BEZIER_PAD_X = 14;
export const BEZIER_PLOT_W = 112;
export const BEZIER_Y_BOTTOM = 74;
export const BEZIER_Y_TOP = 22;
export const BEZIER_PLOT_H = BEZIER_Y_BOTTOM - BEZIER_Y_TOP;

export const CubicBezierEditor: React.FC<CubicBezierEditorProps> = ({ value, onChange, onClose }) => {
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
