import { PALETTE_PRESETS, RENDER_STYLES, SCENES } from '../data/presets';
import type { StudioConfig } from '../types/studio';

/** Strength labels for the 0..1 VFX amounts (kept coarse on purpose: screen readers need gist, not numbers). */
function strength(v: number): string {
  if (v >= 0.66) return 'forte';
  if (v >= 0.33) return 'media';
  return 'leggera';
}

/**
 * Text alternative of the live GPU canvas (TD-024): a short Italian sentence built from the studio
 * configuration. It is the `aria-describedby` target of the canvas and the lead paragraph of the
 * "Descrivi la scena" panel; the ASCII text frame itself is the long description.
 */
export function describeScene(config: StudioConfig): string {
  const scene = SCENES.find((s) => s.id === config.scene);
  const style = RENDER_STYLES.find((s) => s.id === config.renderStyle);
  const palette = PALETTE_PRESETS.find((p) => p.id === config.paletteId);
  const parts: string[] = [];

  parts.push(`Scena: ${scene?.name ?? config.scene}${scene ? `. ${scene.description}` : ''}`);
  parts.push(`Resa in ${style?.name ?? config.renderStyle}, celle da ${config.cellSize} pixel`);
  parts.push(
    config.colorMode === 'source'
      ? 'colori originali della sorgente'
      : `palette ${palette?.name ?? 'personalizzata'}`
  );

  if (config.scene === 'kinetic_text' && config.kineticText.trim()) {
    parts.push(`testo mostrato: ${config.kineticText.trim()}`);
  }

  const effects: string[] = [];
  if (config.bloom > 0.05) effects.push(`bagliore ${strength(config.bloom)}`);
  if (config.glitch > 0.05) effects.push(`glitch ${strength(config.glitch)}`);
  if (config.rgbSplit > 0.05) effects.push(`separazione RGB ${strength(config.rgbSplit)}`);
  if (config.scanlines > 0.05) effects.push('linee di scansione CRT');
  if (config.trails > 0.05) effects.push('scie di movimento');
  if (config.kaleidoscope >= 2) effects.push(`caleidoscopio a ${config.kaleidoscope} segmenti`);
  if (config.invert) effects.push('luminanza invertita');
  if (effects.length > 0) parts.push(`effetti: ${effects.join(', ')}`);

  if (config.layers.length > 1) parts.push(`${config.layers.length} livelli sovrapposti`);
  if (config.customShader.enabled) parts.push('shader GLSL personalizzato attivo');
  parts.push(config.playing ? 'animazione in riproduzione' : 'animazione in pausa');
  if (config.splitView) parts.push('vista divisa originale e ASCII');

  return `${parts.join('; ')}.`;
}
