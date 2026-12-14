/**
 * Video and sequence exports for the automation API (API 5.7.0, Piano v9 N4).
 *
 * The rendering itself is the Export Center pipeline (`useExportActions`: timeline baking, offline
 * audio bands, `renderDeterministicFrame` -> `renderStep`); this module only adds what an untrusted,
 * remote caller needs around it: validated options, hard caps on duration, frames, size and wall
 * time, one export at a time, cancellation, and a bounded way to read the binary back (a blob URL for
 * same-origin callers, base64 chunks small enough for the live relay's 16 MB WebSocket frames).
 */

export const AUTOMATION_EXPORT_FORMATS = ['mp4', 'webm-alpha', 'png-sequence'] as const;
export type AutomationExportFormat = (typeof AUTOMATION_EXPORT_FORMATS)[number];

export interface AutomationExportLimits {
  minDurationSec: number;
  maxDurationSec: number;
  defaultDurationSec: number;
  minFps: number;
  maxFps: number;
  defaultFps: number;
  maxFrames: number;
  maxBytes: number;
  chunkBytes: number;
  timeoutMs: number;
  resultTtlMs: number;
}

/** Hard limits of the API exports. Exposed by `getExportStatus().limits`. */
export const AUTOMATION_EXPORT_LIMITS: Readonly<AutomationExportLimits> = Object.freeze({
  minDurationSec: 0.5,
  maxDurationSec: 20,
  defaultDurationSec: 2,
  minFps: 1,
  maxFps: 60,
  defaultFps: 24,
  /** durationSec x fps, rounded. */
  maxFrames: 600,
  /** Larger results are discarded with `[EXPORT_TOO_LARGE]`. */
  maxBytes: 32 * 1024 * 1024,
  /** Raw bytes per `readExportChunk` (base64 ~5.6 MB: well under the relay's 16 MB frame cap). */
  chunkBytes: 4 * 1024 * 1024,
  /** Wall-clock budget of one export; past it the export is aborted with `[EXPORT_TIMEOUT]`. */
  timeoutMs: 170_000,
  /** A finished result is kept this long (or until the next export / `releaseExport`). */
  resultTtlMs: 10 * 60_000,
});

/** Untrusted options of `exportMp4` / `exportWebmAlpha` / `exportPngSequence`. */
export interface AutomationExportOptions {
  durationSec?: number;
  fps?: number;
  /** `exportPngSequence` only: background as alpha 0 (ADR-011). WebM alpha is always transparent. */
  transparent?: boolean;
}

/** Validated request handed to the renderer. */
export interface ResolvedExportRequest {
  format: AutomationExportFormat;
  durationSec: number;
  fps: number;
  frames: number;
  transparent: boolean;
}

/** Metadata of a finished export. The bytes are read with `readExportChunk` or `blobUrl`. */
export interface AutomationExportResult {
  exportId: string;
  format: AutomationExportFormat;
  mimeType: string;
  fileName: string;
  bytes: number;
  chunkBytes: number;
  chunkCount: number;
  frames: number;
  durationSec: number;
  fps: number;
  transparent: boolean;
  /** `blob:` URL of the file, usable by same-origin callers only; revoked on release or expiry. */
  blobUrl: string | null;
  /** Epoch ms after which the result is released. */
  expiresAt: number;
}

export interface AutomationExportChunk {
  exportId: string;
  index: number;
  chunkCount: number;
  bytes: number;
  base64: string;
}

export interface AutomationExportStatus {
  busy: boolean;
  running: {
    exportId: string;
    format: AutomationExportFormat;
    progress: number;
    startedAt: number;
    /** Timed out or cancelled: the caller already got its error, the pipeline is still unwinding. */
    aborting: boolean;
  } | null;
  ready: AutomationExportResult | null;
  limits: AutomationExportLimits;
}

/** The Export Center pipeline: renders the request and returns the file, or null when no engine is mounted. */
export type RenderExportFn = (
  request: ResolvedExportRequest,
  onProgress: (pct: number) => void,
  signal: AbortSignal,
) => Promise<{ blob: Blob; fileName: string } | null>;

/** Error codes put at the start of every error message, so remote callers can match them. */
export type AutomationExportErrorCode =
  | 'EXPORT_INVALID_OPTIONS'
  | 'EXPORT_BUSY'
  | 'EXPORT_UNAVAILABLE'
  | 'EXPORT_TOO_LARGE'
  | 'EXPORT_TIMEOUT'
  | 'EXPORT_CANCELLED'
  | 'EXPORT_NOT_FOUND';

