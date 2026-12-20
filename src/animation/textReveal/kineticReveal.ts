import type { StudioConfig } from '../../types/studio';
import { evaluateTextReveal, isRevealComplete, isTextRevealPresetId, normalizeTextRevealParams } from './index';
import type { GlyphFrame, TextRevealParams } from './types';

/** The text the kinetic-text scene actually draws (trimmed, 24 glyphs max, "GLYPHART" when empty). */
export function resolveKineticLabel(text: string): string {
  return (text.trim() || 'GLYPHART').slice(0, 24);
}

type RevealConfig = Pick<
  StudioConfig,
  'kineticText' | 'kineticReveal' | 'kineticRevealDuration' | 'kineticRevealSeed' | 'kineticRevealLoop'
>;

/** True when the kinetic text is on screen (base scene or an enabled layer / overlay). */
export function usesKineticText(cfg: Pick<StudioConfig, 'scene' | 'layers' | 'overlay'>): boolean {
  if (cfg.scene === 'kinetic_text') return true;
  if (cfg.layers && cfg.layers.length > 0) {
    return cfg.layers.some((layer) => layer.enabled && layer.scene === 'kinetic_text');
  }
  return Boolean(cfg.overlay?.enabled && cfg.overlay.scene === 'kinetic_text');
}

/** Params of the configured reveal (defaults for absent fields); `reducedMotion` is the caller's choice. */
export function kineticRevealParams(cfg: RevealConfig, reducedMotion = false): TextRevealParams {
  return normalizeTextRevealParams({
    duration: cfg.kineticRevealDuration,
    seed: cfg.kineticRevealSeed,
    loop: cfg.kineticRevealLoop,
    reducedMotion,
  });
}

/** True when `cfg` asks for a text reveal (a valid preset id). */
export function hasKineticReveal(cfg: Pick<StudioConfig, 'kineticReveal'>): boolean {
  return isTextRevealPresetId(cfg.kineticReveal);
}

/**
 * Glyph frames of the configured reveal at time `t`, or null when the config has no reveal.
 * Live playback and every offline export call this with the same arguments, so they agree frame by frame.
 */
export function kineticRevealFrames(cfg: RevealConfig, t: number, reducedMotion = false): GlyphFrame[] | null {
  if (!isTextRevealPresetId(cfg.kineticReveal)) return null;
  return evaluateTextReveal(
    cfg.kineticReveal,
    resolveKineticLabel(cfg.kineticText ?? ''),
    t,
    kineticRevealParams(cfg, reducedMotion)
  );
}

/** True once a non-looping reveal (or reduced motion) has nothing left to animate at time `t`. */
export function kineticRevealSettled(cfg: RevealConfig, t: number, reducedMotion = false): boolean {
  const params = kineticRevealParams(cfg, reducedMotion);
  return (reducedMotion || !params.loop) && isRevealComplete(t, params);
}
