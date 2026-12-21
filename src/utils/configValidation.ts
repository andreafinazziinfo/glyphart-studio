/**
 * Schema validation / sanitisation for every StudioConfig that enters the app from an
 * untrusted channel (#preset= URL hash, .glyph files, localStorage autosave, postMessage / MCP
 * `setConfig`). Invalid fields are DROPPED (falling back to the default) rather than rejecting the
 * whole document, numbers are CLAMPED, strings are length-limited and stripped of control
 * characters, and unknown keys are discarded. Built-in templates must pass unchanged
 * (enforced by src/__tests__/security_hardening.test.ts).
 */
import { TEXT_REVEAL_LIMITS, TEXT_REVEAL_PRESET_IDS } from '../animation/textReveal/types';
import { DEPTH_MOTION_IDS } from '../depth/types';
import type {
  AsciiFontId,
  AsciiRampId,
  AspectRatioId,
  AudioTarget,
  BlendModeId,
  BuiltInSculptureId,
  ColorMode,
  CompositorLayer,
  HumanoidPoseId,
  RenderStyleId,
  SceneId,
  StudioConfig,
} from '../types/studio';

/** Compile-time guard: the tuple must list every member of the union. */
type Exhaustive<U, A extends readonly U[]> = Exclude<U, A[number]> extends never ? A : never;
function enumOf<U extends string>() {
  return <const A extends readonly U[]>(list: Exhaustive<U, A>) => list;
}

export const SCENE_IDS = enumOf<SceneId>()([
  'humanoid_3d',
  'ribbons',
  'model_3d',
  'sdf_torus',
  'fluid_swirl',
  'curl_aurora',
  'topo_waves',
  'kinetic_text',
  'media_upload',
  'fire_embers',
  'water_caustics',
  'wind_flow',
]);
export const RAMP_IDS = enumOf<AsciiRampId>()([
  'full_ascii_64',
  'detailed',
  'letters_digits',
  'symbols_only',
  'binary_hex',
  'tech',
  'blocks',
  'braille',
  'custom',
]);
export const FONT_IDS = enumOf<AsciiFontId>()(['mono', 'condensed', 'slab', 'retro']);
export const RENDER_STYLE_IDS = enumOf<RenderStyleId>()([
  'ascii',
  'halftone',
  'pixel',
  'atkinson',
  'braille_dots',
  'native',
  'crt_vhs',
  'liquid_glass',
  'contour_ink',
  'risograph',
  'stipple_dither',
  'edge',
]);
export const BLEND_MODE_IDS = enumOf<BlendModeId>()(['normal', 'add', 'screen', 'difference', 'mask']);
export const ASPECT_RATIO_IDS = enumOf<AspectRatioId>()([
  'full',
  '16:9',
  '1:1',
  '9:16',
  '21:9',
  '32:9',
  '9:19.5',
]);
export const COLOR_MODES = enumOf<ColorMode>()(['palette', 'source']);
export const AUDIO_TARGETS = enumOf<AudioTarget>()([
  'none',
  'intensity',
  'bloom',
  'glitch',
  'rgbSplit',
  'scale',
  'kaleidoscope',
]);
export const SCULPTURE_IDS = enumOf<BuiltInSculptureId>()([
  'cyber_humanoid',
  'wolf_lowpoly',
  'butterfly_wings',
  'jellyfish_bio',
  'shark_mech',
  'cyber_skull',
  'saturn_planet',
  'dna_helix',
  'space_rocket',
  'floating_crystal',
  'cyber_eye',
  'pulsing_heart',
  'ancient_bust',
  'bonsai_tree',
  'dragon_coil',
  'mech_drone',
]);
export const POSE_IDS = enumOf<HumanoidPoseId>()(['idle', 'levitate', 'tpose', 'wave', 'meditate']);

