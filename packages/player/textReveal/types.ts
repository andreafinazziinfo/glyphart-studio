/**
 * Text / glyph reveal animations (Piano v10 F5).
 *
 * Every preset is a PURE function `(glyphs, ctx) -> GlyphFrame[]`: no clock, no DOM, no Math.random.
 * Randomness comes from `hash32(seed, ...)`, so the same (text, t, params) always gives the same frame.
 */

export const TEXT_REVEAL_PRESET_IDS = [
  'typewriter',
  'blink_cursor',
  'scramble',
  'decode',
  'shuffle_in',
  'wave',
  'cascade',
  'slide_in',
  'rain_in',
  'fade_glyph',
  'flicker_on',
  'zoom_pop',
  'glitch',
] as const;

export type TextRevealPresetId = (typeof TEXT_REVEAL_PRESET_IDS)[number];

/** What to draw for one glyph slot. Offsets are in em (font size) units, scale is 1 = natural. */
export interface GlyphFrame {
  char: string;
  /** 0 = hidden, 1 = fully visible. */
  alpha: number;
  dx: number;
  dy: number;
  scale: number;
  /** Layout slot to draw in (defaults to the glyph's own index); only the cursor of `blink_cursor` sets it. */
  slot?: number;
}

export interface TextRevealParams {
  /** Seconds the reveal itself takes (0.2 .. 20). */
  duration: number;
  /** Integer seed: same seed, same random choices. */
  seed: number;
  /** Replay the reveal forever (with a short hold on the final text between cycles). */
  loop: boolean;
  /** `prefers-reduced-motion`: always the final text, no motion. */
  reducedMotion?: boolean;
}

export const DEFAULT_TEXT_REVEAL_PARAMS: TextRevealParams = {
  duration: 2,
  seed: 1,
  loop: false,
};

export const TEXT_REVEAL_LIMITS = {
  minDuration: 0.2,
  maxDuration: 20,
  maxSeed: 999999,
  /** Seconds the final text stays on screen between two loop cycles. */
  loopHold: 1,
} as const;
