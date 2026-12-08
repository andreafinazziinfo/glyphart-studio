import React, { useCallback, useEffect, useRef, useState } from 'react';
import { logger } from '../utils/logger';
import {
  Bot,
  Check,
  CheckCircle2,
  Copy,
  Cpu,
  KeyRound,
  Loader2,
  Plug,
  Play,
  Radio,
  RotateCcw,
  Send,
  Sparkles,
  Terminal,
  Trash2,
  Unplug,
  X,
  AlertCircle,
} from 'lucide-react';
import { DEFAULT_CONFIG } from '../data/presets';
import { Modal } from './ui/Modal';
import { handleRovingKeyDown } from './ui/roving';
import { parseExportFrameOptions } from '../utils/transparentExport';
import type {
  BuiltInSculptureId,
  CompositorLayer,
  RenderStyleId,
  SceneId,
  SceneObject3D,
  StudioConfig,
  TimelineKeyframe,
  WorkspaceMode,
} from '../types/studio';
import {
  ALLOWED_RPC_METHODS,
  getPostMessageAllowedOrigins,
  setPostMessageAllowedOrigins,
  type GlyphArtPublicApi,
  type GlyphArtRpcMethod,
} from '../utils/aiAutomationApi';

export interface AiCopilotDrawerProps {
  open: boolean;
  onClose: () => void;
  onNotify?: (msg: string) => void;
}

export interface CopilotAction {
  method: GlyphArtRpcMethod;
  args: unknown[];
  note?: string;
}

interface LogEntry {
  id: string;
  time: string;
  source: 'offline' | 'llm' | 'relay';
  method: string;
  argsSummary: string;
  ok: boolean;
  detail: string;
  durationMs?: number;
}

type CopilotTab = 'instant' | 'llm' | 'relay';
type RelayConnectionState = 'disconnected' | 'connecting' | 'connected' | 'error';

const ALLOWED_METHOD_SET: ReadonlySet<string> = new Set<string>(ALLOWED_RPC_METHODS);

const SESSION_KEY_ENDPOINT = 'glyphart_copilot_endpoint';
const SESSION_KEY_MODEL = 'glyphart_copilot_model';
const SESSION_KEY_APIKEY = 'glyphart_copilot_apikey';

const DEFAULT_OLLAMA_ENDPOINT = 'http://localhost:11434/v1/chat/completions';
const DEFAULT_OLLAMA_MODEL = 'llama3.2';
const DEFAULT_RELAY_URL = 'ws://127.0.0.1:4179';

const QUICK_PROMPTS: { label: string; prompt: string }[] = [
  { label: 'Lupo Cyber Braille', prompt: 'lupo cyber con bloom viola e stile braille' },
  { label: 'Drago 3D Oro Glitch', prompt: 'drago 3D oro con glitch' },
  { label: 'Testo 3D HELLO WORLD', prompt: 'testo 3D HELLO WORLD' },
  { label: 'Shader Plasma Arcobaleno', prompt: 'shader plasma arcobaleno' },
  { label: 'Matrix Rain 3 Layer', prompt: 'matrix rain verde 3 layer' },
  { label: 'Cyber Skull Halftone', prompt: 'cyber skull halftone neon with bloom and loop' },
  { label: 'Reset Studio', prompt: 'reset' },
];

