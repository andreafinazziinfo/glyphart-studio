import type { ProjectScene } from '../types/project';

/**
 * Scenes of a multi-scene project laid end to end on one timeline (ADR-027, Piano v10 F4). Pure:
 * used by the sequence strip, the playback and the export of the whole sequence (TD-068). A `fade`
 * transition overlaps the last `duration` seconds of the outgoing scene, clamped to half of the
 * shorter of the two scenes so two transitions never overlap.
 */
export interface SequenceSegment {
  index: number;
  start: number;
  end: number;
  /** Seconds of fade into the next scene at the end of this segment (0: cut or last scene). */
  fadeOut: number;
}

export function buildSequence(scenes: readonly Pick<ProjectScene, 'timeline' | 'transition'>[]): SequenceSegment[] {
  const out: SequenceSegment[] = [];
  let start = 0;
  scenes.forEach((scene, index) => {
    const duration = Math.max(0, scene.timeline.duration);
    const next = scenes[index + 1];
    const fadeOut =
      next && scene.transition.kind === 'fade'
        ? Math.min(scene.transition.duration, duration / 2, Math.max(0, next.timeline.duration) / 2)
        : 0;
    out.push({ index, start, end: start + duration, fadeOut });
    start += duration;
  });
  return out;
}

export function sequenceDuration(segments: readonly SequenceSegment[]): number {
  return segments.length > 0 ? segments[segments.length - 1].end : 0;
}

export interface SequenceSample {
  /** Scene shown at time `t`. */
  index: number;
  /** Time inside that scene's own timeline. */
  localTime: number;
  /** During a fade: the incoming scene and its weight in (0, 1]; otherwise null and 0. */
  next: number | null;
  mix: number;
}

/** Which scene (and how much of the next one) is visible at sequence time `t`; clamps `t`. */
export function sampleSequence(segments: readonly SequenceSegment[], t: number): SequenceSample | null {
  if (segments.length === 0) return null;
  const total = sequenceDuration(segments);
  const time = Number.isFinite(t) ? Math.min(total, Math.max(0, t)) : 0;
  const seg = segments.find((s) => time < s.end) ?? segments[segments.length - 1];
  const localTime = time - seg.start;
  const fadeStart = seg.end - seg.fadeOut;
  if (seg.fadeOut > 0 && time >= fadeStart && seg.index + 1 < segments.length) {
    return { index: seg.index, localTime, next: seg.index + 1, mix: (time - fadeStart) / seg.fadeOut };
  }
  return { index: seg.index, localTime, next: null, mix: 0 };
}

/** Absorbs the rounding of `i / fps` and of summed durations (0.1 + 0.2 > 3 / 10): far below one frame. */
const TIME_EPSILON = 1e-6;

/** Under half a step of an 8-bit channel: nothing of the incoming scene would show. */
const MIN_VISIBLE_MIX = 1 / 512;

/** What frame `i` (at `fps`) of the sequence shows. A fade starts on the pure outgoing scene. */
export function sequenceFrame(segments: readonly SequenceSegment[], i: number, fps: number): SequenceSample | null {
  const sample = sampleSequence(segments, i / fps + TIME_EPSILON);
  return sample && sample.mix < MIN_VISIBLE_MIX ? { ...sample, next: null, mix: 0 } : sample;
}

/** First frame of a segment: its offset in per-frame data computed for the whole sequence (audio bands). */
export function sequenceStartFrame(segment: SequenceSegment, fps: number): number {
  return Math.ceil((segment.start - TIME_EPSILON) * fps);
}

/** Segments with the open scene's duration read from the live timeline (its snapshot may be older). */
export function buildLiveSequence(
  scenes: readonly ProjectScene[],
  activeIndex: number,
  liveDuration: number
): SequenceSegment[] {
  return buildSequence(
    scenes.map((sc, i) => (i === activeIndex ? { ...sc, timeline: { ...sc.timeline, duration: liveDuration } } : sc))
  );
}

export type SequenceExportKind = 'mp4' | 'gif' | 'webm' | 'zip';

/**
 * Hard limits of one sequence export. A project may hold 32 scenes of up to an hour each, and every
 * format keeps its result in memory until the file is written. Below these limits the Export Center
 * still asks for a confirmation when the estimate is heavy (TD-049 c).
 */
export const SEQUENCE_EXPORT_LIMITS = {
  maxSeconds: 600,
  maxFrames: { mp4: 18_000, webm: 9_000, gif: 1_800, zip: 1_800 } satisfies Record<SequenceExportKind, number>,
} as const;

/** The limit a request exceeds, or null when it can be rendered. */
export function sequenceLimitExceeded(
  kind: SequenceExportKind,
  seconds: number,
  fps: number
): { frames: number; maxFrames: number; maxSeconds: number } | null {
  const frames = Math.max(1, Math.round(seconds * fps));
  const maxFrames = SEQUENCE_EXPORT_LIMITS.maxFrames[kind];
  const { maxSeconds } = SEQUENCE_EXPORT_LIMITS;
  return frames > maxFrames || seconds > maxSeconds ? { frames, maxFrames, maxSeconds } : null;
}
