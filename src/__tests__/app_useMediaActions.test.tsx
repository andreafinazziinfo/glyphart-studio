// @vitest-environment jsdom
/**
 * Media input domain of App (Piano v9 M2, `src/app/useMediaActions.ts`): image/video upload, paint
 * frame to GPU, webcam on/off and its failure, vision loop (silhouette, mocap), audio mic/file, the
 * polls and the small left-panel callbacks.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { createFakeEngine, createTestRuntime } from './helpers/studioRuntime';

const vision = vi.hoisted(() => ({
  instances: [] as Record<string, ReturnType<typeof vi.fn>>[],
  pose: { confidence: 0.9, headYaw: 0.3, armsRaise: 0.4, torsoTwist: 0.5 } as Record<string, number> | null,
}));
vi.mock('../engine/WebcamVisionEngine', async () => {
  const { vi: v } = await import('vitest');
  class FakeVision {
    setMode = v.fn();
    setSensitivity = v.fn();
    getOutputCanvas = v.fn(() => Object.assign(document.createElement('canvas'), { width: 64, height: 48 }));
    processFrame = v.fn(() => vision.pose);
    recalibrateBackground = v.fn();
    dispose = v.fn();
    constructor() {
      vision.instances.push(this as unknown as Record<string, ReturnType<typeof vi.fn>>);
    }
  }
  return { WebcamVisionEngine: FakeVision };
});

import { useMediaActions } from '../app/useMediaActions';

let rafCallbacks: FrameRequestCallback[];

beforeEach(() => {
  vision.instances.length = 0;
  vision.pose = { confidence: 0.9, headYaw: 0.3, armsRaise: 0.4, torsoTwist: 0.5 };
  rafCallbacks = [];
  vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
    rafCallbacks.push(cb);
    return rafCallbacks.length;
  });
  vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);
  URL.createObjectURL = vi.fn(() => 'blob:media');
  URL.revokeObjectURL = vi.fn();
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  vi.spyOn(HTMLMediaElement.prototype, 'pause').mockImplementation(() => undefined);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

function setup() {
  const engine = createFakeEngine();
  const runtime = createTestRuntime(engine);
  const hook = renderHook(() => useMediaActions(runtime));
  return { engine, runtime, hook, actions: () => hook.result.current };
}

function fakeWebcam() {
  const track = { stop: vi.fn() };
  const stream = { getTracks: () => [track] } as unknown as MediaStream;
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: vi.fn(async () => stream) },
  });
  return { track, stream };
}

describe('useMediaActions: uploads', () => {
  it('image onload sets the engine media, label and scene', () => {
    const OriginalImage = window.Image;
    let loaded: HTMLImageElement | null = null;
    window.Image = class extends OriginalImage {
      constructor() {
        super();
        loaded = this as HTMLImageElement;
      }
    } as typeof Image;
    const { engine, runtime, actions } = setup();
    actions().sidebar.onMediaFile(new File(['x'], 'photo.png', { type: 'image/png' }));
    act(() => {
      loaded!.onload!(new Event('load'));
    });
    window.Image = OriginalImage;
    expect(engine.setMediaElement).toHaveBeenCalledWith(loaded, 0, 0);
    expect(runtime.stores.media.store.getState().mediaLabel).toBe('photo.png');
    expect(runtime.latestConfig()).toMatchObject({ scene: 'media_upload', colorMode: 'source' });
    expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:media');
  });

  it('a video loops muted, reports its position and drives the scrub poll', async () => {
    vi.useFakeTimers();
    const createElement = document.createElement.bind(document);
    let video: HTMLVideoElement | null = null;
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const el = createElement(tag);
      if (tag === 'video') video = el as HTMLVideoElement;
      return el;
    }) as typeof document.createElement);
    const { engine, runtime, actions } = setup();
    actions().sidebar.onMediaFile(new File(['x'], 'clip.mp4', { type: 'video/mp4' }));
    Object.defineProperty(video!, 'duration', { value: 12, configurable: true });
    act(() => {
      video!.onloadedmetadata!(new Event('loadedmetadata'));
    });
    expect(video!.loop && video!.muted).toBe(true);
    expect(engine.setMediaElement).toHaveBeenCalledWith(video, 0, 0);
    expect(runtime.stores.media.store.getState().videoInfo).toEqual({ duration: 12, currentTime: 0, paused: false });
    expect(runtime.latestConfig().scene).toBe('media_upload');

    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(runtime.stores.media.store.getState().videoInfo?.duration).toBe(12);

    act(() => actions().sidebar.onVideoSeek(4));
    expect(video!.currentTime).toBe(4);
    Object.defineProperty(video!, 'paused', { value: true, configurable: true });
    act(() => actions().sidebar.onVideoTogglePlay());
    expect(HTMLMediaElement.prototype.play).toHaveBeenCalled();
    Object.defineProperty(video!, 'paused', { value: false, configurable: true });
    act(() => actions().sidebar.onVideoTogglePlay());
    expect(HTMLMediaElement.prototype.pause).toHaveBeenCalled();
  });

  it('a video that cannot play shows an error toast', async () => {
    const createElement = document.createElement.bind(document);
    let video: HTMLVideoElement | null = null;
    vi.spyOn(document, 'createElement').mockImplementation(((tag: string) => {
      const el = createElement(tag);
      if (tag === 'video') video = el as HTMLVideoElement;
      return el;
    }) as typeof document.createElement);
    const { runtime, actions } = setup();
    actions().sidebar.onMediaFile(new File(['x'], 'clip.webm', { type: 'video/webm' }));
    act(() => {
      video!.onloadedmetadata!(new Event('loadedmetadata'));
    });
    vi.mocked(HTMLMediaElement.prototype.play).mockRejectedValueOnce(new Error('blocked'));
    Object.defineProperty(video!, 'paused', { value: true, configurable: true });
    act(() => actions().sidebar.onVideoTogglePlay());
    await vi.waitFor(() => expect(runtime.toast).toHaveBeenCalledWith(expect.any(String), undefined, 'error'));
  });

  it('video controls are no-ops without a video', () => {
    const { actions } = setup();
    expect(() => {
      actions().sidebar.onVideoTogglePlay();
      actions().sidebar.onVideoSeek(1);
    }).not.toThrow();
  });

  it('paint frame to GPU: media source, cell size 8, back to Studio', () => {
    const { engine, runtime, actions } = setup();
    runtime.stores.ui.actions.setWorkspaceMode('paint');
    const canvas = Object.assign(document.createElement('canvas'), { width: 320, height: 200 });
    act(() => actions().sendPaintToGpu(canvas));
    expect(engine.setMediaElement).toHaveBeenCalledWith(canvas, 320, 200);
    expect(runtime.latestConfig()).toMatchObject({ scene: 'media_upload', cellSize: 8 });
    expect(runtime.stores.ui.store.getState().workspaceMode).toBe('studio');
    expect(runtime.stores.media.store.getState().mediaLabel).toBe('ASCII Paint Frame');
  });
});

describe('useMediaActions: webcam and vision', () => {
  it('starts and stops the webcam; clear media resets the vision mode', async () => {
    const { track } = fakeWebcam();
    const { engine, runtime, actions } = setup();
    await act(() => actions().sidebar.onToggleWebcam());
    expect(runtime.stores.media.store.getState()).toMatchObject({ webcamActive: true, mediaLabel: 'Webcam Live' });
    expect(engine.setMediaElement).toHaveBeenCalledWith(expect.any(HTMLVideoElement), 1280, 720);
    // Then the vision effect (mode off) re-binds the raw video at its fallback size, as before M2.
    expect(engine.setMediaElement).toHaveBeenLastCalledWith(expect.any(HTMLVideoElement), 640, 480);
    expect(runtime.latestConfig().scene).toBe('media_upload');

    await act(() => actions().sidebar.onToggleWebcam());
    expect(track.stop).toHaveBeenCalled();
    expect(engine.setMediaElement).toHaveBeenLastCalledWith(null);
    expect(runtime.stores.media.store.getState()).toMatchObject({ webcamActive: false, mediaLabel: null });

    act(() => runtime.stores.media.actions.setWebcamVisionMode('mocap'));
    act(() => actions().sidebar.onClearMedia());
    expect(runtime.stores.media.store.getState().webcamVisionMode).toBe('off');
  });

  it('a denied webcam shows an error toast and an unavailable label', async () => {
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: { getUserMedia: vi.fn(async () => Promise.reject(new Error('denied'))) },
    });
    const { runtime, actions } = setup();
    await act(() => actions().sidebar.onToggleWebcam());
    expect(runtime.toast).toHaveBeenCalledWith(expect.any(String), 6000, 'error');
    expect(runtime.stores.media.store.getState().webcamActive).toBe(false);
    expect(runtime.stores.media.store.getState().mediaLabel).toBeTruthy();
  });

  it('silhouette feeds the vision canvas; mocap writes the pose without history', async () => {
    fakeWebcam();
    const { engine, runtime, actions, hook } = setup();
    await act(() => actions().sidebar.onToggleWebcam());
    const video = runtime.videoElRef.current!;
    Object.defineProperty(video, 'readyState', { value: 4, configurable: true });

    act(() => actions().sidebar.onChangeWebcamVisionMode('silhouette'));
    expect(runtime.toast).toHaveBeenCalled();
    // The vision engine is an on-demand chunk (M6): it exists once its dynamic import settled.
    await waitFor(() => expect(vision.instances).toHaveLength(1));
    expect(engine.setMediaElement).toHaveBeenLastCalledWith(expect.any(HTMLCanvasElement), 64, 48);

    // mocap from media_upload switches to the humanoid scene
    act(() => actions().sidebar.onChangeWebcamVisionMode('mocap'));
    expect(runtime.latestConfig().scene).toBe('humanoid_3d');
    await waitFor(() => expect(rafCallbacks.length).toBeGreaterThan(0));
    const historyBefore = runtime.stores.config.store.getState().historyPast.length;
    act(() => rafCallbacks.at(-1)!(performance.now() + 16));
    expect(runtime.latestConfig().pose).toMatchObject({ headYaw: 0.3, armsRaise: 0.4, torsoTwist: 0.5 });
    expect(runtime.stores.config.store.getState().historyPast.length).toBe(historyBefore);

    // low confidence: pose untouched
    vision.pose = { confidence: 0.01, headYaw: 9, armsRaise: 9, torsoTwist: 9 };
    act(() => rafCallbacks.at(-1)!(performance.now() + 32));
    expect(runtime.latestConfig().pose.headYaw).toBe(0.3);

    act(() => actions().sidebar.onRecalibrateWebcamBg());
    expect(vision.instances[0].recalibrateBackground).toHaveBeenCalled();

    // vision off with the webcam still on: the raw video is the source again
    act(() => runtime.stores.media.actions.setWebcamVisionMode('off'));
    expect(engine.setMediaElement).toHaveBeenLastCalledWith(video, 640, 480);

    hook.unmount();
    expect(vision.instances[0].dispose).toHaveBeenCalled();
  });

  it('mocap outside media_upload keeps the scene; silhouette without a webcam only toasts', () => {
    const { runtime, actions } = setup();
    act(() => runtime.updateConfig({ scene: 'sdf_torus' }));
    act(() => actions().sidebar.onChangeWebcamVisionMode('mocap'));
    expect(runtime.latestConfig().scene).toBe('sdf_torus');
    expect(runtime.toast).not.toHaveBeenCalled();
    expect(vision.instances).toHaveLength(0);
  });
});

describe('useMediaActions: audio', () => {
  it('mic on/off toggles audio reactivity without history and polls telemetry while on', async () => {
    vi.useFakeTimers();
    const { engine, runtime, actions } = setup();
    await act(() => actions().sidebar.onToggleAudioMic());
    expect(runtime.stores.audio.store.getState().mode).toBe('mic');
    expect(runtime.latestConfig().audioReactive).toBe(true);
    expect(runtime.stores.config.store.getState().historyPast).toHaveLength(0);
    act(() => {
      vi.advanceTimersByTime(85);
    });
    expect(engine.getAudioTelemetry).toHaveBeenCalled();
    expect(runtime.stores.audio.store.getState().telemetry).toMatchObject({ bpm: 120 });

    await act(() => actions().sidebar.onToggleAudioMic());
    expect(engine.audioEngine.stop).toHaveBeenCalled();
    expect(runtime.stores.audio.store.getState().mode).toBe('off');
    expect(runtime.latestConfig().audioReactive).toBe(false);
  });

  it('a mic that does not start shows the reason', async () => {
    const { engine, runtime, actions } = setup();
    engine.audioEngine.startMic.mockResolvedValueOnce(false);
    engine.audioEngine.getLastErrorKind.mockReturnValueOnce('denied');
    await act(() => actions().sidebar.onToggleAudioMic());
    expect(runtime.toast).toHaveBeenCalledWith(expect.any(String), 6000);
    expect(runtime.stores.audio.store.getState().mode).toBe('off');
  });

  it('audio file: kept for offline exports; stop clears it; failures toast', async () => {
    const { engine, runtime, actions } = setup();
    const file = new File(['a'], 'beat.mp3', { type: 'audio/mpeg' });
    await act(() => actions().sidebar.onAudioFile(file));
    expect(runtime.audioFileRef.current).toBe(file);
    expect(runtime.stores.audio.store.getState().mode).toBe('file');

    act(() => actions().sidebar.onStopAudio());
    expect(runtime.audioFileRef.current).toBeNull();
    expect(runtime.latestConfig().audioReactive).toBe(false);

    engine.audioEngine.startAudioFile.mockResolvedValueOnce(false);
    await act(() => actions().sidebar.onAudioFile(file));
    expect(runtime.toast).toHaveBeenCalledWith(expect.any(String), 6000);

    actions().sidebar.onAudioTogglePlay();
    actions().sidebar.onAudioSeek(2);
    actions().sidebar.onAudioVolume(0.5);
    actions().sidebar.onAudioTapTempo();
    expect(engine.audioEngine.togglePlay).toHaveBeenCalled();
    expect(engine.audioEngine.seek).toHaveBeenCalledWith(2);
    expect(engine.audioEngine.setVolume).toHaveBeenCalledWith(0.5);
    expect(engine.audioEngine.tapTempo).toHaveBeenCalled();
  });

  it('audio actions are no-ops without an engine', async () => {
    const runtime = createTestRuntime(null);
    const { result } = renderHook(() => useMediaActions(runtime));
    await result.current.sidebar.onToggleAudioMic();
    await result.current.sidebar.onAudioFile(new File(['a'], 'a.mp3'));
    expect(runtime.stores.audio.store.getState().mode).toBe('off');
  });
});
