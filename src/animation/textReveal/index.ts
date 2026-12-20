import { TEXT_REVEAL_PRESETS } from './presets';
import {
  DEFAULT_TEXT_REVEAL_PARAMS,
  TEXT_REVEAL_LIMITS,
  TEXT_REVEAL_PRESET_IDS,
  type GlyphFrame,
  type TextRevealParams,
  type TextRevealPresetId,
} from './types';

export * from './types';
export { TEXT_REVEAL_PRESETS } from './presets';

export function isTextRevealPresetId(v: unknown): v is TextRevealPresetId {
  return typeof v === 'string' && (TEXT_REVEAL_PRESET_IDS as readonly string[]).includes(v);
}

/** Clamps untrusted numbers into the supported ranges (NaN -> defaults). */
export function normalizeTextRevealParams(raw: Partial<TextRevealParams> | undefined): TextRevealParams {
  const d = DEFAULT_TEXT_REVEAL_PARAMS;
  const dur = typeof raw?.duration === 'number' && Number.isFinite(raw.duration) ? raw.duration : d.duration;
  const seed = typeof raw?.seed === 'number' && Number.isFinite(raw.seed) ? Math.trunc(raw.seed) : d.seed;
  return {
    duration: Math.min(TEXT_REVEAL_LIMITS.maxDuration, Math.max(TEXT_REVEAL_LIMITS.minDuration, dur)),
    seed: Math.min(TEXT_REVEAL_LIMITS.maxSeed, Math.max(0, seed)),
    loop: raw?.loop === true,
    reducedMotion: raw?.reducedMotion === true,
  };
}

/** The glyph frames of the finished text (what every reveal ends on, and what reduced motion shows). */
export function finalGlyphFrames(text: string): GlyphFrame[] {
  return Array.from(text).map((char) => ({ char, alpha: 1, dx: 0, dy: 0, scale: 1 }));
}

/** Progress (0..1) and seconds-in-cycle of time `t` for these params. */
export function revealCycle(t: number, params: TextRevealParams): { p: number; tSec: number } {
  const time = Number.isFinite(t) && t > 0 ? t : 0;
  const { duration, loop } = params;
  if (!loop) return { p: Math.min(1, time / duration), tSec: Math.min(time, duration) };
  const local = time % (duration + TEXT_REVEAL_LIMITS.loopHold);
  return { p: Math.min(1, local / duration), tSec: local };
}

/**
 * Per-glyph frames of `preset` for `text` at time `t` (seconds). Pure and deterministic.
 * Once progress reaches 1 (and with `reducedMotion`) the result is exactly the final text.
 */
export function evaluateTextReveal(
  preset: TextRevealPresetId,
  text: string,
  t: number,
  params: Partial<TextRevealParams> = {}
): GlyphFrame[] {
  const norm = normalizeTextRevealParams(params);
  if (norm.reducedMotion) return finalGlyphFrames(text);
  const { p, tSec } = revealCycle(t, norm);
  if (p >= 1) return finalGlyphFrames(text);
  return TEXT_REVEAL_PRESETS[preset]({ chars: Array.from(text), p, tSec, seed: norm.seed });
}

/** True when the frames equal the finished text (nothing to animate: callers can use the static path). */
export function isRevealComplete(t: number, params: Partial<TextRevealParams> = {}): boolean {
  const norm = normalizeTextRevealParams(params);
  return norm.reducedMotion === true || revealCycle(t, norm).p >= 1;
}
