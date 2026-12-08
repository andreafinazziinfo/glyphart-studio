/**
 * Characterization of the three code generators (buildExportConfig feeds all of them), recorded on the
 * unrefactored code (Piano v9 M5): sha256 + length of each generated source for a matrix of configs.
 * The snapshot must never be updated by a refactor.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../data/presets';
import type { StudioConfig } from '../types/studio';
import { generateHtmlExport, generateReactExport, generateWebComponentEmbed } from '../utils/codeExporter';

const base = (): StudioConfig => ({
  ...DEFAULT_CONFIG,
  colors: [...DEFAULT_CONFIG.colors] as StudioConfig['colors'],
  layers: [],
});
const withLayers = (layers: unknown): Partial<StudioConfig> => ({ layers: layers as StudioConfig['layers'] });

const CASES: Record<string, Partial<StudioConfig>> = {
  default: {},
  customRamp: { rampId: 'custom', customRamp: ' .:-=+*#%@abcdefghijklmnopqrstuvwxyz' } as Partial<StudioConfig>,
  customRampEmpty: { rampId: 'custom', customRamp: '' } as Partial<StudioConfig>,
  noRenderStyle: { renderStyle: undefined } as Partial<StudioConfig>,
  emptyKinetic: { kineticText: '' },
  kinetic: { kineticText: 'Hello <b>"x"</b>' },
  unknownFont: { fontId: 'nope' } as unknown as Partial<StudioConfig>,
  sourceColor: { colorMode: 'source' } as Partial<StudioConfig>,
  mirrors: { mirrorX: true, mirrorY: true, edgeDetection: true, dithering: true, invert: true, ansiBg: true },
  embedFlags: { embedAutoPause: true, embedScrollReactive: true, embedHoverBoost: true },
  loopShort: { seamlessLoop: true, loopDuration: 1 },
  loopZero: { seamlessLoop: true, loopDuration: 0 },
  loopLong: { seamlessLoop: true, loopDuration: 12 },
  customShader: {
    customShader: { enabled: true, code: 'void mainImage(out vec4 c, in vec2 p){ c = vec4(1.0); }' },
  } as unknown as Partial<StudioConfig>,
  customShaderBlank: { customShader: { enabled: true, code: '   ' } } as unknown as Partial<StudioConfig>,
  customShaderDisabled: { customShader: { enabled: false, code: 'x' } } as unknown as Partial<StudioConfig>,
  overlayBare: { overlay: { enabled: true } } as unknown as Partial<StudioConfig>,
  overlayFull: {
    overlay: { enabled: true, scene: 'ribbons', blendMode: 'screen', opacity: 0.2, scale: 2, speed: 3 },
  } as unknown as Partial<StudioConfig>,
  overlayDisabled: { overlay: { enabled: false } } as unknown as Partial<StudioConfig>,
  layersNotArray: withLayers('nope'),
  layersBare: withLayers([{}, { id: 'a', name: 'N', enabled: true }]),
  layersBadNumbers: withLayers([
    { enabled: true, opacity: Number.NaN, scale: Number.POSITIVE_INFINITY, speed: 'x' },
    { enabled: true, opacity: 5, scale: 0, speed: 0 },
    { enabled: true, opacity: -2, scale: -1, speed: -1 },
  ]),
  layersSolo: withLayers([
    { id: 'a', enabled: true, solo: true, scene: 'ribbons', blendMode: 'add', opacity: 0.5, scale: 1, speed: 1 },
    { id: 'b', enabled: true, solo: false },
    { id: 'c', enabled: false, solo: true },
  ]),
  layersMany: withLayers(Array.from({ length: 8 }, (_, i) => ({ id: `l${i}`, enabled: true, opacity: i / 10 }))),
  layersWithOverlay: {
    ...withLayers([{ id: 'a', enabled: false }]),
    overlay: { enabled: true },
  } as unknown as Partial<StudioConfig>,
};

async function digest(s: string) {
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  const sha256 = Array.from(new Uint8Array(bytes), (b) => b.toString(16).padStart(2, '0')).join('');
  return { len: s.length, sha256 };
}

describe('code exporters (characterization)', () => {
  it('produces byte-identical output for every config', async () => {
    const out: Record<string, unknown> = {};
    for (const [name, patch] of Object.entries(CASES)) {
      const cfg = { ...base(), ...patch } as StudioConfig;
      out[name] = {
        react: await digest(generateReactExport(cfg)),
        html: await digest(generateHtmlExport(cfg)),
        webComponent: await digest(generateWebComponentEmbed(cfg)),
      };
    }
    expect(out).toMatchSnapshot();
  });
});
