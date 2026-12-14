/**
 * Lazy Wallpaper Studio Exporters (F10, ADR-019):
 *  - Wallpaper Engine Web Wallpaper `.zip` (`index.html`, `project.json`, `preview.png`)
 *  - Lively Wallpaper Web `.zip` (`index.html`, `LivelyInfo.json`, `LivelyProperties.json`, `thumbnail.png`)
 *  - Strict title sanitization (anti-XSS, anti-bidi spoofing, length cap)
 *  - Hardcoded ZIP entry names only (anti zip-slip)
 *  - Strict runtime property & 128-bin FFT audio bridge with finite numeric clamping & hex validation
 *
 * Loaded ONLY on demand via dynamic `import('./wallpaperExporter')`.
 */
import { hexToRgbNormalized } from '../data/presets';
import type { StudioConfig } from '../types/studio';
import { buildUncompressedZip } from './ansiAndZipExporter';
import { generateHtmlExport } from './codeExporter';

export {
  WALLPAPER_EXPORT_PRESETS,
  getWallpaperPreset,
  type WallpaperExportPreset,
  type WallpaperPresetId,
} from './wallpaperPresets';

export type WallpaperRuntimeTarget = 'wallpaper-engine' | 'lively';

export interface WallpaperEngineZipOptions {
  title?: string;
  previewPngBytes: Uint8Array;
}

export interface LivelyWallpaperZipOptions {
  title?: string;
  thumbnailPngBytes: Uint8Array;
}

export const GLYPHART_STUDIO_VERSION = '6.0.0';

const DEFAULT_WALLPAPER_TITLE = 'GlyphArt Wallpaper';
const MAX_TITLE_LENGTH = 80;
const HEX_6_RE = /^#[0-9a-f]{6}$/i;

// eslint-disable-next-line no-control-regex
const CONTROL_AND_BIDI_RE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069\ufeff]/g;

/** Removes HTML/script tags iteratively until stable so nested/overlapping tags cannot survive. */
function stripHtmlTags(input: string): string {
  let prev = '';
  let curr = input;
  while (curr !== prev) {
    prev = curr;
    curr = curr.replace(/<[^<>]*>/g, '');
  }
  return curr.replace(/[<>]/g, '');
}

/**
 * Sanitizes a user-supplied wallpaper title: strips control characters, bidi/zero-width overrides,
 * and HTML/script tags, collapses whitespace, caps length to 80 chars, and falls back to
 * `'GlyphArt Wallpaper'` when empty.
 */
export function sanitizeWallpaperTitle(raw: string): string {
  if (typeof raw !== 'string') return DEFAULT_WALLPAPER_TITLE;
  const cleaned = stripHtmlTags(raw)
    .replace(CONTROL_AND_BIDI_RE, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_TITLE_LENGTH)
    .trim();
  return cleaned.length > 0 ? cleaned : DEFAULT_WALLPAPER_TITLE;
}

function clampFinite(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Number(Math.max(min, Math.min(max, value)).toFixed(2));
}

function normalizeAccentHex(raw: unknown): string {
  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (HEX_6_RE.test(trimmed)) return trimmed.toLowerCase();
  }
  return '#38bdf8';
}

function hexToWallpaperEngineRgb(hex: string): string {
  const [r, g, b] = hexToRgbNormalized(normalizeAccentHex(hex));
  return `${r.toFixed(3)} ${g.toFixed(3)} ${b.toFixed(3)}`;
}

/**
 * Generates the inline JS runtime bridge injected into exported wallpaper HTML.
 * Assumes `CONFIG` and `wpAudio` (`[bass, mid, treble]`) are in enclosing scope.
 * Strictly validates and clamps every property value (`speed`, `bloom`, `scale`, `intensity`,
 * `color_accent`) and 128-bin FFT audio samples against `NaN`, `Infinity`, and malformed input.
 */