const SHADER_PRESETS: Record<string, string> = {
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

const SCULPTURE_MATCHERS: { id: BuiltInSculptureId; keywords: string[] }[] = [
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

const PALETTE_MATCHERS: {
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

function formatTimeNow(): string {
  const d = new Date();
  return d.toTimeString().slice(0, 8);
}

const log = logger.scope('copilot');

function summarizeArgs(args: unknown[]): string {
  if (args.length === 0) return '()';
  try {
    const raw = JSON.stringify(args);
    return raw.length > 96 ? `${raw.slice(0, 93)}...` : raw;
  } catch (err) {
    // Display-only summary (circular/BigInt args): a placeholder is safe.
    log.debug('summarizeArgs could not stringify args', err);
    return '(...)';
  }
}

function hasAnyKeyword(text: string, keywords: string[]): boolean {
  return keywords.some((kw) => new RegExp(`(^|[^a-z0-9])${kw}($|[^a-z0-9])`, 'i').test(text));
}

function extractPromptText(rawPrompt: string): string | null {
  const quoted = /["'«]([^"'»]{1,40})["'»]/.exec(rawPrompt);
  if (quoted && quoted[1].trim()) {
    return quoted[1].trim();
  }
  const afterKeyword = /(?:testo\s*3d|3d\s*text|testo|text|scritta|titolo|word|brand)\s*[:=-]?\s+(.+)$/i.exec(
    rawPrompt.trim()
  );
  if (afterKeyword && afterKeyword[1]) {
    // Strip trailing style/fx clauses if present
    const cleaned = afterKeyword[1]
      .replace(/\b(con|with|in|stile|style)\b.*$/i, '')
      .trim()
      .slice(0, 36);
    if (cleaned.length > 0) return cleaned;
  }
  return null;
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
  if (/^(reset|ripristina|default|ricomincia|clear all|pulisci tutto)\b/i.test(lower)) {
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
            colors: [...DEFAULT_CONFIG.colors] as [string, string, string, string],
            layers: [],
          },
        ],
        note: 'Restore default StudioConfig',
      },
    ];
  }

  const actions: CopilotAction[] = [];
  const configPatch: Partial<StudioConfig> = {};

  // 2. Detect render style
  let renderStyle: RenderStyleId | null = null;
  if (hasAnyKeyword(lower, ['braille', 'puntini braille', 'dots'])) {
    renderStyle = 'braille_dots';
  } else if (hasAnyKeyword(lower, ['halftone', 'retino', 'stampa'])) {
    renderStyle = 'halftone';
  } else if (hasAnyKeyword(lower, ['pixel', '8bit', '8-bit', 'mosaic', 'mosaico', 'arcade', 'gameboy'])) {
    renderStyle = 'pixel';
  } else if (hasAnyKeyword(lower, ['atkinson', 'dither', 'dithering', 'macintosh', 'mac', 'noir'])) {
    renderStyle = 'atkinson';
  } else if (hasAnyKeyword(lower, ['ascii', 'hd64', 'terminale'])) {
    renderStyle = 'ascii';
  }
  if (renderStyle) {
    configPatch.renderStyle = renderStyle;
  }

  // 3. Detect color palette
  for (const pal of PALETTE_MATCHERS) {
    if (hasAnyKeyword(lower, pal.keywords)) {
      configPatch.paletteId = pal.id;
      configPatch.colors = [...pal.colors] as [string, string, string, string];
      configPatch.colorMode = 'palette';
      break;
    }
  }

  // 4. Detect VFX modifiers
  if (hasAnyKeyword(lower, ['bloom', 'glow', 'luminoso', 'brillante'])) {
    configPatch.bloom = 0.85;
    configPatch.glow = 0.55;
  }
  if (hasAnyKeyword(lower, ['glitch', 'distorto', 'corrotto', 'vhs', 'tear'])) {
    configPatch.glitch = 0.45;
    configPatch.rgbSplit = 0.36;
  }
  if (hasAnyKeyword(lower, ['crt', 'scanlines', 'scanline', 'retro', 'vhs'])) {
    configPatch.scanlines = 0.34;
    configPatch.vignette = 0.38;
  }
  if (hasAnyKeyword(lower, ['scie', 'trails', 'trail', 'fosforo'])) {
    configPatch.trails = 0.62;
  }
  if (hasAnyKeyword(lower, ['caleidoscopio', 'kaleidoscope', 'mandala'])) {
    configPatch.kaleidoscope = 6;
  }
  if (hasAnyKeyword(lower, ['loop', 'seamless', 'ciclo'])) {
    configPatch.seamlessLoop = true;
    configPatch.loopDuration = 6;
  }
  if (hasAnyKeyword(lower, ['veloce', 'fast', 'turbo', 'hyper'])) {
    configPatch.speed = 1.85;
  } else if (hasAnyKeyword(lower, ['lento', 'slow', 'calm', 'calmo', 'zen'])) {
    configPatch.speed = 0.55;
  }
  if (hasAnyKeyword(lower, ['audio', 'musica', 'music', 'beat', 'bass'])) {
    configPatch.audioReactive = true;
  }
  if (hasAnyKeyword(lower, ['cyber', 'cyberpunk']) && configPatch.bloom === undefined) {
    configPatch.bloom = 0.72;
    configPatch.rgbSplit = configPatch.rgbSplit ?? 0.24;
  }

  // 5. Check for custom GLSL shader prompts (matrix rain, plasma, tunnel, shader/glsl)
  const wantsMatrix = lower.includes('matrix') || lower.includes('pioggia digitale');
  const wantsShader =
    hasAnyKeyword(lower, ['shader', 'glsl']) ||
    wantsMatrix ||
    hasAnyKeyword(lower, ['tunnel', 'warp']);
  const wantsPlasma = hasAnyKeyword(lower, ['plasma', 'arcobaleno', 'rainbow']);

  if (wantsMatrix) {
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
  } else if (wantsShader && wantsPlasma) {
    actions.push({
      method: 'setGlslShader',
      args: [SHADER_PRESETS.plasma_rainbow, true],
      note: 'Activate Rainbow Plasma GLSL shader',
    });
    configPatch.bloom = configPatch.bloom ?? 0.65;
  } else if (wantsShader) {
    actions.push({
      method: 'setGlslShader',
      args: [SHADER_PRESETS.warp_tunnel, true],
      note: 'Activate Cyber Warp Tunnel GLSL shader',
    });
    configPatch.bloom = configPatch.bloom ?? 0.7;
  } else {
    // Turn off any previously active custom shader if switching to a sculpture / 3D / scene
    const wantsOtherScene =
      SCULPTURE_MATCHERS.some((m) => hasAnyKeyword(lower, m.keywords)) ||
      hasAnyKeyword(lower, ['testo', 'text', 'scritta', 'ribbons', 'nastri', 'torus', 'fluid', 'fluido', 'aurora', 'topo']);
    if (wantsOtherScene) {
      actions.push({
        method: 'setGlslShader',
        args: [DEFAULT_CONFIG.customShader.code, false],
        note: 'Disable custom GLSL override for scene',
      });
    }
  }

  // 6. Check for 3D Text or Kinetic Text
  const wantsText = hasAnyKeyword(lower, ['testo', 'text', 'scritta', 'titolo', 'kinetic']);
  const wants3D = hasAnyKeyword(lower, ['3d', 'estruso', 'extrude']);

  if (wantsText) {
    const textValue = extractPromptText(trimmed) ?? 'GLYPHART';
    configPatch.kineticText = textValue;
    if (wants3D) {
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
    } else {
      configPatch.scene = 'kinetic_text';
    }
  }

  // 7. Check for built-in 3D sculptures
  if (!wantsText) {
    const matchedSculpture = SCULPTURE_MATCHERS.find((m) => hasAnyKeyword(lower, m.keywords));
    if (matchedSculpture) {
      actions.push({
        method: 'selectSculpture',
        args: [matchedSculpture.id],
        note: `Select 3D sculpture "${matchedSculpture.id}"`,
      });
    } else if (!wantsShader) {
      // Check procedural scenes
      let scene: SceneId | null = null;
      if (hasAnyKeyword(lower, ['ribbons', 'nastri', 'onda', 'wave'])) scene = 'ribbons';
      else if (hasAnyKeyword(lower, ['torus', 'sdf', 'raymarch', 'metaball'])) scene = 'sdf_torus';
      else if (hasAnyKeyword(lower, ['fluid', 'fluido', 'swirl', 'liquido'])) scene = 'fluid_swirl';
      else if (hasAnyKeyword(lower, ['aurora', 'plasma', 'nebula'])) scene = 'curl_aurora';
      else if (hasAnyKeyword(lower, ['topo', 'topographic', 'mappa', 'ridge', 'rilievi'])) scene = 'topo_waves';
      if (scene) {
        configPatch.scene = scene;
      }
    }
  }

  // 8. Check for Multi-Layer compositor request (e.g., "3 layer", "multi-layer", "2 layer")
  const layerNumMatch = /\b([2-5])\s*layer/i.exec(lower);
  const wantsMultiLayer = Boolean(layerNumMatch) || hasAnyKeyword(lower, ['multilayer', 'multi-layer', 'n-layer']);
  if (wantsMultiLayer) {
    const count = layerNumMatch ? Math.min(5, Math.max(2, Number.parseInt(layerNumMatch[1], 10))) : 3;
    const presetLayers: CompositorLayer[] = [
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
    actions.push({
      method: 'setLayers',
      args: [presetLayers.slice(0, count)],
      note: `Configure ${count}-layer compositor stack`,
    });
  }

  // 9. Check for timeline keyframe animation
  if (hasAnyKeyword(lower, ['keyframe', 'keyframes', 'timeline', 'animazione'])) {
    const baseColors = configPatch.colors ?? DEFAULT_CONFIG.colors;
    const kfs: TimelineKeyframe[] = [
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
          colors: [...baseColors] as [string, string, string, string],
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
          colors: [...baseColors] as [string, string, string, string],
        },
      },
    ];
    actions.push({
      method: 'setKeyframes',
      args: [kfs, 8],
      note: 'Create 2 smooth timeline keyframes (8s)',
    });
  }

  // 10. Check for curated template keyword fallback if nothing matched yet
  if (actions.length === 0 && Object.keys(configPatch).length === 0) {
    if (lower.includes('vaporwave')) {
      actions.push({ method: 'applyTemplate', args: ['show_vaporwave_statue'], note: 'Apply Vaporwave template' });
    } else if (lower.includes('blackhole') || lower.includes('buco nero')) {
      actions.push({ method: 'applyTemplate', args: ['vfx_blackhole_shader'], note: 'Apply Event Horizon template' });
    } else {
      // Creative fallback: switch to GlyphArt Cosmic Hero or update kinetic text
      configPatch.bloom = 0.7;
      configPatch.scene = 'curl_aurora';
      actions.push({
        method: 'setConfig',
        args: [configPatch],
        note: 'Apply procedural Aurora preset',
      });
      return actions;
    }
  }

  if (Object.keys(configPatch).length > 0) {
    actions.push({
      method: 'setConfig',
      args: [configPatch],
      note: 'Patch StudioConfig parameters',
    });
  }

  return actions;
}

