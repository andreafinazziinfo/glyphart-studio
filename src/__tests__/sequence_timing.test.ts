import { describe, expect, it } from 'vitest';
import { normalizeMultiSceneProject, normalizeTransition } from '../utils/multiSceneCodec';
import type { ProjectScene } from '../types/project';
import {
  buildLiveSequence,
  buildSequence,
  sequenceDuration,
  sequenceFrame,
  sequenceLimitExceeded,
  sequenceStartFrame,
} from '../utils/sceneSequence';

/** TD-068: which scene (and how much of the next one) every exported frame shows. */
const scene = (duration: number, fade = 0) => ({
  timeline: { duration, keyframes: [] },
  transition: fade > 0 ? { kind: 'fade' as const, duration: fade } : { kind: 'cut' as const, duration: 0 },
});
const frames = (scenes: ReturnType<typeof scene>[], fps: number) => {
  const seg = buildSequence(scenes);
  return Array.from({ length: Math.round(sequenceDuration(seg) * fps) }, (_, i) => sequenceFrame(seg, i, fps)!);
};

describe('sequence frames', () => {
  it('a dissolve starts on the pure outgoing frame and the next scene starts right after it', () => {
    const out = frames([scene(1, 0.4), scene(1)], 10);
    expect(out.map((f) => f.index).join('')).toBe('00000000001111111111');
    expect(out.map((f) => f.next)).toEqual([...Array(7).fill(null), 1, 1, 1, ...Array(10).fill(null)]);
    expect(out.slice(6, 11).map((f) => Number(f.mix.toFixed(3)))).toEqual([0, 0.25, 0.5, 0.75, 0]);
  });

  it('a cut has no mixed frame', () => {
    expect(frames([scene(0.5), scene(0.5)], 12).every((f) => f.next === null && f.mix === 0)).toBe(true);
  });

  it('no frame lands in the wrong scene because of float sums (0.1 + 0.2 > 3 / 10)', () => {
    const scenes = [0.1, 0.2, 0.7, 0.1, 0.6].map((d) => scene(d));
    expect(frames(scenes, 10).map((f) => f.index).join('')).toBe('01122222223444444');
    for (const fps of [24, 25, 30, 60]) {
      const seg = buildSequence(Array.from({ length: 9 }, () => scene(1.1)));
      for (const s of seg) {
        const first = sequenceStartFrame(s, fps);
        expect(sequenceFrame(seg, first, fps)!.index).toBe(s.index);
        if (first > 0) expect(sequenceFrame(seg, first - 1, fps)!.index).toBe(s.index - 1);
      }
    }
  });

  it('a scene shorter than a frame is skipped and the last frame stays in the last scene', () => {
    const out = frames([scene(0.55), scene(0.01), scene(0.5)], 10);
    expect(out.map((f) => f.index).join('')).toBe('00000022222');
    expect(sequenceFrame(buildSequence([scene(1)]), 999, 10)!.index).toBe(0);
    expect(sequenceFrame([], 0, 10)).toBeNull();
  });

  it('uses the live duration of the open scene, not its older snapshot', () => {
    const scenes = [scene(4), scene(6)] as unknown as ProjectScene[];
    expect(sequenceDuration(buildLiveSequence(scenes, 1, 2))).toBe(6);
    expect(scenes[1].timeline.duration).toBe(6);
  });

  it('limits: frames per format and total seconds', () => {
    expect(sequenceLimitExceeded('mp4', 300, 60)).toBeNull();
    expect(sequenceLimitExceeded('mp4', 301, 60)).toEqual({ frames: 18_060, maxFrames: 18_000, maxSeconds: 600 });
    expect(sequenceLimitExceeded('mp4', 601, 1)).not.toBeNull();
    expect(sequenceLimitExceeded('gif', 75, 24)).toBeNull();
    expect(sequenceLimitExceeded('gif', 76, 24)).not.toBeNull();
    expect(sequenceLimitExceeded('zip', 61, 30)).not.toBeNull();
    expect(sequenceLimitExceeded('webm', 151, 60)).not.toBeNull();
  });
});

describe('transition kinds this Studio does not know', () => {
  it('become a dissolve of the same (clamped) length, or a cut without a usable duration', () => {
    expect(normalizeTransition({ kind: 'wipe', duration: 2 })).toEqual({ kind: 'fade', duration: 2 });
    expect(normalizeTransition({ kind: 'wipe', duration: 99 })).toEqual({ kind: 'fade', duration: 10 });
    for (const duration of [0, -1, Number.NaN, 'x', undefined]) {
      expect(normalizeTransition({ kind: 'wipe', duration })).toEqual({ kind: 'cut', duration: 0 });
    }
    expect(normalizeTransition({ kind: 7, duration: 2 })).toEqual({ kind: 'cut', duration: 0 });
    expect(normalizeTransition({ kind: 'cut', duration: 2 })).toEqual({ kind: 'cut', duration: 0 });
    expect(normalizeTransition({ kind: 'fade', duration: 2 })).toEqual({ kind: 'fade', duration: 2 });
  });

  it('are counted in the import report', () => {
    const result = normalizeMultiSceneProject({
      version: '7.0',
      scenes: [{ transition: { kind: 'wipe', duration: 1 } }, { transition: { kind: 'fade', duration: 1 } }, {}],
    });
    expect(result.ok && result.report.replacedTransitions).toBe(1);
  });
});
