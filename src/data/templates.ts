import { DEFAULT_GLSL_SHADER } from './presets';
import { StudioConfig, TemplateItem } from '../types/studio';

export interface GlslStarterPreset {
  id: string;
  name: string;
  tag: string;
  description: string;
  code: string;
}

const GLSL_CYBER_TUNNEL = `// Cyber Tunnel Warp — tunnel polare neon reattivo al mouse
// Uniforms: iTime (float), iResolution (vec2), iMouse (vec4)
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  vec2 uv = (fragCoord - 0.5 * iResolution.xy) / min(iResolution.x, iResolution.y);
  vec2 m = (iMouse.xy / max(iResolution.xy, vec2(1.0)) - 0.5) * 0.7;
  vec2 p = uv - m * 0.55;

  float t = iTime * 1.15;
  float r = max(length(p), 0.035);
  float a = atan(p.y, p.x + 0.0001);

  // Coordinate cilindriche del tunnel + torsione dinamica
  float z = 0.65 / r + t * 2.2;
  float twist = a + sin(z * 0.35 - t) * 0.45;

  float rings = abs(sin(z * 4.5));
  float ribs = abs(sin(twist * 8.0));
  float grid = smoothstep(0.86, 0.99, rings) + smoothstep(0.9, 0.995, ribs) * 0.85;

  // Impulso di energia che viaggia nel tunnel
  float pulse = exp(-abs(fract(z * 0.25) - 0.5) * 9.0);
  float fog = smoothstep(0.03, 0.85, r);
  float coreGlow = exp(-r * 3.8) * 1.25;

  vec3 cCyan = vec3(0.18, 0.82, 1.0);
  vec3 cViolet = vec3(0.68, 0.32, 0.98);
  vec3 cHot = vec3(1.0, 0.95, 1.0);

  vec3 col = mix(cViolet, cCyan, 0.5 + 0.5 * sin(z * 0.8 + a * 2.0));
  col = col * (grid * 0.9 + pulse * 0.85) * fog;
  col += cHot * coreGlow * (0.65 + 0.35 * sin(t * 4.0));

  fragColor = vec4(col, 1.0);
}`;

const GLSL_BLACK_HOLE = `// Black Hole Accretion — disco di accrescimento con lensing gravitazionale
// Uniforms: iTime (float), iResolution (vec2), iMouse (vec4)
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  vec2 uv = (fragCoord - 0.5 * iResolution.xy) / min(iResolution.x, iResolution.y);
  vec2 m = (iMouse.xy / max(iResolution.xy, vec2(1.0)) - 0.5) * 0.35;
  vec2 p = uv - m * 0.4;

  float t = iTime * 0.85;
  float r = length(p);
  float angle = atan(p.y, p.x + 0.0001);

  // Orizzonte degli eventi e raggio di fotoni
  float horizon = 0.21;
  float bend = 0.085 / max(r - horizon * 0.55, 0.045);

  // Piano del disco inclinato e deformato dalla gravita
  vec2 diskPos = vec2(p.x, p.y * 3.1 - sign(p.y + 0.0001) * bend * 0.42);
  float dr = length(diskPos);
  float swirl = angle + 2.8 / max(dr, 0.12) - t * 2.2;

  float bands = 0.5 + 0.5 * sin(dr * 28.0 - t * 4.5 + sin(swirl * 3.0) * 1.4);
  float filaments = 0.5 + 0.5 * cos(swirl * 6.0 + dr * 12.0);
  float diskMask = smoothstep(0.18, 0.26, dr) * exp(-max(dr - 0.24, 0.0) * 3.4);

  // Effetto Doppler relativistico (lato sinistro piu luminoso)
  float doppler = clamp(1.0 - p.x * 0.95, 0.35, 1.85);
  float diskEnergy = diskMask * (0.45 + 0.55 * bands * filaments) * doppler;

  // Anello di fotoni e alone gravitazionale superiore/inferiore
  float photonRing = exp(-abs(r - horizon * 1.08) * 36.0) * 1.45;
  float lensedHalo = exp(-abs(r - horizon * 1.42) * 11.0) * (0.45 + 0.55 * abs(sin(angle * 2.0 - t)));

  vec3 col = vec3(0.0);
  col += vec3(0.98, 0.38, 0.08) * diskEnergy * 1.35;
  float diskSq = max(diskEnergy, 0.0);
  col += vec3(1.0, 0.82, 0.42) * (diskSq * diskSq) * 1.1;
  col += vec3(0.95, 0.88, 1.0) * photonRing;
  col += vec3(0.28, 0.55, 1.0) * lensedHalo * 0.55;

  // Ombra assoluta dentro l'orizzonte degli eventi
  float shadow = smoothstep(horizon * 0.94, horizon * 1.04, r);
  col *= shadow;

  fragColor = vec4(col, 1.0);
}`;

const GLSL_DNA_HELIX = `// DNA Helix Field — doppia elica rotante con interferenza armonica
// Uniforms: iTime (float), iResolution (vec2), iMouse (vec4)
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  vec2 uv = (fragCoord - 0.5 * iResolution.xy) / min(iResolution.x, iResolution.y);
  vec2 m = (iMouse.xy / max(iResolution.xy, vec2(1.0)) - 0.5) * 1.2;

  float t = iTime * 1.1;
  // Leggera inclinazione della doppia elica
  float rotA = 0.28 + m.x * 0.45;
  float ca = cos(rotA);
  float sa = sin(rotA);
  vec2 p = vec2(uv.x * ca - uv.y * sa, uv.x * sa + uv.y * ca);

  float freq = 5.4;
  float phase = p.y * freq - t * 2.2;
  float amp = 0.24 + 0.04 * sin(t + p.y * 2.0);

  float x1 = sin(phase) * amp;
  float x2 = sin(phase + 3.14159265) * amp;
  float z1 = cos(phase);
  float z2 = cos(phase + 3.14159265);

  // Filamenti principali modulati in profondita
  float s1 = exp(-abs(p.x - x1) * (24.0 - z1 * 6.0)) * (0.72 + 0.38 * z1);
  float s2 = exp(-abs(p.x - x2) * (24.0 - z2 * 6.0)) * (0.72 + 0.38 * z2);

  // Pioli (coppie di basi azotate) tra i due filamenti
  float minX = min(x1, x2);
  float maxX = max(x1, x2);
  float insideSpan = smoothstep(minX - 0.01, minX + 0.02, p.x) *
                     (1.0 - smoothstep(maxX - 0.02, maxX + 0.01, p.x));
  float rungWave = pow(max(abs(sin(p.y * freq * 1.5 - t * 3.3)), 0.0), 10.0);
  float rungs = insideSpan * rungWave * 0.95;

  // Campo armonico di sfondo
  float field = (sin(length(p) * 14.0 - t * 2.5) * 0.5 + 0.5) * exp(-length(p) * 1.8) * 0.28;

  vec3 col = vec3(0.04, 0.16, 0.34) * field;
  col += vec3(0.12, 0.92, 0.72) * s1 * 1.15;
  col += vec3(0.28, 0.62, 1.0) * s2 * 1.15;
  col += vec3(0.76, 0.45, 1.0) * rungs;
  col += vec3(1.0) * pow(max(s1 + s2, 0.0), 3.0) * 0.45;

  fragColor = vec4(col, 1.0);
}`;

const GLSL_MATRIX_RAIN = `// Matrix Digital Rain — colonne procedurali di glifi luminosi
// Uniforms: iTime (float), iResolution (vec2), iMouse (vec4)
float hash11(float n) {
  return fract(sin(n * 127.1 + 311.7) * 43758.5453);
}

float hash21(vec2 p) {
  return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
}

void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  vec2 uv = fragCoord / max(iResolution.xy, vec2(1.0));
  vec2 m = iMouse.xy / max(iResolution.xy, vec2(1.0));

  // Griglia di colonne digitali
  vec2 grid = vec2(44.0, 26.0);
  vec2 gv = uv * grid;
  vec2 id = floor(gv);
  vec2 cell = fract(gv);

  // Velocita e offset indipendenti per ciascuna colonna
  float colSeed = hash11(id.x);
  float speed = 0.32 + colSeed * 0.68 + m.y * 0.25;
  float dropY = fract(uv.y + iTime * speed + colSeed * 9.0);

  // Scia esponenziale dietro la testa della goccia
  float trail = pow(max(1.0 - dropY, 0.0), 3.8);
  float head = smoothstep(0.95, 1.0, 1.0 - dropY);

  // Micro-glifo procedurale 3x5 dentro ogni cella
  float tick = floor(iTime * (3.0 + colSeed * 6.0) + id.y * 0.37);
  vec2 sub = floor(cell * vec2(3.0, 5.0));
  float glyphBit = step(0.46, hash21(vec2(id.x * 13.0 + sub.x, id.y * 7.0 + sub.y + tick)));
  float margin = step(0.12, cell.x) * step(cell.x, 0.88) * step(0.1, cell.y) * step(cell.y, 0.9);
  float glyph = glyphBit * margin;

  // Luminosita modulata dalla distanza dal mouse
  float boost = 1.0 + exp(-length(uv - m) * 4.5) * 0.65;

  vec3 phosphor = vec3(0.08, 0.95, 0.48) * trail * (0.28 + 0.95 * glyph);
  vec3 headCol = vec3(0.85, 1.0, 0.92) * head * (0.55 + 0.8 * glyph);
  vec3 scan = vec3(0.02, 0.14, 0.08) * (0.5 + 0.5 * sin(uv.y * 160.0));

  vec3 col = (phosphor + headCol) * boost + scan * trail;
  fragColor = vec4(col, 1.0);
}`;

export const GLSL_STARTER_PRESETS: GlslStarterPreset[] = [
  {
    id: 'plasma_rings',
    name: 'Plasma Rings',
    tag: 'PLASMA',
    description: 'Anelli plasmatici & interferenza sinusoidale reattiva al cursore.',
    code: DEFAULT_GLSL_SHADER,
  },
  {
    id: 'cyber_tunnel',
    name: 'Cyber Tunnel Warp',
    tag: 'TUNNEL',
    description: 'Tunnel polare neon con anelli di velocità, torsione e punto di fuga su iMouse.',
    code: GLSL_CYBER_TUNNEL,
  },
  {
    id: 'black_hole',
    name: 'Black Hole Accretion',
    tag: 'GRAVITY',
    description: 'Disco di accrescimento relativistico con photon ring e lensing gravitazionale.',
    code: GLSL_BLACK_HOLE,
  },
  {
    id: 'dna_helix',
    name: 'DNA Helix Field',
    tag: 'HELIX',
    description: 'Doppia elica rotante con coppie di basi luminose e onde armoniche.',
    code: GLSL_DNA_HELIX,
  },
  {
    id: 'matrix_rain',
    name: 'Matrix Digital Rain',
    tag: 'MATRIX',
    description: 'Colonne procedurali di micro-glifi cadenti con scie fosforo verde.',
    code: GLSL_MATRIX_RAIN,
  },
];

const DEFAULT_POSE: StudioConfig['pose'] = {
  preset: 'idle',
  headYaw: 0,
  armsRaise: 0,
  torsoTwist: 0,
  haloSpeed: 1.0,
  cameraFov: 36,
  lightAngle: 0.8,
  depthFog: 0.2,
};

const DISABLED_OVERLAY: StudioConfig['overlay'] = {
  enabled: false,
  scene: 'kinetic_text',
  opacity: 0.5,
  blendMode: 'screen',
  scale: 1.0,
  speed: 1.0,
};

const DISABLED_SHADER: StudioConfig['customShader'] = {
  enabled: false,
  code: DEFAULT_GLSL_SHADER,
};