export const LIMITS = {
  /** Max length of the base64 part of a #preset= link. */
  MAX_HASH_CHARS: 64 * 1024,
  /** Max size of a .glyph project file / JSON import (bytes ~ chars). */
  MAX_GLYPH_BYTES: 16 * 1024 * 1024,
  MAX_KINETIC_TEXT: 200,
  MAX_CUSTOM_RAMP: 256,
  MAX_FONT_NAME: 100,
  MAX_PALETTE_ID: 64,
  MAX_LAYERS: 8,
  MAX_LAYER_NAME: 80,
  MAX_LAYER_ID: 64,
  MAX_SHADER_CHARS: 64 * 1024,
  MAX_UNIFORMS: 32,
} as const;

// eslint-disable-next-line no-control-regex
const CONTROL_CHARS = /[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u2028\u2029]/g;
const HEX_COLOR = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const SAFE_ID = /^[A-Za-z0-9_.:-]+$/;
const UNIFORM_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,63}$/;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Strips control chars (keeps \n) and truncates. */
export function cleanText(value: string, maxLen: number): string {
  return value.replace(CONTROL_CHARS, '').slice(0, maxLen);
}

function num(value: unknown, min: number, max: number): number | undefined {
  if (typeof value !== 'number' || !Number.isFinite(value)) return undefined;
  return Math.min(max, Math.max(min, value));
}

function oneOf<T extends string>(value: unknown, list: readonly T[]): T | undefined {
  return typeof value === 'string' && (list as readonly string[]).includes(value)
    ? (value as T)
    : undefined;
}

export const NUMBER_RANGES: Record<string, [number, number]> = {
  speed: [0, 20],
  intensity: [0, 10],
  scale: [0.05, 20],
  waveWarp: [0, 2],
  kaleidoscope: [0, 64],
  twist: [-10, 10],
  audioGain: [0, 20],
  cellSize: [2, 64],
  edgeThreshold: [0, 1],
  temporalSmooth: [0, 1],
  contrast: [0, 5],
  brightness: [-2, 2],
  glow: [0, 5],
  bloom: [0, 2],
  trails: [0, 1],
  rgbSplit: [0, 2],
  glitch: [0, 2],
  particles: [0, 2],
  scanlines: [0, 2],
  vignette: [0, 2],
  splitPos: [0, 1],
  loopDuration: [0.5, 60],
  kineticRevealDuration: [TEXT_REVEAL_LIMITS.minDuration, TEXT_REVEAL_LIMITS.maxDuration],
  kineticRevealSeed: [0, TEXT_REVEAL_LIMITS.maxSeed],
  depthParallax: [0, 1],
};

const BOOLEAN_KEYS = [
  'playing',
  'interactive',
  'mirrorX',
  'mirrorY',
  'audioReactive',
  'edgeDetection',
  'dithering',
  'invert',
  'ansiBg',
  'splitView',
  'embedScrollReactive',
  'embedHoverBoost',
  'embedAutoPause',
  'seamlessLoop',
  'pbrEnvironment',
  'vrmLipSync',
  'kineticRevealLoop',
  'depthInvert',
] as const;

const ENUM_KEYS: Record<string, readonly string[]> = {
  scene: SCENE_IDS,
  renderStyle: RENDER_STYLE_IDS,
  rampId: RAMP_IDS,
  fontId: FONT_IDS,
  colorMode: COLOR_MODES,
  aspectRatio: ASPECT_RATIO_IDS,
  builtInSculpture: SCULPTURE_IDS,
  kineticReveal: TEXT_REVEAL_PRESET_IDS,
  depthMotion: DEPTH_MOTION_IDS,
};

/** Returns the trimmed hex color, or undefined when `raw` is not a valid #rgb/#rgba/#rrggbb/#rrggbbaa string. */
export function sanitizeHexColor(raw: unknown): string | undefined {
  return typeof raw === 'string' && HEX_COLOR.test(raw.trim()) ? raw.trim() : undefined;
}

export function sanitizeColors(raw: unknown): [string, string, string, string] | undefined {
  if (
    Array.isArray(raw) &&
    raw.length === 4 &&
    raw.every((c): c is string => typeof c === 'string' && HEX_COLOR.test(c.trim()))
  ) {
    return raw.map((c) => (c as string).trim()) as [string, string, string, string];
  }
  return undefined;
}

