// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { DepthPanel, type DepthPanelProps } from '../components/left/DepthPanel';
import { LeftSidebar, type LeftSidebarProps } from '../components/LeftSidebar';
import { DEFAULT_CONFIG } from '../data/presets';
import { en } from '../i18n/messages/en';
import { it as itMessages } from '../i18n/messages/it';

const base = (over: Partial<DepthPanelProps> = {}): DepthPanelProps => ({
  config: {},
  onChange: vi.fn(),
  hasSource: true,
  kind: 'heuristic',
  mapLabel: null,
  notice: null,
  onMapFile: vi.fn(),
  onClearMap: vi.fn(),
  ...over,
});

describe('DepthPanel (Piano v10 F7)', () => {
  it('without an image it only explains what to do', () => {
    render(<DepthPanel {...base({ hasSource: false, kind: 'none' })} />);
    expect(screen.queryByRole('slider')).toBeNull();
    expect(screen.getByText(itMessages['left.depth.needImage'])).toBeTruthy();
  });

  it('shows motion and invert only with a positive strength, and turning it to 0 clears all three fields', () => {
    const onChange = vi.fn();
    const { rerender } = render(<DepthPanel {...base({ onChange })} />);
    expect(screen.queryByRole('combobox')).toBeNull();
    fireEvent.change(screen.getByRole('slider'), { target: { value: '0.5' } });
    expect(onChange).toHaveBeenLastCalledWith({ depthParallax: 0.5 });
    rerender(<DepthPanel {...base({ onChange, config: { depthParallax: 0.5 } })} />);
    expect(screen.getByRole('combobox')).toBeTruthy();
    fireEvent.change(screen.getByRole('slider'), { target: { value: '0' } });
    expect(onChange).toHaveBeenLastCalledWith({ depthParallax: undefined, depthMotion: undefined, depthInvert: undefined });
  });

  it('emits motion and invert patches', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(<DepthPanel {...base({ onChange, config: { depthParallax: 0.5 } })} />);
    await user.selectOptions(screen.getByRole('combobox'), 'pointer');
    expect(onChange).toHaveBeenLastCalledWith({ depthMotion: 'pointer' });
    await user.click(screen.getByRole('checkbox'));
    expect(onChange).toHaveBeenLastCalledWith({ depthInvert: true });
  });

  it('loads a depth map file, shows its name, lets the user remove it, and reports a notice', async () => {
    const onMapFile = vi.fn();
    const onClearMap = vi.fn();
    const user = userEvent.setup();
    const file = new File(['x'], 'depth.png', { type: 'image/png' });
    const { container, rerender } = render(<DepthPanel {...base({ onMapFile, onClearMap })} />);
    await user.upload(container.querySelector('input[type="file"]') as HTMLInputElement, file);
    expect(onMapFile).toHaveBeenCalledWith(file);
    expect(screen.getByText(itMessages['left.depth.usingHeuristic'])).toBeTruthy();
    rerender(<DepthPanel {...base({ onMapFile, onClearMap, kind: 'map', mapLabel: 'depth.png', notice: 'aspect' })} />);
    expect(screen.getByText('Mappa di profondità: depth.png')).toBeTruthy();
    expect(screen.getByRole('status').textContent).toBe(itMessages['left.depth.notice.aspect']);
    await user.click(screen.getByRole('button', { name: itMessages['left.depth.removeMap'] }));
    expect(onClearMap).toHaveBeenCalled();
  });

  it('English and Italian catalogues have every depth key, and Italian differs', () => {
    const keys = Object.keys(en).filter((k) => k.startsWith('left.depth.'));
    expect(keys.length).toBeGreaterThanOrEqual(16);
    for (const k of keys) {
      expect(k in itMessages).toBe(true);
    }
    expect(itMessages['left.depth.title']).not.toBe(en['left.depth.title']);
  });
});

describe('LeftSidebar integration', () => {
  const props = (over: Partial<LeftSidebarProps>): LeftSidebarProps => ({
    config: { ...DEFAULT_CONFIG, scene: 'media_upload' },
    onChange: vi.fn(),
    onMediaFile: vi.fn(),
    onToggleWebcam: vi.fn(),
    webcamActive: false,
    mediaLabel: null,
    onClearMedia: vi.fn(),
    onModelFile: vi.fn(),
    modelLabel: '',
    onResetModel: vi.fn(),
    animationClips: [],
    activeClipIndex: 0,
    onSelectClip: vi.fn(),
    sceneObjects: [],
    onSceneObjectsChange: vi.fn(),
    audioMode: 'off',
    audioLabel: null,
    onToggleAudioMic: vi.fn(),
    onAudioFile: vi.fn(),
    onStopAudio: vi.fn(),
    ...over,
  });

  it('the panel is absent unless the host passes `depth`, and only on the media scene', () => {
    const { rerender } = render(<LeftSidebar {...props({})} />);
    expect(screen.queryByText(itMessages['left.depth.title'])).toBeNull();
    const depth = { hasSource: true, kind: 'heuristic' as const, mapLabel: null, notice: null, onMapFile: vi.fn(), onClearMap: vi.fn() };
    rerender(<LeftSidebar {...props({ depth })} />);
    expect(screen.getByText(itMessages['left.depth.title'])).toBeTruthy();
    rerender(<LeftSidebar {...props({ depth, config: { ...DEFAULT_CONFIG, scene: 'ribbons' } })} />);
    expect(screen.queryByText(itMessages['left.depth.title'])).toBeNull();
  });
});
