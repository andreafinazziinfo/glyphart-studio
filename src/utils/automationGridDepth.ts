/**
 * Validation layer of the API 5.8.0 methods `captureCellGridJson`, `setDepthMap` and `getDepthStatus`
 * (ADR-030). Every caller is untrusted (postMessage, live relay, MCP clients, Copilot), so nothing here
 * reaches the engine or the image decoder before its type, size and dimensions were checked. Pure: no
 * DOM, no network, no eval.
 */
import { DEPTH_LIMITS, type DepthKind, type DepthMotionId } from '../depth/types';
import { AUTOMATION_EXPORT_LIMITS, exportError } from './automationExport';

// ---- captureCellGridJson ------------------------------------------------------------------------

/** `frame` / `fps` share the caps of the video exports: frame N here is frame N of an export at that fps. */
export const CELL_CAPTURE_LIMITS = Object.freeze({
  maxFrame: AUTOMATION_EXPORT_LIMITS.maxFrames - 1,
  maxTimeSec: AUTOMATION_EXPORT_LIMITS.maxDurationSec,
  minFps: AUTOMATION_EXPORT_LIMITS.minFps,
  maxFps: AUTOMATION_EXPORT_LIMITS.maxFps,
  defaultFps: AUTOMATION_EXPORT_LIMITS.defaultFps,
  /** Rendering budget of a timeline frame: under the relay's 30 s cap for non-export calls. */
  timeoutMs: 25_000,
  /** UTF-16 length of the JSON. The engine caps the grid at 140x80 (~250 kB); this only guards a regression. */
  maxChars: 1024 * 1024,
});

export interface CellGridCaptureOptions {
  /** 0-based timeline frame. Omitted: the frame on screen. */
  frame?: number;
  /** Frame rate `frame` is counted at (default 24). Only valid together with `frame`. */
  fps?: number;
}

export interface CellGridFrameRequest {
  frame: number;
  fps: number;
  /** Wall-clock budget of the render. */
  timeoutMs: number;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function intInRange(value: unknown, min: number, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
}

/** Null = the current frame. Throws `[EXPORT_INVALID_OPTIONS]` on anything outside the schema. */
export function parseCellGridCaptureOptions(raw: unknown): CellGridFrameRequest | null {
  const L = CELL_CAPTURE_LIMITS;
  if (raw === undefined) return null;
  const invalid = (message: string) => exportError('EXPORT_INVALID_OPTIONS', message);
  if (!isPlainObject(raw)) throw invalid('options must be an object: { frame?, fps? }.');
  for (const key of Object.keys(raw)) {
    if (key !== 'frame' && key !== 'fps') throw invalid('Unknown option: only { frame?, fps? } are accepted.');
  }
  const frame = Object.hasOwn(raw, 'frame') ? raw.frame : undefined;
  const fps = Object.hasOwn(raw, 'fps') ? raw.fps : undefined;
  if (frame === undefined) {
    if (fps !== undefined) throw invalid('fps is only valid together with frame.');
    return null;
  }
  if (!intInRange(frame, 0, L.maxFrame)) throw invalid(`frame must be an integer between 0 and ${L.maxFrame}.`);
  const rate = fps === undefined ? L.defaultFps : fps;
  if (!intInRange(rate, L.minFps, L.maxFps)) {
    throw invalid(`fps must be an integer between ${L.minFps} and ${L.maxFps}.`);
  }
  if ((frame + 1) / rate > L.maxTimeSec) {
    throw invalid(`frame ${frame} at ${rate} fps is past the ${L.maxTimeSec} s limit.`);
  }
  return { frame, fps: rate, timeoutMs: L.timeoutMs };
}

/** Last check before the grid leaves the tab. An empty capture (no engine, no frame) becomes null. */
export function boundedCellGridJson(json: string | null): string | null {
  if (!json) return null;
  if (json.length > CELL_CAPTURE_LIMITS.maxChars) {
    throw exportError('EXPORT_TOO_LARGE', `The cell grid is larger than ${CELL_CAPTURE_LIMITS.maxChars} characters.`);
  }
  return json;
}

/** Gives the errors of the shared export pipeline the stable codes remote callers match on. */
export function toCellCaptureError(err: unknown): Error {
  if (err instanceof Error && err.name === 'ExportBusyError') {
    return exportError('EXPORT_BUSY', 'An export is in progress: wait for it to finish.');
  }
  if (err instanceof Error && err.name === 'ExportTimeoutError') {
    return exportError('EXPORT_TIMEOUT', `${err.message} Ask for an earlier frame.`);
  }
  return err instanceof Error ? err : new Error(String(err));
}

// ---- setDepthMap / getDepthStatus ----------------------------------------------------------------

export const DEPTH_MAP_INPUT_LIMITS = Object.freeze({
  /**
   * Decoded PNG bytes. 700 KiB is ~934 KiB of base64, so the call fits the relay's 1 MB HTTP body; an 8-bit
   * grayscale map at the working size (768 px) is at most ~576 KiB even uncompressed.
   */
  maxBytes: 700 * 1024,
  /** Declared width / height. Read from the header before any decoding (decompression bombs). */
  maxSide: 2048,
  mimeType: 'image/png',
  /** Budget for the browser decoder, so a stuck decode cannot hold the one-at-a-time slot. */
  decodeTimeoutMs: 8_000,
});

const MAX_BASE64_CHARS = Math.ceil(DEPTH_MAP_INPUT_LIMITS.maxBytes / 3) * 4;
const PNG_DATA_URL_PREFIX = 'data:image/png;base64,';

export type DepthErrorCode =
  | 'DEPTH_INVALID_IMAGE'
  | 'DEPTH_TOO_LARGE'
  | 'DEPTH_NO_SOURCE'
  | 'DEPTH_ASPECT_MISMATCH'
  | 'DEPTH_DECODE_FAILED'
  | 'DEPTH_SOURCE_CHANGED'
  | 'DEPTH_BUSY'
  | 'DEPTH_UNAVAILABLE';

export function depthError(code: DepthErrorCode, message: string): Error {
  const err = new Error(`[${code}] ${message}`);
  err.name = 'AutomationDepthError';
  return err;
}

/** A PNG whose container and header were checked; the pixels are still undecoded. */
export interface ValidatedPng {
  bytes: Uint8Array<ArrayBuffer>;
  width: number;
  height: number;
}

export interface AutomationDepthState {
  /** A still image is loaded as the media source (the only thing a depth map can apply to). */
  hasSource: boolean;
  /** Natural size of that image: a map needs the same aspect ratio. */
  source: { width: number; height: number } | null;
  /** `map` = user or API map, `heuristic` = built-in estimate, `none` = no image. */
  kind: DepthKind;
  /** True when the settings make the parallax run (still flat with prefers-reduced-motion). */
  active: boolean;
  depthParallax: number;
  depthMotion: DepthMotionId;
  depthInvert: boolean;
}

export interface AutomationDepthStatus extends AutomationDepthState {
  limits: { maxBytes: number; maxSide: number; mimeType: string; aspectTolerance: number };
}

export function toDepthStatus(state: AutomationDepthState): AutomationDepthStatus {
  const { maxBytes, maxSide, mimeType } = DEPTH_MAP_INPUT_LIMITS;
  return { ...state, limits: { maxBytes, maxSide, mimeType, aspectTolerance: DEPTH_LIMITS.aspectTolerance } };
}

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** Bit depths allowed per PNG colour type (PNG spec, table 11.1). */
const PNG_BIT_DEPTHS: Readonly<Record<number, readonly number[]>> = {
  0: [1, 2, 4, 8, 16],
  2: [8, 16],
  3: [1, 2, 4, 8],
  4: [8, 16],
  6: [8, 16],
};

/**
 * Walks the chunk list without inflating anything: signature, a legal IHDR first, bounded chunks, image
 * data, IEND as the very last bytes (no appended payload), no animation. Returns the declared size.
 */
function readPngHeader(bytes: Uint8Array): { width: number; height: number } {
  const bad = (why: string) => depthError('DEPTH_INVALID_IMAGE', `Not a valid PNG: ${why}.`);
  if (bytes.length < 8 || PNG_SIGNATURE.some((b, i) => bytes[i] !== b)) throw bad('wrong signature');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;
  let size: { width: number; height: number } | null = null;
  let hasData = false;
  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    const body = offset + 8;
    const next = body + length + 4;
    if (next > bytes.length) throw bad('truncated chunk');
    if (!size) {
      if (type !== 'IHDR' || length !== 13) throw bad('missing header');
      const depths = PNG_BIT_DEPTHS[bytes[body + 9]];
      if (!depths?.includes(bytes[body + 8]) || bytes[body + 10] !== 0 || bytes[body + 11] !== 0 || bytes[body + 12] > 1) {
        throw bad('unsupported header');
      }
      size = { width: view.getUint32(body), height: view.getUint32(body + 4) };
    } else if (type === 'IDAT') {
      hasData = true;
    } else if (type === 'acTL') {
      throw bad('animated PNG');
    } else if (type === 'IEND') {
      if (!hasData) throw bad('no image data');
      if (next !== bytes.length) throw bad('data after the end');
      return size;
    }
    offset = next;
  }
  throw bad('missing end');
}

