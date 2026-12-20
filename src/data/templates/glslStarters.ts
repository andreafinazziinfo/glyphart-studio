import { DEFAULT_GLSL_SHADER } from '../presets';

export interface GlslStarterPreset {
  id: string;
  name: string;
  tag: string;
  description: string;
  code: string;
}

export const GLSL_CYBER_TUNNEL = `// Cyber Tunnel Warp — tunnel polare neon reattivo al mouse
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

export const GLSL_BLACK_HOLE = `// Black Hole Accretion — disco di accrescimento con lensing gravitazionale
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

export const GLSL_DNA_HELIX = `// DNA Helix Field — doppia elica rotante con interferenza armonica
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

export const GLSL_MATRIX_RAIN = `// Matrix Digital Rain — colonne procedurali di glifi luminosi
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
