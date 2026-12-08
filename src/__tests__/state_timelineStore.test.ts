import { describe, expect, it, vi } from 'vitest';
import { createTimelineSlice, DEFAULT_TIMELINE_DURATION } from '../state/timelineStore';
import type { TimelineKeyframe } from '../types/studio';

function kf(id: string, time: number, trackMask?: TimelineKeyframe['trackMask']): TimelineKeyframe {
  return {
    id,
    time,
    easing: 'linear',
    label: id,
    trackMask,
    values: {
      speed: 1,
      intensity: 1,
      scale: 1,
      cellSize: 10,
      bloom: 0,
      trails: 0,
      glitch: 0,
      rgbSplit: 0,
      kaleidoscope: 0,
      waveWarp: 0,
      orbitYaw: 0,
      orbitPitch: 0,
      colors: ['#000000', '#ffffff', '#ff0000', '#00ff00'],
    },
  };
}

const ids = (slice: ReturnType<typeof createTimelineSlice>) => slice.store.getState().keyframes.map((k) => k.id);

describe('timeline slice (TD-001 step 3)', () => {
  it('starts like the former useState defaults', () => {
    expect(createTimelineSlice().store.getState()).toEqual({
      keyframes: [],
      duration: DEFAULT_TIMELINE_DURATION,
      time: 0,
      playing: false,
      orbitReadout: { yaw: 0, pitch: 0 },
    });
    expect(DEFAULT_TIMELINE_DURATION).toBe(8);
  });

  it('addKeyframe replaces a keyframe within 0.08 s on the same track mask only, and sorts', () => {
    const t = createTimelineSlice();
    t.actions.addKeyframe(kf('a', 2));
    t.actions.addKeyframe(kf('b', 1));
    t.actions.addKeyframe(kf('cam', 2.05, ['camera']));
    expect(ids(t)).toEqual(['b', 'a', 'cam']);
    t.actions.addKeyframe(kf('a2', 2.05));
    expect(ids(t)).toEqual(['b', 'cam', 'a2']);
  });

  it('move, delete, easing, tracks and bezier edit one keyframe', () => {
    const t = createTimelineSlice();
    t.actions.setKeyframes([kf('a', 1), kf('b', 2)]);
    t.actions.moveKeyframe('a', 3.14159);
    expect(t.store.getState().keyframes.map((k) => [k.id, k.time])).toEqual([['b', 2], ['a', 3.14]]);
    t.actions.setKeyframeEasing('b', 'spring');
    t.actions.setKeyframeTracks('a', ['camera', 'vfx']);
    t.actions.setKeyframeBezier('b', [0, 0, 1, 1]);
    const [b, a] = t.store.getState().keyframes;
    expect(b).toMatchObject({ easing: 'bezier', cubicBezier: [0, 0, 1, 1] });
    expect(a.trackMask).toEqual(['camera', 'vfx']);
    t.actions.setKeyframeTracks('a', ['camera', 'motion', 'vfx', 'palette']);
    expect(t.store.getState().keyframes[1].trackMask).toBeUndefined();
    t.actions.deleteKeyframe('b');
    expect(ids(t)).toEqual(['a']);
  });

  it('duplicateKeyframe copies 0.5 s later, clamped to the duration, with its own colors array', () => {
    vi.spyOn(Date, 'now').mockReturnValue(42);
    const t = createTimelineSlice();
    t.actions.setDuration(4);
    t.actions.setKeyframes([kf('a', 1), kf('z', 3.8)]);
    t.actions.duplicateKeyframe('z');
    t.actions.duplicateKeyframe('missing');
    const kfs = t.store.getState().keyframes;
    expect(kfs.map((k) => [k.id, k.time, k.label])).toEqual([
      ['a', 1, 'a'],
      ['z', 3.8, 'z'],
      ['kf_42_2', 4, 'z*'],
    ]);
    expect(kfs[2].values.colors).toEqual(kfs[1].values.colors);
    expect(kfs[2].values.colors).not.toBe(kfs[1].values.colors);
    vi.restoreAllMocks();
  });

  it('togglePlaying flips the flag', () => {
    const t = createTimelineSlice();
    t.actions.togglePlaying();
    expect(t.store.getState().playing).toBe(true);
    t.actions.togglePlaying();
    expect(t.store.getState().playing).toBe(false);
  });
});
