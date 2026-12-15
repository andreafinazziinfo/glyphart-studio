// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, renderHook, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useExportActions, ExportBusyError } from '../app/useExportActions';
import { ExportModal } from '../components/ExportModal';
import { StudioViewport } from '../components/StudioViewport';
import { LockscreenSafeAreaOverlay } from '../components/ViewportOverlays';
import { DEFAULT_CONFIG } from '../data/presets';
import { AppStoresContext } from '../state/appStores';
import { createUiSlice } from '../state/uiStore';
import { ASPECT_RATIO_IDS, sanitizeStudioConfigPatch } from '../utils/configValidation';
import { makeConfig } from './helpers/fixtures';
import { createFakeEngine, createTestRuntime } from './helpers/studioRuntime';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Wallpaper Studio aspect ratios & uiStore', () => {
  it('accepts 21:9, 32:9, and 9:19.5 while keeping 4:3 invalid', () => {
    expect(ASPECT_RATIO_IDS).toEqual(['full', '16:9', '1:1', '9:16', '21:9', '32:9', '9:19.5']);
    expect(sanitizeStudioConfigPatch({ aspectRatio: '21:9' }).aspectRatio).toBe('21:9');
    expect(sanitizeStudioConfigPatch({ aspectRatio: '32:9' }).aspectRatio).toBe('32:9');
    expect(sanitizeStudioConfigPatch({ aspectRatio: '9:19.5' }).aspectRatio).toBe('9:19.5');
    expect(sanitizeStudioConfigPatch({ aspectRatio: '4:3' }).aspectRatio).toBeUndefined();
  });

  it('stores showLockscreenGuide only in uiStore (default false) and never in StudioConfig', () => {
    const ui = createUiSlice();
    expect(ui.store.getState().showLockscreenGuide).toBe(false);
    ui.actions.setShowLockscreenGuide(true);
    expect(ui.store.getState().showLockscreenGuide).toBe(true);
    ui.actions.setShowLockscreenGuide((v) => !v);
    expect(ui.store.getState().showLockscreenGuide).toBe(false);
    expect('showLockscreenGuide' in DEFAULT_CONFIG).toBe(false);
  });
});

describe('LockscreenSafeAreaOverlay & StudioViewport integration', () => {
  it('renders pure DOM pointer-events-none aria-hidden portrait and landscape overlays', () => {
    const { rerender } = render(<LockscreenSafeAreaOverlay aspectRatio="9:19.5" />);
    const portrait = screen.getByTestId('lockscreen-safe-area');
    expect(portrait).toHaveAttribute('aria-hidden', 'true');
    expect(portrait).toHaveAttribute('data-orientation', 'portrait');
    expect(portrait.className).toContain('pointer-events-none');
    expect(portrait.textContent).toContain('09:41');

    rerender(<LockscreenSafeAreaOverlay aspectRatio="21:9" />);
    const landscape = screen.getByTestId('lockscreen-safe-area');
    expect(landscape).toHaveAttribute('aria-hidden', 'true');
    expect(landscape).toHaveAttribute('data-orientation', 'landscape');
    expect(landscape.className).toContain('pointer-events-none');
  });

  it('shows LockscreenSafeAreaOverlay in StudioViewport only when toggled on and not in Zen mode, and applies ultrawide/lockscreen aspect classes', () => {
    const runtime = createTestRuntime();
    runtime.updateConfig({ aspectRatio: '9:19.5' });

    const { container, rerender } = render(
      <AppStoresContext.Provider value={runtime.stores}>
        <StudioViewport
          canvasRef={runtime.canvasRef}
          engineRef={runtime.engineRef}
          workspaceMode="studio"
          zenMode={false}
        />
      </AppStoresContext.Provider>
    );

    expect(screen.queryByTestId('lockscreen-safe-area')).toBeNull();
    expect(container.querySelector('.aspect-\\[9\\/19\\.5\\]')).not.toBeNull();

    act(() => runtime.stores.ui.actions.setShowLockscreenGuide(true));
    expect(screen.getByTestId('lockscreen-safe-area')).toHaveAttribute('data-orientation', 'portrait');

    act(() => runtime.updateConfig({ aspectRatio: '32:9' }));
    expect(container.querySelector('.aspect-\\[32\\/9\\]')).not.toBeNull();
    expect(screen.getByTestId('lockscreen-safe-area')).toHaveAttribute('data-orientation', 'landscape');

    // Hidden in Zen mode
    rerender(
      <AppStoresContext.Provider value={runtime.stores}>
        <StudioViewport
          canvasRef={runtime.canvasRef}
          engineRef={runtime.engineRef}
          workspaceMode="studio"
          zenMode={true}
        />
      </AppStoresContext.Provider>
    );
    expect(screen.queryByTestId('lockscreen-safe-area')).toBeNull();
  });
});

