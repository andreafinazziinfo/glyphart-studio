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
  maxSide: DEPTH_LIMITS.maxMapSide,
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
 * The only chunks a depth map may carry, with their largest legal length. Everything else is refused: the
 * compressed ones (`iCCP`, `zTXt`, `iTXt`) are decompression bombs the pixel cap does not see, `eXIf` can
 * rotate the picture, `acTL` / `fcTL` / `fdAT` animate it. The ancillary ones kept here are fixed-size
 * numbers, plus uncompressed `tEXt`, which common writers (matplotlib, ImageMagick) always add.
 */
const PNG_CHUNK_MAX_BYTES: ReadonlyMap<string, number> = new Map([
  ['PLTE', 768],
  ['IDAT', Infinity], // bounded by the size cap of the whole file
  ['IEND', 0],
  ['tRNS', 256],
  ['gAMA', 4],
  ['cHRM', 32],
  ['sRGB', 1],
  ['sBIT', 4],
  ['bKGD', 6],
  ['pHYs', 9],
  ['tIME', 7],
  ['tEXt', 4096],
]);
/** Every byte on disk of the chunk header (length + type) and CRC, which the decoder pays for too. */
const PNG_CHUNK_OVERHEAD_BYTES = 12;
/** All chunks other than IHDR, PLTE, IDAT and IEND together, overhead included: one full `tEXt` fits. */
const MAX_PNG_ANCILLARY_BYTES = 4096 + PNG_CHUNK_OVERHEAD_BYTES;
/**
 * Chunks of any kind after the header. Real writers use 8 KiB IDATs (~90 for the largest accepted file);
 * 58,000 empty chunks fit the byte cap but would only cost parsing and decoder time.
 */
const MAX_PNG_CHUNKS = 1024;

const invalidPng = (why: string) => depthError('DEPTH_INVALID_IMAGE', `Not a valid PNG: ${why}.`);

/** Size declared by the header chunk (`body` = offset of its data). */
function readIhdr(bytes: Uint8Array, view: DataView, type: string, length: number, body: number) {
  if (type !== 'IHDR' || length !== 13) throw invalidPng('missing header');
  const depths = PNG_BIT_DEPTHS[bytes[body + 9]];
  if (!depths?.includes(bytes[body + 8]) || bytes[body + 10] !== 0 || bytes[body + 11] !== 0 || bytes[body + 12] > 1) {
    throw invalidPng('unsupported header');
  }
  return { width: view.getUint32(body), height: view.getUint32(body + 4), colorType: bytes[body + 9] };
}

/** Reason a chunk type is not in the allowlist. A second IHDR gets its own text, not the metadata one. */
function notAccepted(type: string): Error {
  if (type === 'IHDR') return invalidPng('more than one IHDR header');
  // The type is echoed only when it is four letters.
  const name = /^[A-Za-z]{4}$/.test(type) ? ` ${type}` : '';
  return invalidPng(`chunk${name} not accepted, save it again without colour profile and metadata`);
}

/** Order and content rules of the chunks the decoder would otherwise be left to judge (PNG spec 11.2). */
function checkStructure(type: string, length: number, seen: ReadonlySet<string>, previous: string, colorType: number): void {
  if (type === 'IDAT') {
    if (seen.has('IDAT') && previous !== 'IDAT') throw invalidPng('split image data');
    if (colorType === 3 && !seen.has('PLTE')) throw invalidPng('indexed colour without palette');
  } else if (type === 'PLTE') {
    if (seen.has('PLTE') || seen.has('IDAT')) throw invalidPng('misplaced palette');
    if (length === 0 || length % 3 !== 0) throw invalidPng('palette length is not a multiple of 3');
  } else if (type === 'IEND') {
    if (!seen.has('IDAT')) throw invalidPng('no image data');
  } else if (type === 'tRNS' && (seen.has('tRNS') || seen.has('IDAT'))) {
    throw invalidPng('misplaced transparency');
  }
}

/** Rules for every chunk after the header; the returned function throws on the first violation. */
function createChunkRules(colorType: number): (type: string, length: number) => void {
  let ancillary = 0;
  let count = 0;
  let previous = '';
  const seen = new Set<string>();
  return (type, length) => {
    count += 1;
    if (count > MAX_PNG_CHUNKS) throw invalidPng('too many chunks');
    const max = PNG_CHUNK_MAX_BYTES.get(type);
    if (max === undefined) throw notAccepted(type);
    if (length > max) throw invalidPng(`oversized ${type} chunk`);
    checkStructure(type, length, seen, previous, colorType);
    if (type !== 'IDAT' && type !== 'PLTE' && type !== 'IEND') {
      ancillary += length + PNG_CHUNK_OVERHEAD_BYTES;
      if (ancillary > MAX_PNG_ANCILLARY_BYTES) throw invalidPng('too much metadata');
    }
    seen.add(type);
    previous = type;
  };
}

/**
 * Walks the chunk list without inflating anything: signature, exactly one legal IHDR and first, only
 * allowlisted and bounded chunks, one run of IDAT, at most one PLTE and before it, IEND as the very last
 * bytes (no appended payload). Returns the declared size.
 */
function readPngHeader(bytes: Uint8Array): { width: number; height: number } {
  if (bytes.length < 8 || PNG_SIGNATURE.some((b, i) => bytes[i] !== b)) throw invalidPng('wrong signature');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let checkChunk: ((type: string, length: number) => void) | null = null;
  let size: { width: number; height: number } | null = null;
  let offset = 8;
  while (offset + 12 <= bytes.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(...bytes.subarray(offset + 4, offset + 8));
    const body = offset + 8;
    const next = body + length + 4;
    if (next > bytes.length) throw invalidPng('truncated chunk');
    if (size && checkChunk) {
      checkChunk(type, length);
      if (type === 'IEND') {
        if (next !== bytes.length) throw invalidPng('data after the end');
        return size;
      }
    } else {
      const header = readIhdr(bytes, view, type, length, body);
      size = { width: header.width, height: header.height };
      checkChunk = createChunkRules(header.colorType);
    }
    offset = next;
  }
  throw invalidPng('missing end');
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
