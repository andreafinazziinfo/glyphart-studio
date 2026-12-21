import { bounceOffset, clamp01, easeOutBack, easeOutCubic, rand01, span } from './math';
import type { GlyphFrame, TextRevealPresetId } from './types';

/** Input every preset receives. `p` is progress 0..1 (never 1 here: the final text is short-circuited). */
export interface RevealContext {
  chars: readonly string[];
  p: number;
  /** Seconds since the start of the current cycle (drives oscillations and random-glyph churn). */
  tSec: number;
  seed: number;
}

type Preset = (ctx: RevealContext) => GlyphFrame[];

const NOISE_CHARS = '!<>-_\\/[]{}=+*^?#@%&$0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const CURSOR = '\u2588';

export function isBlank(ch: string): boolean {
  return ch.trim() === '';
}

function noiseChar(seed: number, index: number, bucket: number): string {
  return NOISE_CHARS[Math.floor(rand01(seed, index, bucket) * NOISE_CHARS.length)];
}

function shown(char: string, alpha = 1): GlyphFrame {
  return { char, alpha, dx: 0, dy: 0, scale: 1 };
}

function hidden(char: string): GlyphFrame {
  return { char, alpha: 0, dx: 0, dy: 0, scale: 1 };
}

/** Local 0..1 progress of glyph `i` when glyphs start one after the other and each takes `win` of the cycle. */
function staggered(p: number, i: number, n: number, win = 0.4): number {
  const start = n > 1 ? (i / n) * (1 - win) : 0;
  return span(p, start, start + win);
}

function typewriterCount(p: number, n: number): number {
  return Math.min(n, Math.floor(p * (n + 1)));
}

const typewriter: Preset = ({ chars, p }) => {
  const count = typewriterCount(p, chars.length);
  return chars.map((ch, i) => (i < count ? shown(ch) : hidden(ch)));
};

const blinkCursor: Preset = (ctx) => {
  const frames = typewriter(ctx);
  const count = typewriterCount(ctx.p, ctx.chars.length);
  const on = Math.floor(ctx.tSec * 2.5) % 2 === 0;
  frames.push({ char: CURSOR, alpha: on ? 1 : 0, dx: 0, dy: 0, scale: 1, slot: count });
  return frames;
};

const scramble: Preset = ({ chars, p, tSec, seed }) => {
  const n = chars.length;
  const bucket = Math.floor(tSec * 24);
  return chars.map((ch, i) => {
    if (isBlank(ch)) return shown(ch);
    const threshold = (i / n) * 0.8 + rand01(seed, i, 7) * 0.2;
    return p >= threshold ? shown(ch) : shown(noiseChar(seed, i, bucket));
  });
};

const decode: Preset = ({ chars, p, tSec, seed }) => {
  const bucket = Math.floor(tSec * 18);
  return chars.map((ch, i) => {
    if (isBlank(ch)) return shown(ch);
    const threshold = rand01(seed, i, 11) * 0.8;
    if (p >= threshold + 0.08) return shown(ch);
    if (p >= threshold) return shown(ch, 0.75);
    return shown(noiseChar(seed, i, bucket), 0.5);
  });
};

/** Deterministic permutation of 0..n-1 (sort by hash), different for each `salt`. */
function permutation(n: number, seed: number, salt: number): number[] {
  return Array.from({ length: n }, (_, i) => i).sort(
    (a, b) => rand01(seed, a, salt) - rand01(seed, b, salt) || a - b
  );
}

const shuffleIn: Preset = ({ chars, p, tSec, seed }) => {
  const bucket = Math.floor(tSec * 8);
  const open: number[] = [];
  chars.forEach((_, i) => {
    if (p < rand01(seed, i, 13) * 0.75) open.push(i);
  });
  // The glyphs that have not settled yet swap places among themselves (a true permutation).
  const order = permutation(open.length, seed, bucket + 101);
  const swapped = new Map<number, string>();
  open.forEach((slot, k) => swapped.set(slot, chars[open[order[k]]]));
  return chars.map((ch, i) => (swapped.has(i) ? shown(swapped.get(i)!, 0.8) : shown(ch)));
};