describe('ExportModal Wallpaper tab', () => {
  function setupModal(over: Partial<React.ComponentProps<typeof ExportModal>> = {}) {
    const props: React.ComponentProps<typeof ExportModal> = {
      open: true,
      onClose: vi.fn(),
      config: makeConfig({ scene: 'ribbons' }),
      onImportJson: vi.fn(() => null),
      onDownloadPng: vi.fn(),
      onDownloadSvg: vi.fn(),
      onDownloadTxt: vi.fn(),
      onExportMp4: vi.fn(async () => {}),
      onExportGif: vi.fn(async () => {}),
      onExportWallpaperZip: vi.fn(async () => {}),
      onExportWallpaperPng4K: vi.fn(async () => {}),
      onExportMobileLoopMp4: vi.fn(async () => {}),
      recording: false,
      recordSeconds: 0,
      onToggleRecord: vi.fn(),
      ...over,
    };
    const user = userEvent.setup();
    render(<ExportModal {...props} />);
    return { props, user };
  }

  it('wires Wallpaper Engine ZIP, Lively ZIP, 4K PNG preset, and Mobile 9:16 Loop MP4 actions', async () => {
    const { props, user } = setupModal();
    await user.click(screen.getByRole('tab', { name: /Wallpaper/i }));

    expect(screen.queryByRole('note')).toBeNull();

    const titleInput = screen.getByLabelText(/Titolo Wallpaper/i);
    await user.clear(titleInput);
    await user.type(titleInput, 'Neon Grid');

    await user.click(screen.getByRole('button', { name: /Wallpaper Engine \.ZIP/i }));
    expect(props.onExportWallpaperZip).toHaveBeenCalledWith('wallpaper-engine', 'Neon Grid');

    await user.click(screen.getByRole('button', { name: /Lively Wallpaper \.ZIP/i }));
    expect(props.onExportWallpaperZip).toHaveBeenCalledWith('lively', 'Neon Grid');

    const presetSelect = screen.getByLabelText(/Risoluzione target/i);
    await user.selectOptions(presetSelect, 'ultrawide-qhd');
    await user.click(screen.getByRole('button', { name: /Scarica PNG \(3440×1440\)/i }));
    expect(props.onExportWallpaperPng4K).toHaveBeenCalledWith('ultrawide-qhd');

    const durationSelect = screen.getByLabelText(/Durata esportazione/i);
    const fpsSelect = screen.getByLabelText(/Fotogrammi al secondo/i);
    await user.selectOptions(durationSelect, '8');
    await user.selectOptions(fpsSelect, '60');
    await user.click(screen.getByRole('button', { name: /Loop MP4 9:16/i }));
    expect(props.onExportMobileLoopMp4).toHaveBeenCalledWith(8, 60, expect.any(Function), expect.any(AbortSignal));
  });

  it('shows external asset fidelity notice on model_3d and media_upload scenes', async () => {
    const first = setupModal({ config: makeConfig({ scene: 'model_3d' }) });
    await first.user.click(screen.getByRole('tab', { name: /Wallpaper/i }));
    expect(screen.getByRole('note')).toBeInTheDocument();
    cleanup();

    const second = setupModal({ config: makeConfig({ scene: 'media_upload' }) });
    await second.user.click(screen.getByRole('tab', { name: /Wallpaper/i }));
    expect(screen.getByRole('note')).toBeInTheDocument();
  });
});

