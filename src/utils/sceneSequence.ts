import type { ProjectScene } from '../types/project';

/**
 * Scenes of a multi-scene project laid end to end on one timeline (ADR-XXX, Piano v10 F4). Pure:
 * the Studio uses it to draw the sequence strip; playback and export of the whole sequence are
 * TD-XXX. A `fade` transition overlaps the last `duration` seconds of the outgoing scene, clamped
 * to half of the shorter of the two scenes so two transitions never overlap.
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
