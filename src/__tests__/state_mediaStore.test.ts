import { describe, expect, it } from 'vitest';
import { createMediaSlice } from '../state/mediaStore';

describe('media slice (TD-001 step 3)', () => {
  it('starts like the former useState defaults and sets each field', () => {
    const m = createMediaSlice();
    expect(m.store.getState()).toEqual({
      webcamActive: false,
      webcamVisionMode: 'off',
      webcamSensitivity: 0.45,
      mediaLabel: null,
      videoInfo: null,
    });
    m.actions.setWebcamActive(true);
    m.actions.setWebcamVisionMode('mocap');
    m.actions.setWebcamSensitivity((v) => v + 0.1);
    m.actions.setMediaLabel('Webcam Live');
    m.actions.setVideoInfo({ duration: 3, currentTime: 1, paused: false });
    expect(m.store.getState()).toEqual({
      webcamActive: true,
      webcamVisionMode: 'mocap',
      webcamSensitivity: 0.55,
      mediaLabel: 'Webcam Live',
      videoInfo: { duration: 3, currentTime: 1, paused: false },
    });
  });
});