/**
 * Safely dispatches an allowlisted RPC call against `window.__GLYPHART__`.
 */
export function executeAllowlistedAction(
  api: GlyphArtPublicApi,
  method: string,
  args: unknown[]
): { ok: boolean; result?: unknown; error?: string } {
  if (!ALLOWED_METHOD_SET.has(method)) {
    return { ok: false, error: `Method "${method}" is not allowed.` };
  }
  if (!Array.isArray(args)) {
    return { ok: false, error: 'Action args must be an array.' };
  }

  try {
    switch (method as GlyphArtRpcMethod) {
      case 'listCapabilities':
        return { ok: true, result: api.listCapabilities() };
      case 'getState':
        return { ok: true, result: api.getState() };
      case 'setConfig':
        api.setConfig((args[0] ?? {}) as Partial<StudioConfig>);
        return { ok: true, result: true };
      case 'setWorkspace':
        api.setWorkspace(args[0] as WorkspaceMode);
        return { ok: true, result: true };
      case 'applyTemplate':
        return { ok: true, result: api.applyTemplate(String(args[0] ?? '')) };
      case 'selectSculpture':
        return { ok: true, result: api.selectSculpture(String(args[0] ?? '') as BuiltInSculptureId) };
      case 'add3DObject':
        return { ok: true, result: api.add3DObject((args[0] ?? {}) as Partial<SceneObject3D>) };
      case 'clear3DObjects':
        api.clear3DObjects();
        return { ok: true, result: true };
      case 'extrudeSvg':
        return {
          ok: true,
          result: api.extrudeSvg(
            String(args[0] ?? 'SVG'),
            String(args[1] ?? ''),
            typeof args[2] === 'string' ? args[2] : undefined
          ),
        };
      case 'setGlslShader':
        return {
          ok: true,
          result: api.setGlslShader(
            String(args[0] ?? ''),
            typeof args[1] === 'boolean' ? args[1] : undefined
          ),
        };
      case 'setLayers':
        api.setLayers((Array.isArray(args[0]) ? args[0] : []) as CompositorLayer[]);
        return { ok: true, result: true };
      case 'setKeyframes':
        api.setKeyframes(
          (Array.isArray(args[0]) ? args[0] : []) as TimelineKeyframe[],
          typeof args[1] === 'number' ? args[1] : undefined
        );
        return { ok: true, result: true };
      case 'loadGlyphProject':
        return { ok: true, result: api.loadGlyphProject(String(args[0] ?? '')) };
      case 'exportGlyphProject':
        return { ok: true, result: api.exportGlyphProject() };
      case 'capturePng':
        return { ok: true, result: args[0] === undefined ? api.capturePng() : api.capturePng(parseExportFrameOptions(args[0])) };
      case 'captureSvg':
        return { ok: true, result: args[0] === undefined ? api.captureSvg() : api.captureSvg(parseExportFrameOptions(args[0])) };
      case 'captureTxt':
        return { ok: true, result: api.captureTxt() };
      case 'captureAnsi':
        return {
          ok: true,
          result: api.captureAnsi(
            typeof args[0] === 'number' ? args[0] : undefined,
            typeof args[1] === 'number' ? args[1] : undefined,
            typeof args[2] === 'boolean' ? args[2] : undefined
          ),
        };
    }
  } catch (err) {
    log.warn('Copilot/relay API call failed', method, err);
    return {
      ok: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function readSessionValue(key: string, fallback: string): string {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      return window.sessionStorage.getItem(key) ?? fallback;
    }
  } catch (err) {
    // sessionStorage blocked (privacy mode / sandbox): use the default value.
    log.debug('sessionStorage read unavailable', err);
  }
  return fallback;
}

function writeSessionValue(key: string, value: string): void {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      if (value) {
        window.sessionStorage.setItem(key, value);
      } else {
        window.sessionStorage.removeItem(key);
      }
    }
  } catch (err) {
    // sessionStorage blocked or full: the value simply is not remembered for this session.
    log.debug('sessionStorage write unavailable', err);
  }
}

function extractJsonObjectFromLlm(rawText: string): Record<string, unknown> | null {
  const trimmed = rawText.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    const parsed: unknown = JSON.parse(candidate);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch (err) {
    // Expected for prose-wrapped answers: retry below by extracting the outermost {...}.
    log.debug('LLM JSON direct parse failed, trying brace slice', err);
    const start = candidate.indexOf('{');
    const end = candidate.lastIndexOf('}');
    if (start >= 0 && end > start) {
      try {
        const sliced: unknown = JSON.parse(candidate.slice(start, end + 1));
        if (sliced && typeof sliced === 'object' && !Array.isArray(sliced)) {
          return sliced as Record<string, unknown>;
        }
      } catch (err) {
        // Not valid JSON even after slicing the braces: caller reports "no JSON found" to the user.
        log.debug('LLM JSON slice parse failed', err);
      }
    }
  }
  return null;
}

