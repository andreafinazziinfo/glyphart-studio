import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createExportSlice, pickRecordingMimeType, type StartRecordingOptions } from '../state/exportStore';

class FakeMediaStream {
  constructor(public tracks: unknown[] = []) {}
  getVideoTracks() {
    return this.tracks.filter((t) => (t as { kind: string }).kind === 'video');
  }
  getAudioTracks() {
    return this.tracks.filter((t) => (t as { kind: string }).kind === 'audio');
  }
}

class FakeMediaRecorder {
  static supported = new Set(['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp9']);
  static instances: FakeMediaRecorder[] = [];
  static isTypeSupported = (t: string) => FakeMediaRecorder.supported.has(t);
  ondataavailable: ((ev: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  started: number | null = null;
  constructor(
    public stream: FakeMediaStream,
    public options: { mimeType: string; videoBitsPerSecond: number }
  ) {
    FakeMediaRecorder.instances.push(this);
  }
  start(timeslice: number) {
    this.started = timeslice;
  }
  stop() {
    this.ondataavailable?.({ data: new Blob(['abc']) });
    this.ondataavailable?.({ data: new Blob([]) });
    this.onstop?.();
  }
}

function options(overrides: Partial<StartRecordingOptions> = {}): StartRecordingOptions {
  const canvas = {
    captureStream: vi.fn(() => new FakeMediaStream([{ kind: 'video' }])),
  } as unknown as HTMLCanvasElement;
  return { canvas, fileName: 'glyphart_humanoid_3d.webm', download: vi.fn(), ...overrides };
}

beforeEach(() => {
  vi.useFakeTimers();
  FakeMediaRecorder.instances = [];
  FakeMediaRecorder.supported = new Set(['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp9']);
  vi.stubGlobal('MediaStream', FakeMediaStream);
  vi.stubGlobal('MediaRecorder', FakeMediaRecorder);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('pickRecordingMimeType', () => {
  it('prefers VP9+Opus, then VP9, then plain WebM', () => {
    expect(pickRecordingMimeType(() => true)).toBe('video/webm;codecs=vp9,opus');
    expect(pickRecordingMimeType((t) => t === 'video/webm;codecs=vp9')).toBe('video/webm;codecs=vp9');
    expect(pickRecordingMimeType(() => false)).toBe('video/webm');
  });
});

describe('export slice: live WebM recording (TD-001 slice c)', () => {
  it('starts with recording off and no active API export', () => {
    expect(createExportSlice().store.getState()).toEqual({ recording: false, recordSeconds: 0, apiExporting: null });
  });

  it('start: 60 fps canvas capture, audio muxed, 8 Mbit/s, 100 ms timeslice, seconds counter', () => {
    const slice = createExportSlice();
    const opts = options({ audioStream: new FakeMediaStream([{ kind: 'audio' }]) as unknown as MediaStream });
    expect(slice.toggleRecording(opts)).toBe('started');
    expect(opts.canvas.captureStream).toHaveBeenCalledWith(60);
    const rec = FakeMediaRecorder.instances[0];
    expect(rec.stream.tracks).toEqual([{ kind: 'video' }, { kind: 'audio' }]);
    expect(rec.options).toEqual({ mimeType: 'video/webm;codecs=vp9,opus', videoBitsPerSecond: 8_000_000 });
    expect(rec.started).toBe(100);
    expect(slice.store.getState()).toEqual({ recording: true, recordSeconds: 0, apiExporting: null });
    vi.advanceTimersByTime(3000);
    expect(slice.store.getState().recordSeconds).toBe(3);
  });

  it('stop: downloads the non-empty chunks under the given name, resets the counter, stops the timer', () => {
    const slice = createExportSlice();
    const opts = options();
    slice.toggleRecording(opts);
    vi.advanceTimersByTime(2000);
    expect(slice.toggleRecording(opts)).toBe('stopped');
    expect(opts.download).toHaveBeenCalledTimes(1);
    const [blob, name] = (opts.download as ReturnType<typeof vi.fn>).mock.calls[0];
    expect(name).toBe('glyphart_humanoid_3d.webm');
    expect((blob as Blob).type).toBe('video/webm;codecs=vp9,opus');
    expect((blob as Blob).size).toBe(3);
    expect(slice.store.getState()).toEqual({ recording: false, recordSeconds: 0, apiExporting: null });
    vi.advanceTimersByTime(5000);
    expect(slice.store.getState().recordSeconds).toBe(0);
  });

  it('no audio stream: video tracks only', () => {
    const slice = createExportSlice();
    slice.toggleRecording(options({ audioStream: null }));
    expect(FakeMediaRecorder.instances[0].stream.tracks).toEqual([{ kind: 'video' }]);
  });

  it('failure to start (no MediaRecorder) returns "failed" and leaves recording off', () => {
    vi.stubGlobal('MediaRecorder', undefined);
    const slice = createExportSlice();
    expect(slice.toggleRecording(options())).toBe('failed');
    expect(slice.store.getState().recording).toBe(false);
    vi.advanceTimersByTime(2000);
    expect(slice.store.getState().recordSeconds).toBe(0);
  });

  it('tracks API export indicator state and invokes/clears cancel callback (TD-057)', () => {
    const slice = createExportSlice();
    const cancel = vi.fn();
    slice.setApiExportCancel(cancel);
    slice.setApiExporting({ active: true, format: 'mp4', progress: 42, exportId: 'exp_1' });
    expect(slice.store.getState().apiExporting).toEqual({ active: true, format: 'mp4', progress: 42, exportId: 'exp_1' });
    slice.cancelApiExport();
    expect(cancel).toHaveBeenCalledTimes(1);
    slice.setApiExportCancel(null);
    slice.setApiExporting(null);
    slice.cancelApiExport();
    expect(cancel).toHaveBeenCalledTimes(1);
    expect(slice.store.getState().apiExporting).toBeNull();
  });

  it('dispose clears the counter timer and any API cancel callback', () => {
    const slice = createExportSlice();
    const cancel = vi.fn();
    slice.setApiExportCancel(cancel);
    slice.toggleRecording(options());
    vi.advanceTimersByTime(1000);
    slice.dispose();
    vi.advanceTimersByTime(5000);
    expect(slice.store.getState().recordSeconds).toBe(1);
    slice.cancelApiExport();
    expect(cancel).not.toHaveBeenCalled();
  });
});
