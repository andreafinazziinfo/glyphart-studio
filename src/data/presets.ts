import {
  AsciiFontId,
  AsciiRampId,
  PalettePreset,
  SceneMeta,
  StudioConfig,
} from '../types/studio';
import { logger } from '../utils/logger';

const log = logger.scope('presets');

export const ASCII_FONTS: Record<AsciiFontId, { name: string; stack: string }> = {
  mono: {
    name: 'Modern Mono',
    stack: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", monospace',
  },
  condensed: {
    name: 'Tech Condensed',
    stack: '"Courier New", Courier, ui-monospace, monospace',
  },
  slab: {
    name: 'Bold Geometric',
    stack: 'Impact, "Arial Black", ui-monospace, sans-serif',
  },
  retro: {
    name: 'Editorial Serif',
    stack: 'Georgia, "Times New Roman", serif',
  },
};

export const ASCII_RAMPS: Record<
  Exclude<AsciiRampId, 'custom'>,
  { name: string; preview: string; chars: string }
> = {
  full_ascii_64: {
    name: 'Full ASCII (64)',
    preview: '.,:;i1tfxXY0O#W&@$',
    chars:
      " .'`^\",:;Il!i><~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
  },
  detailed: {
    name: 'Dettagliato (16)',
    preview: ".'`:-~=+*x%#W&@",
    chars: " .'`:-~=+*x%#W&@",
  },
  letters_digits: {
    name: 'Lettere & Numeri',
    preview: 'i1l7vcrz352sxaen0869OGQDBHM',
    chars: '  .:-=+i1l7vcrz352sxaen0869OGQDBHM#@',
  },
  symbols_only: {
    name: 'Solo Simboli',
    preview: ".'^,:;~-_+<>!|/\\?=*#%&$@",
    chars: " .'`^\",:;~-_+<>!|/\\?=*#%&$@",
  },
  binary_hex: {
    name: 'Binary / Hex',
    preview: '0123456789ABCDEF#',
    chars: '  01.:-+0123456789ABCDEF#',
  },
  tech: {
    name: 'Tech / Code',
    preview: '.,;!/|[{+?%08#@',
    chars: ' .,;!/|[{+?%08#@',
  },
  blocks: {
    name: 'Blocchi Shade',
    preview: '..::░░▒▒▓▓███@',
    chars: '  ..::░░▒▒▓▓███@',
  },
  braille: {
    name: 'Braille HD',
    preview: '⠁⠃⠇⠏⠟⠿⣿',
    chars: '  ⠁⠃⠇⠏⠟⠿⣿',
  },
};

export const PALETTE_PRESETS: PalettePreset[] = [
  {
    id: 'glyphart_cosmic',
    name: 'GlyphArt Cosmic',
    colors: ['#1638b8', '#38bdf8', '#a855f7', '#ffffff'],
  },
  {
    id: 'molten_glass',
    name: 'Molten Glass (Foto)',
    colors: ['#1e3a8a', '#ea580c', '#fbbf24', '#ffffff'],
  },
  {
    id: 'ice_chrome',
    name: 'Ice Chrome',
    colors: ['#0f296b', '#0284c7', '#7dd3fc', '#ffffff'],
  },
  {
    id: 'ultraviolet',
    name: 'Ultraviolet',
    colors: ['#2e1065', '#7c3aed', '#38bdf8', '#f5f3ff'],
  },
  {
    id: 'cyber_emerald',
    name: 'Terminal Mint',
    colors: ['#064e3b', '#10b981', '#5eead4', '#ecfdf5'],
  },
  {
    id: 'monochrome',
    name: 'Pure Silver',
    colors: ['#27272a', '#71717a', '#d4d4d8', '#ffffff'],
  },
];

