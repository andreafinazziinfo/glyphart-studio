import { lerpHex } from '../data/presets';
import type {
  EasingType,
  StudioConfig,
  TimelineKeyframe,
  TimelineTrackId,
} from '../types/studio';

export interface TimelineSampleResult {
  patch: Partial<StudioConfig>;
  orbitYaw?: number;
  orbitPitch?: number;
}

const DEFAULT_CUBIC_BEZIER: [number, number, number, number] = [0.22, 1, 0.36, 1];

function cubicBezierAxis(u: number, p1: number, p2: number): number {
  const inv = 1 - u;
  return 3 * inv * inv * u * p1 + 3 * inv * u * u * p2 + u * u * u;
}

/**
 * Evaluates a CSS/After-Effects cubic-bezier(x1, y1, x2, y2) curve at horizontal progress t in [0, 1].
 */
export function evaluateCubicBezier(
  t: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): number {
  const x = Math.max(0, Math.min(1, t));
  if (x <= 0) return 0;
  if (x >= 1) return 1;

  const cx1 = Math.max(0, Math.min(1, x1));
  const cx2 = Math.max(0, Math.min(1, x2));

  // Binary search u in [0, 1] such that Bx(u) ≈ x (guaranteed monotonic since cx1, cx2 in [0, 1])
  let lo = 0;
  let hi = 1;
  let u = x;
  for (let i = 0; i < 14; i++) {
    u = 0.5 * (lo + hi);
    const bx = cubicBezierAxis(u, cx1, cx2);
    if (Math.abs(bx - x) < 1e-4) break;
    if (bx < x) lo = u;
    else hi = u;
  }

  return cubicBezierAxis(u, y1, y2);
}

export function applyEasing(
  t: number,
  easing: EasingType,
  cubicBezier?: [number, number, number, number]
): number {
  const x = Math.max(0, Math.min(1, t));
  if (easing === 'linear') return x;
  if (easing === 'easeInOut') {
    return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  }
  if (easing === 'bezier') {
    const [x1, y1, x2, y2] = cubicBezier ?? DEFAULT_CUBIC_BEZIER;
    return evaluateCubicBezier(x, x1, y1, x2, y2);
  }
  if (easing === 'elastic') {
    if (x === 0 || x === 1) return x;
    return Math.pow(2, -8 * x) * Math.sin((x * 8 - 0.75) * ((2 * Math.PI) / 3)) + 1;
  }
  // spring
  const s = 1 - Math.exp(-6 * x) * Math.cos(10 * x);
  return Math.max(0, Math.min(1.08, s));
}

function keyframeMatchesTrack(kf: TimelineKeyframe, track: TimelineTrackId): boolean {
  if (!kf.trackMask || kf.trackMask.length === 0) return true;
  return kf.trackMask.includes(track);
}

interface TrackSpan {
  a: TimelineKeyframe;
  b: TimelineKeyframe;
  t: number;
}

function sampleTrackSpan(
  keyframes: TimelineKeyframe[],
  track: TimelineTrackId,
  timeSec: number
): TrackSpan | null {
  const trackKfs = keyframes
    .filter((kf) => keyframeMatchesTrack(kf, track))
    .sort((a, b) => a.time - b.time);

  if (trackKfs.length === 0) return null;
  if (trackKfs.length === 1 || timeSec <= trackKfs[0].time) {
    return { a: trackKfs[0], b: trackKfs[0], t: 0 };
  }
  const last = trackKfs[trackKfs.length - 1];
  if (timeSec >= last.time) {
    return { a: last, b: last, t: 0 };
  }

  let a = trackKfs[0];
  let b = last;
  for (let i = 0; i < trackKfs.length - 1; i++) {
    if (timeSec >= trackKfs[i].time && timeSec <= trackKfs[i + 1].time) {
      a = trackKfs[i];
      b = trackKfs[i + 1];
      break;
    }
  }

  const span = Math.max(0.001, b.time - a.time);
  const rawT = (timeSec - a.time) / span;
  const t = applyEasing(rawT, b.easing, b.cubicBezier);
  return { a, b, t };
}

/**
 * Evaluates independent Camera, Motion, VFX, and Palette timeline tracks at `timeSec`.
 * Keyframes without `trackMask` (legacy v4/v5 keyframes) apply to all 4 tracks.
 */
export function sampleTimelineAt(
  keyframes: TimelineKeyframe[],
  timeSec: number
): TimelineSampleResult | null {
  if (keyframes.length === 0) return null;

  const lerp = (x: number, y: number, t: number) => x + (y - x) * t;
  const patch: Partial<StudioConfig> = {};
  let orbitYaw: number | undefined;
  let orbitPitch: number | undefined;

  const camSpan = sampleTrackSpan(keyframes, 'camera', timeSec);
  if (camSpan) {
    orbitYaw = lerp(camSpan.a.values.orbitYaw, camSpan.b.values.orbitYaw, camSpan.t);
    orbitPitch = lerp(camSpan.a.values.orbitPitch, camSpan.b.values.orbitPitch, camSpan.t);
  }

  const motionSpan = sampleTrackSpan(keyframes, 'motion', timeSec);
  if (motionSpan) {
    patch.speed = lerp(motionSpan.a.values.speed, motionSpan.b.values.speed, motionSpan.t);
    patch.intensity = lerp(
      motionSpan.a.values.intensity,
      motionSpan.b.values.intensity,
      motionSpan.t
    );
    patch.scale = lerp(motionSpan.a.values.scale, motionSpan.b.values.scale, motionSpan.t);
    patch.cellSize = Math.round(
      lerp(motionSpan.a.values.cellSize, motionSpan.b.values.cellSize, motionSpan.t)
    );
  }

  const vfxSpan = sampleTrackSpan(keyframes, 'vfx', timeSec);
  if (vfxSpan) {
    patch.bloom = lerp(vfxSpan.a.values.bloom, vfxSpan.b.values.bloom, vfxSpan.t);
    patch.trails = lerp(vfxSpan.a.values.trails, vfxSpan.b.values.trails, vfxSpan.t);
    patch.glitch = lerp(vfxSpan.a.values.glitch, vfxSpan.b.values.glitch, vfxSpan.t);
    patch.rgbSplit = lerp(vfxSpan.a.values.rgbSplit, vfxSpan.b.values.rgbSplit, vfxSpan.t);
    patch.kaleidoscope = Math.round(
      lerp(vfxSpan.a.values.kaleidoscope, vfxSpan.b.values.kaleidoscope, vfxSpan.t)
    );
    patch.waveWarp = lerp(vfxSpan.a.values.waveWarp, vfxSpan.b.values.waveWarp, vfxSpan.t);
  }

  const paletteSpan = sampleTrackSpan(keyframes, 'palette', timeSec);
  if (paletteSpan) {
    const tClamped = Math.max(0, Math.min(1, paletteSpan.t));
    patch.colors = [
      lerpHex(paletteSpan.a.values.colors[0], paletteSpan.b.values.colors[0], tClamped),
      lerpHex(paletteSpan.a.values.colors[1], paletteSpan.b.values.colors[1], tClamped),
      lerpHex(paletteSpan.a.values.colors[2], paletteSpan.b.values.colors[2], tClamped),
      lerpHex(paletteSpan.a.values.colors[3], paletteSpan.b.values.colors[3], tClamped),
    ];
  }

  return {
    patch,
    orbitYaw,
    orbitPitch,
  };
}
