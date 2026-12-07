// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LeftSidebar } from '../components/LeftSidebar';
import { SCENES } from '../data/presets';
import { makeConfig } from './helpers/fixtures';

type Props = React.ComponentProps<typeof LeftSidebar>;

function setup(over: Partial<Props> = {}) {
  const props: Props = {
    config: makeConfig({ scene: 'ribbons' }),
    onChange: vi.fn(),
    onMediaFile: vi.fn(),
    onToggleWebcam: vi.fn(),
    webcamActive: false,
    mediaLabel: null,
    onClearMedia: vi.fn(),
    onModelFile: vi.fn(),
    modelLabel: 'Default',
    onResetModel: vi.fn(),
    animationClips: [],
    activeClipIndex: 0,
    onSelectClip: vi.fn(),
    sceneObjects: [],
    onSceneObjectsChange: vi.fn(),
    audioMode: 'off',
    audioLabel: null,
    audioLevel: 0,
    onToggleAudioMic: vi.fn(),
    onAudioFile: vi.fn(),
    onStopAudio: vi.fn(),
    ...over,
  };
  const user = userEvent.setup();
  const utils = render(<LeftSidebar {...props} />);
  return { props, user, ...utils };
}

describe('LeftSidebar', () => {
  it('lists every scene and reports the scene count badge', () => {
    setup();
    for (const scene of SCENES) {
      expect(screen.getByText(scene.name)).toBeInTheDocument();
    }
    expect(screen.getByText(String(SCENES.length))).toBeInTheDocument();
  });

  it('selecting a scene calls onChange with only the scene id', async () => {
    const { props, user } = setup();
    const target = SCENES.find((s) => s.id === 'fluid_swirl')!;
    await user.click(screen.getByText(target.name));
    expect(props.onChange).toHaveBeenCalledWith({ scene: 'fluid_swirl' });
  });

  it('shows the kinetic text input only for the kinetic_text scene and propagates edits', async () => {
    const { props, user, rerender } = setup();
    expect(screen.queryByPlaceholderText('Scrivi parola...')).toBeNull();
    rerender(
      <LeftSidebar {...props} config={makeConfig({ scene: 'kinetic_text', kineticText: '' })} />
    );
    const input = screen.getByPlaceholderText('Scrivi parola...');
    await user.type(input, 'A');
    expect(props.onChange).toHaveBeenCalledWith({ kineticText: 'A' });
  });

  it('media scene exposes upload + webcam toggle wired to their handlers', async () => {
    const { props, user } = setup({ config: makeConfig({ scene: 'media_upload' }) });
    await user.click(screen.getByRole('button', { name: /Attiva Webcam Live/ }));
    expect(props.onToggleWebcam).toHaveBeenCalledTimes(1);

    const file = new File(['x'], 'photo.png', { type: 'image/png' });
    const input = document.querySelector('input[type="file"][accept="image/*,video/*"]') as HTMLInputElement;
    await user.upload(input, file);
    expect(props.onMediaFile).toHaveBeenCalledWith(file);
  });

  it('active webcam changes the label and exposes vision modes', async () => {
    const onChangeWebcamVisionMode = vi.fn();
    const { user } = setup({ webcamActive: true, onChangeWebcamVisionMode });
    expect(screen.getByRole('button', { name: /Ferma Webcam/ })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Silhouette' }));
    expect(onChangeWebcamVisionMode).toHaveBeenCalledWith('silhouette');
  });

  it('audio controls: mic toggle, stop only when audio is active, tap tempo', async () => {
    const onAudioTapTempo = vi.fn();
    const { props, user, rerender } = setup();
    expect(screen.queryByText('[Off]')).toBeNull();
    await user.click(screen.getByRole('button', { name: /Mic/i }));
    expect(props.onToggleAudioMic).toHaveBeenCalled();

    rerender(<LeftSidebar {...props} audioMode="mic" onAudioTapTempo={onAudioTapTempo} />);
    await user.click(screen.getByText('[Off]'));
    expect(props.onStopAudio).toHaveBeenCalled();
    await user.click(screen.getByText('TAP'));
    expect(onAudioTapTempo).toHaveBeenCalled();
    expect(screen.getByText('AUTO BPM')).toBeInTheDocument();
  });

  it('MIDI: connect button when offline; learn/remove mapping when connected', async () => {
    const onConnectMidi = vi.fn();
    const onStartMidiLearn = vi.fn();
    const onRemoveMidiMapping = vi.fn();
    const { props, user, rerender } = setup({ onConnectMidi });
    await user.click(screen.getByRole('button', { name: /Connetti Controller MIDI/ }));
    expect(onConnectMidi).toHaveBeenCalled();

    rerender(
      <LeftSidebar
        {...props}
        midiConnected
        midiInputs={['Launchpad']}
        midiMappings={[{ id: 'm1', cc: 21, target: 'bloom' } as never]}
        onStartMidiLearn={onStartMidiLearn}
        onRemoveMidiMapping={onRemoveMidiMapping}
      />
    );
    expect(screen.getByText('1 DEV')).toBeInTheDocument();
    expect(screen.getByText('Launchpad')).toBeInTheDocument();
    await user.selectOptions(screen.getByRole('combobox'), 'glitch');
    await user.click(screen.getByRole('button', { name: 'Learn' }));
    expect(onStartMidiLearn).toHaveBeenCalledWith('glitch');
    const row = screen.getByText('CC21').closest('div')!;
    await user.click(within(row).getByRole('button'));
    expect(onRemoveMidiMapping).toHaveBeenCalledWith('m1');
  });
});