export const SCENES: SceneMeta[] = [
  {
    id: 'humanoid_3d',
    name: 'Humanoid 3D ASCII',
    category: '3D & Humanoid',
    tag: 'HERO',
    description: 'Figura umanoide 3D scolpita con pose, anelli orbitali e rotazione 360°.',
    accent: 'from-white via-sky-400 to-purple-500',
  },
  {
    id: 'model_3d',
    name: '3D Builder (VRM/GLB)',
    category: '3D & Humanoid',
    tag: '3D+',
    description: 'Costruisci scene 3D, posa umanoidi o carica .vrm / .glb / .gltf / .obj.',
    accent: 'from-sky-300 via-blue-500 to-purple-500',
  },
  {
    id: 'ribbons',
    name: 'Liquid Ribbons 3D',
    category: 'Procedural',
    tag: 'WAVE',
    description: 'Nastri sinusoidali 3D piegati con riflessi Fresnel e luci speculari.',
    accent: 'from-blue-500 via-sky-400 to-purple-500',
  },
  {
    id: 'sdf_torus',
    name: 'Raymarched SDF 3D',
    category: 'Procedural',
    tag: 'SDF',
    description: 'Scultura 3D Torus Knot & Metaballs in raymarching con ombreggiature.',
    accent: 'from-purple-500 via-blue-500 to-sky-400',
  },
  {
    id: 'fluid_swirl',
    name: 'Fluid Swirl GPU',
    category: 'Fluid & Sim',
    tag: 'LIVE',
    description: 'Fluido interattivo ping-pong FBO che reagisce al cursore con scie vorticose.',
    accent: 'from-sky-400 via-purple-500 to-blue-600',
  },
  {
    id: 'curl_aurora',
    name: 'Curl Aurora Plasma',
    category: 'Procedural',
    tag: 'FBM',
    description: 'Domain-warped plasma fluido con onde sinuose stile aurora boreale.',
    accent: 'from-blue-600 via-sky-300 to-purple-400',
  },
  {
    id: 'topo_waves',
    name: 'Topographic Ridge',
    category: 'Procedural',
    tag: 'MAP',
    description: 'Curve di livello 3D animate con creste luminose ad alto contrasto.',
    accent: 'from-sky-500 via-blue-500 to-white',
  },
  {
    id: 'kinetic_text',
    name: 'Kinetic Text ASCII',
    category: 'Typography',
    tag: 'TXT',
    description: 'Trasforma qualsiasi parola o brand in un’onda tipografica ASCII animata.',
    accent: 'from-white via-sky-400 to-purple-500',
  },
  {
    id: 'media_upload',
    name: 'Video / Foto / Cam',
    category: 'Media',
    tag: 'IO',
    description: 'Carica immagini, video MP4/WebM con scrub o Webcam in tempo reale.',
    accent: 'from-purple-400 via-sky-400 to-blue-500',
  },
  {
    id: 'fire_embers',
    name: 'Fire & Embers',
    category: 'Fluid & Sim',
    tag: 'FIRE',
    description: 'Fiamme volumetriche FBM con gradiente corpo nero, scintille ascendenti e vento reattivo.',
    accent: 'from-white via-purple-400 to-blue-600',
  },
  {
    id: 'water_caustics',
    name: 'Water & Caustics',
    category: 'Fluid & Sim',
    tag: 'H2O',
    description: 'Caustiche subacquee Voronoi a doppio strato, riflessi Fresnel e onde interattive.',
    accent: 'from-sky-300 via-sky-400 to-blue-600',
  },
  {
    id: 'wind_flow',
    name: 'Wind Flow-Field',
    category: 'Fluid & Sim',
    tag: 'WIND',
    description: 'Campo vettoriale curl-noise con nastri fluidi, scia vorticosa e pulviscolo luminoso.',
    accent: 'from-white via-sky-300 to-sky-500',
  },
];

