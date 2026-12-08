import { logger } from './logger';

const log = logger.scope('export');

/**
 * Transparent-background exports (ADR-011): shared option type, format capability table,
 * WebM-alpha feature detection and the 1-bit GIF transparency indexer.
 */

/** Options accepted by the frame/export paths that can drop the background. */
export interface ExportFrameOptions {
  /** Background as alpha = 0 (glyph coverage and glow keep their alpha). Default: false (opaque, unchanged). */
  transparent?: boolean;
}

/** Narrows an untrusted automation argument (`{ transparent: true }`) to export options. */
export function parseExportFrameOptions(value: unknown): ExportFrameOptions | undefined {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
  const transparent = (value as { transparent?: unknown }).transparent;
  return transparent === true ? { transparent: true } : undefined;
}

/** WebCodecs codec strings probed for the WebM alpha export, best first. */
const WEBM_ALPHA_CANDIDATES = [
  { codec: 'vp9' as const, codecString: 'vp09.00.10.08' },
  { codec: 'vp8' as const, codecString: 'vp8' },
];

export type WebmAlphaCodec = (typeof WEBM_ALPHA_CANDIDATES)[number]['codec'];

/**
 * Native WebCodecs probe (no encoder chunk download): the first of VP9/VP8 the browser can encode,
 * or null. Used to enable the "WebM con alpha" button. The probe asks for a plain (opaque) config
 * on purpose: mediabunny encodes the alpha plane itself with a second encoder of the same codec and
 * stores it as WebM BlockAdditions, so browsers without native `alpha: 'keep'` (Chromium today)
 * still produce a transparent WebM.
 */
export async function probeWebmAlphaCodec(width = 640, height = 360): Promise<WebmAlphaCodec | null> {
  if (typeof VideoEncoder === 'undefined' || typeof VideoEncoder.isConfigSupported !== 'function') {
    return null;
  }
  const w = Math.max(2, width - (width % 2));
  const h = Math.max(2, height - (height % 2));
  for (const candidate of WEBM_ALPHA_CANDIDATES) {
    try {
      const res = await VideoEncoder.isConfigSupported({
        codec: candidate.codecString,
        width: w,
        height: h,
      });
      if (res.supported) return candidate.codec;
    } catch (err) {
      // A rejected probe is a normal "not supported" answer: try the next codec.
      log.debug(`WebM alpha probe rejected for ${candidate.codec}`, err);
    }
  }
  return null;
}

/** Alpha threshold of the 1-bit GIF transparency (straight alpha, 0..255). */
export const GIF_ALPHA_THRESHOLD = 128;

/**
 * Applies 1-bit transparency to an already palettised GIF frame: every pixel with straight alpha
 * below GIF_ALPHA_THRESHOLD gets `transparentIndex`. `index` is modified in place and returned.
 */
export function applyGifTransparency(
  rgba: Uint8Array | Uint8ClampedArray,
  index: Uint8Array,
  transparentIndex: number
): Uint8Array {
  for (let i = 0, p = 3; i < index.length; i++, p += 4) {
    if (rgba[p] < GIF_ALPHA_THRESHOLD) index[i] = transparentIndex;
  }
  return index;
}

/** Which export formats can carry transparency, and why not (Italian UI copy, TD-014). */
export const TRANSPARENCY_SUPPORT = {
  png: { supported: true },
  pngZip: { supported: true },
  svg: { supported: true },
  gif: { supported: true, note: 'Trasparenza a 1 bit: ogni pixel è pieno o trasparente (soglia alpha 50%).' },
  webm: { supported: true, note: 'VP9/VP8 con canale alpha (WebCodecs), se il browser codifica VP9 o VP8.' },
  mp4: {
    supported: false,
    note: 'MP4/H.264 non ha un canale alpha: per la trasparenza usa WebM con alpha, PNG Seq .ZIP o GIF.',
  },
} as const;
