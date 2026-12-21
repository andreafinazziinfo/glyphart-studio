import { useCallback, useEffect, useMemo } from 'react';
import { t } from '../i18n/i18n';
import type { AudioState } from '../state/audioStore';
import { useStore } from '../state/createStore';
import type { MediaState } from '../state/mediaStore';
import { describeAudioFailure } from '../utils/audioFeedback';
import { logger } from '../utils/logger';
import type { StudioRuntime } from './useStudioRuntime';

const log = logger.scope('app');

const selectWebcamActive = (s: MediaState) => s.webcamActive;
const selectWebcamVisionMode = (s: MediaState) => s.webcamVisionMode;
const selectWebcamSensitivity = (s: MediaState) => s.webcamSensitivity;
const selectAudioMode = (s: AudioState) => s.mode;

type WebcamVisionMode = MediaState['webcamVisionMode'];

/** Left-panel callbacks (prop names of `LeftSidebar`), spread as they are by `App`. */
export interface MediaSidebarHandlers {
  /** Image / video upload: becomes the `media_upload` source. */
  onMediaFile: (file: File) => void;
  onToggleWebcam: () => Promise<void>;
  onChangeWebcamVisionMode: (mode: WebcamVisionMode) => void;
  onRecalibrateWebcamBg: () => void;
  onClearMedia: () => void;
  onVideoTogglePlay: () => void;
  onVideoSeek: (sec: number) => void;
  onToggleAudioMic: () => Promise<void>;
  onAudioFile: (file: File) => Promise<void>;
  onStopAudio: () => void;
  onAudioTogglePlay: () => void;
  onAudioSeek: (sec: number) => void;
  onAudioVolume: (vol: number) => void;
  onAudioTapTempo: () => void;
}

export interface MediaActions {
  /** ASCII Paint "Send to GPU": the paint canvas becomes the media source. */
  sendPaintToGpu: (paintCanvas: HTMLCanvasElement) => void;
  sidebar: MediaSidebarHandlers;
}

/**
 * Media input domain of `App` (TD-001, Piano v9 M2): image/video upload, webcam + vision
 * (silhouette, mocap), audio FFT (microphone, file) and the polls that feed the left panel.
 * The video element and the `MediaStream` stay refs (not state); the slices hold what the UI shows.
 */