export const RENDER_STYLES: { id: import('../types/studio').RenderStyleId; name: string; tag: string; desc: string }[] = [
  { id: 'ascii', name: 'ASCII HD 64', tag: 'GLYPH', desc: 'Atlante 64 glifi + Sobel Edge direzionale' },
  { id: 'halftone', name: 'Halftone Dots', tag: 'PRINT', desc: 'Retino tipografico circolare CMYK/neon' },
  { id: 'pixel', name: 'Pixel / Mosaic', tag: '8-BIT', desc: 'Tassellatura pixel-art con micro-bevel' },
  { id: 'atkinson', name: 'Atkinson Dither', tag: 'MAC', desc: 'Dithering storico stile Macintosh 1984' },
  { id: 'braille_dots', name: 'Braille Matrix', tag: 'DOTS', desc: 'Matrice 2×4 punti Braille ad alta densità' },
  { id: 'native', name: 'Native 4K', tag: '4K', desc: 'Pass-through GPU a piena risoluzione senza celle' },
  { id: 'crt_vhs', name: 'CRT / VHS', tag: 'TUBE', desc: 'Fosfori RGB a griglia, curvatura barilotto e tracking VHS' },
  { id: 'liquid_glass', name: 'Liquid Glass', tag: 'REFR', desc: 'Rifrazione lenticolare con dispersione cromatica e riflessi' },
  { id: 'contour_ink', name: 'Contour Ink', tag: 'INK', desc: 'Contorni Sobel e curve di livello a inchiostro' },
  { id: 'risograph', name: 'Risograph', tag: 'RISO', desc: 'Stampa duotone a grana stocastica con fuori registro' },
  { id: 'stipple_dither', name: 'Stipple Dither', tag: 'STIP', desc: 'Punteggiatura organica blue-noise e retino Bayer' },
  { id: 'edge', name: 'Edge Lines', tag: 'EDGE', desc: 'Solo bordi: Sobel sulla luminanza con glifi direzionali' },
];

export const BLEND_MODES: { id: import('../types/studio').BlendModeId; name: string }[] = [
  { id: 'normal', name: 'Normal' },
  { id: 'add', name: 'Add (Glow)' },
  { id: 'screen', name: 'Screen' },
  { id: 'difference', name: 'Difference' },
  { id: 'mask', name: 'Luma Mask' },
];

export const DEFAULT_GLSL_SHADER = `// Shadertoy-compatible Live GLSL Lab — filtrato in tempo reale dal motore ASCII!
// Uniforms: iTime (float), iResolution (vec2), iMouse (vec4)
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  vec2 uv = (fragCoord - 0.5 * iResolution.xy) / min(iResolution.x, iResolution.y);
  float t = iTime * 0.9;

  // Anelli plasmatici & interferenza sinusoidale
  vec2 m = (iMouse.xy / iResolution.xy - 0.5) * 1.4;
  float d1 = length(uv - m * 0.4);
  float d2 = length(uv + vec2(sin(t) * 0.35, cos(t * 0.8) * 0.25));

  float wave = sin(d1 * 18.0 - t * 3.5) * 0.5 + 0.5;
  float rings = cos(d2 * 14.0 + t * 2.4) * 0.5 + 0.5;
  float energy = smoothstep(0.15, 0.95, wave * 0.6 + rings * 0.55) * exp(-d1 * 0.85);

  vec3 col = mix(vec3(0.08, 0.22, 0.72), vec3(0.22, 0.75, 0.98), wave);
  col = mix(col, vec3(0.68, 0.34, 0.97), rings * 0.55);
  col += vec3(1.0) * pow(max(energy, 0.0), 3.0) * 0.9;

  fragColor = vec4(col * (0.25 + energy * 1.15), 1.0);
}`;