/**
 * Untrusted string -> PNG bytes. Accepts exactly `data:image/png;base64,<...>` or the bare base64: any
 * other scheme (http, blob, file, SVG) is refused, so the call can never trigger a fetch. The length is
 * checked before the string is scanned or decoded.
 */
export function parseDepthMapInput(raw: unknown): ValidatedPng {
  const L = DEPTH_MAP_INPUT_LIMITS;
  if (typeof raw !== 'string') {
    throw depthError('DEPTH_INVALID_IMAGE', 'setDepthMap requires a PNG data URL / base64 string, or null to clear.');
  }
  const tooLarge = () => depthError('DEPTH_TOO_LARGE', `The depth map is larger than ${L.maxBytes} bytes.`);
  if (raw.length > MAX_BASE64_CHARS + PNG_DATA_URL_PREFIX.length) throw tooLarge();
  const base64 = raw.startsWith(PNG_DATA_URL_PREFIX) ? raw.slice(PNG_DATA_URL_PREFIX.length) : raw;
  if (base64.length > MAX_BASE64_CHARS) throw tooLarge();
  if (base64.length === 0 || base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw depthError('DEPTH_INVALID_IMAGE', 'Expected "data:image/png;base64,..." or plain base64 of a PNG.');
  }
  const binary = atob(base64);
  if (binary.length > L.maxBytes) throw tooLarge();
  const bytes = new Uint8Array(new ArrayBuffer(binary.length));
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  const { width, height } = readPngHeader(bytes);
  if (width < 1 || height < 1) throw depthError('DEPTH_INVALID_IMAGE', 'Not a valid PNG: empty image.');
  if (width > L.maxSide || height > L.maxSide) {
    throw depthError('DEPTH_TOO_LARGE', `The depth map is ${width}x${height}, the limit is ${L.maxSide} px per side.`);
  }
  return { bytes, width, height };
}
