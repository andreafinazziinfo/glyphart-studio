import type { BuiltInSculptureId } from '../../types/studio';

/** Keyword tables and GLSL presets used by the offline Copilot planner (IT + EN keywords). */

export const SHADER_PRESETS: Record<string, string> = {
  plasma_rainbow: `// Rainbow Plasma Shader (WebGL1 GLSL ES 1.00)
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  vec2 uv = (fragCoord - 0.5 * iResolution.xy) / min(iResolution.x, iResolution.y);
  float t = iTime * 1.1;
  float v = sin(uv.x * 7.0 + t) + sin(uv.y * 6.0 - t * 1.3);
  v += sin((uv.x + uv.y) * 5.0 + t * 0.8);
  v += sin(length(uv) * 10.0 - t * 2.2);
  vec3 col = 0.5 + 0.5 * cos(v * 0.85 + vec3(0.0, 2.094, 4.188));
  fragColor = vec4(col, 1.0);
}`,
  matrix_rain: `// Digital Matrix Rain Shader (WebGL1 GLSL ES 1.00)
float hash11(float p) {
  return fract(sin(p * 127.1) * 43758.5453);
}
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  vec2 uv = fragCoord / max(iResolution.xy, vec2(1.0));
  float cols = 42.0;
  float colId = floor(uv.x * cols);
  float speed = 0.35 + hash11(colId) * 0.9;
  float offset = hash11(colId + 19.3);
  float drop = fract(uv.y + iTime * speed + offset);
  float head = smoothstep(0.08, 0.0, drop);
  float tail = pow(clamp(1.0 - drop, 0.0, 1.0), 3.4);
  float pulse = 0.55 + 0.45 * sin(uv.y * 45.0 - iTime * 9.0 + colId);
  vec3 col = vec3(0.03, 0.55, 0.25) * tail * pulse + vec3(0.65, 1.0, 0.82) * head;
  fragColor = vec4(col, 1.0);
}`,
  warp_tunnel: `// Cyber Warp Tunnel Shader (WebGL1 GLSL ES 1.00)
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  vec2 uv = (fragCoord - 0.5 * iResolution.xy) / min(iResolution.x, iResolution.y);
  float r = max(length(uv), 0.04);
  float a = atan(uv.y, uv.x);
  float rings = sin(12.0 / r - iTime * 4.0) * 0.5 + 0.5;
  float spokes = cos(a * 8.0 + iTime * 1.4) * 0.5 + 0.5;
  float glow = smoothstep(1.3, 0.08, r);
  vec3 col = mix(vec3(0.08, 0.20, 0.65), vec3(0.22, 0.85, 1.0), rings);
  col = mix(col, vec3(0.82, 0.32, 1.0), spokes * 0.55) * glow;
  fragColor = vec4(col, 1.0);
}`,
};

export const SCULPTURE_MATCHERS: { id: BuiltInSculptureId; keywords: string[] }[] = [
  { id: 'wolf_lowpoly', keywords: ['lupo', 'wolf', 'lupi'] },
  { id: 'dragon_coil', keywords: ['drago', 'dragon', 'dragone'] },
  { id: 'cyber_skull', keywords: ['teschio', 'skull', 'cranio'] },
  { id: 'butterfly_wings', keywords: ['farfalla', 'butterfly'] },
  { id: 'jellyfish_bio', keywords: ['medusa', 'jellyfish'] },
  { id: 'shark_mech', keywords: ['squalo', 'shark'] },
  { id: 'saturn_planet', keywords: ['saturno', 'saturn', 'pianeta', 'planet'] },
  { id: 'dna_helix', keywords: ['dna', 'elica', 'helix'] },
  { id: 'space_rocket', keywords: ['razzo', 'rocket', 'astronave', 'spazio'] },
  { id: 'floating_crystal', keywords: ['cristallo', 'crystal', 'prisma', 'prism'] },
  { id: 'cyber_eye', keywords: ['occhio', 'eye', 'scanner', 'iride'] },
  { id: 'pulsing_heart', keywords: ['cuore', 'heart'] },
  { id: 'ancient_bust', keywords: ['busto', 'bust', 'statua', 'statue', 'marmo', 'marble'] },
  { id: 'bonsai_tree', keywords: ['bonsai', 'albero', 'tree'] },
  { id: 'mech_drone', keywords: ['drone', 'mech'] },
  { id: 'cyber_humanoid', keywords: ['umanoide', 'humanoid', 'android', 'cyborg'] },
];

export const PALETTE_MATCHERS: {
  id: string;
  colors: [string, string, string, string];
  keywords: string[];
}[] = [
  {
    id: 'ultraviolet',
    colors: ['#2e1065', '#7c3aed', '#c084fc', '#f5f3ff'],
    keywords: ['viola', 'purple', 'violet', 'ultraviolet', 'lavanda'],
  },
  {
    id: 'molten_glass',
    colors: ['#451a03', '#ea580c', '#fbbf24', '#fffbeb'],
    keywords: ['oro', 'gold', 'golden', 'fuoco', 'fire', 'lava', 'molten', 'ambra', 'amber', 'arancione', 'orange'],
  },
  {
    id: 'cyber_emerald',
    colors: ['#022c22', '#10b981', '#5eead4', '#ecfdf5'],
    keywords: ['verde', 'green', 'matrix', 'emerald', 'smeraldo', 'mint', 'terminale'],
  },
  {
    id: 'ice_chrome',
    colors: ['#0f296b', '#0284c7', '#7dd3fc', '#ffffff'],
    keywords: ['ghiaccio', 'ice', 'chrome', 'blu', 'blue', 'ciano', 'cyan', 'artico', 'arctic'],
  },
  {
    id: 'glyphart_cosmic',
    colors: ['#3b0764', '#ec4899', '#38bdf8', '#ffffff'],
    keywords: ['rosa', 'pink', 'magenta', 'vaporwave', 'neon', 'synthwave', 'cyberpunk'],
  },
  {
    id: 'monochrome',
    colors: ['#18181b', '#71717a', '#d4d4d8', '#ffffff'],
    keywords: ['argento', 'silver', 'mono', 'monochrome', 'bianco', 'noir', 'bw', 'grigio'],
  },
  {
    id: 'glyphart_cosmic',
    colors: ['#450a0a', '#ef4444', '#fb7185', '#fff1f2'],
    keywords: ['rosso', 'red', 'crimson', 'sangue'],
  },
  {
    id: 'glyphart_cosmic',
    colors: ['#1e1b4b', '#ec4899', '#38bdf8', '#fde047'],
    keywords: ['arcobaleno', 'rainbow', 'prism', 'multicolor'],
  },
];