function makeTemplateConfig(overrides: Partial<StudioConfig>): Partial<StudioConfig> {
  return {
    playing: true,
    speed: 1.0,
    intensity: 1.0,
    scale: 1.0,
    interactive: true,
    waveWarp: 0,
    kaleidoscope: 0,
    twist: 0,
    mirrorX: false,
    mirrorY: false,
    audioReactive: false,
    audioGain: 1.3,
    renderStyle: 'ascii',
    cellSize: 8,
    rampId: 'full_ascii_64',
    fontId: 'mono',
    edgeDetection: true,
    edgeThreshold: 0.28,
    dithering: false,
    invert: false,
    ansiBg: false,
    temporalSmooth: 0.15,
    colorMode: 'palette',
    contrast: 1.12,
    brightness: 0.0,
    glow: 0.3,
    bloom: 0.55,
    trails: 0.25,
    rgbSplit: 0.12,
    glitch: 0.0,
    particles: 0.3,
    scanlines: 0.0,
    vignette: 0.22,
    aspectRatio: 'full',
    pose: DEFAULT_POSE,
    overlay: DISABLED_OVERLAY,
    customShader: DISABLED_SHADER,
    embedScrollReactive: true,
    embedHoverBoost: true,
    embedAutoPause: true,
    seamlessLoop: false,
    loopDuration: 6,
    pbrEnvironment: true,
    layers: [],
    builtInSculpture: 'cyber_humanoid',
    ...overrides,
  };
}

