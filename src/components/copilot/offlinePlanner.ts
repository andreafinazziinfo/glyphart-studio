import { DEFAULT_CONFIG } from '../../data/presets';
import type {
  CompositorLayer,
  RenderStyleId,
  SceneId,
  SceneObject3D,
  StudioConfig,
  TimelineKeyframe,
} from '../../types/studio';
import { extractPromptText, hasAnyKeyword } from './keywords';
import { PALETTE_MATCHERS, SCULPTURE_MATCHERS, SHADER_PRESETS } from './plannerData';
import type { CopilotAction } from './types';

type ColorQuad = [string, string, string, string];

/** Mutable working state shared by the planner steps (steps run in a fixed order). */
interface PlanState {
  /** Original prompt, trimmed (keeps the user's casing for quoted text). */
  trimmed: string;
  /** Lower-cased prompt used for keyword matching. */
  lower: string;
  actions: CopilotAction[];
  configPatch: Partial<StudioConfig>;
}

const RESET_PATTERN = /^(reset|ripristina|default|ricomincia|clear all|pulisci tutto)\b/i;

function planReset(): CopilotAction[] {
  return [
    { method: 'setWorkspace', args: ['studio'], note: 'Return to Studio view' },
    { method: 'clear3DObjects', args: [], note: 'Clear custom 3D objects' },
    { method: 'setLayers', args: [[]], note: 'Clear compositor layers' },
    {
      method: 'setGlslShader',
      args: [DEFAULT_CONFIG.customShader.code, false],
      note: 'Disable custom GLSL override',
    },
    {
      method: 'setConfig',
      args: [
        {
          ...DEFAULT_CONFIG,
          colors: [...DEFAULT_CONFIG.colors] as ColorQuad,
          layers: [],
        },
      ],
      note: 'Restore default StudioConfig',
    },
  ];
}

/** Render style keywords, checked in order (first match wins). */
const RENDER_STYLE_RULES: { style: RenderStyleId; keywords: string[] }[] = [
  { style: 'braille_dots', keywords: ['braille', 'puntini braille', 'dots'] },
  { style: 'halftone', keywords: ['halftone', 'retino', 'stampa'] },
  { style: 'pixel', keywords: ['pixel', '8bit', '8-bit', 'mosaic', 'mosaico', 'arcade', 'gameboy'] },
  { style: 'atkinson', keywords: ['atkinson', 'dither', 'dithering', 'macintosh', 'mac', 'noir'] },
  { style: 'ascii', keywords: ['ascii', 'hd64', 'terminale'] },
];

function applyRenderStyle({ lower, configPatch }: PlanState): void {
  const rule = RENDER_STYLE_RULES.find((r) => hasAnyKeyword(lower, r.keywords));
  if (rule) configPatch.renderStyle = rule.style;
}

function applyPalette({ lower, configPatch }: PlanState): void {
  const pal = PALETTE_MATCHERS.find((p) => hasAnyKeyword(lower, p.keywords));
  if (!pal) return;
  configPatch.paletteId = pal.id;
  configPatch.colors = [...pal.colors] as ColorQuad;
  configPatch.colorMode = 'palette';
}

/** Independent VFX keyword rules: every matching rule contributes its patch. */
const VFX_RULES: { keywords: string[]; patch: Partial<StudioConfig> }[] = [
  { keywords: ['bloom', 'glow', 'luminoso', 'brillante'], patch: { bloom: 0.85, glow: 0.55 } },
  { keywords: ['glitch', 'distorto', 'corrotto', 'vhs', 'tear'], patch: { glitch: 0.45, rgbSplit: 0.36 } },
  { keywords: ['crt', 'scanlines', 'scanline', 'retro', 'vhs'], patch: { scanlines: 0.34, vignette: 0.38 } },
  { keywords: ['scie', 'trails', 'trail', 'fosforo'], patch: { trails: 0.62 } },
  { keywords: ['caleidoscopio', 'kaleidoscope', 'mandala'], patch: { kaleidoscope: 6 } },
  { keywords: ['loop', 'seamless', 'ciclo'], patch: { seamlessLoop: true, loopDuration: 6 } },
  { keywords: ['audio', 'musica', 'music', 'beat', 'bass'], patch: { audioReactive: true } },
];

