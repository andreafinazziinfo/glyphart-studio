import type { EasingType, TimelineKeyframe, TimelineTrackId } from '../types/studio';
import { createStore, fieldSetter, type Store } from './createStore';

/**
 * Multi-track timeline (TD-001 step 3, ADR-008): keyframes, duration, playhead, playback flag and
 * the orbit readout shown in the timeline header. Formerly five `useState` in `App`.
 *
 * The playhead (`time`) changes on every animation frame while the timeline plays: only the timeline
 * dock subscribes to it, `App` reads it with `getState()` when it needs it.
 */
export interface TimelineState {
  keyframes: TimelineKeyframe[];
  /** Loop length in seconds. */
  duration: number;
  /** Playhead in seconds. */
  time: number;
  playing: boolean;
  /** Camera orbit shown by the timeline; refreshed when an orbit drag ends (not per frame). */
  orbitReadout: { yaw: number; pitch: number };
}

export const DEFAULT_TIMELINE_DURATION = 8;

export function initialTimelineState(): TimelineState {
  return {
    keyframes: [],
    duration: DEFAULT_TIMELINE_DURATION,
    time: 0,
    playing: false,
    orbitReadout: { yaw: 0, pitch: 0 },
  };
}

const byTime = (a: TimelineKeyframe, b: TimelineKeyframe) => a.time - b.time;
const maskKey = (k: TimelineKeyframe) => (k.trackMask ?? []).join(',');

export function createTimelineActions(store: Store<TimelineState>) {
  const mapKeyframes = (fn: (k: TimelineKeyframe[]) => TimelineKeyframe[]) =>
    store.setState((s) => ({ keyframes: fn(s.keyframes) }));

  return {
    setKeyframes: fieldSetter(store, 'keyframes'),
    setDuration: fieldSetter(store, 'duration'),
    setTime: fieldSetter(store, 'time'),
    setPlaying: fieldSetter(store, 'playing'),
    setOrbitReadout: fieldSetter(store, 'orbitReadout'),
    togglePlaying() {
      store.setState((s) => ({ playing: !s.playing }));
    },
    /**
     * Adds `kf`, replacing a keyframe on the same track mask closer than 0.08 s, and keeps the list
     * sorted by time.
     */
    addKeyframe(kf: TimelineKeyframe) {
      mapKeyframes((prev) =>
        [...prev.filter((k) => Math.abs(k.time - kf.time) > 0.08 || maskKey(k) !== maskKey(kf)), kf].sort(byTime)
      );
    },
    deleteKeyframe(id: string) {
      mapKeyframes((prev) => prev.filter((k) => k.id !== id));
    },
    moveKeyframe(id: string, newTime: number) {
      mapKeyframes((prev) =>
        prev.map((k) => (k.id === id ? { ...k, time: Number(newTime.toFixed(2)) } : k)).sort(byTime)
      );
    },
    /** Copies a keyframe 0.5 s later (clamped to the duration). */
    duplicateKeyframe(id: string) {
      store.setState((s) => {
        const src = s.keyframes.find((k) => k.id === id);
        if (!src) return {};
        const copy: TimelineKeyframe = {
          ...src,
          id: `kf_${Date.now()}_${s.keyframes.length}`,
          time: Math.min(s.duration, Number((src.time + 0.5).toFixed(2))),
          label: `${src.label}*`,
          values: { ...src.values, colors: [...src.values.colors] },
        };
        return { keyframes: [...s.keyframes, copy].sort(byTime) };
      });
    },
    setKeyframeEasing(id: string, easing: EasingType) {
      mapKeyframes((prev) => prev.map((k) => (k.id === id ? { ...k, easing } : k)));
    },
    /** All four tracks selected means "every track" (no mask). */
    setKeyframeTracks(id: string, tracks: TimelineTrackId[]) {
      mapKeyframes((prev) =>
        prev.map((k) => (k.id === id ? { ...k, trackMask: tracks.length === 4 ? undefined : tracks } : k))
      );
    },
    setKeyframeBezier(id: string, cubicBezier: [number, number, number, number]) {
      mapKeyframes((prev) => prev.map((k) => (k.id === id ? { ...k, easing: 'bezier', cubicBezier } : k)));
    },
  };
}

export type TimelineActions = ReturnType<typeof createTimelineActions>;

export interface TimelineSlice {
  store: Store<TimelineState>;
  actions: TimelineActions;
}

export function createTimelineSlice(initial: TimelineState = initialTimelineState()): TimelineSlice {
  const store = createStore(initial);
  return { store, actions: createTimelineActions(store) };
}