export const TEMPLATES: TemplateItem[] = [
  // =========================================================
  // 1. SaaS Hero (8 templates)
  // =========================================================
  {
    id: 'saas_glyphart_flagship',
    name: 'GlyphArt Cosmic Hero',
    category: 'SaaS Hero',
    description:
      'Umanoide 3D con sfondo Curl Aurora in blend Screen, bloom cosmico e trigger scroll pronti per landing AI.',
    badge: 'MULTI-LAYER',
    accent: ['#1638b8', '#38bdf8', '#a855f7'],
    asciiPreview: [
      '  .:+*#%@&W#%*+:.   ~~~::.',
      '   .:/([0@M@0])\\:. .::*+# ',
      '  .-=|{X#@W@#X}|=-  .+*#@:',
      '    `::;i1tf1i;::`  .:+*~ ',
    ],
    config: makeTemplateConfig({
      scene: 'humanoid_3d',
      renderStyle: 'ascii',
      rampId: 'full_ascii_64',
      cellSize: 8,
      paletteId: 'glyphart_cosmic',
      colors: ['#1638b8', '#38bdf8', '#a855f7', '#ffffff'],
      bloom: 0.64,
      trails: 0.28,
      particles: 0.42,
      rgbSplit: 0.14,
      overlay: {
        enabled: true,
        scene: 'curl_aurora',
        opacity: 0.36,
        blendMode: 'screen',
        scale: 1.2,
        speed: 0.65,
      },
    }),
  },
  {
    id: 'saas_liquid_ribbon',
    name: 'Liquid Chrome Mesh',
    category: 'SaaS Hero',
    description:
      'Nastri 3D fluidi ad alto contrasto con riflessi Ice Chrome, micro-aberration e bloom setoso per header SaaS.',
    badge: 'BLOOM',
    accent: ['#0f296b', '#0284c7', '#7dd3fc'],
    asciiPreview: [
      ' ~=-+*#%@W@@W@%#*+-=~:.   ',
      '   .:~=-+*x%#W&@%x*+=-~:. ',
      ' .:~=-+*#%@W@@W@%#*+-=~:. ',
      '    .`:-=+*x%#W@%x*+=-:`. ',
    ],
    config: makeTemplateConfig({
      scene: 'ribbons',
      renderStyle: 'ascii',
      rampId: 'detailed',
      cellSize: 7,
      speed: 0.9,
      waveWarp: 0.16,
      paletteId: 'ice_chrome',
      colors: ['#0f296b', '#0284c7', '#7dd3fc', '#ffffff'],
      bloom: 0.72,
      trails: 0.32,
      rgbSplit: 0.16,
      particles: 0.22,
      contrast: 1.18,
    }),
  },
  {
    id: 'saas_topo_braille',
    name: 'Topographic Data Grid',
    category: 'SaaS Hero',
    description:
      'Curve di livello 3D in matrice Braille ad alta densità con palette emerald per dashboard fintech e dev-tools.',
    badge: 'BRAILLE',
    accent: ['#064e3b', '#10b981', '#5eead4'],
    asciiPreview: [
      ' ⠁⠃⠇⠏⠟⠿⣿⠿⠟⠏⠇⠃⠁  ⠁⠃⠇⠏⠟⠿ ',
      ' ⠇⠏⠟⠿⣿⠿⠟⠏⠇⠃⠁  ⠁⠃⠇⠏⠟⠿⣿⠿ ',
      ' ⠁⠃⠇⠏⠟⠿⣿⠿⠟⠏⠇⠃⠁ ⠃⠇⠏⠟⠿⣿⠿⠏ ',
      '   ⠁⠃⠇⠏⠟⠿⣿⠿⠟⠏⠇⠃⠁  ⠁⠃⠇⠏⠟ ',
    ],
    config: makeTemplateConfig({
      scene: 'topo_waves',
      renderStyle: 'braille_dots',
      rampId: 'braille',
      cellSize: 8,
      speed: 0.75,
      paletteId: 'cyber_emerald',
      colors: ['#064e3b', '#10b981', '#5eead4', '#ecfdf5'],
      bloom: 0.48,
      trails: 0.18,
      rgbSplit: 0.06,
      particles: 0.24,
      contrast: 1.24,
    }),
  },
  {
    id: 'saas_aurora_banner',
    name: 'Aurora Halftone Hero',
    category: 'SaaS Hero',
    description:
      'Plasma Curl Aurora in retino Halftone combinato con layer tipografico in Add per hero ad alto impatto.',
    badge: 'HALFTONE',
    accent: ['#2e1065', '#7c3aed', '#38bdf8'],
    asciiPreview: [
      ' · • ● ◉ ● • ·   · • ● ◉ ●',
      ' • ● ◉ ⬤ ◉ ● • · • ● ◉ ⬤ ◉',
      ' · • ● ◉ ● • · • ● ◉ ⬤ ◉ ●',
      '   · • ● • ·   · • ● ◉ ● •',
    ],
    config: makeTemplateConfig({
      scene: 'curl_aurora',
      renderStyle: 'halftone',
      cellSize: 9,
      kineticText: 'NEXT GEN',
      paletteId: 'ultraviolet',
      colors: ['#2e1065', '#7c3aed', '#38bdf8', '#f5f3ff'],
      bloom: 0.58,
      trails: 0.24,
      rgbSplit: 0.12,
      overlay: {
        enabled: true,
        scene: 'kinetic_text',
        opacity: 0.82,
        blendMode: 'add',
        scale: 1.0,
        speed: 0.85,
      },
    }),
  },
  {
    id: 'saas_quantum_stack',
    name: 'Quantum 3-Layer Stack',
    category: 'SaaS Hero',
    description:
      'Stack N-Layer v5.5 con Liquid Ribbons, Curl Aurora in Screen e Topographic Ridge in loop perfetto da 8s.',
    badge: 'N-LAYER',
    accent: ['#1e1b4b', '#38bdf8', '#818cf8'],
    asciiPreview: [
      ' .:=+*#%@@%#*+=:.  ~~==~~ ',
      '   /+*#@WW@#*=+/  .:+*#@: ',
      ' ~~=+*#%@@%#*+=~~ .::*+#: ',
      '   `::=+**+=::`    .:+*~  ',
    ],
    config: makeTemplateConfig({
      scene: 'ribbons',
      renderStyle: 'ascii',
      rampId: 'full_ascii_64',
      cellSize: 7,
      speed: 0.85,
      seamlessLoop: true,
      loopDuration: 8,
      paletteId: 'glyphart_cosmic',
      colors: ['#1e1b4b', '#38bdf8', '#818cf8', '#ffffff'],
      bloom: 0.66,
      trails: 0.3,
      particles: 0.36,
      layers: [
        {
          id: 'l_q_aurora',
          name: 'Aurora Backdrop',
          enabled: true,
          scene: 'curl_aurora',
          opacity: 0.42,
          blendMode: 'screen',
          scale: 1.15,
          speed: 0.7,
        },
        {
          id: 'l_q_topo',
          name: 'Data Ridges',
          enabled: true,
          scene: 'topo_waves',
          opacity: 0.34,
          blendMode: 'add',
          scale: 0.95,
          speed: 0.55,
        },
      ],
    }),
  },
  {
    id: 'saas_prism_crystal',
    name: 'Prism SaaS Monolith',
    category: 'SaaS Hero',
    description:
      'Cristallo 3D fluttuante renderizzato in Braille HD con sfondo aurora in N-Layer per hero AI e Web3.',
    badge: 'LOOP 3D',
    accent: ['#0f172a', '#6366f1', '#67e8f9'],
    asciiPreview: [
      '       ⠁⠃⠇⠏⣿⠏⠇⠃⠁          ',
      '     ⠁⠃⠇⠏⠿⣿⣿⠿⠏⠇⠃⠁        ',
      '     ⠁⠃⠇⠏⠿⣿⣿⠿⠏⠇⠃⠁        ',
      '       ⠁⠃⠇⠏⣿⠏⠇⠃⠁          ',
    ],
    config: makeTemplateConfig({
      scene: 'model_3d',
      builtInSculpture: 'floating_crystal',
      renderStyle: 'braille_dots',
      rampId: 'braille',
      cellSize: 7,
      seamlessLoop: true,
      loopDuration: 6,
      colors: ['#0f172a', '#6366f1', '#67e8f9', '#ffffff'],
      bloom: 0.62,
      trails: 0.26,
      particles: 0.32,
      layers: [
        {
          id: 'l_prism_bg',
          name: 'Aurora Glow',
          enabled: true,
          scene: 'curl_aurora',
          opacity: 0.35,
          blendMode: 'screen',
          scale: 1.3,
          speed: 0.6,
        },
      ],
    }),
  },
  {
    id: 'saas_editorial_atkinson',
    name: 'Swiss Editorial Grid',
    category: 'SaaS Hero',
    description:
      'Onde topografiche ultra-pulite in dithering Atkinson argento con loop continuo per siti design e studio.',
    badge: 'ATKINSON',
    accent: ['#18181b', '#71717a', '#f4f4f5'],
    asciiPreview: [
      ' ░░▒▒▓▓██▓▓▒▒░░  ░░▒▒▓▓██ ',
      '  ░░▒▒▓▓██▓▓▒▒░░░░▒▒▓▓██▓ ',
      ' ▒▒▓▓██▓▓▒▒░░  ░░▒▒▓▓██▓▓ ',
      '   ░░▒▒▓▓▒▒░░    ░░▒▒▓▓▒▒ ',
    ],
    config: makeTemplateConfig({
      scene: 'topo_waves',
      renderStyle: 'atkinson',
      cellSize: 6,
      dithering: true,
      edgeDetection: false,
      seamlessLoop: true,
      loopDuration: 8,
      paletteId: 'monochrome',
      colors: ['#18181b', '#71717a', '#d4d4d8', '#ffffff'],
      bloom: 0.2,
      trails: 0.14,
      rgbSplit: 0.0,
      particles: 0.12,
      contrast: 1.28,
    }),
  },
  {
    id: 'saas_neon_pixel_wave',
    name: 'HyperGrid Pixel Hero',
    category: 'SaaS Hero',
    description:
      'Fluido GPU tassellato in Pixel Mosaic con banner tipografico in Screen per launch page creative.',
    badge: 'PIXEL',
    accent: ['#2e1065', '#a855f7', '#38bdf8'],
    asciiPreview: [
      ' ▓▓██▓▓▒▒░░  ░░▒▒▓▓██▓▓▒▒ ',
      ' ██▓▓▒▒░░  ██  ░░▒▒▓▓██▓▓ ',
      ' ▓▓▒▒░░  ██████  ░░▒▒▓▓██ ',
      ' ▒▒░░  ░░▒▒▓▓▒▒░░  ░░▒▒▓▓ ',
    ],
    config: makeTemplateConfig({
      scene: 'fluid_swirl',
      renderStyle: 'pixel',
      cellSize: 10,
      kineticText: 'LAUNCH',
      paletteId: 'ultraviolet',
      colors: ['#2e1065', '#a855f7', '#38bdf8', '#f5f3ff'],
      bloom: 0.56,
      trails: 0.34,
      rgbSplit: 0.18,
      overlay: {
        enabled: true,
        scene: 'kinetic_text',
        opacity: 0.72,
        blendMode: 'screen',
        scale: 1.0,
        speed: 0.9,
      },
    }),
  },

  // =========================================================
  // 2. Cyber Humanoid (8 templates)
  // =========================================================
  {
    id: 'hum_astral_levitation',
    name: 'Astral Levitation',
    category: 'Cyber Humanoid',
    description:
      'Posa levitante con anelli orbitali accelerati, particelle 3D e scie luminose per showcase futuristici.',
    badge: 'POSE 3D',
    accent: ['#1d4ed8', '#38bdf8', '#c084fc'],
    asciiPreview: [
      '      .:+*#@W@#%*+:.      ',
      '   --==[\\(0@M@0)/]==--    ',
      '     .:/+*#X@X#*+/:.      ',
      '    * .::/i| |i\\::. *     ',
    ],
    config: makeTemplateConfig({
      scene: 'humanoid_3d',
      renderStyle: 'ascii',
      rampId: 'full_ascii_64',
      cellSize: 7,
      paletteId: 'glyphart_cosmic',
      colors: ['#1638b8', '#38bdf8', '#a855f7', '#ffffff'],
      bloom: 0.78,
      trails: 0.45,
      particles: 0.65,
      rgbSplit: 0.18,
      pose: {
        preset: 'levitate',
        headYaw: 0.18,
        armsRaise: 0.85,
        torsoTwist: -0.18,
        haloSpeed: 2.1,
        cameraFov: 34,
        lightAngle: 1.2,
        depthFog: 0.28,
      },
    }),
  },
  {
    id: 'hum_zen_singularity',
    name: 'Zen Singularity',
    category: 'Cyber Humanoid',
    description:
      'Figura in meditazione scolpita in Braille Matrix dorato con sfondo topografico morbido in Screen.',
    badge: 'BRAILLE',
    accent: ['#1e3a8a', '#ea580c', '#fbbf24'],
    asciiPreview: [
      '       ⠁⠃⠇⠏⠿⣿⠿⠏⠇⠃⠁        ',
      '     ⠃⠇⠏⠿⣿⣿⠿⣿⣿⠿⠏⠇⠃      ',
      '    ⠁⠃⠇⠏⠿⣿⣿⣿⠿⠏⠇⠃⠁      ',
      '  ⠁⠃⠇⠏⠟⠿⣿⠿⠟⠏⠇⠃⠁  ⠁⠃⠇⠏  ',
    ],
    config: makeTemplateConfig({
      scene: 'humanoid_3d',
      renderStyle: 'braille_dots',
      rampId: 'braille',
      cellSize: 6,
      paletteId: 'molten_glass',
      colors: ['#1e3a8a', '#ea580c', '#fbbf24', '#ffffff'],
      bloom: 0.68,
      trails: 0.52,
      particles: 0.48,
      pose: {
        preset: 'meditate',
        headYaw: 0,
        armsRaise: -0.25,
        torsoTwist: 0,
        haloSpeed: 1.5,
        cameraFov: 32,
        lightAngle: 2.35,
        depthFog: 0.34,
      },
      overlay: {
        enabled: true,
        scene: 'topo_waves',
        opacity: 0.32,
        blendMode: 'screen',
        scale: 1.1,
        speed: 0.55,
      },
    }),
  },
  {
    id: 'hum_glitch_sentinel',
    name: 'Glitch Sentinel 2099',
    category: 'Cyber Humanoid',
    description:
      'Sentinella cyberpunk in posa T-Pose con Sobel Edge affilato, row-tear glitch, RGB split e scanlines.',
    badge: 'VFX',
    accent: ['#4c1d95', '#ec4899', '#38bdf8'],
    asciiPreview: [
      '   /[{+?%08#@#80%?+}]/    ',
      ' ==!|/[[##@@@@@##]]/|!==  ',
      '   .:;/|[{+%08%+}]/;:..   ',
      '  ///  !|[{#%#}]|!  \\\\\\   ',
    ],
    config: makeTemplateConfig({
      scene: 'humanoid_3d',
      renderStyle: 'ascii',
      rampId: 'tech',
      cellSize: 8,
      edgeDetection: true,
      edgeThreshold: 0.22,
      colors: ['#3b0764', '#ec4899', '#38bdf8', '#ffffff'],
      bloom: 0.65,
      trails: 0.3,
      glitch: 0.42,
      rgbSplit: 0.52,
      scanlines: 0.32,
      particles: 0.38,
      pose: {
        preset: 'tpose',
        headYaw: -0.32,
        armsRaise: 0.12,
        torsoTwist: 0.24,
        haloSpeed: 2.6,
        cameraFov: 40,
        lightAngle: 0.45,
        depthFog: 0.18,
      },
    }),
  },
  {
    id: 'hum_holo_host',
    name: 'Hologram AI Host',
    category: 'Cyber Humanoid',
    description:
      'Assistente olografico in posa saluto renderizzato in Halftone ciano con nastri energetici in Add.',
    badge: 'MULTI-LAYER',
    accent: ['#0c4a6e', '#06b6d4', '#67e8f9'],
    asciiPreview: [
      '       · • ● ◉ ● • ·  ·●  ',
      '     • ● ◉ ⬤ ⬤ ◉ ● • ●◉   ',
      '      · • ● ◉ ◉ ● • ·     ',
      '     ~ · • ● ◉ ● • · ~    ',
    ],
    config: makeTemplateConfig({
      scene: 'humanoid_3d',
      renderStyle: 'halftone',
      cellSize: 7,
      colors: ['#0c4a6e', '#06b6d4', '#67e8f9', '#f0f9ff'],
      bloom: 0.56,
      trails: 0.32,
      rgbSplit: 0.18,
      particles: 0.35,
      pose: {
        preset: 'wave',
        headYaw: 0.22,
        armsRaise: 0.45,
        torsoTwist: 0.14,
        haloSpeed: 1.35,
        cameraFov: 36,
        lightAngle: 1.65,
        depthFog: 0.22,
      },
      overlay: {
        enabled: true,
        scene: 'ribbons',
        opacity: 0.42,
        blendMode: 'add',
        scale: 1.25,
        speed: 0.9,
      },
    }),
  },
  {
    id: 'hum_android_sculpture',
    name: 'Cyber Android Core',
    category: 'Cyber Humanoid',
    description:
      'Scultura 3D Cyber Humanoid illuminata PBR con stack N-Layer di nastri liquidi e creste dati.',
    badge: 'N-LAYER',
    accent: ['#1638b8', '#0ea5e9', '#e879f9'],
    asciiPreview: [
      '       .:/(@@@@)\\:.       ',
      '    --=[|##@WW@##|]=--    ',
      '       /|##@00@##|\\       ',
      '      .:/  |##|  \\:.      ',
    ],
    config: makeTemplateConfig({
      scene: 'model_3d',
      builtInSculpture: 'cyber_humanoid',
      renderStyle: 'ascii',
      rampId: 'full_ascii_64',
      cellSize: 7,
      pbrEnvironment: true,
      colors: ['#1638b8', '#0ea5e9', '#e879f9', '#ffffff'],
      bloom: 0.7,
      trails: 0.35,
      rgbSplit: 0.2,
      particles: 0.45,
      layers: [
        {
          id: 'l_and_rib',
          name: 'Energy Ribbons',
          enabled: true,
          scene: 'ribbons',
          opacity: 0.36,
          blendMode: 'add',
          scale: 1.1,
          speed: 0.85,
        },
        {
          id: 'l_and_topo',
          name: 'Holo Grid',
          enabled: true,
          scene: 'topo_waves',
          opacity: 0.28,
          blendMode: 'screen',
          scale: 1.2,
          speed: 0.5,
        },
      ],
    }),
  },
  {
    id: 'hum_ghost_shell',
    name: 'Ghost in the Shell',
    category: 'Cyber Humanoid',
    description:
      'Sagoma umanoide in Pixel Mosaic con scie fosforo lunghe, glitch intermittente e scanlines terminale.',
    badge: 'PIXEL',
    accent: ['#022c22', '#10b981', '#67e8f9'],
    asciiPreview: [
      '       ░░▓▓████▓▓░░       ',
      '    ░▒▓████████████▓▒░    ',
      '      ░▒▓▓██████▓▓▒░      ',
      '      ░▒▓█░    ░█▓▒░      ',
    ],
    config: makeTemplateConfig({
      scene: 'humanoid_3d',
      renderStyle: 'pixel',
      rampId: 'binary_hex',
      cellSize: 9,
      colors: ['#022c22', '#10b981', '#67e8f9', '#ecfdf5'],
      bloom: 0.58,
      trails: 0.58,
      glitch: 0.34,
      rgbSplit: 0.26,
      scanlines: 0.38,
      pose: {
        preset: 'idle',
        headYaw: -0.15,
        armsRaise: 0.2,
        torsoTwist: 0.12,
        haloSpeed: 1.75,
        cameraFov: 36,
        lightAngle: 1.1,
        depthFog: 0.3,
      },
    }),
  },
  {
    id: 'hum_monolith_dither',
    name: 'Noir Android Dither',
    category: 'Cyber Humanoid',
    description:
      'Ritratto umanoide in posa scultorea con dithering Atkinson bianco-nero, alto contrasto e aura bloom.',
    badge: 'ATKINSON',
    accent: ['#18181b', '#a1a1aa', '#ffffff'],
    asciiPreview: [
      '        ░▒▓████▓▒░        ',
      '   ░▒▓██████████████▓▒░   ',
      '        ░▒▓████▓▒░        ',
      '       ░▒▓█▓░░▓█▓▒░       ',
    ],
    config: makeTemplateConfig({
      scene: 'humanoid_3d',
      renderStyle: 'atkinson',
      cellSize: 6,
      dithering: true,
      edgeDetection: false,
      paletteId: 'monochrome',
      colors: ['#18181b', '#71717a', '#d4d4d8', '#ffffff'],
      bloom: 0.34,
      trails: 0.22,
      rgbSplit: 0.04,
      contrast: 1.36,
      vignette: 0.42,
      pose: {
        preset: 'tpose',
        headYaw: 0.1,
        armsRaise: 0.0,
        torsoTwist: -0.1,
        haloSpeed: 0.85,
        cameraFov: 35,
        lightAngle: 2.1,
        depthFog: 0.24,
      },
    }),
  },
  {
    id: 'hum_solar_oracle',
    name: 'Solar Oracle Loop',
    category: 'Cyber Humanoid',
    description:
      'Oracolo solare in loop continuo da 8 secondi con palette Molten Glass, aurora calda e particelle dorate.',
    badge: 'LOOP 8S',
    accent: ['#451a03', '#ea580c', '#fde047'],
    asciiPreview: [
      '      .:+*#%@@%#*+:.      ',
      '   .:+*#%@W(@@)W@%#*+:.   ',
      '     .:+*#%@WW@%#*+:.     ',
      '    ~ .:+*#/%\\#*+:. ~     ',
    ],
    config: makeTemplateConfig({
      scene: 'humanoid_3d',
      renderStyle: 'ascii',
      rampId: 'detailed',
      cellSize: 7,
      seamlessLoop: true,
      loopDuration: 8,
      paletteId: 'molten_glass',
      colors: ['#1e3a8a', '#ea580c', '#fbbf24', '#ffffff'],
      bloom: 0.76,
      trails: 0.42,
      particles: 0.56,
      rgbSplit: 0.14,
      pose: {
        preset: 'levitate',
        headYaw: 0.0,
        armsRaise: 0.65,
        torsoTwist: 0.0,
        haloSpeed: 1.5,
        cameraFov: 34,
        lightAngle: 0.9,
        depthFog: 0.26,
      },
      overlay: {
        enabled: true,
        scene: 'curl_aurora',
        opacity: 0.34,
        blendMode: 'screen',
        scale: 1.15,
        speed: 0.7,
      },
    }),
  },

  // =========================================================
  // 3. Animali & Natura (8 templates)
  // =========================================================
  {
    id: 'nat_wolf_alpha',
    name: 'Cyber Wolf Alpha',
    category: 'Animali & Natura',
    description:
      'Lupo low-poly 3D scolpito con edge detection Sobel, riflessi Ice Chrome e rotazione in seamless loop.',
    badge: 'SCULPT 3D',
    accent: ['#0f296b', '#38bdf8', '#e0f2fe'],
    asciiPreview: [
      '      /\\        /\\        ',
      '     /##\\______/##\\       ',
      '     |##(@)  (@)##|       ',
      '      \\___\\==/___/        ',
    ],
    config: makeTemplateConfig({
      scene: 'model_3d',
      builtInSculpture: 'wolf_lowpoly',
      renderStyle: 'ascii',
      rampId: 'full_ascii_64',
      cellSize: 7,
      seamlessLoop: true,
      loopDuration: 6,
      edgeDetection: true,
      edgeThreshold: 0.24,
      paletteId: 'ice_chrome',
      colors: ['#0f296b', '#0284c7', '#7dd3fc', '#ffffff'],
      bloom: 0.6,
      trails: 0.26,
      rgbSplit: 0.14,
      particles: 0.32,
    }),
  },
  {
    id: 'nat_wolf_dither',
    name: 'Arctic Wolf Atkinson',
    category: 'Animali & Natura',
    description:
      'Lupo poligonale in stile stampa editoriale Atkinson con sfumature ghiaccio e scia soffice.',
    badge: 'ATKINSON',
    accent: ['#1e293b', '#94a3b8', '#f8fafc'],
    asciiPreview: [
      '      ░▓        ▓░        ',
      '     ░▓██▓▒▒▒▒▓██▓░       ',
      '     ░▓██░▓░░▓░██▓░       ',
      '      ░▒▓██████▓▒░        ',
    ],
    config: makeTemplateConfig({
      scene: 'model_3d',
      builtInSculpture: 'wolf_lowpoly',
      renderStyle: 'atkinson',
      cellSize: 6,
      dithering: true,
      edgeDetection: false,
      colors: ['#0f172a', '#64748b', '#cbd5e1', '#ffffff'],
      bloom: 0.24,
      trails: 0.22,
      rgbSplit: 0.04,
      contrast: 1.32,
      vignette: 0.35,
    }),
  },
  {
    id: 'nat_butterfly_neon',
    name: 'Neon Morpho Butterfly',
    category: 'Animali & Natura',
    description:
      'Farfalla 3D in battito d’ali renderizzata in Halftone magenta-ciano con stack N-Layer di aurora e nastri.',
    badge: 'N-LAYER',
    accent: ['#4c1d95', '#e879f9', '#38bdf8'],
    asciiPreview: [
      '    ·•●◉●•·  ·•●◉●•·      ',
      '   •●◉⬤⬤◉●•||•●◉⬤⬤◉●•     ',
      '    ·•●◉⬤◉•||•◉⬤◉●•·      ',
      '       ·•●·  ·●•·         ',
    ],
    config: makeTemplateConfig({
      scene: 'model_3d',
      builtInSculpture: 'butterfly_wings',
      renderStyle: 'halftone',
      cellSize: 7,
      colors: ['#4c1d95', '#e879f9', '#38bdf8', '#fdf4ff'],
      bloom: 0.74,
      trails: 0.42,
      rgbSplit: 0.16,
      particles: 0.48,
      layers: [
        {
          id: 'l_bfly_aurora',
          name: 'Aurora Mist',
          enabled: true,
          scene: 'curl_aurora',
          opacity: 0.32,
          blendMode: 'screen',
          scale: 1.25,
          speed: 0.65,
        },
        {
          id: 'l_bfly_ribbons',
          name: 'Silk Trails',
          enabled: true,
          scene: 'ribbons',
          opacity: 0.25,
          blendMode: 'add',
          scale: 1.0,
          speed: 0.8,
        },
      ],
    }),
  },
  {
    id: 'nat_jellyfish_abyss',
    name: 'Abyssal Bioluminescence',
    category: 'Animali & Natura',
    description:
      'Medusa bioluminescente 3D in matrice Braille finissima con scie liquide profonde e loop ipnotico.',
    badge: 'BRAILLE',
    accent: ['#082f49', '#06b6d4', '#a855f7'],
    asciiPreview: [
      '       ⠁⠃⠇⠏⠿⣿⠿⠏⠇⠃⠁        ',
      '     ⠃⠇⠏⠿████████⠿⠏⠇⠃      ',
      '      ⠇ ⠏ ⠿ ⣿ ⠿ ⠏ ⠇       ',
      '      ⠁ ⠃ ⠇ ⠏ ⠇ ⠃ ⠁       ',
    ],
    config: makeTemplateConfig({
      scene: 'model_3d',
      builtInSculpture: 'jellyfish_bio',
      renderStyle: 'braille_dots',
      rampId: 'braille',
      cellSize: 6,
      seamlessLoop: true,
      loopDuration: 8,
      colors: ['#082f49', '#06b6d4', '#a855f7', '#e0f2fe'],
      bloom: 0.82,
      trails: 0.56,
      rgbSplit: 0.14,
      particles: 0.52,
      vignette: 0.36,
    }),
  },
  {
    id: 'nat_shark_cyber',
    name: 'Apex Mecha Shark',
    category: 'Animali & Natura',
    description:
      'Squalo meccanico 3D con glifi Tech/Code, edge detection metallico, glitch tactico e RGB split.',
    badge: 'MECHA 3D',
    accent: ['#0f296b', '#0284c7', '#38bdf8'],
    asciiPreview: [
      '           /|             ',
      '   <===[##@WW@###===>     ',
      '     `---\\####/---`       ',
      '           \\/             ',
    ],
    config: makeTemplateConfig({
      scene: 'model_3d',
      builtInSculpture: 'shark_mech',
      renderStyle: 'ascii',
      rampId: 'tech',
      cellSize: 7,
      edgeDetection: true,
      edgeThreshold: 0.22,
      paletteId: 'ice_chrome',
      colors: ['#0f296b', '#0284c7', '#38bdf8', '#ffffff'],
      bloom: 0.62,
      trails: 0.34,
      glitch: 0.24,
      rgbSplit: 0.3,
      particles: 0.3,
    }),
  },
  {
    id: 'nat_dragon_imperial',
    name: 'Imperial Fire Dragon',
    category: 'Animali & Natura',
    description:
      'Drago orientale a spirale in fiamme Molten Glass con stack N-Layer fluido e bloom cinematografico.',
    badge: 'N-LAYER',
    accent: ['#7f1d1d', '#ea580c', '#fde047'],
    asciiPreview: [
      '     _.-+*#%@@%#*+-.      ',
      '   (@>   .:+*#@WW@#)      ',
      '    `--=+*#%@@W@#/`       ',
      '        .:+*#%@/`         ',
    ],
    config: makeTemplateConfig({
      scene: 'model_3d',
      builtInSculpture: 'dragon_coil',
      renderStyle: 'ascii',
      rampId: 'full_ascii_64',
      cellSize: 7,
      paletteId: 'molten_glass',
      colors: ['#450a0a', '#ea580c', '#fbbf24', '#ffffff'],
      bloom: 0.84,
      trails: 0.48,
      rgbSplit: 0.18,
      particles: 0.54,
      layers: [
        {
          id: 'l_drag_fluid',
          name: 'Ember Swirl',
          enabled: true,
          scene: 'fluid_swirl',
          opacity: 0.38,
          blendMode: 'add',
          scale: 1.15,
          speed: 0.9,
        },
        {
          id: 'l_drag_topo',
          name: 'Heat Waves',
          enabled: true,
          scene: 'topo_waves',
          opacity: 0.24,
          blendMode: 'screen',
          scale: 1.0,
          speed: 0.6,
        },
      ],
    }),
  },
  {
    id: 'nat_bonsai_zen',
    name: 'Zen Bonsai Matrix',
    category: 'Animali & Natura',
    description:
      'Albero Bonsai 3D scolpito in Braille verde smeraldo con onde topografiche calme in seamless loop.',
    badge: 'ZEN LOOP',
    accent: ['#064e3b', '#22c55e', '#bbf7d0'],
    asciiPreview: [
      '       ⠁⠃⠇⠏⠿⣿⠿⠏⠇⠃⠁        ',
      '     ⠁⠃⠇⠏⠿⣿⣿⣿⠿⠏⠇⠃⠁      ',
      '          \\⣿||⣿/          ',
      '       [==========]       ',
    ],
    config: makeTemplateConfig({
      scene: 'model_3d',
      builtInSculpture: 'bonsai_tree',
      renderStyle: 'braille_dots',
      rampId: 'braille',
      cellSize: 7,
      seamlessLoop: true,
      loopDuration: 8,
      paletteId: 'cyber_emerald',
      colors: ['#064e3b', '#10b981', '#86efac', '#ecfdf5'],
      bloom: 0.5,
      trails: 0.24,
      rgbSplit: 0.05,
      particles: 0.26,
      overlay: {
        enabled: true,
        scene: 'topo_waves',
        opacity: 0.26,
        blendMode: 'screen',
        scale: 1.2,
        speed: 0.45,
      },
    }),
  },
  {
    id: 'nat_dragon_pixel',
    name: '8-Bit Arcade Dragon',
    category: 'Animali & Natura',
    description:
      'Drago 3D in stile Pixel Mosaic 16-bit con palette cremisi-oro, glitch leggero e scanlines arcade.',
    badge: 'PIXEL',
    accent: ['#4c0519', '#f43f5e', '#fbbf24'],
    asciiPreview: [
      '     ░░▓▓██████▓▓░░       ',
      '   ██▓▓░░  ░░▓▓████▓▓     ',
      '     ▓▓████▓▓██████▓░     ',
      '        ░░▓▓████▓▓░       ',
    ],
    config: makeTemplateConfig({
      scene: 'model_3d',
      builtInSculpture: 'dragon_coil',
      renderStyle: 'pixel',
      cellSize: 10,
      colors: ['#4c0519', '#f43f5e', '#fbbf24', '#fffbeb'],
      bloom: 0.48,
      trails: 0.28,
      glitch: 0.16,
      rgbSplit: 0.22,
      scanlines: 0.36,
      contrast: 1.22,
    }),
  },

  // =========================================================
  // 4. Oggetti & Sci-Fi (8 templates)
  // =========================================================
  {
    id: 'scifi_cyber_skull',
    name: 'Neon Cyber Skull',
    category: 'Oggetti & Sci-Fi',
    description:
      'Teschio cyber 3D ad alto impatto con glifi ASCII HD, row-tear glitch, aberrazione RGB e bloom neon.',
    badge: 'CYBER 3D',
    accent: ['#3b0764', '#ec4899', '#38bdf8'],
    asciiPreview: [
      '       .::*####*::.       ',
      '      |##@  ()  @##|      ',
      '       \\##  /\\  ##/       ',
      '        |########|        ',
    ],
    config: makeTemplateConfig({
      scene: 'model_3d',
      builtInSculpture: 'cyber_skull',
      renderStyle: 'ascii',
      rampId: 'full_ascii_64',
      cellSize: 7,
      edgeDetection: true,
      edgeThreshold: 0.23,
      colors: ['#3b0764', '#ec4899', '#38bdf8', '#ffffff'],
      bloom: 0.76,
      trails: 0.34,
      glitch: 0.36,
      rgbSplit: 0.44,
      scanlines: 0.26,
      particles: 0.4,
    }),
  },
  {
    id: 'scifi_saturn_rings',
    name: 'Saturn Orbital Loop',
    category: 'Oggetti & Sci-Fi',
    description:
      'Saturno 3D con anelli inclinati in retino Halftone caldo, sfondo aurora e orbita in loop perfetto da 8s.',
    badge: 'HALFTONE',
    accent: ['#1e3a8a', '#ea580c', '#fbbf24'],
    asciiPreview: [
      '        ·•●◉⬤◉●•·         ',
      '   ═══(●◉⬤⬤⬤⬤◉●)═══       ',
      '   `───·•●◉⬤◉●•·───`      ',
      '           ··             ',
    ],
    config: makeTemplateConfig({
      scene: 'model_3d',
      builtInSculpture: 'saturn_planet',
      renderStyle: 'halftone',
      cellSize: 8,
      seamlessLoop: true,
      loopDuration: 8,
      paletteId: 'molten_glass',
      colors: ['#1e3a8a', '#ea580c', '#fbbf24', '#ffffff'],
      bloom: 0.68,
      trails: 0.3,
      rgbSplit: 0.14,
      particles: 0.46,
      overlay: {
        enabled: true,
        scene: 'curl_aurora',
        opacity: 0.28,
        blendMode: 'screen',
        scale: 1.3,
        speed: 0.5,
      },
    }),
  },
  {
    id: 'scifi_dna_helix',
    name: 'Quantum DNA Helix',
    category: 'Oggetti & Sci-Fi',
    description:
      'Doppia elica 3D scolpita in Braille Matrix reattiva all’audio con bagliore biotecnologico smeraldo-ciano.',
    badge: 'AUDIO 3D',
    accent: ['#064e3b', '#10b981', '#38bdf8'],
    asciiPreview: [
      '     ⣿════════════⣿      ',
      '       ⠿════════⠿        ',
      '         ⠏⣿⣿⠏          ',
      '       ⠿════════⠿        ',
    ],
    config: makeTemplateConfig({
      scene: 'model_3d',
      builtInSculpture: 'dna_helix',
      renderStyle: 'braille_dots',
      rampId: 'braille',
      cellSize: 6,
      audioReactive: true,
      audioGain: 1.5,
      audioRouting: {
        bass: 'scale',
        mid: 'bloom',
        treble: 'rgbSplit',
      },
      colors: ['#064e3b', '#10b981', '#38bdf8', '#ecfdf5'],
      bloom: 0.74,
      trails: 0.44,
      rgbSplit: 0.16,
      particles: 0.38,
    }),
  },
  {
    id: 'scifi_space_rocket',
    name: 'Retro Orbital Rocket',
    category: 'Oggetti & Sci-Fi',
    description:
      'Razzo spaziale 3D in Pixel Mosaic con scia motore accesa, stelle particellari e loop orbitale da 6s.',
    badge: 'PIXEL',
    accent: ['#1e3a8a', '#f97316', '#fde047'],
    asciiPreview: [
      '           ▓▓             ',
      '          ████            ',
      '        ▓▓████▓▓          ',
      '          ▒░░▒            ',
    ],
    config: makeTemplateConfig({
      scene: 'model_3d',
      builtInSculpture: 'space_rocket',
      renderStyle: 'pixel',
      cellSize: 9,
      seamlessLoop: true,
      loopDuration: 6,
      paletteId: 'molten_glass',
      colors: ['#1e3a8a', '#f97316', '#fde047', '#ffffff'],
      bloom: 0.66,
      trails: 0.42,
      rgbSplit: 0.16,
      particles: 0.62,
    }),
  },
  {
    id: 'scifi_floating_crystal',
    name: 'Astral Prism Crystal',
    category: 'Oggetti & Sci-Fi',
    description:
      'Cristallo prismatico 3D sospeso in stack N-Layer con SDF Torus e Liquid Ribbons in blend Add.',
    badge: 'N-LAYER',
    accent: ['#2e1065', '#7c3aed', '#38bdf8'],
    asciiPreview: [
      '           /\\             ',
      '         .:##:.           ',
      '         `:##:`           ',
      '           \\/             ',
    ],
    config: makeTemplateConfig({
      scene: 'model_3d',
      builtInSculpture: 'floating_crystal',
      renderStyle: 'ascii',
      rampId: 'full_ascii_64',
      cellSize: 7,
      paletteId: 'ultraviolet',
      colors: ['#2e1065', '#7c3aed', '#38bdf8', '#f5f3ff'],
      bloom: 0.78,
      trails: 0.38,
      rgbSplit: 0.2,
      particles: 0.46,
      layers: [
        {
          id: 'l_crys_sdf',
          name: 'Orbital Field',
          enabled: true,
          scene: 'sdf_torus',
          opacity: 0.3,
          blendMode: 'add',
          scale: 1.2,
          speed: 0.7,
        },
        {
          id: 'l_crys_rib',
          name: 'Prism Waves',
          enabled: true,
          scene: 'ribbons',
          opacity: 0.26,
          blendMode: 'screen',
          scale: 1.0,
          speed: 0.85,
        },
      ],
    }),
  },
  {
    id: 'scifi_cyber_eye',
    name: 'Bionic Optic Scanner',
    category: 'Oggetti & Sci-Fi',
    description:
      'Occhio bionico 3D con iride rotante, glifi Tech/Code, scanlines tattiche e micro-glitch di scansione.',
    badge: 'SCANNER',
    accent: ['#022c22', '#10b981', '#5eead4'],
    asciiPreview: [
      '     .-=+*%##%*+=-.       ',
      '   <  [ ( @@@ ) ]  >      ',
      '     `-=#*%##%*#=-`       ',
      '        ::::::::          ',
    ],
    config: makeTemplateConfig({
      scene: 'model_3d',
      builtInSculpture: 'cyber_eye',
      renderStyle: 'ascii',
      rampId: 'tech',
      cellSize: 7,
      edgeDetection: true,
      edgeThreshold: 0.2,
      paletteId: 'cyber_emerald',
      colors: ['#022c22', '#10b981', '#5eead4', '#ecfdf5'],
      bloom: 0.64,
      trails: 0.32,
      glitch: 0.22,
      rgbSplit: 0.2,
      scanlines: 0.34,
    }),
  },
  {
    id: 'scifi_pulsing_heart',
    name: 'Cyber Heartbeat Core',
    category: 'Oggetti & Sci-Fi',
    description:
      'Cuore volumetrico pulsante in retino Halftone cremisi-rosa pilotato dai bassi audio con scia luminosa.',
    badge: 'AUDIO FX',
    accent: ['#4c0519', '#f43f5e', '#fda4af'],
    asciiPreview: [
      '     ·•●◉●•  •●◉●•·       ',
      '    •●◉⬤⬤⬤⬤⬤⬤⬤⬤◉●•        ',
      '      ·•●◉⬤⬤⬤⬤◉●•·        ',
      '          ·•●•·           ',
    ],
    config: makeTemplateConfig({
      scene: 'model_3d',
      builtInSculpture: 'pulsing_heart',
      renderStyle: 'halftone',
      cellSize: 7,
      audioReactive: true,
      audioGain: 1.65,
      audioRouting: {
        bass: 'scale',
        mid: 'bloom',
        treble: 'intensity',
      },
      colors: ['#4c0519', '#f43f5e', '#fda4af', '#fff1f2'],
      bloom: 0.78,
      trails: 0.45,
      rgbSplit: 0.14,
      particles: 0.42,
    }),
  },
  {
    id: 'scifi_mech_drone',
    name: 'Recon Mech Drone',
    category: 'Oggetti & Sci-Fi',
    description:
      'Drone meccanico 3D in dithering Atkinson blu-ciano sovrapposto a curve topografiche radar in Screen.',
    badge: 'ATKINSON',
    accent: ['#0f172a', '#06b6d4', '#a855f7'],
    asciiPreview: [
      '   ▓▓▓▓\\      /▓▓▓▓       ',
      '      ░▒[(██)]▒░          ',
      '     /  ░▓██▓░  \\         ',
      '        `────`            ',
    ],
    config: makeTemplateConfig({
      scene: 'model_3d',
      builtInSculpture: 'mech_drone',
      renderStyle: 'atkinson',
      cellSize: 6,
      dithering: true,
      colors: ['#0f172a', '#06b6d4', '#a855f7', '#f0f9ff'],
      bloom: 0.42,
      trails: 0.24,
      rgbSplit: 0.24,
      scanlines: 0.22,
      overlay: {
        enabled: true,
        scene: 'topo_waves',
        opacity: 0.34,
        blendMode: 'screen',
        scale: 1.15,
        speed: 0.75,
      },
    }),
  },

  // =========================================================
  // 5. Audio & VFX (7 templates)
  // =========================================================
  {
    id: 'vfx_bass_kaleido',
    name: 'Bass Kaleidoscope Club',
    category: 'Audio & VFX',
    description:
      'Fluido GPU a 6 segmenti caleidoscopici pilotato in tempo reale da bassi, medi e alti con scie lunghe.',
    badge: 'AUDIO FX',
    accent: ['#4c1d95', '#e879f9', '#38bdf8'],
    asciiPreview: [
      ' ░▒▓█▓▒░  .:++:.  ░▒▓█▓▒░ ',
      ' ▒▓█@█▓▒.:+*##*+:.▒▓█@█▓▒ ',
      ' ░▒▓█▓▒░  :*@@*:  ░▒▓█▓▒░ ',
      '  .:░▒▓█▓▒░ :: ░▒▓█▓▒░:.  ',
    ],
    config: makeTemplateConfig({
      scene: 'fluid_swirl',
      renderStyle: 'ascii',
      rampId: 'blocks',
      cellSize: 9,
      kaleidoscope: 6,
      audioReactive: true,
      audioGain: 1.8,
      audioRouting: {
        bass: 'kaleidoscope',
        mid: 'bloom',
        treble: 'rgbSplit',
      },
      colors: ['#4c1d95', '#e879f9', '#38bdf8', '#ffffff'],
      bloom: 0.84,
      trails: 0.68,
      rgbSplit: 0.36,
      particles: 0.55,
      intensity: 1.2,
    }),
  },
  {
    id: 'vfx_cyber_tunnel_glsl',
    name: 'Warp Tunnel GLSL',
    category: 'Audio & VFX',
    description:
      'Shader GLSL custom a tunnel iperspaziale reattivo a mouse e audio, filtrato dal motore ASCII HD 64.',
    badge: 'GLSL',
    accent: ['#0f172a', '#06b6d4', '#a855f7'],
    asciiPreview: [
      ' \\\\  .:=+*#%@@%#*+=:.  // ',
      '  \\\\.:=+*#%@()@%#*+=:.//  ',
      '  //.:=+*#%@()@%#*+=:.\\\\  ',
      ' //  .:=+*#%@@%#*+=:.  \\\\ ',
    ],
    config: makeTemplateConfig({
      scene: 'curl_aurora',
      renderStyle: 'ascii',
      rampId: 'full_ascii_64',
      cellSize: 7,
      audioReactive: true,
      audioGain: 1.5,
      audioRouting: {
        bass: 'intensity',
        mid: 'bloom',
        treble: 'glitch',
      },
      colors: ['#0f172a', '#06b6d4', '#a855f7', '#ffffff'],
      bloom: 0.78,
      trails: 0.48,
      rgbSplit: 0.28,
      particles: 0.42,
      customShader: {
        enabled: true,
        code: GLSL_CYBER_TUNNEL,
      },
    }),
  },
  {
    id: 'vfx_blackhole_shader',
    name: 'Event Horizon Shader',
    category: 'Audio & VFX',
    description:
      'Buco nero procedurale in GLSL con disco di accrescimento incandescente, photon ring e bloom cinematografico.',
    badge: 'GLSL',
    accent: ['#1e3a8a', '#ea580c', '#fbbf24'],
    asciiPreview: [
      '     .:-=+*#%@%#*+=-:.    ',
      '  .:=+*#%@      @%#*+=:.  ',
      ' -=+*#%@@W      W@@%#*+=- ',
      '     .:-=+*#%@%#*+=-:.    ',
    ],
    config: makeTemplateConfig({
      scene: 'sdf_torus',
      renderStyle: 'ascii',
      rampId: 'detailed',
      cellSize: 7,
      paletteId: 'molten_glass',
      colors: ['#1e3a8a', '#ea580c', '#fbbf24', '#ffffff'],
      bloom: 0.88,
      trails: 0.5,
      rgbSplit: 0.18,
      vignette: 0.46,
      contrast: 1.2,
      customShader: {
        enabled: true,
        code: GLSL_BLACK_HOLE,
      },
    }),
  },
  {
    id: 'vfx_dna_synth',
    name: 'Bio-Synth DNA Pulse',
    category: 'Audio & VFX',
    description:
      'Doppia elica GLSL in Braille Matrix con modulazione audio su scala, intensità e bagliore biologico.',
    badge: 'GLSL',
    accent: ['#064e3b', '#10b981', '#38bdf8'],
    asciiPreview: [
      '    ⠁⠃⠇⠏⣿══════⣿⠏⠇⠃⠁      ',
      '      ⠃⠇⠏⣿══⣿⠏⠇⠃          ',
      '        ⠇⠏⣿⣿⠏⠇          ',
      '      ⠃⠇⠏⣿══⣿⠏⠇⠃          ',
    ],
    config: makeTemplateConfig({
      scene: 'fluid_swirl',
      renderStyle: 'braille_dots',
      rampId: 'braille',
      cellSize: 7,
      audioReactive: true,
      audioGain: 1.6,
      audioRouting: {
        bass: 'scale',
        mid: 'intensity',
        treble: 'bloom',
      },
      colors: ['#064e3b', '#10b981', '#38bdf8', '#ecfdf5'],
      bloom: 0.72,
      trails: 0.44,
      rgbSplit: 0.14,
      customShader: {
        enabled: true,
        code: GLSL_DNA_HELIX,
      },
    }),
  },
  {
    id: 'vfx_plasma_rave',
    name: 'Plasma Ring Rave',
    category: 'Audio & VFX',
    description:
      'Shader GLSL Plasma Rings in Halftone a 8 segmenti caleidoscopici con audio-reattività esplosiva per live VJ.',
    badge: 'GLSL',
    accent: ['#1638b8', '#38bdf8', '#f43f5e'],
    asciiPreview: [
      '  ·•●◉●•· ·•●⬤●•· ·•●◉●•· ',
      ' •●◉⬤◉●•  ●◉⬤⬤⬤◉●  •●◉⬤◉●•',
      '  ·•●◉●•· ·•●⬤●•· ·•●◉●•· ',
      '    ·•●·   ·•●◉●•·   ·•●· ',
    ],
    config: makeTemplateConfig({
      scene: 'curl_aurora',
      renderStyle: 'halftone',
      cellSize: 8,
      kaleidoscope: 8,
      audioReactive: true,
      audioGain: 1.9,
      audioRouting: {
        bass: 'bloom',
        mid: 'intensity',
        treble: 'rgbSplit',
      },
      colors: ['#1638b8', '#38bdf8', '#f43f5e', '#ffffff'],
      bloom: 0.86,
      trails: 0.6,
      rgbSplit: 0.34,
      particles: 0.5,
      customShader: {
        enabled: true,
        code: DEFAULT_GLSL_SHADER,
      },
    }),
  },
  {
    id: 'vfx_hyper_mirror',
    name: 'Hyper Mirror 3-Layer',
    category: 'Audio & VFX',
    description:
      'Simmetria X+Y in Pixel Mosaic che fonde Fluid Swirl, Ribbons e SDF Torus in un mandala audio-reattivo.',
    badge: 'N-LAYER',
    accent: ['#1e1b4b', '#ec4899', '#22d3ee'],
    asciiPreview: [
      ' ██▓▓▒▒░░  ░░░░  ░░▒▒▓▓██ ',
      ' ▓▓██▓▓▒▒  ████  ▒▒▓▓██▓▓ ',
      ' ▓▓██▓▓▒▒  ████  ▒▒▓▓██▓▓ ',
      ' ██▓▓▒▒░░  ░░░░  ░░▒▒▓▓██ ',
    ],
    config: makeTemplateConfig({
      scene: 'fluid_swirl',
      renderStyle: 'pixel',
      cellSize: 9,
      mirrorX: true,
      mirrorY: true,
      audioReactive: true,
      audioGain: 1.7,
      audioRouting: {
        bass: 'intensity',
        mid: 'bloom',
        treble: 'glitch',
      },
      colors: ['#1e1b4b', '#ec4899', '#22d3ee', '#ffffff'],
      bloom: 0.76,
      trails: 0.54,
      rgbSplit: 0.3,
      layers: [
        {
          id: 'l_mir_rib',
          name: 'Mirror Ribbons',
          enabled: true,
          scene: 'ribbons',
          opacity: 0.45,
          blendMode: 'add',
          scale: 1.1,
          speed: 1.1,
        },
        {
          id: 'l_mir_sdf',
          name: 'Core Knot',
          enabled: true,
          scene: 'sdf_torus',
          opacity: 0.4,
          blendMode: 'difference',
          scale: 0.9,
          speed: 0.85,
        },
      ],
    }),
  },
  {
    id: 'vfx_sub_bass_dither',
    name: 'Sub-Bass Atkinson Strobe',
    category: 'Audio & VFX',
    description:
      'Torus SDF con torsione estrema in dithering Atkinson ad alto contrasto, glitch sui bassi e RGB split.',
    badge: 'ATKINSON',
    accent: ['#18181b', '#f43f5e', '#ffffff'],
    asciiPreview: [
      '   ░▒▓██▓▒░ // ░▒▓██▓▒░   ',
      '  ▒▓█████▓▒    ▒▓█████▓▒  ',
      '   ░▒▓██▓▒░ // ░▒▓██▓▒░   ',
      '     ░▒▓▒░      ░▒▓▒░     ',
    ],
    config: makeTemplateConfig({
      scene: 'sdf_torus',
      renderStyle: 'atkinson',
      cellSize: 6,
      dithering: true,
      twist: 0.9,
      audioReactive: true,
      audioGain: 1.85,
      audioRouting: {
        bass: 'glitch',
        mid: 'scale',
        treble: 'rgbSplit',
      },
      colors: ['#18181b', '#f43f5e', '#e4e4e7', '#ffffff'],
      bloom: 0.46,
      trails: 0.36,
      glitch: 0.38,
      rgbSplit: 0.42,
      contrast: 1.38,
    }),
  },

  // =========================================================
  // 6. Retro CRT (7 templates)
  // =========================================================
  {
    id: 'crt_mac_1984',
    name: 'Macintosh 1984 Dither',
    category: 'Retro CRT',
    description:
      'Omaggio al dithering Atkinson monocromatico originale con scultura SDF 3D e micro-scanlines vintage.',
    badge: 'ATKINSON',
    accent: ['#27272a', '#71717a', '#f4f4f5'],
    asciiPreview: [
      ' ░ ░▒▓█▓▒░ ░  ░ ░▒▓█▓▒░ ░ ',
      '  ░▒▓███▓▒░    ░▒▓███▓▒░  ',
      ' ░▒▓██▓██▓▒░  ░▒▓██▓██▓▒░ ',
      '  ░ ░▒▓█▓▒░ ░░ ░▒▓█▓▒░ ░  ',
    ],
    config: makeTemplateConfig({
      scene: 'sdf_torus',
      renderStyle: 'atkinson',
      cellSize: 6,
      dithering: true,
      edgeDetection: false,
      paletteId: 'monochrome',
      colors: ['#18181b', '#71717a', '#d4d4d8', '#ffffff'],
      bloom: 0.14,
      trails: 0.1,
      rgbSplit: 0.0,
      particles: 0.0,
      scanlines: 0.26,
      vignette: 0.38,
      contrast: 1.32,
    }),
  },
  {
    id: 'crt_matrix_mainframe',
    name: 'Matrix Mainframe CRT',
    category: 'Retro CRT',
    description:
      'Pioggia digitale GLSL con glifi Binary/Hex, celle ANSI illuminate, phosphor trails e tubo catodico verde.',
    badge: 'GLSL',
    accent: ['#022c22', '#059669', '#34d399'],
    asciiPreview: [
      ' 0  A  1  F  0  9  C  1  E',
      ' 1  7  #  2  B  0  #  4  9',
      ' F  #  8  E  #  5  3  #  0',
      ' #  3  0  #  7  A  1  D  #',
    ],
    config: makeTemplateConfig({
      scene: 'curl_aurora',
      renderStyle: 'ascii',
      rampId: 'binary_hex',
      fontId: 'condensed',
      cellSize: 9,
      ansiBg: true,
      paletteId: 'cyber_emerald',
      colors: ['#022c22', '#059669', '#34d399', '#ecfdf5'],
      bloom: 0.6,
      trails: 0.62,
      rgbSplit: 0.08,
      scanlines: 0.45,
      vignette: 0.48,
      customShader: {
        enabled: true,
        code: GLSL_MATRIX_RAIN,
      },
    }),
  },
  {
    id: 'crt_arcade_mosaic',
    name: 'Arcade 8-Bit Mosaic',
    category: 'Retro CRT',
    description:
      'Tassellatura Pixel / Mosaic a 4 quadranti simmetrici con aberrazione cromatica e scanlines da cabinato.',
    badge: 'PIXEL',
    accent: ['#312e81', '#f43f5e', '#fbbf24'],
    asciiPreview: [
      ' ██▓▓▒▒░░  ░░▒▒▓▓██  ██▓▓ ',
      ' ▓▓██▓▓▒▒  ▒▒▓▓██▓▓  ▓▓██ ',
      ' ▒▒▓▓██▓▓  ▓▓██▓▓▒▒  ▒▒▓▓ ',
      ' ░░▒▒▓▓██  ██▓▓▒▒░░  ░░▒▒ ',
    ],
    config: makeTemplateConfig({
      scene: 'ribbons',
      renderStyle: 'pixel',
      cellSize: 12,
      kaleidoscope: 4,
      colors: ['#312e81', '#f43f5e', '#fbbf24', '#ffffff'],
      bloom: 0.44,
      trails: 0.28,
      rgbSplit: 0.36,
      glitch: 0.18,
      scanlines: 0.48,
      vignette: 0.42,
      contrast: 1.22,
    }),
  },
  {
    id: 'crt_amber_vt100',
    name: 'Phosphor Amber VT100',
    category: 'Retro CRT',
    description:
      'Terminale ambra anni ’80 con creste topografiche a soli simboli, sfondo ANSI caldo e forte vignettatura.',
    badge: 'CRT',
    accent: ['#451a03', '#d97706', '#fbbf24'],
    asciiPreview: [
      ' .,:;~-_+<>!|/\\?=*#%&$@#  ',
      '  ~-_+<>!|/\\?=*#%&$@#%*=  ',
      ' .,:;~-_+<>!|/\\?=*#%&$@#  ',
      '    .:;~-_+<>!|/\\?=*#%*:  ',
    ],
    config: makeTemplateConfig({
      scene: 'topo_waves',
      renderStyle: 'ascii',
      rampId: 'symbols_only',
      fontId: 'condensed',
      cellSize: 9,
      ansiBg: true,
      colors: ['#451a03', '#d97706', '#fbbf24', '#fef3c7'],
      bloom: 0.46,
      trails: 0.38,
      rgbSplit: 0.08,
      scanlines: 0.52,
      vignette: 0.54,
      contrast: 1.28,
    }),
  },
  {
    id: 'crt_vhs_skull',
    name: 'VHS Tracking Skull',
    category: 'Retro CRT',
    description:
      'Teschio 3D su nastro VHS rovinato con celle ANSI, forti scanlines, row-tear glitch e deriva cromatica.',
    badge: 'VHS FX',
    accent: ['#1e1b4b', '#f43f5e', '#22d3ee'],
    asciiPreview: [
      '  --- .::######::. ---    ',
      '  /// |#@  ()  @#| ///    ',
      '  ---  \\#  /\\  #/  ---    ',
      '  \\\\\\   |######|   \\\\\\    ',
    ],
    config: makeTemplateConfig({
      scene: 'model_3d',
      builtInSculpture: 'cyber_skull',
      renderStyle: 'ascii',
      rampId: 'letters_digits',
      fontId: 'condensed',
      cellSize: 8,
      ansiBg: true,
      colors: ['#1e1b4b', '#f43f5e', '#22d3ee', '#ffffff'],
      bloom: 0.52,
      trails: 0.4,
      glitch: 0.56,
      rgbSplit: 0.58,
      scanlines: 0.56,
      vignette: 0.5,
    }),
  },
  {
    id: 'crt_gameboy_pocket',
    name: 'Handheld Dot Matrix',
    category: 'Retro CRT',
    description:
      'Schermo LCD portatile anni ’90 a 4 toni oliva in Pixel Mosaic con nastri fluidi in loop continuo.',
    badge: 'PIXEL',
    accent: ['#0f380f', '#306230', '#9bbc0f'],
    asciiPreview: [
      ' ░░▒▒▓▓██▓▓▒▒░░  ░░▒▒▓▓██ ',
      ' ▒▒▓▓██▓▓▒▒░░  ░░▒▒▓▓██▓▓ ',
      ' ▓▓██▓▓▒▒░░  ░░▒▒▓▓██▓▓▒▒ ',
      ' ██▓▓▒▒░░  ░░▒▒▓▓██▓▓▒▒░░ ',
    ],
    config: makeTemplateConfig({
      scene: 'ribbons',
      renderStyle: 'pixel',
      cellSize: 10,
      seamlessLoop: true,
      loopDuration: 6,
      colors: ['#0f380f', '#306230', '#8bac0f', '#9bbc0f'],
      bloom: 0.08,
      trails: 0.16,
      rgbSplit: 0.0,
      particles: 0.0,
      scanlines: 0.34,
      vignette: 0.32,
      contrast: 1.24,
    }),
  },
  {
    id: 'crt_commodore_braille',
    name: 'Teletext Braille C64',
    category: 'Retro CRT',
    description:
      'Estetica home-computer anni ’80 in Braille Matrix blu-ciano con sfondo ANSI e scanlines catodiche.',
    badge: 'BRAILLE',
    accent: ['#172554', '#2563eb', '#93c5fd'],
    asciiPreview: [
      ' ⠁⠃⠇⠏⠟⠿⣿⠿⠟⠏⠇⠃⠁  ⠁⠃⠇⠏⠟⠿ ',
      ' ⠏⠟⠿⣿⠿⠟⠏⠇⠃⠁  ⠁⠃⠇⠏⠟⠿⣿⠿⠏ ',
      ' ⠁⠃⠇⠏⠟⠿⣿⠿⠟⠏⠇⠃⠁  ⠇⠏⠟⠿⣿⠿ ',
      '   ⠁⠃⠇⠏⠟⠿⣿⠿⠟⠏⠇⠃⠁  ⠁⠃⠇⠏ ',
    ],
    config: makeTemplateConfig({
      scene: 'curl_aurora',
      renderStyle: 'braille_dots',
      rampId: 'braille',
      cellSize: 8,
      ansiBg: true,
      colors: ['#172554', '#2563eb', '#93c5fd', '#eff6ff'],
      bloom: 0.36,
      trails: 0.26,
      rgbSplit: 0.1,
      scanlines: 0.44,
      vignette: 0.46,
    }),
  },

  // =========================================================
  // 7. 3D Showcase (7 templates)
  // =========================================================
  {
    id: 'show_chrome_torus',
    name: 'Chrome Torus Raymarch',
    category: '3D Showcase',
    description:
      'Scultura Torus Knot in raymarching SDF con torsione continua, edge Sobel precisi e riflessi ghiaccio.',
    badge: 'SDF 3D',
    accent: ['#0f296b', '#0284c7', '#7dd3fc'],
    asciiPreview: [
      '     .:/+*#%@W@@W@%#*+/:. ',
      '   .:/+*#%@W/    \\W@%#*+/.',
      '   .:/+*#%@W\\    /W@%#*+/.',
      '     .:/+*#%@W@@W@%#*+/:. ',
    ],
    config: makeTemplateConfig({
      scene: 'sdf_torus',
      renderStyle: 'ascii',
      rampId: 'full_ascii_64',
      cellSize: 7,
      twist: 0.45,
      edgeDetection: true,
      edgeThreshold: 0.24,
      paletteId: 'ice_chrome',
      colors: ['#0f296b', '#0284c7', '#7dd3fc', '#ffffff'],
      bloom: 0.64,
      trails: 0.24,
      rgbSplit: 0.12,
      particles: 0.28,
    }),
  },
  {
    id: 'show_vrm_stage',
    name: 'VRM / GLB Stage Pro',
    category: '3D Showcase',
    description:
      'Palco 3D calibrato in modalità colori originali (Source) per importare avatar .VRM o modelli .GLB/.OBJ.',
    badge: '3D STAGE',
    accent: ['#1d4ed8', '#38bdf8', '#a855f7'],
    asciiPreview: [
      '  +--------------------+  ',
      '  |   .:/+*#%@@%#*+/:. |  ',
      '  |    [ 3D VRM/GLB ]  |  ',
      '  +--------------------+  ',
    ],
    config: makeTemplateConfig({
      scene: 'model_3d',
      builtInSculpture: 'cyber_humanoid',
      renderStyle: 'ascii',
      rampId: 'full_ascii_64',
      cellSize: 7,
      colorMode: 'source',
      edgeDetection: true,
      edgeThreshold: 0.26,
      paletteId: 'glyphart_cosmic',
      colors: ['#1638b8', '#38bdf8', '#a855f7', '#ffffff'],
      bloom: 0.48,
      trails: 0.2,
      rgbSplit: 0.08,
      particles: 0.3,
      vignette: 0.28,
    }),
  },
  {
    id: 'show_molten_orbit',
    name: 'Molten Glass Orbit',
    category: '3D Showcase',
    description:
      'Metaballs e nodi 3D fusi in stile Halftone Dots incandescente con distorsione onda e bloom elevato.',
    badge: 'HALFTONE',
    accent: ['#1e3a8a', '#ea580c', '#fbbf24'],
    asciiPreview: [
      '   · • ● ◉ ⬤ ◉ ● • ·      ',
      '  • ● ◉ ⬤ ⬤ ⬤ ◉ ● • ·     ',
      '   · • ● ◉ ⬤ ◉ ● • · •    ',
      '     · • ● ◉ ● • ·   ·    ',
    ],
    config: makeTemplateConfig({
      scene: 'sdf_torus',
      renderStyle: 'halftone',
      cellSize: 8,
      waveWarp: 0.2,
      paletteId: 'molten_glass',
      colors: ['#1e3a8a', '#ea580c', '#fbbf24', '#ffffff'],
      bloom: 0.74,
      trails: 0.35,
      rgbSplit: 0.16,
      particles: 0.32,
      contrast: 1.18,
    }),
  },
  {
    id: 'show_dual_dimension',
    name: 'Dual-Layer Sculpture',
    category: '3D Showcase',
    description:
      'Compositing in modalità Difference tra scultura SDF 3D e umanoide orbitante per geometrie surreali.',
    badge: 'MULTI-LAYER',
    accent: ['#2e1065', '#7c3aed', '#38bdf8'],
    asciiPreview: [
      '  //[{+%08#@##@#80%+}]\\\\  ',
      '  ||{+*%08@\\  /@80%*+}||  ',
      '  \\\\[{+%08#@##@#80%+}]//  ',
      '    .:;!/|[{+?%08}]|!;:   ',
    ],
    config: makeTemplateConfig({
      scene: 'sdf_torus',
      renderStyle: 'ascii',
      rampId: 'tech',
      cellSize: 8,
      paletteId: 'ultraviolet',
      colors: ['#2e1065', '#7c3aed', '#38bdf8', '#f5f3ff'],
      bloom: 0.62,
      trails: 0.32,
      rgbSplit: 0.2,
      overlay: {
        enabled: true,
        scene: 'humanoid_3d',
        opacity: 0.58,
        blendMode: 'difference',
        scale: 0.95,
        speed: 1.0,
      },
    }),
  },
  {
    id: 'show_marble_bust',
    name: 'Classical Marble Bust',
    category: '3D Showcase',
    description:
      'Statua classica 3D in marmo ASCII HD 64 con luce PBR museale, edge Sobel scolpiti e seamless loop 8s.',
    badge: 'MARMO 3D',
    accent: ['#27272a', '#a1a1aa', '#ffffff'],
    asciiPreview: [
      '        .:+*##*+:.        ',
      '       |##@    @##|       ',
      '      /|###@WW@###|\\      ',
      '     [==============]     ',
    ],
    config: makeTemplateConfig({
      scene: 'model_3d',
      builtInSculpture: 'ancient_bust',
      renderStyle: 'ascii',
      rampId: 'full_ascii_64',
      fontId: 'retro',
      cellSize: 6,
      pbrEnvironment: true,
      seamlessLoop: true,
      loopDuration: 8,
      edgeDetection: true,
      edgeThreshold: 0.24,
      paletteId: 'monochrome',
      colors: ['#27272a', '#71717a', '#e4e4e7', '#ffffff'],
      bloom: 0.32,
      trails: 0.16,
      rgbSplit: 0.04,
      particles: 0.18,
      vignette: 0.36,
      contrast: 1.24,
    }),
  },
  {
    id: 'show_vaporwave_statue',
    name: 'Vaporwave Bust Halftone',
    category: '3D Showcase',
    description:
      'Busto classico in retino Halftone neon rosa-ciano fuso con griglia topografica e nastri in N-Layer.',
    badge: 'N-LAYER',
    accent: ['#4c1d95', '#ec4899', '#22d3ee'],
    asciiPreview: [
      '        ·•●◉⬤◉●•·         ',
      '       ●◉⬤·    ·⬤◉●       ',
      '      ·•●◉⬤⬤⬤⬤⬤⬤◉●•·      ',
      '     ════════════════     ',
    ],
    config: makeTemplateConfig({
      scene: 'model_3d',
      builtInSculpture: 'ancient_bust',
      renderStyle: 'halftone',
      cellSize: 7,
      colors: ['#4c1d95', '#ec4899', '#22d3ee', '#fdf4ff'],
      bloom: 0.7,
      trails: 0.32,
      rgbSplit: 0.28,
      scanlines: 0.22,
      layers: [
        {
          id: 'l_vap_topo',
          name: 'Vapor Grid',
          enabled: true,
          scene: 'topo_waves',
          opacity: 0.36,
          blendMode: 'screen',
          scale: 1.15,
          speed: 0.65,
        },
        {
          id: 'l_vap_rib',
          name: 'Sunset Ribbons',
          enabled: true,
          scene: 'ribbons',
          opacity: 0.28,
          blendMode: 'add',
          scale: 1.0,
          speed: 0.7,
        },
      ],
    }),
  },
  {
    id: 'show_braille_monolith',
    name: 'Braille SDF Totem',
    category: '3D Showcase',
    description:
      'Scultura SDF con torsione armonica resa in punti Braille ultra-densi con riflessi ghiaccio in loop 6s.',
    badge: 'BRAILLE',
    accent: ['#0f296b', '#0284c7', '#7dd3fc'],
    asciiPreview: [
      '       ⠁⠃⠇⠏⠿⣿⠿⠏⠇⠃⠁        ',
      '     ⠃⠇⠏⠿⣿⠏  ⠏⣿⠿⠏⠇⠃      ',
      '     ⠃⠇⠏⠿⣿⠏  ⠏⣿⠿⠏⠇⠃      ',
      '       ⠁⠃⠇⠏⠿⣿⠿⠏⠇⠃⠁        ',
    ],
    config: makeTemplateConfig({
      scene: 'sdf_torus',
      renderStyle: 'braille_dots',
      rampId: 'braille',
      cellSize: 6,
      twist: 0.75,
      seamlessLoop: true,
      loopDuration: 6,
      paletteId: 'ice_chrome',
      colors: ['#0f296b', '#0284c7', '#7dd3fc', '#ffffff'],
      bloom: 0.58,
      trails: 0.28,
      rgbSplit: 0.1,
      particles: 0.26,
    }),
  },

  // =========================================================
  // 8. Typography (7 templates)
  // =========================================================
  {
    id: 'typo_kinetic_brand',
    name: 'Kinetic Brand Wave',
    category: 'Typography',
    description:
      'Tipografia bold animata con wave-warp fluido, bloom cosmico e RGB split ideale per titoli di lancio.',
    badge: 'KINETIC',
    accent: ['#1638b8', '#38bdf8', '#a855f7'],
    asciiPreview: [
      '  ###  #    #   # #### #  ',
      ' #     #     # #  #  # #  ',
      ' #  ## #      #   #### ## ',
      '  ###  ####   #   #    #  ',
    ],
    config: makeTemplateConfig({
      scene: 'kinetic_text',
      kineticText: 'GLYPH',
      renderStyle: 'ascii',
      rampId: 'full_ascii_64',
      fontId: 'slab',
      cellSize: 8,
      waveWarp: 0.28,
      paletteId: 'glyphart_cosmic',
      colors: ['#1638b8', '#38bdf8', '#a855f7', '#ffffff'],
      bloom: 0.66,
      trails: 0.34,
      rgbSplit: 0.22,
      particles: 0.28,
    }),
  },
  {
    id: 'typo_editorial_print',
    name: 'Editorial Print Poster',
    category: 'Typography',
    description:
      'Poster quadrato 1:1 in retino Halftone editoriale con maschera Luma sui Liquid Ribbons in movimento.',
    badge: 'HALFTONE',
    accent: ['#18181b', '#f43f5e', '#fb923c'],
    asciiPreview: [
      ' ●●●● ●●●●● ●   ● ●●●●  ● ',
      ' ●      ●   ●   ● ●   ● ● ',
      '  ●●●   ●   ●   ● ●   ● ● ',
      ' ●●●●   ●    ●●●  ●●●●  ● ',
    ],
    config: makeTemplateConfig({
      scene: 'kinetic_text',
      kineticText: 'STUDIO',
      renderStyle: 'halftone',
      fontId: 'retro',
      cellSize: 9,
      aspectRatio: '1:1',
      colors: ['#18181b', '#f43f5e', '#fb923c', '#fff7ed'],
      bloom: 0.3,
      trails: 0.16,
      rgbSplit: 0.08,
      contrast: 1.34,
      overlay: {
        enabled: true,
        scene: 'ribbons',
        opacity: 0.42,
        blendMode: 'mask',
        scale: 1.15,
        speed: 0.72,
      },
    }),
  },
  {
    id: 'typo_cyber_glitch',
    name: 'Glitch Headline 404',
    category: 'Typography',
    description:
      'Titolo Binary/Hex squarciato da row-tear glitch aggressivo, RGB split estremo e scanlines al neon.',
    badge: 'VFX',
    accent: ['#0f172a', '#22d3ee', '#e879f9'],
    asciiPreview: [
      ' 0110  1   1 1110  1111 1 ',
      ' 1     01 10 1   1 1    1 ',
      ' 1  //  010  1110  111 // ',
      ' 0110    1   1110  1111 1 ',
    ],
    config: makeTemplateConfig({
      scene: 'kinetic_text',
      kineticText: 'CYBER',
      renderStyle: 'ascii',
      rampId: 'binary_hex',
      fontId: 'mono',
      cellSize: 7,
      colors: ['#0f172a', '#22d3ee', '#e879f9', '#ffffff'],
      bloom: 0.72,
      trails: 0.42,
      glitch: 0.55,
      rgbSplit: 0.62,
      scanlines: 0.36,
      particles: 0.34,
    }),
  },
  {
    id: 'typo_atkinson_manifesto',
    name: 'Atkinson Manifesto',
    category: 'Typography',
    description:
      'Tipografia d’autore in dithering Atkinson argento puro fusa con curve topografiche animate in Screen.',
    badge: 'ATKINSON',
    accent: ['#27272a', '#a1a1aa', '#ffffff'],
    asciiPreview: [
      ' ▓▓▓▓ ▓  ▓ ▓▓▓▓▓ ▓  ▓ ▓▓▓ ',
      ' ▓    ▓  ▓   ▓   ▓  ▓ ▓ ▓ ',
      ' ▓▓▓  ▓  ▓   ▓   ▓  ▓ ▓▓  ',
      ' ▓     ▓▓    ▓    ▓▓  ▓ ▓ ',
    ],
    config: makeTemplateConfig({
      scene: 'kinetic_text',
      kineticText: 'FUTURE',
      renderStyle: 'atkinson',
      cellSize: 6,
      dithering: true,
      paletteId: 'monochrome',
      colors: ['#27272a', '#71717a', '#d4d4d8', '#ffffff'],
      bloom: 0.34,
      trails: 0.24,
      rgbSplit: 0.04,
      contrast: 1.28,
      overlay: {
        enabled: true,
        scene: 'topo_waves',
        opacity: 0.44,
        blendMode: 'screen',
        scale: 1.0,
        speed: 0.6,
      },
    }),
  },
  {
    id: 'typo_braille_ticker',
    name: 'Braille Pulse Title',
    category: 'Typography',
    description:
      'Headline cinetica in matrice Braille reattiva al beat musicale con wave-warp fluido e glow smeraldo.',
    badge: 'BRAILLE',
    accent: ['#064e3b', '#10b981', '#5eead4'],
    asciiPreview: [
      '  ⣿⣿  ⣿  ⣿ ⣿⣿  ⣿  ⣿⣿  ',
      ' ⣿  ⣿ ⣿  ⣿ ⣿  ⣿ ⣿ ⣿  ⣿ ',
      ' ⣿⣿⠿ ⣿  ⣿ ⣿  ⣿ ⣿ ⣿  ⣿ ',
      ' ⣿  ⣿  ⣿⣿  ⣿⣿  ⣿  ⣿⣿  ',
    ],
    config: makeTemplateConfig({
      scene: 'kinetic_text',
      kineticText: 'AUDIO',
      renderStyle: 'braille_dots',
      rampId: 'braille',
      cellSize: 7,
      waveWarp: 0.24,
      audioReactive: true,
      audioGain: 1.55,
      audioRouting: {
        bass: 'intensity',
        mid: 'bloom',
        treble: 'rgbSplit',
      },
      paletteId: 'cyber_emerald',
      colors: ['#064e3b', '#10b981', '#5eead4', '#ecfdf5'],
      bloom: 0.64,
      trails: 0.36,
      rgbSplit: 0.14,
    }),
  },
  {
    id: 'typo_pixel_arcade',
    name: '8-Bit Arcade Title',
    category: 'Typography',
    description:
      'Schermata titolo 16:9 in Pixel Mosaic fuoco e oro con scanlines CRT e loop pronto per intro video.',
    badge: 'PIXEL',
    accent: ['#1e3a8a', '#ea580c', '#fbbf24'],
    asciiPreview: [
      ' ████  █    ████ █   █ █  ',
      ' █   █ █   █   █  █ █  █  ',
      ' ████  █   █████   █   █  ',
      ' █     ███ █   █   █   ░  ',
    ],
    config: makeTemplateConfig({
      scene: 'kinetic_text',
      kineticText: 'PLAY!',
      renderStyle: 'pixel',
      fontId: 'slab',
      cellSize: 10,
      aspectRatio: '16:9',
      seamlessLoop: true,
      loopDuration: 6,
      paletteId: 'molten_glass',
      colors: ['#1e3a8a', '#ea580c', '#fbbf24', '#ffffff'],
      bloom: 0.54,
      trails: 0.28,
      rgbSplit: 0.2,
      scanlines: 0.36,
      contrast: 1.24,
    }),
  },
  {
    id: 'typo_trilayer_poster',
    name: 'Tri-Layer Vertical Poster',
    category: 'Typography',
    description:
      'Poster verticale 9:16 per Reels/TikTok con testo cinetico fuso a Curl Aurora e Ribbons in stack N-Layer.',
    badge: 'N-LAYER',
    accent: ['#2e1065', '#7c3aed', '#38bdf8'],
    asciiPreview: [
      ' ████  ███  ████  ███ ████',
      ' █    █   █ █   █ █   █   ',
      ' ███  █   █ ████  █ █ ███ ',
      ' █     ███  █   █ ███ ████',
    ],
    config: makeTemplateConfig({
      scene: 'kinetic_text',
      kineticText: 'FORGE',
      renderStyle: 'ascii',
      rampId: 'full_ascii_64',
      fontId: 'slab',
      cellSize: 7,
      aspectRatio: '9:16',
      seamlessLoop: true,
      loopDuration: 8,
      waveWarp: 0.18,
      paletteId: 'ultraviolet',
      colors: ['#2e1065', '#7c3aed', '#38bdf8', '#f5f3ff'],
      bloom: 0.72,
      trails: 0.38,
      rgbSplit: 0.2,
      particles: 0.34,
      layers: [
        {
          id: 'l_post_aurora',
          name: 'Aurora Wash',
          enabled: true,
          scene: 'curl_aurora',
          opacity: 0.4,
          blendMode: 'screen',
          scale: 1.25,
          speed: 0.7,
        },
        {
          id: 'l_post_rib',
          name: 'Energy Sweep',
          enabled: true,
          scene: 'ribbons',
          opacity: 0.32,
          blendMode: 'add',
          scale: 1.1,
          speed: 0.9,
        },
      ],
    }),
  },
];
