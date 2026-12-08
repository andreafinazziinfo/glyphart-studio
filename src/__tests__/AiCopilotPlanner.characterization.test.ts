import { describe, expect, it, vi } from 'vitest';
import { executeAllowlistedAction, planOfflinePromptActions } from '../components/AiCopilotDrawer';
import { ALLOWED_RPC_METHODS, type GlyphArtPublicApi } from '../utils/aiAutomationApi';

/**
 * Characterization of the offline Copilot planner and the allowlisted executor (Piano v9 M5, TD-042).
 * Recorded on the code BEFORE the complexity split: the snapshots must never be updated by the refactor.
 * Long strings (GLSL presets) are replaced by a length + head marker so the snapshot stays readable
 * while still catching any change to the preset that is selected.
 */
function mask(value: unknown): unknown {
  if (typeof value === 'string') {
    return value.length > 160 ? `<str len=${value.length} head=${JSON.stringify(value.slice(0, 40))}>` : value;
  }
  if (Array.isArray(value)) return value.map(mask);
  if (value && typeof value === 'object') {
    return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([k, v]) => [k, mask(v)]));
  }
  return value;
}

const PROMPTS = [
  '',
  '   ',
  'reset',
  'Ripristina tutto',
  'clear all',
  'pulisci tutto adesso',
  'resetting is not a reset',
  'stile braille',
  'puntini braille con dots',
  'halftone retino',
  'stampa halftone',
  'pixel 8bit arcade',
  'mosaico gameboy',
  'atkinson dithering',
  'macintosh noir',
  'ascii hd64',
  'terminale verde',
  'viola ultraviolet',
  'oro fuoco lava',
  'verde emerald',
  'ghiaccio chrome blu',
  'rosa neon synthwave',
  'argento silver mono',
  'rosso crimson',
  'arcobaleno multicolor',
  'bloom glow',
  'glitch vhs',
  'crt scanlines retro',
  'scie trails fosforo',
  'caleidoscopio mandala',
  'loop seamless',
  'veloce turbo',
  'lento zen',
  'audio musica beat',
  'cyber',
  'cyberpunk viola',
  'cyberpunk bloom glitch',
  'matrix',
  'pioggia digitale verde',
  'matrix rain con audio',
  'shader plasma arcobaleno',
  'glsl plasma',
  'shader tunnel',
  'warp tunnel bloom',
  'glsl custom',
  'shader lupo',
  'lupo',
  'wolf cyberpunk bloom',
  'drago rosso',
  'teschio glitch',
  'farfalla',
  'medusa neon',
  'squalo shark',
  'saturno pianeta',
  'dna elica',
  'razzo spazio',
  'cristallo prisma',
  'occhio scanner',
  'cuore heart',
  'busto marmo',
  'bonsai tree',
  'drone mech',
  'umanoide android',
  'testo "CIAO"',
  'scritta: MONDO con stile retro',
  'text brand: ACME with glow',
  'testo 3D "HELLO"',
  '3d text WORLD',
  'titolo extrude kinetic',
  'testo 3d lupo',
  'ribbons nastri',
  'onda wave',
  'torus sdf',
  'fluid swirl',
  'aurora',
  'topo mappa',
  'nebula plasma',
  '2 layer',
  '3 layer aurora',
  '5 layer',
  '9 layer',
  'multilayer',
  'multi-layer viola',
  'keyframe',
  'animazione timeline bloom',
  'timeline con testo "UNO"',
  'vaporwave',
  'blackhole',
  'buco nero',
  'qwerty asdf',
  'lupo con bloom viola e stile braille',
  'glitch crt loop veloce audio',
  'matrix 3 layer keyframe lupo',
];

const ARG_CASES: Record<string, unknown[][]> = {
  listCapabilities: [[]],
  getState: [[]],
  setConfig: [[{ bloom: 1 }], [], [null]],
  setWorkspace: [['paint'], []],
  applyTemplate: [['tpl'], [], [42]],
  selectSculpture: [['wolf_lowpoly'], []],
  add3DObject: [[{ kind: 'text3d' }], [], [null]],
  clear3DObjects: [[]],
  extrudeSvg: [['name', '<svg/>', 'ff0000'], [], ['n', 's', 5]],
  setGlslShader: [['code', true], ['code', 'yes'], [], ['code', false]],
  setLayers: [[[{ id: 'a' }]], ['no'], []],
  setKeyframes: [[[{ id: 'k' }], 6], [[{ id: 'k' }], 'x'], ['no'], []],
  loadGlyphProject: [['{"a":1}'], []],
  exportGlyphProject: [[]],
  capturePng: [[], [{ transparent: true }], ['garbage']],
  captureSvg: [[], [{ transparent: true }], [null]],
  captureTxt: [[]],
  captureAnsi: [[], [40, 20, true], [40, 'x', 'y'], ['a', 1, false]],
};

describe('copilot planner characterization (Piano v9 M5)', () => {
  it('plans a fixed prompt set exactly as before the split', () => {
    const out = Object.fromEntries(PROMPTS.map((p) => [p, mask(planOfflinePromptActions(p))]));
    expect(out).toMatchSnapshot();
  });

  it('is deterministic for the same prompt', () => {
    for (const p of PROMPTS) {
      expect(planOfflinePromptActions(p)).toEqual(planOfflinePromptActions(p));
    }
  });

  it('executes every allowlisted method with a fixed argument matrix exactly as before the split', () => {
    const calls: unknown[] = [];
    const api = Object.fromEntries(
      ALLOWED_RPC_METHODS.map((m) => [
        m,
        vi.fn((...a: unknown[]) => {
          calls.push([m, mask(a)]);
          return `ret:${m}`;
        }),
      ])
    ) as unknown as GlyphArtPublicApi;
    const results: unknown[] = [];
    for (const [method, cases] of Object.entries(ARG_CASES)) {
      for (const args of cases) results.push([method, mask(args), executeAllowlistedAction(api, method, args)]);
    }
    results.push(['constructor', executeAllowlistedAction(api, 'constructor', [])]);
    results.push(['setConfig-nonarray', executeAllowlistedAction(api, 'setConfig', 'x' as unknown as unknown[])]);
    expect({ results, calls }).toMatchSnapshot();
  });

  it('reports thrown errors (Error and non-Error) from the api', () => {
    const throwing = (v: unknown) =>
      ({ getState: () => { throw v; } }) as unknown as GlyphArtPublicApi;
    expect(executeAllowlistedAction(throwing(new Error('boom')), 'getState', [])).toEqual({ ok: false, error: 'boom' });
    expect(executeAllowlistedAction(throwing('plain'), 'getState', [])).toEqual({ ok: false, error: 'plain' });
  });
});