/** Speed keywords are mutually exclusive (fast wins over slow). */
const SPEED_RULES: { keywords: string[]; speed: number }[] = [
  { keywords: ['veloce', 'fast', 'turbo', 'hyper'], speed: 1.85 },
  { keywords: ['lento', 'slow', 'calm', 'calmo', 'zen'], speed: 0.55 },
];

function applyVfxModifiers({ lower, configPatch }: PlanState): void {
  for (const rule of VFX_RULES) {
    if (hasAnyKeyword(lower, rule.keywords)) Object.assign(configPatch, rule.patch);
  }
  const speedRule = SPEED_RULES.find((r) => hasAnyKeyword(lower, r.keywords));
  if (speedRule) configPatch.speed = speedRule.speed;
  if (hasAnyKeyword(lower, ['cyber', 'cyberpunk']) && configPatch.bloom === undefined) {
    configPatch.bloom = 0.72;
    configPatch.rgbSplit = configPatch.rgbSplit ?? 0.24;
  }
}

const OTHER_SCENE_KEYWORDS = [
  'testo',
  'text',
  'scritta',
  'ribbons',
  'nastri',
  'torus',
  'fluid',
  'fluido',
  'aurora',
  'topo',
];

function planMatrixShader({ actions, configPatch }: PlanState): void {
  actions.push({
    method: 'setGlslShader',
    args: [SHADER_PRESETS.matrix_rain, true],
    note: 'Activate Matrix Rain GLSL shader',
  });
  if (!configPatch.colors) {
    configPatch.paletteId = 'cyber_emerald';
    configPatch.colors = ['#022c22', '#10b981', '#5eead4', '#ecfdf5'];
  }
  configPatch.rampId = 'binary_hex';
  configPatch.trails = configPatch.trails ?? 0.55;
  configPatch.scanlines = configPatch.scanlines ?? 0.24;
}

function planShaderWithBloom(
  { actions, configPatch }: PlanState,
  preset: string,
  note: string,
  defaultBloom: number
): void {
  actions.push({ method: 'setGlslShader', args: [preset, true], note });
  configPatch.bloom = configPatch.bloom ?? defaultBloom;
}

/** Step 5: custom GLSL shader prompts (matrix rain, plasma, tunnel, generic shader/glsl). Returns `wantsShader`. */
function planShader(state: PlanState): boolean {
  const { lower, actions } = state;
  const wantsMatrix = lower.includes('matrix') || lower.includes('pioggia digitale');
  const wantsShader =
    hasAnyKeyword(lower, ['shader', 'glsl']) || wantsMatrix || hasAnyKeyword(lower, ['tunnel', 'warp']);
  const wantsPlasma = hasAnyKeyword(lower, ['plasma', 'arcobaleno', 'rainbow']);

  if (wantsMatrix) {
    planMatrixShader(state);
  } else if (wantsShader && wantsPlasma) {
    planShaderWithBloom(state, SHADER_PRESETS.plasma_rainbow, 'Activate Rainbow Plasma GLSL shader', 0.65);
  } else if (wantsShader) {
    planShaderWithBloom(state, SHADER_PRESETS.warp_tunnel, 'Activate Cyber Warp Tunnel GLSL shader', 0.7);
  } else {
    // Turn off any previously active custom shader if switching to a sculpture / 3D / scene
    const wantsOtherScene =
      SCULPTURE_MATCHERS.some((m) => hasAnyKeyword(lower, m.keywords)) ||
      hasAnyKeyword(lower, OTHER_SCENE_KEYWORDS);
    if (wantsOtherScene) {
      actions.push({
        method: 'setGlslShader',
        args: [DEFAULT_CONFIG.customShader.code, false],
        note: 'Disable custom GLSL override for scene',
      });
    }
  }
  return wantsShader;
}