export function exportError(code: AutomationExportErrorCode, message: string): Error {
  const err = new Error(`[${code}] ${message}`);
  err.name = 'AutomationExportError';
  return err;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const MIME_TYPES: Record<AutomationExportFormat, string> = {
  mp4: 'video/mp4',
  'webm-alpha': 'video/webm',
  'png-sequence': 'application/zip',
};

function readNumber(
  options: Record<string, unknown>,
  key: 'durationSec' | 'fps',
  min: number,
  max: number,
  fallback: number,
  integer: boolean,
): number {
  const raw = options[key];
  if (raw === undefined) return fallback;
  if (
    typeof raw !== 'number' ||
    !Number.isFinite(raw) ||
    raw < min ||
    raw > max ||
    (integer && !Number.isInteger(raw))
  ) {
    throw exportError(
      'EXPORT_INVALID_OPTIONS',
      `${key} must be ${integer ? 'an integer' : 'a number'} between ${min} and ${max}.`,
    );
  }
  return raw;
}

/** Validates untrusted export options against `AUTOMATION_EXPORT_LIMITS`; throws `[EXPORT_INVALID_OPTIONS]`. */
export function parseAutomationExportOptions(format: AutomationExportFormat, raw: unknown): ResolvedExportRequest {
  const L = AUTOMATION_EXPORT_LIMITS;
  if (raw !== undefined && raw !== null && !isRecord(raw)) {
    throw exportError('EXPORT_INVALID_OPTIONS', 'options must be an object: { durationSec?, fps?, transparent? }.');
  }
  const options = isRecord(raw) ? raw : {};
  const durationSec = readNumber(
    options,
    'durationSec',
    L.minDurationSec,
    L.maxDurationSec,
    L.defaultDurationSec,
    false,
  );
  const fps = readNumber(options, 'fps', L.minFps, L.maxFps, L.defaultFps, true);
  const frames = Math.max(1, Math.round(durationSec * fps));
  if (frames > L.maxFrames) {
    throw exportError('EXPORT_INVALID_OPTIONS', `durationSec x fps = ${frames} frames, the limit is ${L.maxFrames}.`);
  }
  const wantsAlpha = options.transparent === true;
  if (format === 'mp4' && wantsAlpha) {
    throw exportError(
      'EXPORT_INVALID_OPTIONS',
      'MP4 (H.264) has no alpha channel: use exportWebmAlpha or exportPngSequence({ transparent: true }).',
    );
  }
  const transparent = format === 'webm-alpha' ? true : format === 'png-sequence' ? wantsAlpha : false;
  return { format, durationSec, fps, frames, transparent };
}

function isAbortError(err: unknown): boolean {
  return err instanceof Error && err.name === 'AbortError';
}

/** Base64 of a byte range without building one huge intermediate string of char codes. */
export function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    binary += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(binary);
}

export interface AutomationExportRunningSnapshot {
  exportId: string;
  format: AutomationExportFormat;
  progress: number;
  aborting: boolean;
}

export interface AutomationExportJobDeps {
  now?: () => number;
  createObjectURL?: (blob: Blob) => string;
  revokeObjectURL?: (url: string) => void;
  newId?: () => string;
  limits?: Partial<AutomationExportLimits>;
  /**
   * True while the render pipeline is held by someone else (an Export Center export, or an API
   * render that is still unwinding after a timeout): new exports get `[EXPORT_BUSY]` and
   * `getExportStatus().busy` stays true.
   */
  isPipelineBusy?: () => boolean;
  /** Called whenever a running API export starts, advances progress, begins aborting, or settles (TD-057). */
  onRunningChange?: (
    running: AutomationExportRunningSnapshot | null,
    cancel: (() => void) | null,
  ) => void;
}

export interface AutomationExportJobs {
  /** Validation and busy errors are thrown synchronously; the render itself settles the Promise. */
  start(format: AutomationExportFormat, rawOptions: unknown): Promise<AutomationExportResult>;
  status(): AutomationExportStatus;
  readChunk(exportId: unknown, index: unknown): Promise<AutomationExportChunk>;
  /** Without an id: cancels the running export. With an id: only if it is that export. */
  cancel(exportId?: string): boolean;
  release(exportId: unknown): boolean;
  dispose(): void;
}

