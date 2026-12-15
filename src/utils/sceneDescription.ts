import { PALETTE_PRESETS, RENDER_STYLES, SCENES } from '../data/presets';
import { dataText } from '../i18n/dataText';
import { translate } from '../i18n/i18n';
import { getUiLocale, type UiLocale } from '../i18n/locale';
import type { StudioConfig } from '../types/studio';

/** Strength labels for the 0..1 VFX amounts (kept coarse on purpose: screen readers need gist, not numbers). */
function strength(v: number, locale: UiLocale): string {
  if (v >= 0.66) return translate(locale, 'scene.strong');
  if (v >= 0.33) return translate(locale, 'scene.medium');
  return translate(locale, 'scene.light');
}

function describeActiveEffects(config: StudioConfig, locale: UiLocale): string[] {
  const tr = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) =>
    translate(locale, key, params);
  const effects: string[] = [];
  if (config.bloom > 0.05) effects.push(tr('scene.bloom', { strength: strength(config.bloom, locale) }));
  if (config.glitch > 0.05) effects.push(tr('scene.glitch', { strength: strength(config.glitch, locale) }));
  if (config.rgbSplit > 0.05) effects.push(tr('scene.rgbSplit', { strength: strength(config.rgbSplit, locale) }));
  if (config.scanlines > 0.05) effects.push(tr('scene.scanlines'));
  if (config.trails > 0.05) effects.push(tr('scene.trails'));
  if (config.kaleidoscope >= 2) effects.push(tr('scene.kaleidoscope', { count: config.kaleidoscope }));
  if (config.invert) effects.push(tr('scene.invert'));
  return effects;
}

/**
 * Text alternative of the live GPU canvas (TD-024): a short sentence in the UI language (ADR-014) built from
 * the studio configuration. It is the `aria-describedby` target of the canvas and the lead paragraph of the
 * "Describe the scene" panel; the ASCII text frame itself is the long description.
 */
export function describeScene(config: StudioConfig, locale: UiLocale = getUiLocale()): string {
  const tr = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) => translate(locale, key, params);
  const scene = SCENES.find((s) => s.id === config.scene);
  const style = RENDER_STYLES.find((s) => s.id === config.renderStyle);
  const palette = PALETTE_PRESETS.find((p) => p.id === config.paletteId);
  const parts: string[] = [];

  parts.push(
    scene
      ? tr('scene.sceneWithDesc', { name: scene.name, description: dataText('scene', scene.id, 'description', scene.description, locale) })
      : tr('scene.scene', { name: config.scene })
  );
  parts.push(tr('scene.renderedAs', { style: style?.name ?? config.renderStyle, size: config.cellSize }));
  parts.push(
    config.colorMode === 'source'
      ? tr('scene.sourceColors')
      : tr('scene.palette', { name: palette?.name ?? tr('scene.customPalette') })
  );

  if (config.scene === 'kinetic_text' && config.kineticText.trim()) {
    parts.push(tr('scene.text', { text: config.kineticText.trim() }));
  }

  const effects = describeActiveEffects(config, locale);
  if (effects.length > 0) parts.push(tr('scene.effects', { list: effects.join(', ') }));

  if (config.layers.length > 1) parts.push(tr('scene.layers', { count: config.layers.length }));
  if (config.customShader.enabled) parts.push(tr('scene.shader'));
  parts.push(config.playing ? tr('scene.playing') : tr('scene.paused'));
  if (config.splitView) parts.push(tr('scene.split'));

  return `${parts.join('; ')}.`;
}