/** Step 6: 3D text or kinetic text. Returns `wantsText`. */
function planText({ trimmed, lower, actions, configPatch }: PlanState): boolean {
  if (!hasAnyKeyword(lower, ['testo', 'text', 'scritta', 'titolo', 'kinetic'])) return false;
  const wants3D = hasAnyKeyword(lower, ['3d', 'estruso', 'extrude']);
  const textValue = extractPromptText(trimmed) ?? 'GLYPHART';
  configPatch.kineticText = textValue;
  if (!wants3D) {
    configPatch.scene = 'kinetic_text';
    return true;
  }
  configPatch.scene = 'model_3d';
  actions.push({ method: 'clear3DObjects', args: [], note: 'Clear previous 3D objects' });
  const textObj: Partial<SceneObject3D> = {
    name: `3D Text: ${textValue}`,
    kind: 'text3d',
    text: textValue,
    position: [0, 0, 0],
    rotation: [0, 0, 0],
    scale: [1.15, 1.15, 1.15],
    color: configPatch.colors ? configPatch.colors[1] : '#38bdf8',
    emissive: true,
    autoSpin: 0.55,
  };
  actions.push({
    method: 'add3DObject',
    args: [textObj],
    note: `Add 3D extruded text "${textValue}"`,
  });
  return true;
}

/** Procedural scene keywords, checked in order (first match wins). */
const SCENE_RULES: { scene: SceneId; keywords: string[] }[] = [
  { scene: 'ribbons', keywords: ['ribbons', 'nastri', 'onda', 'wave'] },
  { scene: 'sdf_torus', keywords: ['torus', 'sdf', 'raymarch', 'metaball'] },
  { scene: 'fluid_swirl', keywords: ['fluid', 'fluido', 'swirl', 'liquido'] },
  { scene: 'curl_aurora', keywords: ['aurora', 'plasma', 'nebula'] },
  { scene: 'topo_waves', keywords: ['topo', 'topographic', 'mappa', 'ridge', 'rilievi'] },
];

/** Step 7: built-in 3D sculptures, else a procedural scene (skipped for text and shader prompts). */
function planSculptureOrScene({ lower, actions, configPatch }: PlanState, wantsText: boolean, wantsShader: boolean): void {
  if (wantsText) return;
  const matchedSculpture = SCULPTURE_MATCHERS.find((m) => hasAnyKeyword(lower, m.keywords));
  if (matchedSculpture) {
    actions.push({
      method: 'selectSculpture',
      args: [matchedSculpture.id],
      note: `Select 3D sculpture "${matchedSculpture.id}"`,
    });
    return;
  }
  if (wantsShader) return;
  const sceneRule = SCENE_RULES.find((r) => hasAnyKeyword(lower, r.keywords));
  if (sceneRule) configPatch.scene = sceneRule.scene;
}

const COPILOT_LAYER_PRESETS: CompositorLayer[] = [
  {
    id: 'copilot_l1',
    name: 'Aurora Atmosfera',
    enabled: true,
    scene: 'curl_aurora',
    opacity: 0.45,
    blendMode: 'screen',
    scale: 1.0,
    speed: 0.85,
  },
  {
    id: 'copilot_l2',
    name: 'Liquid Ribbons',
    enabled: true,
    scene: 'ribbons',
    opacity: 0.35,
    blendMode: 'add',
    scale: 1.1,
    speed: 1.15,
  },
  {
    id: 'copilot_l3',
    name: 'Topo Data Grid',
    enabled: true,
    scene: 'topo_waves',
    opacity: 0.3,
    blendMode: 'screen',
    scale: 0.9,
    speed: 0.75,
  },
  {
    id: 'copilot_l4',
    name: 'SDF Energy Ring',
    enabled: true,
    scene: 'sdf_torus',
    opacity: 0.25,
    blendMode: 'add',
    scale: 1.0,
    speed: 1.0,
  },
  {
    id: 'copilot_l5',
    name: 'Fluid Swirl',
    enabled: true,
    scene: 'fluid_swirl',
    opacity: 0.28,
    blendMode: 'screen',
    scale: 1.0,
    speed: 1.1,
  },
];

/** Step 8: multi-layer compositor request ("3 layer", "multi-layer"). */
function planLayers({ lower, actions }: PlanState): void {
  const layerNumMatch = /\b([2-5])\s*layer/i.exec(lower);
  const wantsMultiLayer = Boolean(layerNumMatch) || hasAnyKeyword(lower, ['multilayer', 'multi-layer', 'n-layer']);
  if (!wantsMultiLayer) return;
  const count = layerNumMatch ? Math.min(5, Math.max(2, Number.parseInt(layerNumMatch[1], 10))) : 3;
  actions.push({
    method: 'setLayers',
    args: [COPILOT_LAYER_PRESETS.slice(0, count)],
    note: `Configure ${count}-layer compositor stack`,
  });
}