const wave: Preset = ({ chars, p, tSec }) => {
  const n = chars.length;
  const amp = 0.28 * (1 - easeOutCubic(p));
  return chars.map((ch, i) => {
    const u = staggered(p, i, n, 0.3);
    return {
      char: ch,
      alpha: u > 0 ? 1 : 0,
      dx: 0,
      dy: Math.sin(tSec * 7 - i * 0.7) * amp,
      scale: 1,
    };
  });
};

const cascade: Preset = ({ chars, p }) => {
  const n = chars.length;
  return chars.map((ch, i) => {
    const e = easeOutCubic(staggered(p, i, n));
    return { char: ch, alpha: e, dx: 0, dy: (1 - e) * 0.9, scale: 1 };
  });
};

const slideIn: Preset = ({ chars, p }) => {
  const n = chars.length;
  return chars.map((ch, i) => {
    const e = easeOutCubic(staggered(p, i, n));
    return { char: ch, alpha: clamp01(e * 2), dx: -(1 - e) * 1.6, dy: 0, scale: 1 };
  });
};

const rainIn: Preset = ({ chars, p, seed }) =>
  chars.map((ch, i) => {
    const delay = rand01(seed, i, 17) * 0.45;
    const u = span(p, delay, delay + 0.55);
    return { char: ch, alpha: u > 0 ? 1 : 0, dx: 0, dy: -3 * bounceOffset(u), scale: 1 };
  });

const fadeGlyph: Preset = ({ chars, p, seed }) =>
  chars.map((ch, i) => {
    const start = rand01(seed, i, 19) * 0.7;
    return shown(ch, span(p, start, start + 0.3));
  });

const flickerOn: Preset = ({ chars, p, tSec, seed }) => {
  const bucket = Math.floor(tSec * 30);
  return chars.map((ch, i) => {
    const start = rand01(seed, i, 23) * 0.65;
    if (p < start) return hidden(ch);
    if (p >= start + 0.3) return shown(ch);
    return shown(ch, rand01(seed, i, bucket + 1000) > 0.5 ? 1 : 0.15);
  });
};

const zoomPop: Preset = ({ chars, p }) => {
  const n = chars.length;
  return chars.map((ch, i) => {
    const u = staggered(p, i, n, 0.35);
    return {
      char: ch,
      alpha: clamp01(u * 3),
      dx: 0,
      dy: 0,
      scale: u > 0 ? 1 + (1 - easeOutBack(u)) * 2 : 1,
    };
  });
};

const glitch: Preset = ({ chars, p, tSec, seed }) => {
  const bucket = Math.floor(tSec * 15);
  const chaos = 1 - p;
  return chars.map((ch, i) => {
    if (isBlank(ch)) return shown(ch);
    const roll = rand01(seed, i, bucket + 2000);
    if (roll < chaos * 0.35) return hidden(ch);
    const swapped = rand01(seed, i, bucket + 3000) < chaos * 0.5 ? noiseChar(seed, i, bucket) : ch;
    return {
      char: swapped,
      alpha: 1,
      dx: (rand01(seed, i, bucket + 4000) - 0.5) * 0.5 * chaos,
      dy: (rand01(seed, i, bucket + 5000) - 0.5) * 0.2 * chaos,
      scale: 1,
    };
  });
};

export const TEXT_REVEAL_PRESETS: Record<TextRevealPresetId, Preset> = {
  typewriter,
  blink_cursor: blinkCursor,
  scramble,
  decode,
  shuffle_in: shuffleIn,
  wave,
  cascade,
  slide_in: slideIn,
  rain_in: rainIn,
  fade_glyph: fadeGlyph,
  flicker_on: flickerOn,
  zoom_pop: zoomPop,
  glitch,
};
