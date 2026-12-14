import { logger } from '../utils/logger';
import { createStore, type Store } from './createStore';

const log = logger.scope('app');

export interface ApiExportProgress {
  active: boolean;
  format?: string;
  progress: number;
  exportId?: string;
  aborting?: boolean;
}

/**
 * Live WebM recording of the GPU canvas (TD-001 slice c) and active API/MCP export indicator
 * (TD-057). Export Center offline exports keep their progress inside `ExportModal`.
 */
export interface ExportState {
  recording: boolean;
  recordSeconds: number;
  apiExporting: ApiExportProgress | null;
}

export interface StartRecordingOptions {
  canvas: HTMLCanvasElement;
  /** Audio of the reactive engine, muxed into the WebM when present. */
  audioStream?: MediaStream | null;
  fileName: string;
  download: (blob: Blob, fileName: string) => void;
}

export type ToggleRecordingResult = 'started' | 'stopped' | 'failed';

/** Best WebM flavour the browser can record: VP9 + Opus, then VP9, then the browser default. */
export function pickRecordingMimeType(isTypeSupported: (type: string) => boolean): string {
  if (isTypeSupported('video/webm;codecs=vp9,opus')) return 'video/webm;codecs=vp9,opus';
  if (isTypeSupported('video/webm;codecs=vp9')) return 'video/webm;codecs=vp9';
  return 'video/webm';
}

export interface ExportSlice {
  store: Store<ExportState>;
  /**
   * Stops the running recording, or starts a new one. 'failed' means MediaRecorder or canvas
   * capture is unavailable: the error is logged and state is reset, the caller informs the user.
   */
  toggleRecording(options: StartRecordingOptions): ToggleRecordingResult;
  /** Updates the subtle UI progress indicator for an active API/MCP export (null when idle). */
  setApiExporting(next: ApiExportProgress | null): void;
  /** Registers or clears the cancel handler for the running API export (not reactive state). */
  setApiExportCancel(cancel: (() => void) | null): void;
  /** Cancels the currently running API export, if one is active and cancellable. */
  cancelApiExport(): void;
  /** Clears the seconds counter timer and any registered API cancel callback (store stays usable). */
  dispose(): void;
}

export function createExportSlice(): ExportSlice {
  const store = createStore<ExportState>({ recording: false, recordSeconds: 0, apiExporting: null });
  let recorder: MediaRecorder | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let apiExportCancel: (() => void) | null = null;

  const clearTimer = () => {
    if (timer !== null) {
      clearInterval(timer);
      timer = null;
    }
  };

  const start = ({ canvas, audioStream, fileName, download }: StartRecordingOptions) => {
    const videoStream = canvas.captureStream(60);
    const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
    if (audioStream) tracks.push(...audioStream.getAudioTracks());
    const combinedStream = new MediaStream(tracks);
    const mimeType = pickRecordingMimeType((t) => MediaRecorder.isTypeSupported(t));
    const chunks: Blob[] = [];
    const rec = new MediaRecorder(combinedStream, { mimeType, videoBitsPerSecond: 8_000_000 });
    rec.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };
    rec.onstop = () => {
      download(new Blob(chunks, { type: mimeType }), fileName);
      store.setState({ recordSeconds: 0 });
    };
    rec.start(100);
    recorder = rec;
    store.setState({ recording: true, recordSeconds: 0 });
    timer = setInterval(() => store.setState((s) => ({ recordSeconds: s.recordSeconds + 1 })), 1000);
  };

  return {
    store,
    toggleRecording(options) {
      if (store.getState().recording && recorder) {
        recorder.stop();
        store.setState({ recording: false });
        clearTimer();
        return 'stopped';
      }
      try {
        start(options);
        return 'started';
      } catch (err) {
        log.error('Screen recording failed to start', err);
        store.setState({ recording: false });
        return 'failed';
      }
    },
    setApiExporting(next) {
      store.setState({ apiExporting: next });
    },
    setApiExportCancel(cancel) {
      apiExportCancel = cancel;
    },
    cancelApiExport() {
      apiExportCancel?.();
    },
    dispose() {
      clearTimer();
      apiExportCancel = null;
    },
  };
}
