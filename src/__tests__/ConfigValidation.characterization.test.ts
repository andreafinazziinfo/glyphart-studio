/**
 * Characterization of sanitizeStudioConfigPatch (untrusted-input gate shared by 5 import paths), recorded on the
 * unrefactored code (Piano v9 M5). Output is serialised with JSON.stringify so key ORDER is pinned too.
 * The snapshot must never be updated by a refactor.
 */
import { describe, expect, it } from 'vitest';
import { sanitizeStudioConfigPatch } from '../utils/configValidation';

const long = (n: number, ch = 'a') => ch.repeat(n);
const ctl = 'a\u0000b\u0007c\u000bd\ne\u007ff g';

const CASES: Record<string, unknown> = {
  null: null,
  undefined: undefined,
  string: 'x',
  number: 5,
  array: [1, 2],
  empty: {},
  unknownKeys: { evil: 1, __proto__: { polluted: true }, constructor: { prototype: { p: 1 } } },
  numbersInRange: { speed: 1, intensity: 2, scale: 1, waveWarp: 0.5, kaleidoscope: 3, twist: -1, audioGain: 2, cellSize: 8 },
  numbersClampedHigh: { speed: 999, intensity: 999, scale: 999, cellSize: 999, loopDuration: 999, twist: 999, brightness: 99 },
  numbersClampedLow: { speed: -9, intensity: -9, scale: 0, cellSize: 0, loopDuration: 0, twist: -999, brightness: -99 },
  numbersBad: { speed: NaN, intensity: Infinity, scale: '1', cellSize: null, bloom: true, glow: {}, glitch: [] },
  allNumbers: {
    speed: 1, intensity: 1, scale: 1, waveWarp: 1, kaleidoscope: 1, twist: 1, audioGain: 1, cellSize: 4,
    edgeThreshold: 0.5, temporalSmooth: 0.5, contrast: 1, brightness: 0, glow: 1, bloom: 1, trails: 0.5,
    rgbSplit: 1, glitch: 1, particles: 1, scanlines: 1, vignette: 1, splitPos: 0.5, loopDuration: 6,
  },
  booleans: {
    playing: true, interactive: false, mirrorX: true, mirrorY: false, audioReactive: true, edgeDetection: true,
    dithering: false, invert: true, ansiBg: false, splitView: true, embedScrollReactive: true,
    embedHoverBoost: false, embedAutoPause: true, seamlessLoop: false, pbrEnvironment: true, vrmLipSync: false,
  },
  booleansBad: { playing: 1, interactive: 'true', mirrorX: null, invert: {} },
  enumsGood: {
    scene: 'ribbons', renderStyle: 'pixel', rampId: 'braille', fontId: 'retro', colorMode: 'source',
    aspectRatio: '16:9', builtInSculpture: 'dna_helix',
  },
  enumsBad: { scene: 'nope', renderStyle: 1, rampId: '', fontId: null, colorMode: [], aspectRatio: '4:3', builtInSculpture: 'constructor' },
  kineticLong: { kineticText: long(500) },
  kineticControl: { kineticText: ctl },
  kineticNotString: { kineticText: 5 },
  rampGood: { customRamp: ' .:-=+*#' },
  rampEmptyAfterClean: { customRamp: '\u0000\u0001' },
  rampLong: { customRamp: long(900) },
  rampNotString: { customRamp: [] },
  fontNull: { customFontName: null },
  fontHtml: { customFontName: `<b>"Fo'o"&</b>${ctl}` },
  fontLong: { customFontName: long(300) },
  fontNumber: { customFontName: 7 },
  paletteGood: { paletteId: 'my_palette.1:x-y' },
  paletteLegacy: { paletteId: 'plety_cosmic' },
  paletteBadChars: { paletteId: 'has space' },
  paletteTooLong: { paletteId: long(65) },
  paletteMaxLen: { paletteId: long(64) },
  colorsGood: { colors: ['#fff', ' #000000 ', '#12345678', '#abcd'] },
  colorsBad: { colors: ['#fff', '#000', '#00', '#abcd'] },
  colorsWrongLen: { colors: ['#fff', '#000', '#111'] },
  colorsNotStrings: { colors: [1, 2, 3, 4] },
  routingGood: { audioRouting: { bass: 'bloom', mid: 'glitch', treble: 'none' } },
  routingPartial: { audioRouting: { bass: 'nope', mid: 'scale', extra: 'bloom' } },
  routingEmpty: { audioRouting: {} },
  routingBad: { audioRouting: [] },
  routingNull: { audioRouting: null },
  poseGood: { pose: { headYaw: 1, armsRaise: -1, torsoTwist: 0, haloSpeed: 3, cameraFov: 60, lightAngle: 2, depthFog: 0.5, preset: 'wave' } },
  poseClamped: { pose: { headYaw: 9, armsRaise: -9, haloSpeed: -1, cameraFov: 500, lightAngle: -50, depthFog: 3, preset: 'nope' } },
  poseEmpty: { pose: {} },
  poseBad: { pose: 'x' },
  overlayGood: { overlay: { enabled: true, scene: 'ribbons', blendMode: 'screen', opacity: 0.4, scale: 2, speed: 3 } },
  overlayClamped: { overlay: { enabled: 'yes', scene: 'x', blendMode: 'y', opacity: 9, scale: 0, speed: -1 } },
  overlayEmpty: { overlay: {} },
  overlayBad: { overlay: [] },
  shaderGood: { customShader: { enabled: true, code: 'void main(){}', uniforms: { u_a: 1, _b2: -5 } } },
  shaderCodeTooLong: { customShader: { enabled: true, code: long(64 * 1024 + 1) } },
  shaderCodeMaxLen: { customShader: { enabled: false, code: long(64 * 1024) } },
  shaderCodeNotString: { customShader: { enabled: 1, code: 5 } },
  shaderUniformsFiltered: {
    customShader: { uniforms: { '1bad': 1, 'ok_1': 2, 'has space': 3, big: 1e9, small: -1e9, nan: NaN, inf: Infinity, str: '1', [long(65)]: 1 } },
  },
  shaderUniformsMany: {
    customShader: { uniforms: Object.fromEntries(Array.from({ length: 40 }, (_, i) => [`u${i}`, i])) },
  },
  shaderUniformsBad: { customShader: { uniforms: [] } },
  shaderEmpty: { customShader: {} },
  shaderBad: { customShader: 'x' },
  layersGood: {
    layers: [
      { id: 'a', name: 'First', enabled: false, scene: 'ribbons', opacity: 0.3, blendMode: 'add', scale: 2, speed: 3, solo: true },
      { id: 'b', scene: 'sdf_torus', blendMode: 'normal' },
    ],
  },
  layersInvalid: {
    layers: [
      null, 5, [], { id: 'a' }, { id: 'a b', scene: 'ribbons', blendMode: 'add' }, { id: '', scene: 'ribbons', blendMode: 'add' },
      { id: 'ok', scene: 'nope', blendMode: 'add' }, { id: 'ok', scene: 'ribbons', blendMode: 'nope' },
      { id: 'good', scene: 'ribbons', blendMode: 'add', name: ctl, opacity: 9, scale: 0, speed: -1, solo: 'x', enabled: 'x' },
    ],
  },
  layersLongId: { layers: [{ id: long(100), scene: 'ribbons', blendMode: 'add', name: long(200) }] },
  layersCapped: {
    layers: Array.from({ length: 12 }, (_, i) => ({ id: `l${i}`, scene: 'ribbons', blendMode: 'add' })),
  },
  layersEmpty: { layers: [] },
  layersNotArray: { layers: {} },
  everything: {
    speed: 2, playing: true, scene: 'fluid_swirl', kineticText: 'Hi', customRamp: '.:#', customFontName: 'F', paletteId: 'p',
    colors: ['#111', '#222', '#333', '#444'], audioRouting: { bass: 'bloom' }, pose: { headYaw: 1 }, overlay: { enabled: true },
    customShader: { enabled: true, code: 'x', uniforms: { a: 1 } }, layers: [{ id: 'z', scene: 'ribbons', blendMode: 'add' }],
  },
  everythingReversed: {
    layers: [{ id: 'z', scene: 'ribbons', blendMode: 'add' }], customShader: { code: 'x' }, overlay: { opacity: 1 }, pose: { headYaw: 1 },
    audioRouting: { mid: 'bloom' }, colors: ['#111', '#222', '#333', '#444'], paletteId: 'p', customFontName: 'F', customRamp: '.:#',
    kineticText: 'Hi', builtInSculpture: 'cyber_eye', scene: 'fluid_swirl', playing: false, speed: 2,
  },
};

describe('sanitizeStudioConfigPatch (characterization)', () => {
  it('returns the same sanitized patch (and key order) for every input', () => {
    const out: Record<string, string> = {};
    for (const [name, input] of Object.entries(CASES)) {
      const res = sanitizeStudioConfigPatch(input);
      out[name] = JSON.stringify(res, (_k, v) => (typeof v === 'string' && v.length > 80 ? `<string:${v.length}>` : v));
      expect(Object.getPrototypeOf(res)).toBe(Object.prototype);
      expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    }
    expect(out).toMatchSnapshot();
  });

  it('is idempotent on its own output', () => {
    for (const input of Object.values(CASES)) {
      const once = sanitizeStudioConfigPatch(input);
      expect(JSON.stringify(sanitizeStudioConfigPatch(once))).toBe(JSON.stringify(once));
    }
  });
});
