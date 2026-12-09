import { useCallback, useEffect } from 'react';
import { sampleTimelineAt } from '../hooks/useTimeline';
import { useStore } from '../state/createStore';
import type { TimelineState } from '../state/timelineStore';
import type { TimelineTrackId } from '../types/studio';
import type { StudioRuntime } from './useStudioRuntime';

const selectKeyframes = (s: TimelineState) => s.keyframes;
const selectDuration = (s: TimelineState) => s.duration;
const selectPlaying = (s: TimelineState) => s.playing;

export interface TimelineActions {
  /** Applies the multi-track keyframes sampled at `timeSec` (orbit + config patch, no history). */
  evaluateAt: (timeSec: number) => void;
  seek: (timeSec: number) => void;
  addKeyframe: (track?: TimelineTrackId) => void;
}

/**
 * Multi-track timeline domain of `App` (TD-001, Piano v9 M2): playback loop, seek and "add
 * keyframe" from the current config and orbit. The loop restarts when keyframes, duration or the
 * playback flag change (they change on edits only); the playhead is read by the dock only.
 */
export function useTimelineActions(runtime: StudioRuntime): TimelineActions {
  const { stores, engineRef, latestConfig, updateConfig } = runtime;
  const timeline = stores.timeline.actions;
  // The keyframes array (not only the count) restarts the loop on every edit, as before.
  const keyframes = useStore(stores.timeline.store, selectKeyframes);
  const duration = useStore(stores.timeline.store, selectDuration);
  const playing = useStore(stores.timeline.store, selectPlaying);

  const evaluateAt = useCallback(
    (timeSec: number) => {
      const sample = sampleTimelineAt(stores.timeline.store.getState().keyframes, timeSec);
      if (!sample) return;
      if (sample.orbitYaw !== undefined && sample.orbitPitch !== undefined) {
        engineRef.current?.setOrbit(sample.orbitYaw, sample.orbitPitch);
      }
      if (Object.keys(sample.patch).length > 0) {
        updateConfig(sample.patch, false);
      }
    },
    [stores, engineRef, updateConfig]
  );

  // Multi-Track Timeline Playback Loop
  useEffect(() => {
    if (!playing || keyframes.length < 2) return;
    let raf = 0;
    let last = performance.now();
    let cur = stores.timeline.store.getState().time;

    const tick = (now: number) => {
      const dt = Math.min((now - last) * 0.001, 0.05);
      last = now;
      cur = (cur + dt) % duration;
      timeline.setTime(cur);
      evaluateAt(cur);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [playing, keyframes, duration, evaluateAt, stores, timeline]);

  const seek = useCallback(
    (timeSec: number) => {
      timeline.setTime(timeSec);
      evaluateAt(timeSec);
    },
    [timeline, evaluateAt]
  );

  const addKeyframe = useCallback(
    (track?: TimelineTrackId) => {
      const orb = engineRef.current?.getOrbit() ?? { yaw: 0, pitch: 0 };
      const cfg = latestConfig();
      const { time, keyframes: kfs } = stores.timeline.store.getState();
      const trackLabel = track ? ` [${track.toUpperCase()}]` : '';
      timeline.addKeyframe({
        id: `kf_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        time: Number(time.toFixed(2)),
        easing: 'easeInOut',
        label: `KF ${kfs.length + 1}${trackLabel}`,
        trackMask: track ? [track] : undefined,
        values: {
          speed: cfg.speed,
          intensity: cfg.intensity,
          scale: cfg.scale,
          cellSize: cfg.cellSize,
          bloom: cfg.bloom,
          trails: cfg.trails,
          glitch: cfg.glitch,
          rgbSplit: cfg.rgbSplit,
          kaleidoscope: cfg.kaleidoscope,
          waveWarp: cfg.waveWarp,
          orbitYaw: orb.yaw,
          orbitPitch: orb.pitch,
          colors: [...cfg.colors],
        },
      });
    },
    [latestConfig, stores, timeline, engineRef]
  );

  return { evaluateAt, seek, addKeyframe };
}
