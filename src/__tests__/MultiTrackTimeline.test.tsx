// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MultiTrackTimeline } from '../components/MultiTrackTimeline';
import { makeConfig } from './helpers/fixtures';
import type { TimelineKeyframe } from '../types/studio';

const base = makeConfig();
const values: TimelineKeyframe['values'] = {
  speed: base.speed,
  intensity: base.intensity,
  scale: base.scale,
  cellSize: base.cellSize,
  bloom: base.bloom,
  trails: base.trails,
  glitch: base.glitch,
  rgbSplit: base.rgbSplit,
  kaleidoscope: base.kaleidoscope,
  waveWarp: base.waveWarp,
  orbitYaw: 0,
  orbitPitch: 0,
  colors: [...base.colors] as [string, string, string, string],
};
const kf = (id: string, time: number, extra: Partial<TimelineKeyframe> = {}): TimelineKeyframe => ({
  id,
  time,
  easing: 'linear',
  label: id.toUpperCase(),
  values,
  ...extra,
});

type Props = React.ComponentProps<typeof MultiTrackTimeline>;

function setup(over: Partial<Props> = {}) {
  const props: Props = {
    config: makeConfig(),
    orbit: { yaw: 0, pitch: 0 },
    keyframes: [kf('a', 2), kf('b', 6)],
    duration: 10,
    currentTime: 0,
    playingTimeline: false,
    onDurationChange: vi.fn(),
    onSeek: vi.fn(),
    onTogglePlay: vi.fn(),
    onAddKeyframe: vi.fn(),
    onDeleteKeyframe: vi.fn(),
    onUpdateKeyframeEasing: vi.fn(),
    onUpdateKeyframeTracks: vi.fn(),
    onUpdateKeyframeBezier: vi.fn(),
    onMoveKeyframe: vi.fn(),
    onDuplicateKeyframe: vi.fn(),
    presets: [],
    onSavePreset: vi.fn(),
    onLoadPreset: vi.fn(),
    onDeletePreset: vi.fn(),
    ...over,
  };
  const user = userEvent.setup();
  const utils = render(<MultiTrackTimeline {...props} />);
  return { props, user, ...utils };
}

// jsdom has no layout: give every element a 0..100px box so clientX maps 1px -> 0.1s for duration 10.
const realRect = Element.prototype.getBoundingClientRect;
beforeEach(() => {
  Element.prototype.getBoundingClientRect = () =>
    ({ left: 0, top: 0, right: 100, bottom: 20, width: 100, height: 20, x: 0, y: 0, toJSON: () => ({}) }) as DOMRect;
  Element.prototype.setPointerCapture = vi.fn();
  Element.prototype.releasePointerCapture = vi.fn();
  Element.prototype.hasPointerCapture = vi.fn(() => true);
});
afterEach(() => {
  Element.prototype.getBoundingClientRect = realRect;
});

const pointer = { pointerId: 1, button: 0 };