describe('useExportActions wallpaper handlers', () => {
  let downloads: { name: string; blob: Blob }[];

  beforeEach(() => {
    downloads = [];
    vi.spyOn(URL, 'createObjectURL').mockImplementation((blob: Blob | MediaSource) => {
      downloads.push({ name: '', blob: blob as Blob });
      return `blob:wp/${downloads.length}`;
    });
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      if (downloads.length > 0) downloads[downloads.length - 1].name = this.download;
    });
  });

  it('lazily builds and downloads Wallpaper Engine and Lively ZIPs inside the export lock', async () => {
    const engine = createFakeEngine({
      capturePNG: vi.fn(() => 'data:image/png;base64,iVBORw0KGgo='),
    });
    const runtime = createTestRuntime(engine);

    const { result } = renderHook(() => useExportActions(runtime));

    await result.current.onExportWallpaperZip('wallpaper-engine', 'My WE');
    expect(downloads[0].name).toBe('glyphart-wallpaper-engine.zip');
    expect(downloads[0].blob.type).toBe('application/zip');
    expect(downloads[0].blob.size).toBeGreaterThan(100);

    await result.current.onExportWallpaperZip('lively', 'My Lively');
    expect(downloads[1].name).toBe('glyphart-lively-wallpaper.zip');
    expect(downloads[1].blob.type).toBe('application/zip');
    expect(downloads[1].blob.size).toBeGreaterThan(100);
    expect(engine.whenAssetsReady).toHaveBeenCalledTimes(2);
    expect(engine.start).toHaveBeenCalledTimes(2);
  });

  it('uses engine.withExportSize for 4K static PNG and enforces the single export lock', async () => {
    let releaseLock!: () => void;
    const withExportSize = vi.fn(async (_w: number, _h: number, fn: () => unknown) => {
      await new Promise<void>((resolve) => {
        releaseLock = resolve;
      });
      return await fn();
    });
    const engine = createFakeEngine({
      capturePNG: vi.fn(() => 'data:image/png;base64,iVBORw0KGgo='),
      withExportSize,
    });
    const runtime = createTestRuntime(engine);

    const { result } = renderHook(() => useExportActions(runtime));

    const pending = result.current.onExportWallpaperPng4K('desktop-4k');
    await Promise.resolve();
    await expect(result.current.onExportWallpaperZip('lively')).rejects.toBeInstanceOf(ExportBusyError);

    releaseLock();
    await pending;

    expect(withExportSize).toHaveBeenCalledWith(3840, 2160, expect.any(Function));
    expect(downloads[0].name).toBe('glyphart_humanoid_3d_desktop-4k_3840x2160.png');
    expect(downloads[0].blob.type).toBe('image/png');
    expect(engine.start).toHaveBeenCalled();
  });

  it('exports Mobile 9:16 Seamless Loop MP4 at 1080x1920 with seamlessLoop enabled and restores live config', async () => {
    const exportOfflineMp4 = vi.fn(async (opts: { stepFrame: (dt: number) => void }) => {
      opts.stepFrame(1 / 30);
      return new Blob([new Uint8Array([0, 0, 0, 24])], { type: 'video/mp4' });
    });
    vi.doMock('../utils/broadcastExporter', () => ({ exportOfflineMp4 }));

    const engine = createFakeEngine();
    const runtime = createTestRuntime(engine);
    runtime.updateConfig({ scene: 'ribbons', seamlessLoop: false, loopDuration: 6 });

    const { result } = renderHook(() => useExportActions(runtime));
    const ctrl = new AbortController();
    const onProgress = vi.fn();
    await result.current.onExportMobileLoopMp4(8, 30, onProgress, ctrl.signal);

    expect(engine.withExportSize).toHaveBeenCalledWith(1080, 1920, expect.any(Function));
    expect(exportOfflineMp4).toHaveBeenCalledWith(
      expect.objectContaining({ durationSec: 8, fps: 30, onProgress, signal: ctrl.signal })
    );
    expect(engine.updateConfig).toHaveBeenCalledWith(expect.objectContaining({ seamlessLoop: true, loopDuration: 8 }));
    expect(engine.updateConfig).toHaveBeenLastCalledWith(expect.objectContaining({ seamlessLoop: false }));
    expect(downloads[0].name).toBe('glyphart_ribbons_mobile_loop_1080x1920_30fps.mp4');
    vi.doUnmock('../utils/broadcastExporter');
  });
});