export function buildWallpaperRuntimeBridgeScript(target: WallpaperRuntimeTarget): string {
  const sharedHelpers = [
    '  const wpClamp = (raw, min, max) => {',
    '    const n = typeof raw === "number" ? raw : (typeof raw === "string" && raw.trim() !== "" ? Number(raw) : NaN);',
    '    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : null;',
    '  };',
    '  const wpParseColor = (raw) => {',
    '    if (typeof raw !== "string") return null;',
    '    const s = raw.trim();',
    '    if (/^#[0-9a-fA-F]{6}$/.test(s)) {',
    '      return [parseInt(s.slice(1, 3), 16) / 255, parseInt(s.slice(3, 5), 16) / 255, parseInt(s.slice(5, 7), 16) / 255];',
    '    }',
    '    const parts = s.split(/\\s+/);',
    '    if (parts.length === 3) {',
    '      const rgb = parts.map((p) => wpClamp(p, 0, 1));',
    '      if (rgb[0] !== null && rgb[1] !== null && rgb[2] !== null) return rgb;',
    '    }',
    '    return null;',
    '  };',
    '  const wpApplyProp = (name, rawVal) => {',
    '    if (name === "speed") { const v = wpClamp(rawVal, 0, 4); if (v !== null) CONFIG.speed = v; }',
    '    else if (name === "bloom") { const v = wpClamp(rawVal, 0, 2); if (v !== null) CONFIG.bloom = v; }',
    '    else if (name === "scale") { const v = wpClamp(rawVal, 0.25, 4); if (v !== null) CONFIG.scale = v; }',
    '    else if (name === "intensity") { const v = wpClamp(rawVal, 0, 2); if (v !== null) CONFIG.intensity = v; }',
    '    else if (name === "color_accent") { const rgb = wpParseColor(rawVal); if (rgb) CONFIG.c2 = rgb; }',
    '  };',
    '  const wpAvgBins = (arr, ranges) => {',
    '    if (!arr || typeof arr.length !== "number" || arr.length === 0) return 0;',
    '    let sum = 0, count = 0;',
    '    for (let r = 0; r < ranges.length; r++) {',
    '      const startIdx = ranges[r][0], endIdx = Math.min(arr.length - 1, ranges[r][1]);',
    '      for (let i = startIdx; i <= endIdx; i++) {',
    '        const v = Number(arr[i]);',
    '        if (Number.isFinite(v)) { sum += Math.max(0, Math.min(1, v)); count++; }',
    '      }',
    '    }',
    '    return count > 0 ? Math.max(0, Math.min(1, sum / count)) : 0;',
    '  };',
  ];

  if (target === 'wallpaper-engine') {
    return [
      ...sharedHelpers,
      '  window.wallpaperPropertyListener = {',
      '    applyUserProperties(props) {',
      '      if (!props || typeof props !== "object") return;',
      '      const keys = ["speed", "bloom", "scale", "intensity", "color_accent"];',
      '      for (let i = 0; i < keys.length; i++) {',
      '        const k = keys[i];',
      '        if (Object.prototype.hasOwnProperty.call(props, k) && props[k] && typeof props[k] === "object") {',
      '          wpApplyProp(k, props[k].value);',
      '        }',
      '      }',
      '    },',
      '  };',
      '  if (typeof window.wallpaperRegisterAudioListener === "function") {',
      '    window.wallpaperRegisterAudioListener((audioArray) => {',
      '      wpAudio[0] = wpAvgBins(audioArray, [[0, 7], [64, 71]]);',
      '      wpAudio[1] = wpAvgBins(audioArray, [[8, 31], [72, 95]]);',
      '      wpAudio[2] = wpAvgBins(audioArray, [[32, 63], [96, 127]]);',
      '    });',
      '  }',
    ].join('\n');
  }

  return [
    ...sharedHelpers,
    '  window.livelyPropertyListener = (name, val) => {',
    '    if (typeof name === "string") wpApplyProp(name, val);',
    '  };',
    '  window.livelyAudioListener = (audioArray) => {',
    '    wpAudio[0] = wpAvgBins(audioArray, [[0, 15]]);',
    '    wpAudio[1] = wpAvgBins(audioArray, [[16, 63]]);',
    '    wpAudio[2] = wpAvgBins(audioArray, [[64, 127]]);',
    '  };',
  ].join('\n');
}

function buildWallpaperEngineProjectJson(config: StudioConfig, title: string): string {
  const accentRgb = hexToWallpaperEngineRgb(config.colors[2]);
  const manifest = {
    title,
    description: 'Interactive WebGL wallpaper exported from GlyphArt Studio',
    type: 'web',
    file: 'index.html',
    preview: 'preview.png',
    tags: ['Abstract', 'Technology'],
    contentrating: 'Everyone',
    glyphartStudioVersion: GLYPHART_STUDIO_VERSION,
    general: {
      supportsaudioprocessing: true,
      properties: {
        speed: {
          index: 0,
          order: 100,
          text: 'Animation Speed',
          type: 'slider',
          value: clampFinite(config.speed, 0, 4, 1),
          min: 0,
          max: 4,
          precision: 2,
          step: 0.05,
          editable: true,
        },
        bloom: {
          index: 1,
          order: 101,
          text: 'Bloom Glow',
          type: 'slider',
          value: clampFinite(config.bloom, 0, 2, 0.5),
          min: 0,
          max: 2,
          precision: 2,
          step: 0.05,
          editable: true,
        },
        scale: {
          index: 2,
          order: 102,
          text: 'Scene Scale',
          type: 'slider',
          value: clampFinite(config.scale, 0.25, 4, 1),
          min: 0.25,
          max: 4,
          precision: 2,
          step: 0.05,
          editable: true,
        },
        intensity: {
          index: 3,
          order: 103,
          text: 'Intensity',
          type: 'slider',
          value: clampFinite(config.intensity, 0, 2, 1),
          min: 0,
          max: 2,
          precision: 2,
          step: 0.05,
          editable: true,
        },
        color_accent: {
          index: 4,
          order: 104,
          text: 'Accent Color',
          type: 'color',
          value: accentRgb,
        },
      },
    },
  };
  return JSON.stringify(manifest, null, 2);
}