describe('MultiTrackTimeline', () => {
  it('play/pause toggle is wired and its title reflects state', async () => {
    const { props, user, rerender } = setup();
    await user.click(screen.getByTitle('Riproduci timeline'));
    expect(props.onTogglePlay).toHaveBeenCalledTimes(1);
    rerender(<MultiTrackTimeline {...props} playingTimeline />);
    expect(screen.getByTitle('Pausa timeline')).toBeInTheDocument();
  });

  it('duration selector reports the chosen duration in seconds', async () => {
    const { props, user } = setup();
    await user.selectOptions(screen.getByTitle('Durata timeline'), '16');
    expect(props.onDurationChange).toHaveBeenCalledWith(16);
  });

  it('add keyframe at current time (all tracks)', async () => {
    const { props, user } = setup();
    await user.click(screen.getByTitle(/Aggiungi Keyframe \(tutte le tracce\)/));
    expect(props.onAddKeyframe).toHaveBeenCalledWith();
  });

  it('scrub: pointer down on the bar seeks proportionally, dragging keeps seeking, release stops', () => {
    const { props } = setup();
    const bar = screen.getByTitle(/Trascina per fare scrub/);
    fireEvent.pointerDown(bar, { ...pointer, clientX: 50 });
    expect(props.onSeek).toHaveBeenLastCalledWith(5);
    fireEvent.pointerMove(bar, { ...pointer, clientX: 80 });
    expect(props.onSeek).toHaveBeenLastCalledWith(8);
    fireEvent.pointerMove(bar, { ...pointer, clientX: 500 }); // clamped to duration
    expect(props.onSeek).toHaveBeenLastCalledWith(10);
    fireEvent.pointerUp(bar, { ...pointer, clientX: 500 });
    const calls = (props.onSeek as ReturnType<typeof vi.fn>).mock.calls.length;
    fireEvent.pointerMove(bar, { ...pointer, clientX: 20 });
    expect((props.onSeek as ReturnType<typeof vi.fn>).mock.calls.length).toBe(calls);
  });

  it('scrub ignores moves before press and non-primary buttons', () => {
    const { props } = setup();
    const bar = screen.getByTitle(/Trascina per fare scrub/);
    fireEvent.pointerMove(bar, { ...pointer, clientX: 40 });
    fireEvent.pointerDown(bar, { pointerId: 1, button: 2, clientX: 40 });
    expect(props.onSeek).not.toHaveBeenCalled();
  });

  it('clicking a keyframe diamond (no drag) selects it and seeks to its time without scrubbing', () => {
    const { props } = setup();
    const marker = screen.getByTitle(/^B \(06\.0s/);
    fireEvent.pointerDown(marker, { ...pointer, clientX: 60 });
    fireEvent.pointerUp(marker, { ...pointer, clientX: 60 });
    expect(props.onSeek).toHaveBeenCalledTimes(1);
    expect(props.onSeek).toHaveBeenCalledWith(6);
    expect(screen.getByTitle(/Keyframe selezionato: B/)).toBeInTheDocument();
  });

  it('dragging a keyframe moves it snapped to 0.1s and does not seek', () => {
    const { props } = setup();
    const marker = screen.getByTitle(/^A \(02\.0s/);
    fireEvent.pointerDown(marker, { ...pointer, clientX: 20 });
    fireEvent.pointerMove(marker, { ...pointer, clientX: 20 }); // below threshold: ignored
    expect(props.onMoveKeyframe).not.toHaveBeenCalled();
    fireEvent.pointerMove(marker, { ...pointer, clientX: 34.4 });
    expect(props.onMoveKeyframe).toHaveBeenLastCalledWith('a', 3.4);
    fireEvent.pointerMove(marker, { ...pointer, clientX: -50 }); // clamped to 0
    expect(props.onMoveKeyframe).toHaveBeenLastCalledWith('a', 0);
    fireEvent.pointerUp(marker, { ...pointer, clientX: -50 });
    expect(props.onSeek).not.toHaveBeenCalled();
  });

  it('keyboard activation of a keyframe (detail 0) seeks to it', async () => {
    const { props, user } = setup();
    screen.getByTitle(/^A \(02\.0s/).focus();
    await user.keyboard('{Enter}');
    expect(props.onSeek).toHaveBeenCalledWith(2);
  });

  it('selected keyframe controls: delete, duplicate, easing; defaults to the last keyframe', async () => {
    const { props, user } = setup();
    expect(screen.getByTitle(/Keyframe selezionato: B/)).toBeInTheDocument();
    await user.click(screen.getByTitle('Elimina keyframe selezionato'));
    expect(props.onDeleteKeyframe).toHaveBeenCalledWith('b');
    await user.click(screen.getByTitle('Duplica keyframe selezionato'));
    expect(props.onDuplicateKeyframe).toHaveBeenCalledWith('b');
    await user.selectOptions(screen.getByTitle('Curva di easing del keyframe selezionato'), 'elastic');
    expect(props.onUpdateKeyframeEasing).toHaveBeenCalledWith('b', 'elastic');
  });

  it('track scope pills toggle a track on the selected keyframe', async () => {
    const { props, user } = setup({ keyframes: [kf('a', 2, { trackMask: ['camera', 'vfx'] })] });
    const group = screen.getByRole('group', { name: /Track scope/ });
    const pills = group.querySelectorAll('button');
    expect(pills).toHaveLength(4);
    const camera = screen.getByTitle(/Traccia Camera: attiva/);
    expect(camera).toHaveAttribute('aria-pressed', 'true');
    await user.click(camera);
    expect(props.onUpdateKeyframeTracks).toHaveBeenCalledWith('a', ['vfx']);
    await user.click(screen.getByTitle(/Traccia Motion: disattiva/));
    expect(props.onUpdateKeyframeTracks).toHaveBeenLastCalledWith('a', expect.arrayContaining(['camera', 'vfx', 'motion']));
  });

  it('expanded view offers a per-track add button', async () => {
    const { props, user } = setup();
    await user.click(screen.getByTitle(/Espandi Multi-Track Timeline/));
    const addButtons = screen.getAllByLabelText(/^Add .* keyframe$/);
    expect(addButtons.length).toBeGreaterThanOrEqual(4);
    await user.click(addButtons[0]);
    expect(props.onAddKeyframe).toHaveBeenCalledWith(expect.stringMatching(/camera|motion|vfx|palette/));
  });

  it('presets: save trims the name, load and delete are wired', async () => {
    const preset = { id: 'p1', name: 'Hero', config: makeConfig() } as never;
    const { props, user } = setup({ presets: [preset] });
    await user.type(screen.getByPlaceholderText('Salva preset...'), '  Mio look  {Enter}');
    expect(props.onSavePreset).toHaveBeenCalledWith('Mio look');
    await user.click(screen.getByTitle('Carica preset "Hero"'));
    expect(props.onLoadPreset).toHaveBeenCalledWith(preset);
    await user.click(screen.getByTitle('Elimina preset'));
    expect(props.onDeletePreset).toHaveBeenCalledWith('p1');
  });

  it('empty timeline: no selected-keyframe controls are shown', () => {
    setup({ keyframes: [] });
    expect(screen.queryByTitle('Elimina keyframe selezionato')).toBeNull();
  });
});