export function useMediaActions(runtime: StudioRuntime): MediaActions {
  const { stores, engineRef, videoElRef, streamRef, visionEngineRef, audioFileRef } = runtime;
  const { latestConfig, updateConfig, showToast } = runtime;
  const media = stores.media.actions;
  const audio = stores.audio.actions;
  const depth = stores.depth.actions;
  // App reads the webcam flags (they start/stop the video poll and the vision loop) and the audio
  // mode (starts/stops the telemetry poll); everything else is read by the left panel only.
  const webcamActive = useStore(stores.media.store, selectWebcamActive);
  const webcamVisionMode = useStore(stores.media.store, selectWebcamVisionMode);
  const webcamSensitivity = useStore(stores.media.store, selectWebcamSensitivity);
  const audioMode = useStore(stores.audio.store, selectAudioMode);

  // Video scrub polling
  useEffect(() => {
    const timer = window.setInterval(() => {
      const v = videoElRef.current;
      if (v && !webcamActive && Number.isFinite(v.duration) && v.duration > 0) {
        media.setVideoInfo({ duration: v.duration, currentTime: v.currentTime, paused: v.paused });
      }
    }, 200);
    return () => clearInterval(timer);
  }, [webcamActive, media, videoElRef]);

  const stopMediaStreams = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    if (videoElRef.current) {
      videoElRef.current.pause();
      videoElRef.current.srcObject = null;
      videoElRef.current.src = '';
      videoElRef.current = null;
    }
    media.setWebcamActive(false);
    media.setVideoInfo(null);
    // Every media change (new file, webcam, paint frame, clear) starts here: the previous still image
    // and its depth map no longer belong to the source (F7). A no-op until a depth source existed.
    depth.sourceCleared();
  }, [media, depth, streamRef, videoElRef]);

  useEffect(() => () => stopMediaStreams(), [stopMediaStreams]);

  const onMediaFile = useCallback(
    (file: File) => {
      stopMediaStreams();
      const url = URL.createObjectURL(file);
      if (file.type.startsWith('video/')) {
        const video = document.createElement('video');
        video.src = url;
        video.loop = true;
        video.muted = true;
        video.playsInline = true;
        video.crossOrigin = 'anonymous';
        video.onloadedmetadata = () => {
          video.play().catch((err: unknown) => {
            // Autoplay can be blocked by the browser; the user can press play in the media controls.
            log.debug('Video autoplay blocked', err);
          });
          videoElRef.current = video;
          engineRef.current?.setMediaElement(video, video.videoWidth, video.videoHeight);
          media.setMediaLabel(file.name);
          media.setVideoInfo({ duration: video.duration, currentTime: 0, paused: false });
          updateConfig({ scene: 'media_upload', colorMode: 'source' });
        };
      } else {
        const img = new Image();
        img.onload = () => {
          engineRef.current?.setMediaElement(img, img.naturalWidth, img.naturalHeight);
          depth.sourceLoaded(img, img.naturalWidth, img.naturalHeight);
          media.setMediaLabel(file.name);
          updateConfig({ scene: 'media_upload', colorMode: 'source' });
          URL.revokeObjectURL(url);
        };
        img.src = url;
      }
    },
    [stopMediaStreams, updateConfig, media, depth, engineRef, videoElRef]
  );

  const sendPaintToGpu = useCallback(
    (paintCanvas: HTMLCanvasElement) => {
      stopMediaStreams();
      engineRef.current?.setMediaElement(paintCanvas, paintCanvas.width, paintCanvas.height);
      media.setMediaLabel('ASCII Paint Frame');
      updateConfig({ scene: 'media_upload', colorMode: 'source', cellSize: 8 });
      stores.ui.actions.setWorkspaceMode('studio');
    },
    [stopMediaStreams, updateConfig, media, stores, engineRef]
  );

  const onToggleWebcam = useCallback(async () => {
    if (stores.media.store.getState().webcamActive) {
      stopMediaStreams();
      engineRef.current?.setMediaElement(null);
      media.setMediaLabel(null);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      const video = document.createElement('video');
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      await video.play();
      streamRef.current = stream;
      videoElRef.current = video;
      media.setWebcamActive(true);
      media.setMediaLabel('Webcam Live');
      engineRef.current?.setMediaElement(video, video.videoWidth || 1280, video.videoHeight || 720);
      updateConfig({ scene: 'media_upload' });
    } catch (err) {
      log.warn('Webcam start failed', err);
      media.setMediaLabel(t('app.webcamUnavailable'));
      showToast(t('app.webcamUnavailableToast'), 6000, 'error');
    }
  }, [stores, media, stopMediaStreams, updateConfig, showToast, engineRef, streamRef, videoElRef]);

  // Poll Audio FFT 2048 Telemetry (BPM, Beat Pulse, 16-bar spectrum, transport) when active
  useEffect(() => {
    if (audioMode === 'off') return;
    const timer = window.setInterval(() => {
      const tel = engineRef.current?.getAudioTelemetry();
      if (tel) audio.setTelemetry(tel);
    }, 85);
    return () => clearInterval(timer);
  }, [audioMode, audio, engineRef]);

  // Webcam Vision Engine Loop (Human Silhouette Segmentation + 3D Humanoid Pose MoCap)
  useEffect(() => {
    if (!webcamActive || webcamVisionMode === 'off') {
      const v = videoElRef.current;
      if (webcamActive && v) {
        engineRef.current?.setMediaElement(v, v.videoWidth || 640, v.videoHeight || 480);
      }
      return;
    }

    let cancelled = false;
    let raf = 0;
    void (async () => {
      if (!visionEngineRef.current) {
        // On-demand chunk (~15 kB): the vision engine is only needed once the webcam runs with a vision mode.
        const { WebcamVisionEngine } = await import('../engine/WebcamVisionEngine');
        if (cancelled) return;
        visionEngineRef.current ??= new WebcamVisionEngine();
      }
      const vision = visionEngineRef.current;
      vision.setMode(webcamVisionMode);
      vision.setSensitivity(webcamSensitivity);

      if (webcamVisionMode === 'silhouette') {
        const out = vision.getOutputCanvas();
        engineRef.current?.setMediaElement(out, out.width, out.height);
      }

      let lastTs = performance.now();
      const tick = (now: number) => {
        const dt = Math.min((now - lastTs) * 0.001, 0.1);
        lastTs = now;
        const video = videoElRef.current;
        if (video && video.readyState >= 2) {
          const poseOut = vision.processFrame(video, dt);
          if (webcamVisionMode === 'mocap' && poseOut && poseOut.confidence > 0.08) {
            stores.config.actions.setConfig((prev) => ({
              ...prev,
              pose: {
                ...prev.pose,
                headYaw: poseOut.headYaw,
                armsRaise: poseOut.armsRaise,
                torsoTwist: poseOut.torsoTwist,
              },
            }));
          }
        }
        raf = requestAnimationFrame(tick);
      };
      raf = requestAnimationFrame(tick);
    })();
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [webcamActive, webcamVisionMode, webcamSensitivity, stores, engineRef, videoElRef, visionEngineRef]);

  // Dispose the vision engine on unmount
  useEffect(() => () => visionEngineRef.current?.dispose(), [visionEngineRef]);

  const onToggleAudioMic = useCallback(async () => {
    const ae = engineRef.current?.audioEngine;
    if (!ae) return;
    if (stores.audio.store.getState().mode === 'mic') {
      ae.stop();
      audio.micStopped();
      updateConfig({ audioReactive: false }, false);
      return;
    }
    const ok = await ae.startMic();
    if (ok) {
      audio.started('mic', ae.label);
      updateConfig({ audioReactive: true }, false);
    } else {
      audio.setLabel(t('app.micUnavailable'));
      showToast(describeAudioFailure(ae.getLastErrorKind() ?? 'other', 'mic'), 6000);
    }
  }, [stores, audio, updateConfig, showToast, engineRef]);

  const onAudioFile = useCallback(
    async (file: File) => {
      const ae = engineRef.current?.audioEngine;
      if (!ae) return;
      const ok = await ae.startAudioFile(file);
      if (ok) {
        audioFileRef.current = file;
        audio.started('file', ae.label);
        updateConfig({ audioReactive: true }, false);
      } else {
        showToast(describeAudioFailure(ae.getLastErrorKind() ?? 'other', 'file', file.name), 6000);
      }
    },
    [audio, updateConfig, showToast, engineRef, audioFileRef]
  );

  const onStopAudio = useCallback(() => {
    engineRef.current?.audioEngine.stop();
    audioFileRef.current = null;
    audio.reset();
    updateConfig({ audioReactive: false }, false);
  }, [audio, updateConfig, engineRef, audioFileRef]);

  // Small left-panel callbacks (formerly inline in App's JSX).
  const panel = useMemo(
    () => ({
      onChangeWebcamVisionMode: (mode: WebcamVisionMode) => {
        media.setWebcamVisionMode(mode);
        if (mode === 'mocap' && latestConfig().scene === 'media_upload') {
          updateConfig({ scene: 'humanoid_3d' });
          showToast(t('app.mocapActive'));
        } else if (mode === 'silhouette') {
          updateConfig({ scene: 'media_upload' });
          showToast(t('app.silhouetteActive'));
        }
      },
      onRecalibrateWebcamBg: () => {
        visionEngineRef.current?.recalibrateBackground();
        showToast(t('app.webcamRecalibrated'));
      },
      onClearMedia: () => {
        stopMediaStreams();
        media.setWebcamVisionMode('off');
        engineRef.current?.setMediaElement(null);
        media.setMediaLabel(null);
      },
      onVideoTogglePlay: () => {
        const v = videoElRef.current;
        if (!v) return;
        if (v.paused) {
          v.play().catch((err: unknown) => {
            log.warn('Video play failed', err);
            showToast(t('app.videoPlayFailed'), undefined, 'error');
          });
        } else v.pause();
      },
      onVideoSeek: (sec: number) => {
        const v = videoElRef.current;
        if (v) v.currentTime = sec;
      },
      onAudioTogglePlay: () => engineRef.current?.audioEngine.togglePlay(),
      onAudioSeek: (sec: number) => engineRef.current?.audioEngine.seek(sec),
      onAudioVolume: (vol: number) => engineRef.current?.audioEngine.setVolume(vol),
      onAudioTapTempo: () => engineRef.current?.audioEngine.tapTempo(),
    }),
    [media, latestConfig, updateConfig, showToast, stopMediaStreams, engineRef, videoElRef, visionEngineRef]
  );

  return {
    sendPaintToGpu,
    sidebar: { onMediaFile, onToggleWebcam, onToggleAudioMic, onAudioFile, onStopAudio, ...panel },
  };
}