export const DEFAULT_CONFIG: StudioConfig = {
  scene: 'humanoid_3d',
  playing: true,
  speed: 1.0,
  intensity: 1.0,
  scale: 1.0,
  interactive: true,
  kineticText: 'GLYPHART',

  waveWarp: 0.0,
  kaleidoscope: 0,
  twist: 0.0,
  mirrorX: false,
  mirrorY: false,

  audioReactive: false,
  audioGain: 1.3,
  audioRouting: {
    bass: 'intensity',
    mid: 'bloom',
    treble: 'rgbSplit',
  },

  renderStyle: 'ascii',
  cellSize: 8,
  rampId: 'full_ascii_64',
  customRamp:
    " .'`^\",:;Il!i><~+_-?][}{1)(|/tfjrxnuvczXYUJCLQ0OZmwqpdbkhao*#MW&8%B@$",
  fontId: 'mono',
  customFontName: null,
  edgeDetection: true,
  edgeThreshold: 0.28,
  dithering: false,
  invert: false,
  ansiBg: false,
  temporalSmooth: 0.15,

  colorMode: 'palette',
  paletteId: 'glyphart_cosmic',
  colors: ['#1638b8', '#38bdf8', '#a855f7', '#ffffff'],
  contrast: 1.12,
  brightness: 0.0,

  glow: 0.3,
  bloom: 0.55,
  trails: 0.25,
  rgbSplit: 0.12,
  glitch: 0.0,
  particles: 0.35,
  scanlines: 0.0,
  vignette: 0.22,

  splitView: false,
  splitPos: 0.48,
  aspectRatio: 'full',

  pose: {
    preset: 'idle',
    headYaw: 0,
    armsRaise: 0,
    torsoTwist: 0,
    haloSpeed: 1.0,
    cameraFov: 36,
    lightAngle: 0.8,
    depthFog: 0.2,
  },

  overlay: {
    enabled: false,
    scene: 'kinetic_text',
    opacity: 0.65,
    blendMode: 'screen',
    scale: 1.0,
    speed: 1.0,
  },

  customShader: {
    enabled: false,
    code: DEFAULT_GLSL_SHADER,
  },

  embedScrollReactive: true,
  embedHoverBoost: true,
  embedAutoPause: true,

  seamlessLoop: false,
  loopDuration: 6,
  pbrEnvironment: true,
  vrmLipSync: true,

  layers: [],
  builtInSculpture: 'cyber_humanoid',
};

export function hexToRgbNormalized(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean.padEnd(6, '0').slice(0, 6);
  const num = parseInt(full, 16);
  return [
    ((num >> 16) & 255) / 255,
    ((num >> 8) & 255) / 255,
    (num & 255) / 255,
  ];
}

export function lerpHex(hexA: string, hexB: string, t: number): string {
  const a = hexToRgbNormalized(hexA);
  const b = hexToRgbNormalized(hexB);
  const r = Math.round((a[0] + (b[0] - a[0]) * t) * 255);
  const g = Math.round((a[1] + (b[1] - a[1]) * t) * 255);
  const bl = Math.round((a[2] + (b[2] - a[2]) * t) * 255);
  return `#${r.toString(16).padStart(2, '0')}${g.toString(16).padStart(2, '0')}${bl
    .toString(16)
    .padStart(2, '0')}`;
}

export function encodeConfigToHash(cfg: StudioConfig): string {
  try {
    const json = JSON.stringify(cfg);
    return btoa(unescape(encodeURIComponent(json)));
  } catch (err) {
    log.warn('Could not encode config into share hash', err);
    return '';
  }
}

/** Hard cap (base64 chars) on #preset= links: 64 KB. */
export const MAX_PRESET_HASH_CHARS = 64 * 1024;

export function decodeConfigFromHash(hash: string): Partial<StudioConfig> | null {
  try {
    const clean = hash.replace(/^#?preset=/, '');
    if (!clean || clean.length > MAX_PRESET_HASH_CHARS) return null;
    const json = decodeURIComponent(escape(atob(clean)));
    const parsed = JSON.parse(json);
    return typeof parsed === 'object' && parsed && !Array.isArray(parsed) ? parsed : null;
  } catch (err) {
    // Untrusted #preset= link (bad base64/JSON): ignored, the app starts with its defaults.
    log.debug('Ignoring invalid #preset hash', err);
    return null;
  }
}