let idCounter = 0;
function defaultId(): string {
  idCounter += 1;
  const rand = Math.floor(Math.random() * 0xffffff)
    .toString(16)
    .padStart(6, '0');
  return `exp_${Date.now().toString(36)}_${idCounter}_${rand}`;
}

function defaultCreateObjectURL(blob: Blob): string {
  return typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function' ? URL.createObjectURL(blob) : '';
}

function defaultRevokeObjectURL(url: string): void {
  if (url && typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') URL.revokeObjectURL(url);
}

interface RunningJob {
  exportId: string;
  format: AutomationExportFormat;
  progress: number;
  startedAt: number;
  controller: AbortController;
  reason: 'timeout' | 'cancel' | null;
}

interface ReadyJob {
  meta: AutomationExportResult;
  blob: Blob;
  timer: ReturnType<typeof setTimeout>;
}

/**
 * One-at-a-time export runner shared by `window.__GLYPHART__`, postMessage and the live relay.
 * At most one result is held in memory: a new export, `releaseExport`, the TTL or `dispose` frees it.
 */
export function createAutomationExportJobs(
  render: RenderExportFn | undefined,
  deps: AutomationExportJobDeps = {},
): AutomationExportJobs {
  const limits: AutomationExportLimits = {
    ...AUTOMATION_EXPORT_LIMITS,
    ...deps.limits,
  };
  const now = deps.now ?? Date.now;
  const createUrl = deps.createObjectURL ?? defaultCreateObjectURL;
  const revokeUrl = deps.revokeObjectURL ?? defaultRevokeObjectURL;
  const newId = deps.newId ?? defaultId;
  const pipelineBusy = deps.isPipelineBusy ?? (() => false);

  const onRunningChange = deps.onRunningChange;

  let running: RunningJob | null = null;
  let ready: ReadyJob | null = null;

  const cancelRunning = (exportId?: string): boolean => {
    if (!running || running.reason !== null) return false;
    if (exportId !== undefined && exportId !== running.exportId) return false;
    running.reason = 'cancel';
    running.controller.abort();
    notifyRunning();
    return true;
  };

  const notifyRunning = (): void => {
    if (!onRunningChange) return;
    if (!running) {
      onRunningChange(null, null);
      return;
    }
    const id = running.exportId;
    const aborting = running.reason !== null;
    onRunningChange(
      { exportId: id, format: running.format, progress: running.progress, aborting },
      aborting ? null : () => void cancelRunning(id),
    );
  };

  const releaseReady = (): boolean => {
    if (!ready) return false;
    clearTimeout(ready.timer);
    if (ready.meta.blobUrl) revokeUrl(ready.meta.blobUrl);
    ready = null;
    return true;
  };

  const store = (
    job: RunningJob,
    request: ResolvedExportRequest,
    blob: Blob,
    fileName: string,
  ): AutomationExportResult => {
    const chunkCount = Math.max(1, Math.ceil(blob.size / limits.chunkBytes));
    const url = createUrl(blob);
    const meta: AutomationExportResult = {
      exportId: job.exportId,
      format: request.format,
      mimeType: blob.type || MIME_TYPES[request.format],
      fileName,
      bytes: blob.size,
      chunkBytes: limits.chunkBytes,
      chunkCount,
      frames: request.frames,
      durationSec: request.durationSec,
      fps: request.fps,
      transparent: request.transparent,
      blobUrl: url || null,
      expiresAt: now() + limits.resultTtlMs,
    };
    const timer = setTimeout(() => {
      if (ready?.meta.exportId === meta.exportId) releaseReady();
    }, limits.resultTtlMs);
    ready = { meta, blob, timer };
    return meta;
  };

  const run = async (job: RunningJob, request: ResolvedExportRequest, renderFn: RenderExportFn) => {
    let timeoutTimer: ReturnType<typeof setTimeout> | undefined;
    // A render that ignores its AbortSignal must not keep the caller (or the busy flag) forever.
    const deadline = new Promise<never>((_, reject) => {
      timeoutTimer = setTimeout(() => {
        job.reason = 'timeout';
        job.controller.abort();
        if (running === job) notifyRunning();
        reject(exportError('EXPORT_TIMEOUT', `Export aborted after ${limits.timeoutMs} ms.`));
      }, limits.timeoutMs);
    });
    const rendering = renderFn(
      request,
      (pct) => {
        const next = Math.max(0, Math.min(100, Math.round(pct)));
        if (next !== job.progress) {
          job.progress = next;
          if (running === job) notifyRunning();
        }
      },
      job.controller.signal,
    );
    // `running` (busy) is cleared only when the pipeline really let go, even if the caller was
    // already answered by the deadline or a cancel: a new export must not race the unwinding one.
    const settle = () => {
      if (running === job) {
        running = null;
        notifyRunning();
      }
    };
    void rendering.then(settle, settle);
    try {
      const out = await Promise.race([rendering, deadline]);
      if (job.reason === 'cancel') throw exportError('EXPORT_CANCELLED', 'Export cancelled by cancelExport().');
      if (!out) throw exportError('EXPORT_UNAVAILABLE', 'No render engine or canvas is mounted.');
      if (out.blob.size > limits.maxBytes) {
        throw exportError(
          'EXPORT_TOO_LARGE',
          `The export is ${out.blob.size} bytes, the limit is ${limits.maxBytes}: lower durationSec or fps.`,
        );
      }
      return store(job, request, out.blob, out.fileName);
    } catch (err) {
      if (job.reason === 'timeout') throw exportError('EXPORT_TIMEOUT', `Export aborted after ${limits.timeoutMs} ms.`);
      if (job.reason === 'cancel' || isAbortError(err)) {
        throw exportError('EXPORT_CANCELLED', 'Export cancelled by cancelExport().');
      }
      if (err instanceof Error && err.name === 'ExportBusyError') {
        throw exportError('EXPORT_BUSY', 'The Export Center is running an export: wait for it to finish.');
      }
      throw err;
    } finally {
      clearTimeout(timeoutTimer);
    }
  };

  return {
    start(format, rawOptions) {
      const request = parseAutomationExportOptions(format, rawOptions);
      if (running) {
        throw exportError(
          'EXPORT_BUSY',
          running.reason
            ? `Export ${running.exportId} (${running.format}) was stopped and is still unwinding: wait for it ` +
                'and poll getExportStatus(); if it never settles (browser pipeline hung), reload the tab.'
            : `Export ${running.exportId} (${running.format}) is still running: wait for it, ` +
                'poll getExportStatus() or call cancelExport().',
        );
      }
      if (pipelineBusy()) {
        throw exportError('EXPORT_BUSY', 'The Export Center is running an export: wait for it to finish.');
      }
      if (!render) throw exportError('EXPORT_UNAVAILABLE', 'This Studio build has no export pipeline attached.');
      // One result at a time: starting a new export frees the previous one.
      releaseReady();
      const job: RunningJob = {
        exportId: newId(),
        format,
        progress: 0,
        startedAt: now(),
        controller: new AbortController(),
        reason: null,
      };
      running = job;
      notifyRunning();
      return run(job, request, render);
    },
    status() {
      return {
        busy: running !== null || pipelineBusy(),
        running: running
          ? {
              exportId: running.exportId,
              format: running.format,
              progress: running.progress,
              startedAt: running.startedAt,
              aborting: running.reason !== null,
            }
          : null,
        ready: ready ? { ...ready.meta } : null,
        limits,
      };
    },
    readChunk(exportId, index) {
      if (typeof exportId !== 'string' || exportId.length === 0) {
        throw exportError('EXPORT_INVALID_OPTIONS', 'readExportChunk requires (exportId: string, index: integer).');
      }
      if (!ready || ready.meta.exportId !== exportId) {
        throw exportError(
          'EXPORT_NOT_FOUND',
          `No finished export with id ${exportId} (released, expired or replaced).`,
        );
      }
      const { meta, blob } = ready;
      if (typeof index !== 'number' || !Number.isInteger(index) || index < 0 || index >= meta.chunkCount) {
        throw exportError('EXPORT_INVALID_OPTIONS', `index must be an integer between 0 and ${meta.chunkCount - 1}.`);
      }
      const start = index * meta.chunkBytes;
      const slice = blob.slice(start, Math.min(blob.size, start + meta.chunkBytes));
      return slice.arrayBuffer().then((buf) => {
        const bytes = new Uint8Array(buf);
        return {
          exportId,
          index,
          chunkCount: meta.chunkCount,
          bytes: bytes.length,
          base64: bytesToBase64(bytes),
        };
      });
    },
    cancel: cancelRunning,
    release(exportId) {
      if (exportId !== undefined && (typeof exportId !== 'string' || ready?.meta.exportId !== exportId)) return false;
      return releaseReady();
    },
    dispose() {
      if (running) {
        running.reason = 'cancel';
        running.controller.abort();
      }
      onRunningChange?.(null, null);
      releaseReady();
    },
  };
}
