// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { MultiTrackTimeline } from '../components/MultiTrackTimeline';
import { parseGlyphProject } from '../utils/projectCodec';
import { makeConfig } from './helpers/fixtures';
import type { TimelineKeyframe } from '../types/studio';

type Props = React.ComponentProps<typeof MultiTrackTimeline>;

function props(keyframes: TimelineKeyframe[], over: Partial<Props> = {}): Props {
  return {
    config: makeConfig(),
    orbit: { yaw: 0, pitch: 0 },
    keyframes,
    duration: 8,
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
}

const HOSTILE_PROJECT = {
  format: 'glyphart-project',
  version: '5.0',
  name: 'hostile',
  savedAt: 1,
  timeline: {
    duration: 8,
    keyframes: [
      { id: 'no-colors', time: 1, easing: 'linear', label: 'No colors', values: { speed: 2 } },
      { id: 'empty-values', time: 2, values: {} },
      { id: 'bad-colors', time: 3, values: { colors: ['#fff', 5, null] } },
      { id: 'nan', time: 'x', values: {} },
      { id: 'inf', time: Infinity, values: {} },
      { id: 'masked', time: 4, trackMask: ['palette'], values: { colors: 'nope' } },
    ],
  },
};

describe('MultiTrackTimeline with untrusted keyframes (TD-031)', () => {
  it('renders a hostile project once it went through parseGlyphProject', () => {
    const parsed = parseGlyphProject(JSON.stringify(HOSTILE_PROJECT));
    expect(parsed.ok).toBe(true);
    if (!parsed.ok) return;
    expect(parsed.project.timeline.keyframes.length).toBeGreaterThan(0);
    render(<MultiTrackTimeline {...props(parsed.project.timeline.keyframes)} />);
    expect(screen.getAllByLabelText(/Keyframe/).length).toBeGreaterThan(0);
  });

  it('does not throw when keyframes bypass the boundary (defence in depth)', () => {
    const raw = HOSTILE_PROJECT.timeline.keyframes.filter(
      (k) => typeof k.time === 'number' && Number.isFinite(k.time)
    ) as unknown as TimelineKeyframe[];
    expect(() => render(<MultiTrackTimeline {...props(raw)} />)).not.toThrow();
  });

  it('does not throw for null / primitive / values-less keyframe entries', () => {
    const raw = [
      null,
      7,
      'x',
      { id: 'a', time: 1 },
      { id: 'b', time: 2, values: null },
      { id: 'c', time: 3, values: { colors: null } },
      { id: 'd', time: NaN, values: {} },
    ] as unknown as TimelineKeyframe[];
    expect(() => render(<MultiTrackTimeline {...props(raw)} />)).not.toThrow();
  });

  it('does not throw with NaN / Infinity duration and currentTime', () => {
    expect(() =>
      render(<MultiTrackTimeline {...props([], { duration: NaN, currentTime: Infinity })} />)
    ).not.toThrow();
  });
});