export const AiCopilotDrawer: React.FC<AiCopilotDrawerProps> = ({ open, onClose, onNotify }) => {
  const [activeTab, setActiveTab] = useState<CopilotTab>('instant');

  // Tab 1: Offline Instant Prompt
  const [offlinePrompt, setOfflinePrompt] = useState('');
  const [offlineLogs, setOfflineLogs] = useState<LogEntry[]>([]);

  // Tab 2: BYOK / Ollama LLM
  const [llmEndpoint, setLlmEndpoint] = useState<string>(() =>
    readSessionValue(SESSION_KEY_ENDPOINT, DEFAULT_OLLAMA_ENDPOINT)
  );
  const [llmModel, setLlmModel] = useState<string>(() =>
    readSessionValue(SESSION_KEY_MODEL, DEFAULT_OLLAMA_MODEL)
  );
  const [llmApiKey, setLlmApiKey] = useState<string>(() =>
    readSessionValue(SESSION_KEY_APIKEY, '')
  );
  const [llmPrompt, setLlmPrompt] = useState('');
  const [llmBusy, setLlmBusy] = useState(false);
  const [llmSummary, setLlmSummary] = useState<string | null>(null);
  const [llmError, setLlmError] = useState<string | null>(null);
  const [llmLogs, setLlmLogs] = useState<LogEntry[]>([]);

  // Tab 3: Live MCP Relay WebSocket
  const [relayUrl, setRelayUrl] = useState<string>(DEFAULT_RELAY_URL);
  // Per-start secret printed by live-relay.mjs. Kept in memory only (never persisted).
  const [relayToken, setRelayToken] = useState<string>('');
  const [rpcOriginsText, setRpcOriginsText] = useState<string>(() =>
    getPostMessageAllowedOrigins().join('\n')
  );
  const [relayStatus, setRelayStatus] = useState<RelayConnectionState>('disconnected');
  const [relayError, setRelayError] = useState<string | null>(null);
  const [relayClientId, setRelayClientId] = useState<string | null>(null);
  const [relayLogs, setRelayLogs] = useState<LogEntry[]>([]);
  const [copiedCmd, setCopiedCmd] = useState(false);

  const wsRef = useRef<WebSocket | null>(null);
  const onNotifyRef = useRef(onNotify);
  useEffect(() => {
    onNotifyRef.current = onNotify;
  }, [onNotify]);

  // Close WebSocket cleanly if component unmounts
  useEffect(() => {
    return () => {
      if (wsRef.current) {
        try {
          wsRef.current.close();
        } catch (err) {
          // Unmounting: the socket is dropped anyway.
          log.debug('WebSocket close on unmount failed', err);
        }
        wsRef.current = null;
      }
    };
  }, []);

  // Close on Escape while drawer is open
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const appendOfflineLogs = useCallback((entries: LogEntry[]) => {
    setOfflineLogs((prev) => [...entries, ...prev].slice(0, 60));
  }, []);

  const appendLlmLogs = useCallback((entries: LogEntry[]) => {
    setLlmLogs((prev) => [...entries, ...prev].slice(0, 60));
  }, []);

  const appendRelayLog = useCallback((entry: LogEntry) => {
    setRelayLogs((prev) => [entry, ...prev].slice(0, 80));
  }, []);

  const runOfflinePrompt = useCallback(
    (promptText: string) => {
      const clean = promptText.trim();
      if (!clean) return;
      const api = typeof window !== 'undefined' ? window.__GLYPHART__ : undefined;
      if (!api) {
        const msg = 'window.__GLYPHART__ non è disponibile in questa sessione.';
        appendOfflineLogs([
          {
            id: `off_${Date.now()}`,
            time: formatTimeNow(),
            source: 'offline',
            method: 'error',
            argsSummary: clean,
            ok: false,
            detail: msg,
          },
        ]);
        onNotifyRef.current?.(msg);
        return;
      }

      const plan = planOfflinePromptActions(clean);
      const newLogs: LogEntry[] = [];
      let successCount = 0;

      for (let i = 0; i < plan.length; i += 1) {
        const action = plan[i];
        const t0 = performance.now();
        const outcome = executeAllowlistedAction(api, action.method, action.args);
        const dt = Math.round(performance.now() - t0);
        if (outcome.ok) successCount += 1;
        newLogs.push({
          id: `off_${Date.now()}_${i}`,
          time: formatTimeNow(),
          source: 'offline',
          method: action.method,
          argsSummary: summarizeArgs(action.args),
          ok: outcome.ok,
          detail: outcome.ok ? action.note ?? 'Executed' : outcome.error ?? 'Failed',
          durationMs: dt,
        });
      }

      appendOfflineLogs(newLogs.reverse());
      onNotifyRef.current?.(`AI Copilot: ${successCount}/${plan.length} azioni eseguite`);
    },
    [appendOfflineLogs]
  );

  const handleRunLlm = useCallback(async () => {
    const cleanPrompt = llmPrompt.trim();
    if (!cleanPrompt || llmBusy) return;

    const api = typeof window !== 'undefined' ? window.__GLYPHART__ : undefined;
    if (!api) {
      setLlmError('window.__GLYPHART__ non disponibile.');
      return;
    }

    const endpoint = llmEndpoint.trim();
    if (!/^https?:\/\//i.test(endpoint)) {
      setLlmError('Endpoint non valido: usa un URL http:// o https:// compatibile OpenAI.');
      return;
    }

    writeSessionValue(SESSION_KEY_ENDPOINT, endpoint);
    writeSessionValue(SESSION_KEY_MODEL, llmModel.trim());
    writeSessionValue(SESSION_KEY_APIKEY, llmApiKey);

    setLlmBusy(true);
    setLlmError(null);
    setLlmSummary(null);

    try {
      const caps = api.listCapabilities();
      const systemPrompt = [
        'You are the GlyphArt Studio AI Studio Director.',
        'Translate the user creative instruction into a JSON object with this exact shape:',
        '{ "summary": "short description", "actions": [ { "method": "<allowedMethod>", "args": [...] } ] }',
        'Return ONLY valid JSON. Use ONLY these allowlisted methods:',
        JSON.stringify(caps.methods),
        'Available scenes:',
        JSON.stringify(caps.scenes.map((s) => s.id)),
        'Available renderStyles:',
        JSON.stringify(caps.renderStyles.map((r) => r.id)),
        'Available 3D sculptures (for selectSculpture):',
        JSON.stringify(caps.sculptures.map((s) => s.id)),
        'Available palettes:',
        JSON.stringify(caps.palettes.map((p) => ({ id: p.id, colors: p.colors }))),
        'Sample template IDs (for applyTemplate):',
        JSON.stringify(caps.templates.slice(0, 20).map((t) => t.id)),
      ].join('\n');

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (llmApiKey.trim()) {
        headers.Authorization = `Bearer ${llmApiKey.trim()}`;
      }

      const response = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: llmModel.trim() || DEFAULT_OLLAMA_MODEL,
          temperature: 0.2,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: cleanPrompt },
          ],
        }),
      });

      if (!response.ok) {
        // Body is only used to enrich the error message; the HTTP status error below is thrown regardless.
        const errText = await response.text().catch((e: unknown) => {
          log.debug('Could not read LLM error body', e);
          return '';
        });
        throw new Error(`HTTP ${response.status}: ${errText.slice(0, 180) || response.statusText}`);
      }

      const payload: unknown = await response.json();
      const content =
        (payload as { choices?: { message?: { content?: string } }[] })?.choices?.[0]?.message
          ?.content ?? '';

      const parsed = extractJsonObjectFromLlm(content);
      if (!parsed || !Array.isArray(parsed.actions)) {
        throw new Error('La risposta LLM non contiene un oggetto JSON con array "actions".');
      }

      const summaryText =
        typeof parsed.summary === 'string' && parsed.summary.trim()
          ? parsed.summary.trim()
          : 'Azioni LLM eseguite.';
      setLlmSummary(summaryText);

      const executedLogs: LogEntry[] = [];
      let okCount = 0;

      for (let i = 0; i < parsed.actions.length; i += 1) {
        const rawAction = parsed.actions[i] as { method?: unknown; args?: unknown };
        const method = typeof rawAction?.method === 'string' ? rawAction.method : '';
        const args = Array.isArray(rawAction?.args) ? rawAction.args : [];
        const t0 = performance.now();
        const outcome = executeAllowlistedAction(api, method, args);
        const dt = Math.round(performance.now() - t0);
        if (outcome.ok) okCount += 1;
        executedLogs.push({
          id: `llm_${Date.now()}_${i}`,
          time: formatTimeNow(),
          source: 'llm',
          method: method || 'invalid',
          argsSummary: summarizeArgs(args),
          ok: outcome.ok,
          detail: outcome.ok ? 'OK' : outcome.error ?? 'Blocked',
          durationMs: dt,
        });
      }

      appendLlmLogs(executedLogs.reverse());
      onNotifyRef.current?.(`LLM Copilot: ${okCount}/${parsed.actions.length} azioni eseguite`);
    } catch (err) {
      log.warn('LLM Copilot request failed', err);
      const msg = err instanceof Error ? err.message : String(err);
      setLlmError(msg);
      onNotifyRef.current?.(`LLM Copilot errore: ${msg}`);
    } finally {
      setLlmBusy(false);
    }
  }, [llmPrompt, llmBusy, llmEndpoint, llmModel, llmApiKey, appendLlmLogs]);

  const disconnectRelay = useCallback(() => {
    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch (err) {
        // The socket is discarded right after; a failed close() is harmless.
        log.debug('WebSocket close on disconnect failed', err);
      }
      wsRef.current = null;
    }
    setRelayStatus('disconnected');
    setRelayClientId(null);
    setRelayError(null);
    onNotifyRef.current?.('Live MCP Relay disconnesso');
  }, []);

  const connectRelay = useCallback(() => {
    const trimmedUrl = relayUrl.trim();
    if (!/^ws:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/.*)?$/i.test(trimmedUrl)) {
      setRelayStatus('error');
      setRelayError('Per sicurezza il Live MCP Relay accetta solo ws://127.0.0.1:<port> o ws://localhost:<port>.');
      return;
    }

    const token = relayToken.trim();
    if (!/^[A-Za-z0-9._~-]{16,256}$/.test(token)) {
      setRelayStatus('error');
      setRelayError('Incolla il token mostrato da live-relay.mjs all\'avvio (Relay token).');
      return;
    }

    if (wsRef.current) {
      try {
        wsRef.current.close();
      } catch (err) {
        // Replacing the previous socket: a failed close() is harmless.
        log.debug('WebSocket close before reconnect failed', err);
      }
      wsRef.current = null;
    }

    setRelayStatus('connecting');
    setRelayError(null);

    try {
      const ws = new WebSocket(trimmedUrl, [`glyphart-token.${token}`]);
      wsRef.current = ws;

      ws.onopen = () => {
        setRelayStatus('connected');
        setRelayError(null);
        try {
          ws.send(
            JSON.stringify({
              type: 'glyphart:hello',
              clientInfo: {
                app: 'GlyphArt Studio',
                version: '6.0.0',
                userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'browser',
              },
            })
          );
        } catch (err) {
          log.warn('Relay hello message could not be sent', err);
        }
        onNotifyRef.current?.(`Live MCP Relay connesso (${trimmedUrl})`);
      };

      ws.onmessage = (event: MessageEvent) => {
        if (typeof event.data !== 'string') return;
        let msg: Record<string, unknown>;
        try {
          const parsed: unknown = JSON.parse(event.data);
          if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
          msg = parsed as Record<string, unknown>;
        } catch (err) {
          // Malformed frame from the relay: ignore it (relay may be a different protocol version).
          log.debug('Ignoring non-JSON relay message', err);
          return;
        }

        if ((msg.type === 'glyphart:welcome' || msg.type === 'glyphforge:welcome') && typeof msg.clientId === 'string') {
          setRelayClientId(msg.clientId);
          return;
        }

        if (
          (msg.type === 'glyphforge:call' || msg.type === 'glyphart:call') &&
          typeof msg.id === 'string' &&
          typeof msg.method === 'string'
        ) {
          const callId = msg.id;
          const method = msg.method;
          const args = Array.isArray(msg.args) ? msg.args : [];
          const t0 = performance.now();
          const api =
            typeof window !== 'undefined'
              ? window.__GLYPHART__
              : undefined;

          void (async () => {
            let outcome: { ok: boolean; result?: unknown; error?: string } = api
              ? executeAllowlistedAction(api, method, args)
              : { ok: false, error: 'window.__GLYPHART__ is not mounted.' };
            if (outcome.ok) {
              try {
                // Captures wait for on-demand assets (3D engine chunk, ADR-007) and return a Promise.
                outcome = { ok: true, result: await outcome.result };
              } catch (err) {
                outcome = { ok: false, error: err instanceof Error ? err.message : String(err) };
              }
            }
            const dt = Math.round(performance.now() - t0);

            try {
              ws.send(
                JSON.stringify({
                  type: msg.type === 'glyphforge:call' ? 'glyphforge:result' : 'glyphart:result',
                  id: callId,
                  ok: outcome.ok,
                  ...(outcome.ok ? { result: outcome.result } : { error: outcome.error }),
                })
              );
            } catch (err) {
              log.warn('Relay reply could not be sent', err);
            }

            appendRelayLog({
              id: `rel_${callId}`,
              time: formatTimeNow(),
              source: 'relay',
              method,
              argsSummary: summarizeArgs(args),
              ok: outcome.ok,
              detail: outcome.ok ? 'Replied to MCP' : outcome.error ?? 'Error',
              durationMs: dt,
            });
          })();
        }
      };

      ws.onerror = () => {
        setRelayStatus('error');
        setRelayError(
          `Impossibile connettersi a ${trimmedUrl}. Avvia prima: node packages/mcp-bridge/live-relay.mjs e verifica token e origin consentita (${typeof window !== 'undefined' ? window.location.origin : ''}).`
        );
      };

      ws.onclose = () => {
        if (wsRef.current === ws) {
          wsRef.current = null;
          setRelayClientId(null);
          setRelayStatus((prev) => (prev === 'error' ? 'error' : 'disconnected'));
        }
      };
    } catch (err) {
      log.error('Relay connection failed', err);
      setRelayStatus('error');
      setRelayError(err instanceof Error ? err.message : String(err));
    }
  }, [relayUrl, relayToken, appendRelayLog]);

  const handleCopyRelayCmd = useCallback(() => {
    const cmd = 'node packages/mcp-bridge/live-relay.mjs';
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(cmd).then(
        () => {
          setCopiedCmd(true);
          setTimeout(() => setCopiedCmd(false), 1800);
        },
        (err: unknown) => {
          log.warn('Copying relay command to clipboard failed', err);
          onNotifyRef.current?.('Copia negli appunti non riuscita: copia il comando a mano.');
        }
      );
      return;
    }
    onNotifyRef.current?.('Appunti non disponibili in questo browser: copia il comando a mano.');
  }, []);

  if (!open) return null;

  const statusBadge =
    relayStatus === 'connected'
      ? { label: 'Connesso', cls: 'bg-emerald-500/15 text-emerald-300 border-emerald-400/30' }
      : relayStatus === 'connecting'
        ? { label: 'Connessione...', cls: 'bg-amber-500/15 text-amber-300 border-amber-400/30' }
        : relayStatus === 'error'
          ? { label: 'Offline / Errore', cls: 'bg-rose-500/15 text-rose-300 border-rose-400/30' }
          : { label: 'Disconnesso', cls: 'bg-white/5 text-slate-400 border-white/10' };

  return (
    <Modal
      open
      onClose={onClose}
      label="GlyphArt Studio AI Copilot"
      fallbackFocusSelector="#hdr-copilot, #hdr-menu"
      overlayClassName="fixed inset-0 z-50 flex justify-end bg-black/65"
      panelClassName="relative flex h-full w-full max-w-[440px] flex-col border-l border-white/12 bg-[#070910]/98 text-slate-100 shadow-2xl"
    >
      <>
        {/* Header */}
        <div className="flex items-center justify-between border-b border-white/10 px-4 py-3.5">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br from-sky-500/25 via-purple-500/25 to-fuchsia-500/25 border border-sky-400/30">
              <Sparkles className="h-4 w-4 text-sky-300" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-semibold tracking-tight text-white">AI Copilot</h2>
                <span className="rounded-full border border-sky-400/25 bg-sky-500/10 px-1.5 py-0.5 text-[10px] font-medium text-sky-300">
                  v6.0
                </span>
                {relayStatus === 'connected' && (
                  <span className="flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-medium text-emerald-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 animate-pulse" />
                    MCP LIVE
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-400">
                100% opt-in · Zero chiamate in background
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-white/10 hover:text-white transition"
            aria-label="Chiudi AI Copilot"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tab Bar */}
        <div
          role="tablist"
          aria-label="Modalità Copilot"
          onKeyDown={(e) => handleRovingKeyDown(e, { selector: '[role="tab"]', activate: true })}
          className="grid grid-cols-3 gap-1 border-b border-white/10 bg-black/30 p-1.5"
        >
          <button
            type="button"
            role="tab"
            id="copilot-tab-instant"
            aria-selected={activeTab === 'instant'}
            aria-controls="copilot-tabpanel"
            tabIndex={activeTab === 'instant' ? 0 : -1}
            onClick={() => setActiveTab('instant')}
            className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition ${
              activeTab === 'instant'
                ? 'bg-sky-500/20 text-sky-200 border border-sky-400/30'
                : 'text-slate-400 hover:bg-white/5 hover:text-slate-200 border border-transparent'
            }`}
          >
            <Cpu className="h-3.5 w-3.5" />
            <span>Instant</span>
          </button>
          <button
            type="button"
            role="tab"
            id="copilot-tab-llm"
            aria-selected={activeTab === 'llm'}
            aria-controls="copilot-tabpanel"
            tabIndex={activeTab === 'llm' ? 0 : -1}
            onClick={() => setActiveTab('llm')}
            className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition ${
              activeTab === 'llm'
                ? 'bg-purple-500/20 text-purple-200 border border-purple-400/30'
                : 'text-slate-400 hover:bg-white/5 hover:text-slate-200 border border-transparent'
            }`}
          >
            <Bot className="h-3.5 w-3.5" />
            <span>BYOK / Ollama</span>
          </button>
          <button
            type="button"
            role="tab"
            id="copilot-tab-relay"
            aria-selected={activeTab === 'relay'}
            aria-controls="copilot-tabpanel"
            tabIndex={activeTab === 'relay' ? 0 : -1}
            onClick={() => setActiveTab('relay')}
            className={`flex items-center justify-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition ${
              activeTab === 'relay'
                ? 'bg-emerald-500/20 text-emerald-200 border border-emerald-400/30'
                : 'text-slate-400 hover:bg-white/5 hover:text-slate-200 border border-transparent'
            }`}
          >
            <Radio className="h-3.5 w-3.5" />
            <span>Live MCP</span>
          </button>
        </div>

        {/* Body */}
        <div
          role="tabpanel"
          id="copilot-tabpanel"
          aria-labelledby={`copilot-tab-${activeTab}`}
          className="flex-1 overflow-y-auto p-4 space-y-4"
        >
          {activeTab === 'instant' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-medium text-slate-200">
                    Prompt Creativo Offline (Zero API Key)
                  </span>
                  <span className="text-[10px] font-mono text-emerald-300">IT / EN</span>
                </div>
                <p className="text-[11px] text-slate-400 mb-3">
                  Scrivi comandi creativi naturali: sculture 3D, stili Braille/Halftone/Pixel, colori, bloom, glitch, testo 3D, shader GLSL o multi-layer.
                </p>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    runOfflinePrompt(offlinePrompt);
                  }}
                  className="space-y-2"
                >
                  <textarea aria-label="Prompt per il Copilot offline"
                    value={offlinePrompt}
                    onChange={(e) => setOfflinePrompt(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' && !e.shiftKey) {
                        e.preventDefault();
                        runOfflinePrompt(offlinePrompt);
                      }
                    }}
                    rows={3}
                    placeholder='Es: "lupo cyber con bloom viola e stile braille" oppure "testo 3D HELLO WORLD"'
                    className="w-full resize-none rounded-lg border border-white/12 bg-black/50 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-sky-400/50 focus:outline-none"
                  />
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setOfflinePrompt('reset');
                        runOfflinePrompt('reset');
                      }}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:bg-white/10 transition"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset
                    </button>
                    <button
                      type="submit"
                      disabled={!offlinePrompt.trim()}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-sky-500 to-purple-500 px-3.5 py-1.5 text-xs font-semibold text-white shadow-sm hover:brightness-110 disabled:opacity-40 transition"
                    >
                      <Play className="h-3.5 w-3.5" />
                      Esegui
                    </button>
                  </div>
                </form>
              </div>

              {/* Quick Prompt Chips */}
              <div className="space-y-2">
                <div className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                  Prompt Rapidi (1-Click)
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {QUICK_PROMPTS.map((chip) => (
                    <button
                      key={chip.label}
                      type="button"
                      onClick={() => {
                        setOfflinePrompt(chip.prompt);
                        runOfflinePrompt(chip.prompt);
                      }}
                      className="rounded-full border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[11px] text-slate-200 hover:border-sky-400/40 hover:bg-sky-500/15 hover:text-sky-100 transition"
                    >
                      {chip.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Execution Log */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Execution Log ({offlineLogs.length})
                  </span>
                  {offlineLogs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setOfflineLogs([])}
                      className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200"
                    >
                      <Trash2 className="h-3 w-3" /> Pulisci
                    </button>
                  )}
                </div>
                {offlineLogs.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-white/10 p-4 text-center text-[11px] text-slate-500">
                    Nessuna azione ancora eseguita. Clicca un chip rapido o scrivi un prompt.
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-64 overflow-y-auto pr-1">
                    {offlineLogs.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-lg border border-white/10 bg-black/40 p-2 font-mono text-[11px]"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-1.5 font-semibold text-sky-300">
                            {entry.ok ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                            ) : (
                              <AlertCircle className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                            )}
                            {entry.method}()
                          </span>
                          <span className="text-[10px] text-slate-500">
                            {entry.time}
                            {entry.durationMs !== undefined ? ` · ${entry.durationMs}ms` : ''}
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[10px] text-slate-400">
                          {entry.argsSummary}
                        </div>
                        <div className="mt-0.5 text-[10px] text-slate-300">{entry.detail}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'llm' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-200">
                    Endpoint OpenAI-Compatibile / Ollama
                  </span>
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => {
                        setLlmEndpoint(DEFAULT_OLLAMA_ENDPOINT);
                        setLlmModel(DEFAULT_OLLAMA_MODEL);
                      }}
                      className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-white/10"
                    >
                      Ollama
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLlmEndpoint('https://api.openai.com/v1/chat/completions');
                        setLlmModel('gpt-4o-mini');
                      }}
                      className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-white/10"
                    >
                      OpenAI
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setLlmEndpoint('https://openrouter.ai/api/v1/chat/completions');
                        setLlmModel('anthropic/claude-3.5-sonnet');
                      }}
                      className="rounded border border-white/10 bg-white/5 px-1.5 py-0.5 text-[10px] text-slate-300 hover:bg-white/10"
                    >
                      OpenRouter
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  <label className="block">
                    <span className="text-[11px] text-slate-400">Endpoint URL</span>
                    <input
                      type="url"
                      value={llmEndpoint}
                      onChange={(e) => {
                        setLlmEndpoint(e.target.value);
                        writeSessionValue(SESSION_KEY_ENDPOINT, e.target.value);
                      }}
                      className="mt-1 w-full rounded-lg border border-white/12 bg-black/50 px-2.5 py-1.5 font-mono text-[11px] text-white focus:border-purple-400/50 focus:outline-none"
                    />
                  </label>

                  <div className="grid grid-cols-2 gap-2">
                    <label className="block">
                      <span className="text-[11px] text-slate-400">Model</span>
                      <input
                        type="text"
                        value={llmModel}
                        onChange={(e) => {
                          setLlmModel(e.target.value);
                          writeSessionValue(SESSION_KEY_MODEL, e.target.value);
                        }}
                        className="mt-1 w-full rounded-lg border border-white/12 bg-black/50 px-2.5 py-1.5 font-mono text-[11px] text-white focus:border-purple-400/50 focus:outline-none"
                      />
                    </label>
                    <label className="block">
                      <span className="flex items-center gap-1 text-[11px] text-slate-400">
                        <KeyRound className="h-3 w-3" /> API Key (session)
                      </span>
                      <input
                        type="password"
                        value={llmApiKey}
                        onChange={(e) => {
                          setLlmApiKey(e.target.value);
                          writeSessionValue(SESSION_KEY_APIKEY, e.target.value);
                        }}
                        placeholder="Opzionale per Ollama"
                        className="mt-1 w-full rounded-lg border border-white/12 bg-black/50 px-2.5 py-1.5 font-mono text-[11px] text-white placeholder-slate-600 focus:border-purple-400/50 focus:outline-none"
                      />
                    </label>
                  </div>
                </div>

                <p className="text-[10px] text-slate-500">
                  La API key resta solo in <code className="text-slate-300">sessionStorage</code>. Le azioni restituite dall’LLM vengono filtrate dalla allowlist di 18 metodi di <code className="text-slate-300">window.__GLYPHART__</code>.
                </p>

                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    void handleRunLlm();
                  }}
                  className="space-y-2"
                >
                  <textarea aria-label="Descrizione della scena da generare"
                    value={llmPrompt}
                    onChange={(e) => setLlmPrompt(e.target.value)}
                    rows={3}
                    placeholder="Descrivi la scena da generare via LLM (es. Crea una hero cyberpunk con teschio 3D, 2 layer e bloom intenso)..."
                    className="w-full resize-none rounded-lg border border-white/12 bg-black/50 px-3 py-2 text-xs text-white placeholder-slate-500 focus:border-purple-400/50 focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={llmBusy || !llmPrompt.trim()}
                    className="flex w-full items-center justify-center gap-2 rounded-lg bg-gradient-to-r from-purple-500 to-fuchsia-500 px-3 py-2 text-xs font-semibold text-white hover:brightness-110 disabled:opacity-40 transition"
                  >
                    {llmBusy ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        Generazione azioni...
                      </>
                    ) : (
                      <>
                        <Send className="h-3.5 w-3.5" />
                        Invia all’LLM ed Esegui
                      </>
                    )}
                  </button>
                </form>

                {llmSummary && (
                  <div className="rounded-lg border border-emerald-400/25 bg-emerald-500/10 p-2.5 text-[11px] text-emerald-200">
                    {llmSummary}
                  </div>
                )}
                {llmError && (
                  <div className="rounded-lg border border-rose-400/30 bg-rose-500/10 p-2.5 text-[11px] text-rose-200">
                    {llmError}
                  </div>
                )}
              </div>

              {llmLogs.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                      Azioni LLM ({llmLogs.length})
                    </span>
                    <button
                      type="button"
                      onClick={() => setLlmLogs([])}
                      className="text-[11px] text-slate-400 hover:text-slate-200"
                    >
                      Pulisci
                    </button>
                  </div>
                  <div className="space-y-1.5 max-h-52 overflow-y-auto pr-1">
                    {llmLogs.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-lg border border-white/10 bg-black/40 p-2 font-mono text-[11px]"
                      >
                        <div className="flex items-center justify-between">
                          <span className="text-purple-300 font-semibold">{entry.method}()</span>
                          <span className={entry.ok ? 'text-emerald-400 text-[10px]' : 'text-rose-400 text-[10px]'}>
                            {entry.ok ? 'OK' : 'ERR'} · {entry.durationMs ?? 0}ms
                          </span>
                        </div>
                        <div className="truncate text-[10px] text-slate-400">{entry.argsSummary}</div>
                        {!entry.ok && <div className="text-[10px] text-rose-300">{entry.detail}</div>}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {activeTab === 'relay' && (
            <div className="space-y-4">
              <div className="rounded-xl border border-white/10 bg-white/[0.02] p-3 space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-200">
                    Two-Way Live MCP WebSocket Relay
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${statusBadge.cls}`}
                  >
                    {statusBadge.label}
                  </span>
                </div>

                <p className="text-[11px] text-slate-400">
                  Collega questa scheda di GlyphArt Studio al relay locale per permettere a <strong className="text-slate-200">Cursor</strong>, <strong className="text-slate-200">Claude</strong> o <strong className="text-slate-200">Antigravity</strong> di pilotare la scena e catturare frame in tempo reale.
                </p>

                <label className="block">
                  <span className="text-[11px] text-slate-400">Relay WebSocket URL (Loopback)</span>
                  <input
                    type="text"
                    value={relayUrl}
                    onChange={(e) => setRelayUrl(e.target.value)}
                    disabled={relayStatus === 'connected' || relayStatus === 'connecting'}
                    className="mt-1 w-full rounded-lg border border-white/12 bg-black/50 px-2.5 py-1.5 font-mono text-[11px] text-white disabled:opacity-60 focus:border-emerald-400/50 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] text-slate-400">Relay token (stampato da live-relay.mjs)</span>
                  <input
                    type="password"
                    autoComplete="off"
                    spellCheck={false}
                    value={relayToken}
                    onChange={(e) => setRelayToken(e.target.value)}
                    disabled={relayStatus === 'connected' || relayStatus === 'connecting'}
                    placeholder="incolla il token"
                    data-testid="relay-token-input"
                    className="mt-1 w-full rounded-lg border border-white/12 bg-black/50 px-2.5 py-1.5 font-mono text-[11px] text-white disabled:opacity-60 focus:border-emerald-400/50 focus:outline-none"
                  />
                </label>

                <label className="block">
                  <span className="text-[11px] text-slate-400">
                    Origin consentite per postMessage RPC (una per riga, opzionale — di default solo same-origin)
                  </span>
                  <textarea
                    rows={2}
                    spellCheck={false}
                    value={rpcOriginsText}
                    onChange={(e) => {
                      setRpcOriginsText(e.target.value);
                      setPostMessageAllowedOrigins(e.target.value.split(/\r?\n/));
                    }}
                    placeholder="https://example.com"
                    className="mt-1 w-full rounded-lg border border-white/12 bg-black/50 px-2.5 py-1.5 font-mono text-[11px] text-white focus:border-emerald-400/50 focus:outline-none"
                  />
                </label>

                <div className="flex gap-2">
                  {relayStatus === 'connected' || relayStatus === 'connecting' ? (
                    <button
                      type="button"
                      onClick={disconnectRelay}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-lg border border-rose-400/35 bg-rose-500/15 px-3 py-2 text-xs font-semibold text-rose-200 hover:bg-rose-500/25 transition"
                    >
                      <Unplug className="h-3.5 w-3.5" />
                      Disconnetti Relay
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={connectRelay}
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-lg bg-gradient-to-r from-emerald-500 to-sky-500 px-3 py-2 text-xs font-semibold text-white hover:brightness-110 transition"
                    >
                      <Plug className="h-3.5 w-3.5" />
                      Connetti a Live MCP Relay
                    </button>
                  )}
                </div>

                {relayClientId && (
                  <div className="flex items-center justify-between rounded-lg border border-emerald-400/20 bg-emerald-500/10 px-2.5 py-1.5 font-mono text-[10px] text-emerald-200">
                    <span>Session ID: {relayClientId}</span>
                    <span>18 metodi attivi</span>
                  </div>
                )}

                {relayError && (
                  <div className="rounded-lg border border-rose-400/30 bg-rose-500/10 p-2.5 text-[11px] text-rose-200">
                    {relayError}
                  </div>
                )}

                <div className="rounded-lg border border-white/10 bg-black/50 p-2.5">
                  <div className="flex items-center justify-between mb-1">
                    <span className="flex items-center gap-1 text-[10px] font-medium text-slate-400">
                      <Terminal className="h-3 w-3" /> Avvia il relay nel terminale
                    </span>
                    <button
                      type="button"
                      onClick={handleCopyRelayCmd}
                      className="inline-flex items-center gap-1 text-[10px] text-sky-300 hover:text-sky-200"
                    >
                      {copiedCmd ? <Check className="h-3 w-3" /> : <Copy className="h-3 w-3" />}
                      {copiedCmd ? 'Copiato' : 'Copia'}
                    </button>
                  </div>
                  <code className="block break-all font-mono text-[11px] text-emerald-300">
                    node packages/mcp-bridge/live-relay.mjs
                  </code>
                </div>
              </div>

              {/* Incoming RPC Log */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-medium uppercase tracking-wider text-slate-400">
                    Incoming MCP RPC Log ({relayLogs.length})
                  </span>
                  {relayLogs.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setRelayLogs([])}
                      className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-slate-200"
                    >
                      <Trash2 className="h-3 w-3" /> Pulisci
                    </button>
                  )}
                </div>
                {relayLogs.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-white/10 p-4 text-center text-[11px] text-slate-500">
                    In attesa di chiamate <code className="text-slate-300">live_studio_call</code> da Cursor / Claude / Antigravity...
                  </div>
                ) : (
                  <div className="space-y-1.5 max-h-60 overflow-y-auto pr-1">
                    {relayLogs.map((entry) => (
                      <div
                        key={entry.id}
                        className="rounded-lg border border-white/10 bg-black/40 p-2 font-mono text-[11px]"
                      >
                        <div className="flex items-center justify-between">
                          <span className="flex items-center gap-1.5 text-emerald-300 font-semibold">
                            {entry.ok ? (
                              <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                            ) : (
                              <AlertCircle className="h-3.5 w-3.5 text-rose-400 shrink-0" />
                            )}
                            {entry.method}()
                          </span>
                          <span className="text-[10px] text-slate-500">
                            {entry.time} · {entry.durationMs ?? 0}ms
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[10px] text-slate-400">
                          {entry.argsSummary}
                        </div>
                        <div className="mt-0.5 text-[10px] text-slate-300">{entry.detail}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </>
    </Modal>
  );
};

export default AiCopilotDrawer;