function sanitizeLayer(raw: unknown): CompositorLayer | null {
  if (!isRecord(raw)) return null;
  const id = typeof raw.id === 'string' && SAFE_ID.test(raw.id) ? raw.id.slice(0, LIMITS.MAX_LAYER_ID) : null;
  const scene = oneOf(raw.scene, SCENE_IDS);
  const blendMode = oneOf(raw.blendMode, BLEND_MODE_IDS);
  if (!id || !scene || !blendMode) return null;
  const layer: CompositorLayer = {
    id,
    name: typeof raw.name === 'string' ? cleanText(raw.name, LIMITS.MAX_LAYER_NAME) : 'Layer',
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : true,
    scene,
    opacity: num(raw.opacity, 0, 1) ?? 0.5,
    blendMode,
    scale: num(raw.scale, 0.1, 5) ?? 1,
    speed: num(raw.speed, 0, 10) ?? 1,
  };
  if (typeof raw.solo === 'boolean') layer.solo = raw.solo;
  return layer;
}

function pickNumbers(
  raw: Record<string, unknown>,
  spec: Record<string, [number, number]>
): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [key, [min, max]] of Object.entries(spec)) {
    const v = num(raw[key], min, max);
    if (v !== undefined) out[key] = v;
  }
  return out;
}

type PatchOut = Record<string, unknown>;

const POSE_NUMBER_RANGES: Record<string, [number, number]> = {
  headYaw: [-2, 2],
  armsRaise: [-2, 2],
  torsoTwist: [-2, 2],
  haloSpeed: [0, 10],
  cameraFov: [10, 120],
  lightAngle: [-7, 14],
  depthFog: [0, 1],
};

const OVERLAY_NUMBER_RANGES: Record<string, [number, number]> = {
  opacity: [0, 1],
  scale: [0.1, 5],
  speed: [0, 10],
};

/** Scalars: numbers (clamped), booleans and enums, in that order (key order is part of the contract). */
function applyScalarFields(raw: Record<string, unknown>, out: PatchOut): void {
  for (const [key, [min, max]] of Object.entries(NUMBER_RANGES)) {
    const v = num(raw[key], min, max);
    if (v !== undefined) out[key] = v;
  }
  for (const key of BOOLEAN_KEYS) {
    if (typeof raw[key] === 'boolean') out[key] = raw[key];
  }
  for (const [key, list] of Object.entries(ENUM_KEYS)) {
    const v = oneOf(raw[key], list);
    if (v !== undefined) out[key] = v;
  }
}

