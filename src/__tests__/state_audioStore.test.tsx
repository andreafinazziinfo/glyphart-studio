// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { createAudioSlice, initialAudioState } from '../state/audioStore';
import { LeftSidebar } from '../components/LeftSidebar';
import { DEFAULT_CONFIG } from '../data/presets';

const noop = () => undefined;

describe('audio slice (TD-001 step 3)', () => {
  it('started / micStopped / reset follow the former App setters', () => {
    const a = createAudioSlice();
    a.actions.started('mic', 'USB Mic');
    a.actions.setLevel(0.5);
    a.actions.setTelemetry({ bpm: 120, beatPulse: 0, spectrum: [1], bass: 0, mid: 0, treble: 0 } as never);
    expect(a.store.getState()).toMatchObject({ mode: 'mic', label: 'USB Mic', level: 0.5 });
    a.actions.micStopped();
    // Toggling the mic off kept the last level and telemetry (as before).
    expect(a.store.getState()).toMatchObject({ mode: 'off', label: null, level: 0.5 });
    a.actions.reset();
    expect(a.store.getState()).toEqual(initialAudioState());
  });

  it('the left panel meter follows the level store without re-rendering the panel', () => {
    const a = createAudioSlice();
    a.actions.started('mic', 'Mic');
    a.actions.setTelemetry({ bpm: 0, beatPulse: 0, spectrum: [], bass: 0, mid: 0, treble: 0 } as never);
    let panelRenders = 0;
    function Counted() {
      panelRenders += 1;
      return (
        <LeftSidebar
          config={DEFAULT_CONFIG}
          onChange={noop}
          onMediaFile={noop}
          onToggleWebcam={noop}
          webcamActive={false}
          mediaLabel={null}
          onClearMedia={noop}
          onModelFile={noop}
          modelLabel="Model"
          onResetModel={noop}
          animationClips={[]}
          activeClipIndex={-1}
          onSelectClip={noop}
          sceneObjects={[]}
          onSceneObjectsChange={noop}
          audioMode="mic"
          audioLabel="Mic"
          audioLevelStore={a.store}
          audioTelemetry={a.store.getState().telemetry}
          onToggleAudioMic={noop}
          onAudioFile={noop}
          onStopAudio={noop}
        />
      );
    }
    render(<Counted />);
    const before = panelRenders;
    act(() => a.actions.setLevel(0.37));
    expect(screen.getByTestId('audio-level-bar')).toHaveStyle({ width: '37%' });
    act(() => a.actions.setLevel(0.8));
    expect(screen.getByTestId('audio-level-bar')).toHaveStyle({ width: '80%' });
    expect(panelRenders).toBe(before);
  });
});