function buildCopilotKeyframes(baseColors: readonly string[]): TimelineKeyframe[] {
  const colors = (): ColorQuad => [...baseColors] as ColorQuad;
  return [
    {
      id: 'kf_copilot_0',
      time: 0,
      easing: 'easeInOut',
      label: 'Start',
      values: {
        speed: 0.8,
        intensity: 1.0,
        scale: 0.95,
        cellSize: 8,
        bloom: 0.4,
        trails: 0.25,
        glitch: 0.0,
        rgbSplit: 0.1,
        kaleidoscope: 0,
        waveWarp: 0,
        orbitYaw: 0,
        orbitPitch: 0,
        colors: colors(),
      },
    },
    {
      id: 'kf_copilot_1',
      time: 4,
      easing: 'elastic',
      label: 'Peak',
      values: {
        speed: 1.4,
        intensity: 1.35,
        scale: 1.15,
        cellSize: 8,
        bloom: 0.88,
        trails: 0.55,
        glitch: 0.22,
        rgbSplit: 0.32,
        kaleidoscope: 0,
        waveWarp: 0.12,
        orbitYaw: Math.PI,
        orbitPitch: 0.2,
        colors: colors(),
      },
    },
  ];
}

/** Step 9: timeline keyframe animation. */
function planKeyframes({ lower, actions, configPatch }: PlanState): void {
  if (!hasAnyKeyword(lower, ['keyframe', 'keyframes', 'timeline', 'animazione'])) return;
  const baseColors = configPatch.colors ?? DEFAULT_CONFIG.colors;
  actions.push({
    method: 'setKeyframes',
    args: [buildCopilotKeyframes(baseColors), 8],
    note: 'Create 2 smooth timeline keyframes (8s)',
  });
}

/**
 * Step 10: curated template keyword fallback when nothing matched yet.
 * Returns true when the creative (aurora) fallback produced the final plan.
 */
function planFallback({ lower, actions, configPatch }: PlanState): boolean {
  if (actions.length > 0 || Object.keys(configPatch).length > 0) return false;
  if (lower.includes('vaporwave')) {
    actions.push({ method: 'applyTemplate', args: ['show_vaporwave_statue'], note: 'Apply Vaporwave template' });
    return false;
  }
  if (lower.includes('blackhole') || lower.includes('buco nero')) {
    actions.push({ method: 'applyTemplate', args: ['vfx_blackhole_shader'], note: 'Apply Event Horizon template' });
    return false;
  }
  // Creative fallback: switch to GlyphArt Cosmic Hero or update kinetic text
  configPatch.bloom = 0.7;
  configPatch.scene = 'curl_aurora';
  actions.push({
    method: 'setConfig',
    args: [configPatch],
    note: 'Apply procedural Aurora preset',
  });
  return true;
}

/**
 * Deterministic offline intent engine (IT + EN) that translates natural-language creative
 * instructions into allowlisted `window.__GLYPHART__` RPC actions.
 */
export function planOfflinePromptActions(rawPrompt: string): CopilotAction[] {
  const trimmed = rawPrompt.trim();
  const lower = trimmed.toLowerCase();
  if (!lower) return [];

  // 1. Reset shortcut
  if (RESET_PATTERN.test(lower)) return planReset();

  const state: PlanState = { trimmed, lower, actions: [], configPatch: {} };
  applyRenderStyle(state); // 2. render style
  applyPalette(state); // 3. color palette
  applyVfxModifiers(state); // 4. VFX modifiers
  const wantsShader = planShader(state); // 5. custom GLSL
  const wantsText = planText(state); // 6. 3D / kinetic text
  planSculptureOrScene(state, wantsText, wantsShader); // 7. sculptures / procedural scenes
  planLayers(state); // 8. compositor layers
  planKeyframes(state); // 9. timeline keyframes
  if (planFallback(state)) return state.actions; // 10. template / aurora fallback

  if (Object.keys(state.configPatch).length > 0) {
    state.actions.push({
      method: 'setConfig',
      args: [state.configPatch],
      note: 'Patch StudioConfig parameters',
    });
  }
  return state.actions;
}