function buildLivelyInfoJson(title: string): string {
  const info = {
    AppVersion: '2.1.0.0',
    Title: title,
    Thumbnail: 'thumbnail.png',
    Preview: 'thumbnail.png',
    Desc: 'Interactive WebGL wallpaper exported from GlyphArt Studio',
    Author: 'GlyphArt Studio',
    License: 'MIT',
    Contact: '',
    Type: 1,
    FileName: 'index.html',
    Arguments: '--audio',
    IsAbsolutePath: false,
    glyphartStudioVersion: GLYPHART_STUDIO_VERSION,
  };
  return JSON.stringify(info, null, 2);
}

function buildLivelyPropertiesJson(config: StudioConfig): string {
  const properties = {
    speed: {
      type: 'slider',
      text: 'Animation Speed',
      value: clampFinite(config.speed, 0, 4, 1),
      min: 0,
      max: 4,
      step: 0.05,
    },
    bloom: {
      type: 'slider',
      text: 'Bloom Glow',
      value: clampFinite(config.bloom, 0, 2, 0.5),
      min: 0,
      max: 2,
      step: 0.05,
    },
    scale: {
      type: 'slider',
      text: 'Scene Scale',
      value: clampFinite(config.scale, 0.25, 4, 1),
      min: 0.25,
      max: 4,
      step: 0.05,
    },
    intensity: {
      type: 'slider',
      text: 'Intensity',
      value: clampFinite(config.intensity, 0, 2, 1),
      min: 0,
      max: 2,
      step: 0.05,
    },
    color_accent: {
      type: 'color',
      text: 'Accent Color',
      value: normalizeAccentHex(config.colors[2]),
    },
  };
  return JSON.stringify(properties, null, 2);
}

/**
 * Builds a PKZIP STORE bundle ready for Wallpaper Engine (`index.html`, `project.json`, `preview.png`).
 * Uses hardcoded archive entry names only to prevent zip-slip path traversal.
 */
export function buildWallpaperEngineZip(
  config: StudioConfig,
  options: WallpaperEngineZipOptions
): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const title = sanitizeWallpaperTitle(options.title ?? '');
  const html = generateHtmlExport(config, {
    title,
    wallpaperScript: buildWallpaperRuntimeBridgeScript('wallpaper-engine'),
  });
  const projectJson = buildWallpaperEngineProjectJson(config, title);
  const previewBytes = options.previewPngBytes instanceof Uint8Array ? options.previewPngBytes : new Uint8Array(0);

  return buildUncompressedZip([
    { name: 'index.html', data: encoder.encode(html) },
    { name: 'project.json', data: encoder.encode(projectJson) },
    { name: 'preview.png', data: previewBytes },
  ]);
}

/**
 * Builds a PKZIP STORE bundle ready for Lively Wallpaper
 * (`index.html`, `LivelyInfo.json`, `LivelyProperties.json`, `thumbnail.png`).
 * Uses hardcoded archive entry names only to prevent zip-slip path traversal.
 */
export function buildLivelyWallpaperZip(
  config: StudioConfig,
  options: LivelyWallpaperZipOptions
): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder();
  const title = sanitizeWallpaperTitle(options.title ?? '');
  const html = generateHtmlExport(config, {
    title,
    wallpaperScript: buildWallpaperRuntimeBridgeScript('lively'),
  });
  const infoJson = buildLivelyInfoJson(title);
  const propsJson = buildLivelyPropertiesJson(config);
  const thumbBytes = options.thumbnailPngBytes instanceof Uint8Array ? options.thumbnailPngBytes : new Uint8Array(0);

  return buildUncompressedZip([
    { name: 'index.html', data: encoder.encode(html) },
    { name: 'LivelyInfo.json', data: encoder.encode(infoJson) },
    { name: 'LivelyProperties.json', data: encoder.encode(propsJson) },
    { name: 'thumbnail.png', data: thumbBytes },
  ]);
}
