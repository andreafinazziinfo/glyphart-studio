#!/usr/bin/env node
/**
 * @glyphart/mcp-bridge — Headless CLI Batch Renderer (v6.0.0)
 *
 * Zero-dependency Node.js CLI for rendering `.glyph` (v5.0/v5.5) or legacy
 * StudioConfig JSON files into:
 *   - `ansi`: 24-bit TrueColor ANSI terminal preview
 *   - `svg`:  Crisp vector SVG preview card matching palette & metadata
 *   - `html`: Standalone embeddable `<glyph-player>` HTML5 document
 *   - `url`:  Shareable `https://andreafinazziinfo.github.io/glyphart-studio/#preset=<base64>` URL
 *   - `json`: Validated normalized project summary JSON
 *
 * Usage:
 *   node packages/mcp-bridge/cli-render.mjs <input.glyph> [--format ansi|svg|html|url|json] [--out <file>] [--cols 80] [--rows 28]
 */

import fs from 'node:fs';
import path from 'node:path';
import { DEFAULT_SHARE_URL, RENDER_STYLES } from './constants.mjs';
import { pathToFileURL } from 'node:url';

export const SUPPORTED_FORMATS = Object.freeze(['ansi', 'svg', 'html', 'url', 'json']);

const SCENE_IDS = new Set([
  'humanoid_3d',
  'model_3d',
  'ribbons',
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

const STYLE_IDS = new Set(RENDER_STYLES.map((s) => s.id));

const SCULPTURE_LABELS = {
  cyber_humanoid: 'Cyber Humanoid',
  wolf_lowpoly: 'Low-Poly Wolf',
  butterfly_wings: 'Winged Butterfly',
  jellyfish_bio: 'Bioluminescent Jellyfish',
  shark_mech: 'Mecha Shark',
  cyber_skull: 'Cyber Skull',
  saturn_planet: 'Saturn Planet',
  dna_helix: 'DNA Helix',
  space_rocket: 'Space Rocket',
  floating_crystal: 'Floating Crystal',
  cyber_eye: 'Bionic Eye',
  pulsing_heart: 'Pulsing Heart',
  ancient_bust: 'Classical Bust',
  bonsai_tree: 'Zen Bonsai',
  dragon_coil: 'Oriental Dragon',
  mech_drone: 'Mech Drone',
};

const STYLE_RAMPS = Object.fromEntries(RENDER_STYLES.map((s) => [s.id, s.cpuRamp]));

const FONT_5X7 = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['01110', '10000', '11110', '10001', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00001', '01110'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  '.': ['00000', '00000', '00000', '00000', '00000', '01100', '01100'],
  '!': ['00100', '00100', '00100', '00100', '00100', '00000', '00100'],
  '_': ['00000', '00000', '00000', '00000', '00000', '00000', '11111'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

/** Drops everything from the first `#` (linear time; avoids a polynomial regex on caller input). */
function stripFragment(url) {
  const hashIndex = url.indexOf('#');
  return hashIndex === -1 ? url : url.slice(0, hashIndex);
}

function clamp(val, min, max, fallback) {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(max, Math.max(min, num));
}

function normalizeHex(hex, fallback) {
  if (typeof hex !== 'string') return fallback;
  const trimmed = hex.trim();
  if (/^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/.test(trimmed)) return trimmed;
  return fallback;
}

function normalizeColors(input) {
  const defaults = ['#1638b8', '#38bdf8', '#a855f7', '#ffffff'];
  if (!Array.isArray(input) || input.length !== 4) return defaults;
  return defaults.map((d, i) => normalizeHex(input[i], d));
}

function hexToRgb(hex) {
  const clean = normalizeHex(hex, '#ffffff').slice(1);
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const n = Number.parseInt(full, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function samplePaletteRgb(colors, t) {
  const clamped = Math.max(0, Math.min(1, t));
  const scaled = clamped * (colors.length - 1);
  const idx = Math.min(colors.length - 2, Math.floor(scaled));
  const frac = scaled - idx;
  const a = hexToRgb(colors[idx]);
  const b = hexToRgb(colors[idx + 1]);
  return [
    Math.round(a[0] + (b[0] - a[0]) * frac),
    Math.round(a[1] + (b[1] - a[1]) * frac),
    Math.round(a[2] + (b[2] - a[2]) * frac),
  ];
}

/**
 * Removes C0 (incl. ESC), DEL, C1 and Unicode line/paragraph separators so untrusted strings
 * (project name, kinetic text, layer names) cannot inject terminal escape sequences (OSC/CSI) or
 * rewrite the terminal title when the ANSI output is printed.
 */
export function stripControlChars(value) {
  return String(value ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]/g, '');
}

function escapeXml(str) {
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Parses and normalizes a `.glyph` v5.0/v5.5 or legacy `StudioConfig` JSON payload.
 */
export function normalizeGlyphProject(rawJson, fallbackName = 'GlyphArt Project') {
  if (typeof rawJson !== 'string' || !rawJson.trim()) {
    throw new Error('Input .glyph JSON is empty.');
  }

  let parsed;
  try {
    parsed = JSON.parse(rawJson);
  } catch (err) {
    throw new Error(`Invalid .glyph JSON: ${err instanceof Error ? err.message : String(err)}`);
  }

  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Root .glyph JSON must be an object.');
  }

  // Multi-scene v7 (ADR-027): render the scene that was open when saved, as a v5 project.
  let multiSceneNote = null;
  if (parsed.format === 'glyphart-multiscene') {
    const scenes = Array.isArray(parsed.scenes) ? parsed.scenes.filter((s) => s && typeof s === 'object' && !Array.isArray(s)) : [];
    if (scenes.length === 0) throw new Error('Multi-scene .glyph (glyphart-multiscene) has no scenes.');
    const at = Number.isInteger(parsed.activeScene) && parsed.activeScene >= 0 && parsed.activeScene < scenes.length ? parsed.activeScene : 0;
    const scene = scenes[at];
    const sceneName = typeof scene.name === 'string' ? stripControlChars(scene.name).trim().slice(0, 60) : '';
    multiSceneNote =
      `Multi-scene project (${scenes.length} scenes): rendering only the scene that was open` +
      `${sceneName ? ` ("${sceneName}")` : ''}, as saved; transitions and project variables are not applied. ` +
      'For a faithful copy use the per-scene "Export scene … as .glyph" button in the Studio Project tab.';
    parsed = {
      format: 'glyphart-project',
      version: typeof parsed.version === 'string' ? parsed.version : '7.0',
      name: parsed.name,
      config: scene.config,
      timeline: scene.timeline,
      sceneObjects: scene.sceneObjects,
      paint: parsed.paint,
      nodeGraph: parsed.nodeGraph,
    };
  }

  const isGlyphV5 = (parsed.format === 'glyphart-project' || parsed.format === 'glyphforge-project');
  const isLegacy =
    !isGlyphV5 && ('scene' in parsed || 'colors' in parsed || 'cellSize' in parsed || 'renderStyle' in parsed);

  if (!isGlyphV5 && !isLegacy) {
    throw new Error(
      'Unrecognized .glyph file: expected format="glyphart-project" (legacy "glyphforge-project" is also accepted) or a legacy StudioConfig object.'
    );
  }

  const rawCfg = isGlyphV5 && parsed.config && typeof parsed.config === 'object' ? parsed.config : parsed;
  const warnings = multiSceneNote ? [multiSceneNote] : [];

  // An unknown scene id is an explicit error (never a silent humanoid_3d fallback). A missing scene still defaults.
  if (typeof rawCfg.scene === 'string' && !SCENE_IDS.has(rawCfg.scene)) {
    throw new Error(
      `Unknown scene "${stripControlChars(rawCfg.scene).slice(0, 64)}". Valid scenes: ${[...SCENE_IDS].join(', ')}.`
    );
  }
  const scene = typeof rawCfg.scene === 'string' ? rawCfg.scene : 'humanoid_3d';

  const renderStyle =
    typeof rawCfg.renderStyle === 'string' && STYLE_IDS.has(rawCfg.renderStyle)
      ? rawCfg.renderStyle
      : 'ascii';
  if (typeof rawCfg.renderStyle === 'string' && !STYLE_IDS.has(rawCfg.renderStyle)) {
    warnings.push(`Unknown renderStyle "${stripControlChars(rawCfg.renderStyle).slice(0, 64)}", defaulted to "${renderStyle}".`);
  } else if (RENDER_STYLES.some((s) => s.id === renderStyle && !s.cpuExact)) {
    warnings.push(
      `renderStyle "${renderStyle}" is a GPU look the offline renderer cannot draw; ANSI/SVG/HTML use the "ascii" glyph ramp (the project file keeps "${renderStyle}").`
    );
  }

  const builtInSculpture =
    typeof rawCfg.builtInSculpture === 'string' && rawCfg.builtInSculpture.trim()
      ? rawCfg.builtInSculpture.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 32) || 'cyber_humanoid'
      : 'cyber_humanoid';

  const colors = normalizeColors(rawCfg.colors);
  const layers = Array.isArray(rawCfg.layers) ? rawCfg.layers.slice(0, 5) : [];
  layers.forEach((l, i) => {
    if (typeof l?.scene === 'string' && !SCENE_IDS.has(l.scene)) {
      warnings.push(`Unknown scene "${stripControlChars(l.scene).slice(0, 64)}" in layer ${i + 1}, shown as "curl_aurora".`);
    }
  });
  const keyframes =
    isGlyphV5 && parsed.timeline && Array.isArray(parsed.timeline.keyframes)
      ? parsed.timeline.keyframes
      : [];
  const timelineDuration =
    isGlyphV5 && parsed.timeline && Number.isFinite(Number(parsed.timeline.duration))
      ? clamp(parsed.timeline.duration, 1, 120, 8)
      : 8;
  const sceneObjects = isGlyphV5 && Array.isArray(parsed.sceneObjects) ? parsed.sceneObjects : [];
  const paintFrameCount =
    isGlyphV5 && parsed.paint && Array.isArray(parsed.paint.frames) ? parsed.paint.frames.length : 0;
  const nodeCount =
    isGlyphV5 && parsed.nodeGraph && Array.isArray(parsed.nodeGraph.nodes)
      ? parsed.nodeGraph.nodes.length
      : 0;

  const config = {
    ...rawCfg,
    scene,
    renderStyle,
    builtInSculpture,
    colors,
    cellSize: clamp(rawCfg.cellSize, 4, 32, 8),
    speed: clamp(rawCfg.speed, 0, 5, 1.0),
    intensity: clamp(rawCfg.intensity, 0.1, 3, 1.0),
    bloom: clamp(rawCfg.bloom, 0, 1, 0.55),
    trails: clamp(rawCfg.trails, 0, 0.92, 0.25),
    rgbSplit: clamp(rawCfg.rgbSplit, 0, 1, 0.12),
    glitch: clamp(rawCfg.glitch, 0, 1, 0.0),
    seamlessLoop: Boolean(rawCfg.seamlessLoop),
    loopDuration: clamp(rawCfg.loopDuration, 2, 16, 6),
    kineticText:
      typeof rawCfg.kineticText === 'string' && rawCfg.kineticText.trim()
        ? stripControlChars(rawCfg.kineticText).trim().slice(0, 64) || 'GLYPHART'
        : 'GLYPHART',
    layers,
  };

  const cleanName = typeof parsed.name === 'string' ? stripControlChars(parsed.name).trim().slice(0, 120) : '';
  const name = cleanName || stripControlChars(fallbackName).trim() || 'glyph';
  const customShaderEnabled = Boolean(rawCfg.customShader && rawCfg.customShader.enabled);

  const encoded = Buffer.from(JSON.stringify(config), 'utf8').toString('base64');
  const hash = `#preset=${encoded}`;

  return {
    valid: true,
    format: isGlyphV5 ? 'glyphart-project' : 'legacy-studio-config',
    version: isGlyphV5 && typeof parsed.version === 'string' ? parsed.version : isLegacy ? 'legacy' : '5.0',
    name,
    warnings,
    config,
    hash,
    summary: {
      name,
      format: isGlyphV5 ? 'glyphart-project' : 'legacy-studio-config',
      version: isGlyphV5 && typeof parsed.version === 'string' ? parsed.version : 'legacy',
      scene,
      builtInSculpture,
      sculptureLabel: SCULPTURE_LABELS[builtInSculpture] || builtInSculpture,
      renderStyle,
      colors,
      cellSize: config.cellSize,
      speed: config.speed,
      intensity: config.intensity,
      bloom: config.bloom,
      trails: config.trails,
      rgbSplit: config.rgbSplit,
      glitch: config.glitch,
      seamlessLoop: config.seamlessLoop,
      loopDuration: config.loopDuration,
      kineticText: config.kineticText,
      layerCount: layers.length,
      layers: layers.map((l, i) => ({
        id: typeof l?.id === 'string' ? stripControlChars(l.id).slice(0, 64) : `layer_${i + 1}`,
        name: typeof l?.name === 'string' ? stripControlChars(l.name).slice(0, 80) : `Layer ${i + 1}`,
        scene: typeof l?.scene === 'string' && SCENE_IDS.has(l.scene) ? l.scene : 'curl_aurora',
        blendMode: typeof l?.blendMode === 'string' && /^[a-z]{2,12}$/.test(l.blendMode) ? l.blendMode : 'screen',
        opacity: clamp(l?.opacity, 0, 1, 0.5),
      })),
      keyframeCount: keyframes.length,
      timelineDuration,
      sceneObjectCount: sceneObjects.length,
      paintFrameCount,
      nodeCount,
      customShaderEnabled,
      warnings,
      hash,
    },
  };
}

/**
 * Evaluates a deterministic procedural luminance field (0..1) representing
 * the project's scene/sculpture/text signature.
 */
function sampleSceneField(nx, ny, summary) {
  const cx = nx - 0.5;
  const cy = ny - 0.5;
  const dist = Math.sqrt(cx * cx + cy * cy);
  const angle = Math.atan2(cy, cx);
  const { scene, bloom, glitch } = summary;

  let v = 0;
  if (scene === 'sdf_torus') {
    const ring = Math.exp(-Math.pow((dist - 0.28) * 9.5, 2));
    const inner = Math.exp(-Math.pow((dist - 0.14) * 11, 2)) * (0.5 + 0.5 * Math.cos(angle * 3));
    v = Math.min(1, ring * 0.9 + inner * 0.55);
  } else if (scene === 'topo_waves') {
    const h = Math.sin(nx * Math.PI * 3.2) * 0.45 + Math.cos(ny * Math.PI * 2.8 + nx * 2.1) * 0.45;
    const contour = 1 - Math.min(1, Math.abs(((h * 4) % 1 + 1) % 1 - 0.5) * 4.5);
    v = 0.18 + contour * 0.78;
  } else if (scene === 'ribbons') {
    let acc = 0;
    for (let i = 0; i < 3; i++) {
      const yWave = 0.5 + Math.sin(nx * Math.PI * (2.2 + i * 0.6) + i * 1.3) * (0.24 - i * 0.04);
      acc += Math.exp(-Math.abs(ny - yWave) * (13 + i * 3)) * 0.75;
    }
    v = Math.min(1, acc);
  } else if (scene === 'curl_aurora' || scene === 'fluid_swirl') {
    const swirl =
      Math.sin(nx * 9.5 + Math.cos(ny * 7.2) * 1.4) * 0.5 +
      Math.cos(ny * 8.4 - Math.sin(nx * 6.8) * 1.2) * 0.5;
    v = Math.max(0, Math.min(1, swirl * 0.45 + 0.52));
  } else if (scene === 'kinetic_text') {
    const wave = Math.sin(nx * Math.PI * 4 + ny * 2.5) * 0.5 + 0.5;
    v = 0.12 + wave * 0.32;
  } else if (scene === 'model_3d' || scene === 'humanoid_3d') {
    // Sculptural 3D silhouette + halo ring
    const head = Math.exp(-((cx * cx) / 0.012 + Math.pow(ny - 0.25, 2) / 0.018));
    const torso = Math.exp(-((cx * cx) / 0.032 + Math.pow(ny - 0.58, 2) / 0.075));
    const halo = Math.exp(-Math.pow((dist - 0.34) * 14, 2)) * 0.65;
    const facet = 0.75 + 0.25 * Math.sin((cx * 18 + cy * 12));
    v = Math.min(1, (head * 0.95 + torso * 0.85) * facet + halo);
  } else {
    const radial = Math.max(0, 1 - dist * 1.7);
    v = radial * (0.6 + 0.4 * Math.sin(nx * 10 + ny * 8));
  }

  // Subtle bloom lift + deterministic glitch band if enabled
  v = Math.min(1, v * (0.85 + bloom * 0.3));
  if (glitch > 0.05) {
    const band = Math.abs(Math.sin(Math.floor(ny * 24) * 12.9898) * 43758.5453) % 1;
    if (band > 1 - glitch * 0.22) {
      v = Math.min(1, v + 0.28 * glitch);
    }
  }
  return Math.max(0, Math.min(1, v));
}

function getBannerLabel(summary) {
  if (summary.scene === 'kinetic_text' && summary.kineticText) {
    return summary.kineticText.toUpperCase().slice(0, 14);
  }
  if (summary.scene === 'model_3d') {
    return (summary.sculptureLabel || summary.name).toUpperCase().replace(/[^A-Z0-9 .!_-]/g, ' ').slice(0, 12).trim();
  }
  return summary.name.toUpperCase().replace(/[^A-Z0-9 .!_-]/g, ' ').slice(0, 12).trim() || 'GLYPH';
}

function makeTextMaskChecker(label, cols, rows) {
  const clean = label.trim();
  if (!clean || cols < 24 || rows < 11) return () => false;
  const maxChars = Math.max(1, Math.floor((cols - 4) / 6));
  const text = clean.slice(0, maxChars);
  const textWidth = text.length * 6 - 1;
  const startX = Math.max(0, Math.floor((cols - textWidth) / 2));
  const startY = Math.max(1, Math.floor((rows - 2 - 7) / 2));

  return (x, y) => {
    const rx = x - startX;
    const ry = y - startY;
    if (ry < 0 || ry >= 7 || rx < 0 || rx >= textWidth) return false;
    const chIdx = Math.floor(rx / 6);
    const lx = rx % 6;
    if (lx === 5 || chIdx >= text.length) return false;
    const glyph = FONT_5X7[text[chIdx]] ?? FONT_5X7[' '];
    return glyph[ry][lx] === '1';
  };
}

/**
 * Renders a 24-bit TrueColor ANSI terminal preview from a normalized `.glyph` summary.
 */
export function renderAnsiPreview(normalized, opts = {}) {
  const { summary } = normalized;
  const cols = Math.floor(clamp(opts.cols, 20, 200, 80));
  const rows = Math.floor(clamp(opts.rows, 8, 80, 28));
  const includeBg = opts.includeBg !== false;
  const rampChars = Array.from(STYLE_RAMPS[summary.renderStyle] || STYLE_RAMPS.ascii);
  const colors = summary.colors;
  const ESC = '\x1b';

  const label = getBannerLabel(summary);
  const isText = makeTextMaskChecker(label, cols, rows);

  const chunks = [];
  const bodyRows = Math.max(6, rows - 1);

  for (let y = 0; y < bodyRows; y++) {
    let prevFg = '';
    let prevBg = '';
    const ny = bodyRows > 1 ? y / (bodyRows - 1) : 0;

    for (let x = 0; x < cols; x++) {
      const nx = cols > 1 ? x / (cols - 1) : 0;
      const hitText = isText(x, y);
      const field = sampleSceneField(nx, ny, summary);
      const lum = hitText ? 0.98 : field;
      const ch = hitText
        ? rampChars[rampChars.length - 1]
        : rampChars[Math.min(rampChars.length - 1, Math.floor(lum * (rampChars.length - 1)))];

      const fgRgb = samplePaletteRgb(colors, hitText ? 0.72 + nx * 0.28 : lum);
      const fgKey = `${fgRgb[0]};${fgRgb[1]};${fgRgb[2]}`;
      if (fgKey !== prevFg) {
        chunks.push(`${ESC}[38;2;${fgKey}m`);
        prevFg = fgKey;
      }

      if (includeBg) {
        const bgRgb = samplePaletteRgb(colors, Math.max(0, lum * 0.22));
        const bgKey = `${bgRgb[0]};${bgRgb[1]};${bgRgb[2]}`;
        if (bgKey !== prevBg) {
          chunks.push(`${ESC}[48;2;${bgKey}m`);
          prevBg = bgKey;
        }
      }
      chunks.push(ch);
    }
    chunks.push(`${ESC}[0m\n`);
  }

  // Metadata footer bar in 24-bit TrueColor
  const accentRgb = hexToRgb(colors[1]);
  const darkRgb = hexToRgb(colors[0]);
  const footerText = ` ${summary.name} | ${summary.scene}${summary.scene === 'model_3d' ? `:${summary.builtInSculpture}` : ''} | ${summary.renderStyle} | L:${summary.layerCount} KF:${summary.keyframeCount} `
    .slice(0, cols)
    .padEnd(cols, ' ');
  chunks.push(
    `${ESC}[48;2;${darkRgb[0]};${darkRgb[1]};${darkRgb[2]}m${ESC}[38;2;${accentRgb[0]};${accentRgb[1]};${accentRgb[2]}m${footerText}${ESC}[0m\n`
  );

  return chunks.join('');
}

/**
 * Generates a crisp self-contained vector SVG preview card matching the `.glyph` palette & metadata.
 */
export function renderSvgPreview(normalized, opts = {}) {
  const { summary } = normalized;
  const cols = Math.floor(clamp(opts.cols, 24, 120, 64));
  const rows = Math.floor(clamp(opts.rows, 10, 48, 22));
  const [c0, c1, c2, c3] = summary.colors;
  const rampChars = Array.from(STYLE_RAMPS[summary.renderStyle] || STYLE_RAMPS.ascii);

  const cellW = 11;
  const cellH = 17;
  const padX = 28;
  const headerH = 66;
  const footerH = 62;
  const gridW = cols * cellW;
  const gridH = rows * cellH;
  const width = gridW + padX * 2;
  const height = headerH + gridH + footerH;

  const label = getBannerLabel(summary);
  const isText = makeTextMaskChecker(label, cols, rows);

  const textRows = [];
  for (let y = 0; y < rows; y++) {
    const ny = rows > 1 ? y / (rows - 1) : 0;
    const py = headerH + y * cellH + 13;
    const spans = [];
    for (let x = 0; x < cols; x++) {
      const nx = cols > 1 ? x / (cols - 1) : 0;
      const hitText = isText(x, y);
      const field = sampleSceneField(nx, ny, summary);
      const lum = hitText ? 0.98 : field;
      const ch = hitText
        ? rampChars[rampChars.length - 1]
        : rampChars[Math.min(rampChars.length - 1, Math.floor(lum * (rampChars.length - 1)))];
      if (ch === ' ') continue;
      const rgb = samplePaletteRgb(summary.colors, hitText ? 0.78 + nx * 0.22 : lum);
      const px = padX + x * cellW;
      spans.push(
        `<text x="${px}" y="${py}" fill="rgb(${rgb[0]},${rgb[1]},${rgb[2]})">${escapeXml(ch)}</text>`
      );
    }
    if (spans.length > 0) {
      textRows.push(spans.join(''));
    }
  }

  const swatches = summary.colors
    .map(
      (hex, i) =>
        `<rect x="${padX + i * 26}" y="${height - 38}" width="20" height="14" rx="4" fill="${escapeXml(hex)}" stroke="rgba(255,255,255,0.22)" stroke-width="1"/>`
    )
    .join('\n    ');

  const subtitle =
    summary.scene === 'model_3d'
      ? `${summary.scene} · ${summary.sculptureLabel} · ${summary.renderStyle}`
      : `${summary.scene} · ${summary.renderStyle}`;

  const metaRight = `bloom ${summary.bloom.toFixed(2)} · glitch ${summary.glitch.toFixed(2)} · layers ${summary.layerCount} · kf ${summary.keyframeCount}`;

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${width} ${height}" width="${width}" height="${height}" role="img" aria-label="${escapeXml(summary.name)}">`,
    '  <defs>',
    `    <linearGradient id="gf-bg" x1="0" y1="0" x2="1" y2="1">`,
    `      <stop offset="0%" stop-color="#05060b"/>`,
    `      <stop offset="55%" stop-color="${escapeXml(c0)}" stop-opacity="0.32"/>`,
    `      <stop offset="100%" stop-color="#070812"/>`,
    '    </linearGradient>',
    `    <linearGradient id="gf-accent" x1="0" y1="0" x2="1" y2="0">`,
    `      <stop offset="0%" stop-color="${escapeXml(c1)}"/>`,
    `      <stop offset="55%" stop-color="${escapeXml(c2)}"/>`,
    `      <stop offset="100%" stop-color="${escapeXml(c3)}"/>`,
    '    </linearGradient>',
    '  </defs>',
    `  <rect width="${width}" height="${height}" rx="18" fill="#05060b"/>`,
    `  <rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="17" fill="url(#gf-bg)" stroke="rgba(255,255,255,0.12)" stroke-width="1.5"/>`,
    `  <rect x="${padX}" y="18" width="8" height="28" rx="4" fill="url(#gf-accent)"/>`,
    `  <text x="${padX + 18}" y="35" fill="#f8fafc" font-family="ui-sans-serif, system-ui, -apple-system, sans-serif" font-size="16" font-weight="700">${escapeXml(summary.name)}</text>`,
    `  <text x="${padX + 18}" y="52" fill="#94a3b8" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11">${escapeXml(subtitle)}</text>`,
    `  <text x="${width - padX}" y="36" text-anchor="end" fill="${escapeXml(c1)}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11" font-weight="600">GLYPHART STUDIO v${escapeXml(summary.version)}</text>`,
    `  <rect x="${padX - 8}" y="${headerH - 4}" width="${gridW + 16}" height="${gridH + 10}" rx="10" fill="rgba(2,4,10,0.72)" stroke="rgba(255,255,255,0.08)" stroke-width="1"/>`,
    '  <g font-family="ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace" font-size="13" font-weight="700">',
    ...textRows.map((line) => `    ${line}`),
    '  </g>',
    `  ${swatches}`,
    `  <text x="${width - padX}" y="${height - 27}" text-anchor="end" fill="#94a3b8" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="11">${escapeXml(metaRight)}</text>`,
    '</svg>',
  ].join('\n');
}

/**
 * Generates a standalone `<glyph-player>` embeddable HTML5 page preconfigured from the `.glyph` file.
 */
function escapeJsSingleQuoted(str) {
  return String(str)
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'")
    .replace(/</g, '\\u003c')
    .replace(/[\u0000-\u001f\u2028\u2029]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`);
}

export function renderHtmlEmbed(normalized, opts = {}) {
  const { summary } = normalized;
  const cdnUrl =
    typeof opts.cdnUrl === 'string' && opts.cdnUrl.trim()
      ? opts.cdnUrl.trim()
      : 'https://esm.sh/@glyphart/player@6.0.0';

  const attrs = [
    `scene="${escapeXml(summary.scene)}"`,
    `render-style="${escapeXml(summary.renderStyle)}"`,
    `colors="${escapeXml(summary.colors.join(','))}"`,
    `cell-size="${summary.cellSize}"`,
    `speed="${summary.speed}"`,
    `intensity="${summary.intensity}"`,
    `bloom="${summary.bloom}"`,
    `trails="${summary.trails}"`,
    `rgb-split="${summary.rgbSplit}"`,
    `glitch="${summary.glitch}"`,
  ];

  if (summary.seamlessLoop) {
    attrs.push('seamless-loop');
    attrs.push(`loop-duration="${summary.loopDuration}"`);
  }
  if (summary.kineticText) {
    attrs.push(`kinetic-text="${escapeXml(summary.kineticText)}"`);
  }
  attrs.push('auto-pause="true"');
  attrs.push('scroll-reactive="true"');
  attrs.push('hover-boost="true"');

  const safeTitle = escapeXml(summary.name);

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>${safeTitle} — GlyphArt Studio Player</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      min-height: 100vh;
      background: #05060b;
      color: #f8fafc;
      font-family: ui-sans-serif, system-ui, -apple-system, sans-serif;
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      padding: 24px;
      gap: 14px;
    }
    .frame {
      width: min(1120px, 100%);
      border-radius: 18px;
      overflow: hidden;
      border: 1px solid rgba(255, 255, 255, 0.12);
      background: #080a12;
      box-shadow: 0 24px 80px rgba(0, 0, 0, 0.65);
    }
    .bar {
      display: flex;
      justify-content: space-between;
      align-items: center;
      padding: 12px 18px;
      border-bottom: 1px solid rgba(255, 255, 255, 0.08);
      font-size: 12px;
      color: #94a3b8;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    .bar strong { color: #f8fafc; font-size: 13px; }
    glyph-player {
      display: block;
      width: 100%;
      height: min(68vh, 620px);
    }
  </style>
</head>
<body>
  <div class="frame">
    <div class="bar">
      <strong>${safeTitle}</strong>
      <span>${escapeXml(summary.scene)} · ${escapeXml(summary.renderStyle)}</span>
    </div>
    <glyph-player
      ${attrs.join('\n      ')}
    ></glyph-player>
  </div>
  <script type="module">
    import { registerGlyphPlayerElement } from '${escapeJsSingleQuoted(cdnUrl)}';
    registerGlyphPlayerElement();
  </script>
</body>
</html>
`;
}

/**
 * Generates the shareable `#preset=<base64>` URL from a normalized `.glyph` project.
 */
export function renderPresetUrl(normalized, baseUrl = DEFAULT_SHARE_URL) {
  const cleanBase =
    typeof baseUrl === 'string' && baseUrl.trim()
      ? stripFragment(baseUrl.trim())
      : DEFAULT_SHARE_URL;
  return `${cleanBase}${normalized.hash}`;
}

function parseCliInput(args) {
  if (!Array.isArray(args)) {
    const obj = args && typeof args === 'object' ? args : {};
    return {
      input: typeof obj.input === 'string' ? obj.input : null,
      rawJson: typeof obj.rawJson === 'string' ? obj.rawJson : null,
      format: typeof obj.format === 'string' ? obj.format.toLowerCase() : 'ansi',
      out: typeof obj.out === 'string' ? obj.out : null,
      cols: obj.cols !== undefined ? Number(obj.cols) : 80,
      rows: obj.rows !== undefined ? Number(obj.rows) : 28,
      baseUrl: typeof obj.baseUrl === 'string' ? obj.baseUrl : DEFAULT_SHARE_URL,
      cdnUrl: typeof obj.cdnUrl === 'string' ? obj.cdnUrl : undefined,
      includeBg: obj.includeBg !== false,
      help: Boolean(obj.help),
    };
  }

  let input = null;
  let format = 'ansi';
  let out = null;
  let cols = 80;
  let rows = 28;
  let baseUrl = DEFAULT_SHARE_URL;
  let cdnUrl;
  let includeBg = true;
  let help = false;

  for (let i = 0; i < args.length; i++) {
    const token = args[i];
    if (token === '--help' || token === '-h') {
      help = true;
    } else if ((token === '--format' || token === '-f') && args[i + 1]) {
      format = args[++i].toLowerCase();
    } else if (token.startsWith('--format=')) {
      format = token.slice('--format='.length).toLowerCase();
    } else if ((token === '--out' || token === '-o') && args[i + 1]) {
      out = args[++i];
    } else if (token.startsWith('--out=')) {
      out = token.slice('--out='.length);
    } else if (token === '--cols' && args[i + 1]) {
      cols = Number.parseInt(args[++i], 10);
    } else if (token.startsWith('--cols=')) {
      cols = Number.parseInt(token.slice('--cols='.length), 10);
    } else if (token === '--rows' && args[i + 1]) {
      rows = Number.parseInt(args[++i], 10);
    } else if (token.startsWith('--rows=')) {
      rows = Number.parseInt(token.slice('--rows='.length), 10);
    } else if (token === '--base-url' && args[i + 1]) {
      baseUrl = args[++i];
    } else if (token.startsWith('--base-url=')) {
      baseUrl = token.slice('--base-url='.length);
    } else if (token === '--cdn-url' && args[i + 1]) {
      cdnUrl = args[++i];
    } else if (token.startsWith('--cdn-url=')) {
      cdnUrl = token.slice('--cdn-url='.length);
    } else if (token === '--no-bg') {
      includeBg = false;
    } else if (!token.startsWith('-') && !input) {
      input = token;
    }
  }

  return { input, rawJson: null, format, out, cols, rows, baseUrl, cdnUrl, includeBg, help };
}

export function getCliUsage() {
  return [
    'GlyphArt Studio Headless CLI Batch Renderer (v6.0.0)',
    '',
    'Usage:',
    '  node packages/mcp-bridge/cli-render.mjs <input.glyph> [--format ansi|svg|html|url|json] [--out <file>] [--cols 80] [--rows 28]',
    '',
    'Options:',
    '  --format, -f   Output format: ansi (default), svg, html, url, json',
    '  --out, -o      Write rendered output to a file path instead of stdout',
    '  --cols         Character grid width for ansi/svg (default: 80)',
    '  --rows         Character grid height for ansi/svg (default: 28)',
    '  --base-url     Base URL prefix for --format url (default: https://andreafinazziinfo.github.io/glyphart-studio/)',
    '  --cdn-url      @glyphart/player ESM URL for --format html',
    '  --no-bg        Omit 24-bit ANSI background escape sequences',
    '  --help, -h     Show this help message',
  ].join('\n');
}

/**
 * Programmatic and CLI entry point for headless `.glyph` rendering.
 * Accepts either a CLI argv `string[]` or an options object `{ input | rawJson, format, out, cols, rows }`.
 */
export function renderGlyphCli(args = []) {
  const opts = parseCliInput(args);

  if (opts.help) {
    return {
      ok: true,
      format: 'help',
      output: getCliUsage(),
      outPath: null,
      summary: null,
    };
  }

  if (!SUPPORTED_FORMATS.includes(opts.format)) {
    throw new Error(
      `Unsupported format "${opts.format}". Supported formats: ${SUPPORTED_FORMATS.join(', ')}.`
    );
  }

  let rawJson = opts.rawJson;
  let fallbackName = 'GlyphArt Project';

  if (rawJson === null) {
    if (!opts.input) {
      throw new Error('Missing required <input.glyph> file path. Run with --help for usage.');
    }
    const resolvedInput = path.resolve(opts.input);
    if (!fs.existsSync(resolvedInput)) {
      throw new Error(`Input file not found: ${resolvedInput}`);
    }
    rawJson = fs.readFileSync(resolvedInput, 'utf8');
    fallbackName = path.basename(resolvedInput, path.extname(resolvedInput)) || fallbackName;
  }

  const normalized = normalizeGlyphProject(rawJson, fallbackName);
  const url = renderPresetUrl(normalized, opts.baseUrl);

  let output;
  switch (opts.format) {
    case 'ansi':
      output = renderAnsiPreview(normalized, {
        cols: opts.cols,
        rows: opts.rows,
        includeBg: opts.includeBg,
      });
      break;
    case 'svg':
      output = renderSvgPreview(normalized, {
        cols: opts.cols,
        rows: opts.rows,
      });
      break;
    case 'html':
      output = renderHtmlEmbed(normalized, { cdnUrl: opts.cdnUrl });
      break;
    case 'url':
      output = url;
      break;
    case 'json':
      output = JSON.stringify(
        {
          valid: normalized.valid,
          ...normalized.summary,
          url,
        },
        null,
        2
      );
      break;
    default:
      throw new Error(`Unsupported format "${opts.format}".`);
  }

  let outPath = null;
  if (opts.out) {
    outPath = path.resolve(opts.out);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, output, 'utf8');
  }

  return {
    ok: true,
    format: opts.format,
    output,
    outPath,
    url,
    hash: normalized.hash,
    summary: normalized.summary,
  };
}

const isDirectExecution =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectExecution) {
  try {
    const result = renderGlyphCli(process.argv.slice(2));
    for (const w of result.summary?.warnings ?? []) console.error(`Warning: ${w}`);
    if (result.outPath) {
      console.log(`Rendered (${result.format}) -> ${result.outPath} (${Buffer.byteLength(result.output, 'utf8')} bytes)`);
    } else {
      process.stdout.write(result.output.endsWith('\n') ? result.output : `${result.output}\n`);
    }
  } catch (err) {
    console.error(`Error: ${err instanceof Error ? err.message : String(err)}`);
    process.exit(1);
  }
}
