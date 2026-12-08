import type { WebcamVisionMode } from '../types/studio';
import { createStore, fieldSetter, type Store } from './createStore';

export interface VideoInfo {
  duration: number;
  currentTime: number;
  paused: boolean;
}

/**
 * Media input: uploaded image/video, Paint frame, webcam and its vision mode (TD-001 step 3,
 * ADR-008). Formerly five `useState` in `App`. The DOM objects (video element, MediaStream) stay in
 * `App` refs: they are not state, nothing renders them.
 *
 * `videoInfo` is polled every 200 ms while a video plays: only the left panel subscribes to it.
 */
export interface MediaState {
  webcamActive: boolean;
  webcamVisionMode: WebcamVisionMode;
  webcamSensitivity: number;
  mediaLabel: string | null;
  videoInfo: VideoInfo | null;
}

export function initialMediaState(): MediaState {
  return { webcamActive: false, webcamVisionMode: 'off', webcamSensitivity: 0.45, mediaLabel: null, videoInfo: null };
}

export function createMediaActions(store: Store<MediaState>) {
  return {
    setWebcamActive: fieldSetter(store, 'webcamActive'),
    setWebcamVisionMode: fieldSetter(store, 'webcamVisionMode'),
    setWebcamSensitivity: fieldSetter(store, 'webcamSensitivity'),
    setMediaLabel: fieldSetter(store, 'mediaLabel'),
    setVideoInfo: fieldSetter(store, 'videoInfo'),
  };
}

export type MediaActions = ReturnType<typeof createMediaActions>;

export interface MediaSlice {
  store: Store<MediaState>;
  actions: MediaActions;
}

export function createMediaSlice(initial: MediaState = initialMediaState()): MediaSlice {
  const store = createStore(initial);
  return { store, actions: createMediaActions(store) };
}
