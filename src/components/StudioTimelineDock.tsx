import { Suspense, lazy } from 'react';
import { useAppStores } from '../state/appStores';
import { useStore } from '../state/createStore';
import type { AudioState } from '../state/audioStore';
import type { ConfigState } from '../state/configStore';
import type { PresetState } from '../state/presetStore';
import type { SavedPreset, TimelineTrackId } from '../types/studio';
import { PanelErrorBoundary } from './ui/PanelErrorBoundary';

// Timeline is lazy-loaded to keep it out of the initial JS (bundle budget, TD-040).
const MultiTrackTimeline = lazy(() =>
  import('./MultiTrackTimeline').then((m) => ({ default: m.MultiTrackTimeline }))
);

/**
 * Placeholder while the timeline chunk loads. Same box as the collapsed dock (`h-12` + `border-t`, which is the
 * timeline's initial state), so there is no layout shift when the real dock mounts.
 */
function TimelineDockFallback() {
  return <div aria-hidden="true" className="relative shrink-0 border-t border-white/10 bg-[#05060a]/95 h-12" />;
}

const selectConfig = (s: ConfigState) => s.config;
const selectSavedPresets = (s: PresetState) => s.savedPresets;
const selectSpectrum = (s: AudioState) => s.telemetry?.spectrum;

export interface StudioTimelineDockProps {
  /** Moves the playhead and applies the sampled keyframes to the engine. */
  onSeek: (time: number) => void;
  /** Captures the current config + orbit as a keyframe at the playhead. */
  onAddKeyframe: (track?: TimelineTrackId) => void;
  onLoadPreset: (preset: SavedPreset) => void;
}

/**
 * Bottom timeline dock (TD-001 step 3, ADR-008). Subscribes to the timeline, preset and audio slices on its
 * own, so the playhead moving on every frame re-renders only the dock, not `App`.
 */
export function StudioTimelineDock({ onSeek, onAddKeyframe, onLoadPreset }: StudioTimelineDockProps) {
  const stores = useAppStores();
  const config = useStore(stores.config.store, selectConfig);
  const { keyframes, duration, time, playing, orbitReadout } = useStore(stores.timeline.store);
  const savedPresets = useStore(stores.presets.store, selectSavedPresets);
  // Audio spectrum: polled every 85 ms while audio is on; re-renders the dock, not App.
  const audioSpectrum = useStore(stores.audio.store, selectSpectrum);
  const timeline = stores.timeline.actions;

  return (
    <PanelErrorBoundary name="Timeline" resetKey={keyframes}>
      <Suspense fallback={<TimelineDockFallback />}>
        <MultiTrackTimeline
          config={config}
          orbit={orbitReadout}
          keyframes={keyframes}
          duration={duration}
          currentTime={time}
          playingTimeline={playing}
          onDurationChange={timeline.setDuration}
          onSeek={onSeek}
          onTogglePlay={timeline.togglePlaying}
          onAddKeyframe={onAddKeyframe}
          onDeleteKeyframe={timeline.deleteKeyframe}
          onMoveKeyframe={timeline.moveKeyframe}
          onDuplicateKeyframe={timeline.duplicateKeyframe}
          audioSpectrum={audioSpectrum}
          onUpdateKeyframeEasing={timeline.setKeyframeEasing}
          onUpdateKeyframeTracks={timeline.setKeyframeTracks}
          onUpdateKeyframeBezier={timeline.setKeyframeBezier}
          presets={savedPresets}
          onSavePreset={(name) => stores.presets.actions.save(name, config)}
          onLoadPreset={onLoadPreset}
          onDeletePreset={stores.presets.actions.remove}
        />
      </Suspense>
    </PanelErrorBoundary>
  );
}