function applyTextFields(raw: Record<string, unknown>, out: PatchOut): void {
  if (typeof raw.kineticText === 'string') {
    out.kineticText = cleanText(raw.kineticText, LIMITS.MAX_KINETIC_TEXT);
  }
  if (typeof raw.customRamp === 'string') {
    const ramp = cleanText(raw.customRamp, LIMITS.MAX_CUSTOM_RAMP);
    if (ramp.length > 0) out.customRamp = ramp;
  }
  if (raw.customFontName === null) {
    out.customFontName = null;
  } else if (typeof raw.customFontName === 'string') {
    out.customFontName = cleanText(raw.customFontName, LIMITS.MAX_FONT_NAME).replace(/[<>"'&]/g, '');
  }
  if (
    typeof raw.paletteId === 'string' &&
    raw.paletteId.length <= LIMITS.MAX_PALETTE_ID &&
    SAFE_ID.test(raw.paletteId)
  ) {
    // Legacy palette id from pre-rename projects / presets / #preset links.
    out.paletteId = raw.paletteId === 'plety_cosmic' ? 'glyphart_cosmic' : raw.paletteId;
  }
  const colors = sanitizeColors(raw.colors);
  if (colors) out.colors = colors;
}

function sanitizeAudioRouting(raw: Record<string, unknown>): Record<string, AudioTarget> {
  const routing: Record<string, AudioTarget> = {};
  for (const k of ['bass', 'mid', 'treble']) {
    const v = oneOf(raw[k], AUDIO_TARGETS);
    if (v) routing[k] = v;
  }
  return routing;
}

function sanitizePose(raw: Record<string, unknown>): Record<string, unknown> {
  const pose: Record<string, unknown> = pickNumbers(raw, POSE_NUMBER_RANGES);
  const preset = oneOf(raw.preset, POSE_IDS);
  if (preset) pose.preset = preset;
  return pose;
}

function sanitizeOverlay(raw: Record<string, unknown>): Record<string, unknown> {
  const overlay: Record<string, unknown> = pickNumbers(raw, OVERLAY_NUMBER_RANGES);
  if (typeof raw.enabled === 'boolean') overlay.enabled = raw.enabled;
  const scene = oneOf(raw.scene, SCENE_IDS);
  if (scene) overlay.scene = scene;
  const blend = oneOf(raw.blendMode, BLEND_MODE_IDS);
  if (blend) overlay.blendMode = blend;
  return overlay;
}

function sanitizeUniforms(raw: Record<string, unknown>): Record<string, number> {
  const uniforms: Record<string, number> = {};
  for (const [k, v] of Object.entries(raw).slice(0, LIMITS.MAX_UNIFORMS)) {
    if (UNIFORM_NAME.test(k) && typeof v === 'number' && Number.isFinite(v)) {
      uniforms[k] = Math.min(1e6, Math.max(-1e6, v));
    }
  }
  return uniforms;
}

function sanitizeCustomShader(raw: Record<string, unknown>): Record<string, unknown> {
  const cs: Record<string, unknown> = {};
  if (typeof raw.enabled === 'boolean') cs.enabled = raw.enabled;
  if (typeof raw.code === 'string' && raw.code.length <= LIMITS.MAX_SHADER_CHARS) {
    cs.code = raw.code;
  }
  if (isRecord(raw.uniforms)) cs.uniforms = sanitizeUniforms(raw.uniforms);
  return cs;
}

/** Nested objects and the layer list, each present only when the input has a well-formed container. */
function applyStructuredFields(raw: Record<string, unknown>, out: PatchOut): void {
  if (isRecord(raw.audioRouting)) out.audioRouting = sanitizeAudioRouting(raw.audioRouting);
  if (isRecord(raw.pose)) out.pose = sanitizePose(raw.pose);
  if (isRecord(raw.overlay)) out.overlay = sanitizeOverlay(raw.overlay);
  if (isRecord(raw.customShader)) out.customShader = sanitizeCustomShader(raw.customShader);
  if (Array.isArray(raw.layers)) {
    out.layers = raw.layers
      .slice(0, LIMITS.MAX_LAYERS)
      .map(sanitizeLayer)
      .filter((l): l is CompositorLayer => l !== null);
  }
}

/**
 * Validates an untrusted partial StudioConfig. Never throws; returns only safe, known fields.
 */
export function sanitizeStudioConfigPatch(raw: unknown): Partial<StudioConfig> {
  if (!isRecord(raw)) return {};
  const out: PatchOut = {};
  applyScalarFields(raw, out);
  applyTextFields(raw, out);
  applyStructuredFields(raw, out);
  return out as Partial<StudioConfig>;
}

/**
 * Same as sanitizeStudioConfigPatch, but a customShader is reduced to code only and never
 * enabled: used for configs that arrive through a link (#preset=) where a shader must be
 * enabled by an explicit user click.
 */
export function stripShaderActivation(config: Partial<StudioConfig>): {
  config: Partial<StudioConfig>;
  pendingShaderCode: string | null;
} {
  const cs = config.customShader;
  if (!cs) return { config, pendingShaderCode: null };
  const { customShader: _drop, ...rest } = config;
  void _drop;
  const code = typeof cs.code === 'string' && cs.code.trim().length > 0 ? cs.code : null;
  return { config: rest, pendingShaderCode: cs.enabled && code ? code : null };
}
