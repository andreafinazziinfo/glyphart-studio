import { DEFAULT_CONFIG } from '../data/presets';
import {
  GLYPH_PROJECT_VERSION,
  GLYPH_FORMAT,
  GLYPH_MULTI_FORMAT,
  LEGACY_GLYPH_FORMAT,
  type AnyGlyphProjectFile,
  type GlyphProjectFile,
  type NodeGraphProjectSnapshot,
  type PaintProjectSnapshot,
  type RemixAttribution,
} from '../types/project';
import {
  cleanText,
  LIMITS,
  NUMBER_RANGES,
  sanitizeHexColor,
  sanitizeStudioConfigPatch,
} from './configValidation';
import type {
  EasingType,
  PrimitiveKind,
  SceneObject3D,
  StudioConfig,
  TimelineKeyframe,
  TimelineTrackId,
} from '../types/studio';
import { logger } from './logger';
import { t } from '../i18n/i18n';

const log = logger.scope('project');

const DEFAULT_TIMELINE_DURATION = 8;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const EASING_IDS: readonly EasingType[] = ['linear', 'easeInOut', 'elastic', 'spring', 'bezier'];
const TRACK_IDS: readonly TimelineTrackId[] = ['camera', 'motion', 'vfx', 'palette'];
const PRIMITIVE_KINDS: readonly PrimitiveKind[] = [
  'sphere',
  'capsule',
  'torus',
  'box',
  'octahedron',
  'ring',
  'text3d',
  'svg3d',
];

export const PROJECT_LIMITS = {
  MAX_KEYFRAMES: 2000,
  /** Upper bound on raw array entries inspected, so a hostile 10 MB array cannot burn CPU. */
  MAX_RAW_ENTRIES: 20_000,
  MAX_TIMELINE_SECONDS: 3600,
  MAX_ID_CHARS: 64,
  MAX_LABEL_CHARS: 80,
  MAX_SCENE_OBJECTS: 500,
  MAX_OBJECT_NAME_CHARS: 120,
  MAX_OBJECT_TEXT_CHARS: 500,
  MAX_SVG_CHARS: 512 * 1024,
  MAX_PAINT_FRAMES: 1000,
  /** Layers kept per Paint frame on import (TD-070 6, owner decision 2026-12-27); the Paint UI stops at the same cap. */
  MAX_PAINT_LAYERS: 256,
  MAX_PAINT_FPS: 120,
  MAX_GRAPH_NODES: 1000,
  MAX_GRAPH_EDGES: 2000,
} as const;

/** Numeric keyframe fields -> [min, max]; ranges mirror the config sanitizer where the field exists there. */
const KEYFRAME_NUMBER_KEYS = [
  'speed',
  'intensity',
  'scale',
  'cellSize',
  'bloom',
  'trails',
  'glitch',
  'rgbSplit',
  'kaleidoscope',
  'waveWarp',
] as const;
const ORBIT_YAW_RANGE: [number, number] = [-1000, 1000];
const ORBIT_PITCH_RANGE: [number, number] = [-0.85, 0.85]; // engine clamps pitch to the same band

function finiteOr(value: unknown, min: number, max: number, fallback: number): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

function optionalNumber(value: unknown, min: number, max: number): number | undefined {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, value))
    : undefined;
}

function normalizeKeyframeValues(raw: Record<string, unknown>): TimelineKeyframe['values'] {
  const fallbackColors = DEFAULT_CONFIG.colors;
  const rawColors = Array.isArray(raw.colors) ? raw.colors : [];
  const colors = [0, 1, 2, 3].map(
    (i) => sanitizeHexColor(rawColors[i]) ?? fallbackColors[i]
  ) as [string, string, string, string];

  const out = { colors } as TimelineKeyframe['values'];
  for (const key of KEYFRAME_NUMBER_KEYS) {
    const [min, max] = NUMBER_RANGES[key];
    out[key] = finiteOr(raw[key], min, max, DEFAULT_CONFIG[key]);
  }
  out.orbitYaw = finiteOr(raw.orbitYaw, ORBIT_YAW_RANGE[0], ORBIT_YAW_RANGE[1], 0);
  out.orbitPitch = finiteOr(raw.orbitPitch, ORBIT_PITCH_RANGE[0], ORBIT_PITCH_RANGE[1], 0);
  return out;
}

function normalizeCubicBezier(raw: unknown): [number, number, number, number] | undefined {
  if (!Array.isArray(raw) || raw.length !== 4) return undefined;
  if (!raw.every((n) => typeof n === 'number' && Number.isFinite(n))) return undefined;
  const [x1, y1, x2, y2] = raw as number[];
  return [
    Math.min(1, Math.max(0, x1)),
    Math.min(3, Math.max(-2, y1)),
    Math.min(1, Math.max(0, x2)),
    Math.min(3, Math.max(-2, y2)),
  ];
}

function normalizeTrackMask(raw: unknown): TimelineTrackId[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const seen = new Set<TimelineTrackId>();
  for (const item of raw.slice(0, 64)) {
    if (typeof item === 'string' && (TRACK_IDS as readonly string[]).includes(item)) {
      seen.add(item as TimelineTrackId);
    }
  }
  return seen.size > 0 ? TRACK_IDS.filter((t) => seen.has(t)) : undefined;
}

function normalizeTimelineKeyframe(
  item: unknown,
  duration: number,
  nextIndex: number,
  ids: Set<string>,
  slots: Set<string>
): TimelineKeyframe | null {
  if (!isRecord(item) || !isRecord(item.values)) return null;
  if (typeof item.id !== 'string' || typeof item.time !== 'number') return null;
  if (!Number.isFinite(item.time)) return null;
  const id = cleanText(item.id, PROJECT_LIMITS.MAX_ID_CHARS);
  if (id.length === 0 || ids.has(id)) return null;

  const time = Math.min(duration, Math.max(0, item.time));
  const trackMask = normalizeTrackMask(item.trackMask);
  const slot = `${time}|${trackMask ? trackMask.join(',') : ''}`;
  if (slots.has(slot)) return null;
  ids.add(id);
  slots.add(slot);

  const easing = (EASING_IDS as readonly unknown[]).includes(item.easing)
    ? (item.easing as EasingType)
    : 'easeInOut';
  const cleanedLabel =
    typeof item.label === 'string' ? cleanText(item.label, PROJECT_LIMITS.MAX_LABEL_CHARS) : '';
  const kf: TimelineKeyframe = {
    id,
    time,
    easing,
    label: cleanedLabel.length > 0 ? cleanedLabel : `KF ${nextIndex}`,
    values: normalizeKeyframeValues(item.values),
  };
  const cubicBezier = normalizeCubicBezier(item.cubicBezier);
  if (cubicBezier) kf.cubicBezier = cubicBezier;
  if (trackMask) kf.trackMask = trackMask;
  return kf;
}

/**
 * Validates an untrusted timeline and always returns a fully valid one: every keyframe has all
 * `values` fields (defaults filled, numbers clamped, `colors` a 4-tuple of hex strings), times are
 * finite, clamped into [0, duration] and sorted, ids are unique. Keyframes that cannot be repaired
 * (not an object, no id, no finite time, `values` not an object) are dropped. Never throws.
 */
export function normalizeTimeline(raw: unknown): GlyphProjectFile['timeline'] {
  if (!isRecord(raw)) {
    return { duration: DEFAULT_TIMELINE_DURATION, keyframes: [] };
  }
  const duration =
    typeof raw.duration === 'number' && Number.isFinite(raw.duration) && raw.duration > 0
      ? Math.min(raw.duration, PROJECT_LIMITS.MAX_TIMELINE_SECONDS)
      : DEFAULT_TIMELINE_DURATION;

  const keyframes: TimelineKeyframe[] = [];
  if (Array.isArray(raw.keyframes)) {
    const ids = new Set<string>();
    const slots = new Set<string>();
    const entries = raw.keyframes.slice(0, PROJECT_LIMITS.MAX_RAW_ENTRIES);
    for (const item of entries) {
      if (keyframes.length >= PROJECT_LIMITS.MAX_KEYFRAMES) break;
      const kf = normalizeTimelineKeyframe(item, duration, keyframes.length + 1, ids, slots);
      if (kf) keyframes.push(kf);
    }
    keyframes.sort((a, b) => a.time - b.time); // stable: equal times keep file order
  }
  return { duration, keyframes };
}

function normalizeVec3(
  raw: unknown,
  min: number,
  max: number,
  fallback: number
): [number, number, number] {
  const arr = Array.isArray(raw) ? raw : [];
  return [
    finiteOr(arr[0], min, max, fallback),
    finiteOr(arr[1], min, max, fallback),
    finiteOr(arr[2], min, max, fallback),
  ];
}

function applyOptionalSceneObjectProps(obj: SceneObject3D, item: Record<string, unknown>): void {
  if (typeof item.text === 'string') {
    obj.text = cleanText(item.text, PROJECT_LIMITS.MAX_OBJECT_TEXT_CHARS);
  }
  if (typeof item.svgMarkup === 'string' && item.svgMarkup.length <= PROJECT_LIMITS.MAX_SVG_CHARS) {
    obj.svgMarkup = item.svgMarkup;
  }
  const extrudeDepth = optionalNumber(item.extrudeDepth, 0.01, 3);
  if (extrudeDepth !== undefined) obj.extrudeDepth = extrudeDepth;
  const roughness = optionalNumber(item.roughness, 0, 1);
  if (roughness !== undefined) obj.roughness = roughness;
  const metalness = optionalNumber(item.metalness, 0, 1);
  if (metalness !== undefined) obj.metalness = metalness;
  const autoSpin = optionalNumber(item.autoSpin, -10, 10);
  if (autoSpin !== undefined) obj.autoSpin = autoSpin;
  if (typeof item.wireframe === 'boolean') obj.wireframe = item.wireframe;
  if (typeof item.visible === 'boolean') obj.visible = item.visible;
}

function normalizeSceneObjectEntry(item: unknown, ids: Set<string>): SceneObject3D | null {
  if (!isRecord(item)) return null;
  if (typeof item.id !== 'string' || typeof item.name !== 'string' || typeof item.kind !== 'string') {
    return null;
  }
  if (!(PRIMITIVE_KINDS as readonly string[]).includes(item.kind)) return null;
  const id = cleanText(item.id, PROJECT_LIMITS.MAX_ID_CHARS);
  if (id.length === 0 || ids.has(id)) return null;
  ids.add(id);

  const obj: SceneObject3D = {
    id,
    name: cleanText(item.name, PROJECT_LIMITS.MAX_OBJECT_NAME_CHARS),
    kind: item.kind as PrimitiveKind,
    position: normalizeVec3(item.position, -1000, 1000, 0),
    rotation: normalizeVec3(item.rotation, -1000, 1000, 0),
    scale: normalizeVec3(item.scale, 0.01, 100, 1),
    color: sanitizeHexColor(item.color) ?? '#38bdf8',
    emissive: typeof item.emissive === 'boolean' ? item.emissive : false,
  };
  applyOptionalSceneObjectProps(obj, item);
  return obj;
}

/**
 * Validates untrusted 3D scene objects. The Three renderer dereferences `rotation[1]`, `position`,
 * `scale` and `color` unconditionally, so all of them are always filled; unknown kinds, objects
 * without id/name/kind and duplicate ids are dropped. Never throws.
 */
export function normalizeSceneObjects(raw: unknown): SceneObject3D[] {
  if (!Array.isArray(raw)) return [];
  const out: SceneObject3D[] = [];
  const ids = new Set<string>();
  for (const item of raw.slice(0, PROJECT_LIMITS.MAX_RAW_ENTRIES)) {
    if (out.length >= PROJECT_LIMITS.MAX_SCENE_OBJECTS) break;
    const obj = normalizeSceneObjectEntry(item, ids);
    if (obj) out.push(obj);
  }
  return out;
}

type PaintSnapshotWithDimensions = PaintProjectSnapshot & {
  cols?: number;
  rows?: number;
};

function clampInt(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

/** Keeps the first MAX_PAINT_LAYERS layers of a frame record; anything else is returned untouched (same reference). */
function capFrameLayers(frame: unknown): unknown {
  if (!isRecord(frame) || !Array.isArray(frame.layers)) return frame;
  if (frame.layers.length <= PROJECT_LIMITS.MAX_PAINT_LAYERS) return frame;
  return { ...frame, layers: frame.layers.slice(0, PROJECT_LIMITS.MAX_PAINT_LAYERS) };
}

export function normalizePaintSnapshot(raw: unknown): PaintSnapshotWithDimensions | null {
  if (!isRecord(raw) || !Array.isArray(raw.frames)) return null;
  const frames = raw.frames.slice(0, PROJECT_LIMITS.MAX_PAINT_FRAMES).map(capFrameLayers) as PaintProjectSnapshot['frames'];
  const fps =
    typeof raw.fps === 'number' && Number.isFinite(raw.fps) && raw.fps > 0
      ? Math.min(raw.fps, PROJECT_LIMITS.MAX_PAINT_FPS)
      : 12;
  const activeFrameIdx =
    typeof raw.activeFrameIdx === 'number' &&
    Number.isFinite(raw.activeFrameIdx) &&
    raw.activeFrameIdx >= 0
      ? Math.min(Math.floor(raw.activeFrameIdx), Math.max(0, frames.length - 1))
      : 0;
  const snapshot: PaintSnapshotWithDimensions = {
    frames,
    fps,
    activeFrameIdx,
  };
  if (typeof raw.cols === 'number' && Number.isFinite(raw.cols)) {
    snapshot.cols = clampInt(raw.cols, 20, 120);
  }
  if (typeof raw.rows === 'number' && Number.isFinite(raw.rows)) {
    snapshot.rows = clampInt(raw.rows, 12, 60);
  }
  return snapshot;
}

export function normalizeNodeGraphSnapshot(raw: unknown): NodeGraphProjectSnapshot | null {
  if (!isRecord(raw) || !Array.isArray(raw.nodes) || !Array.isArray(raw.edges)) {
    return null;
  }
  return {
    nodes: raw.nodes.slice(0, PROJECT_LIMITS.MAX_GRAPH_NODES),
    edges: raw.edges.slice(0, PROJECT_LIMITS.MAX_GRAPH_EDGES),
  };
}

const REMIX_SOURCES: readonly RemixAttribution['source'][] = ['template', 'gallery', 'file'];
const MAX_REMIX_ID_CHARS = 64;
const MAX_REMIX_NAME_CHARS = 80;

/** Strips markup-significant characters and control chars from a display name (plain text only). */
export function sanitizeDisplayName(value: string, maxLen: number, fallback: string): string {
  const clean = cleanText(value, maxLen * 4)
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen)
    .trim();
  return clean.length > 0 ? clean : fallback;
}

/** Validates an untrusted `remixOf` value; returns undefined when it is absent or malformed. */
export function normalizeRemixOf(raw: unknown): RemixAttribution | undefined {
  if (!isRecord(raw)) return undefined;
  if (typeof raw.source !== 'string' || !(REMIX_SOURCES as readonly string[]).includes(raw.source)) {
    return undefined;
  }
  if (typeof raw.name !== 'string') return undefined;
  const id = typeof raw.id === 'string' ? cleanText(raw.id, MAX_REMIX_ID_CHARS).replace(/[^A-Za-z0-9._:-]/g, '') : '';
  return {
    source: raw.source as RemixAttribution['source'],
    id,
    name: sanitizeDisplayName(raw.name, MAX_REMIX_NAME_CHARS, 'Senza titolo'),
  };
}

function sanitizeProjectFilename(rawName: string): string {
  const withoutExt = rawName.trim().replace(/\.(glyph|json)$/i, '');
  const safe = withoutExt
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[-.]+|[-.]+$/g, '');
  return `${safe || 'glyphart-project'}.glyph`;
}

/**
 * Merges an untrusted partial config over DEFAULT_CONFIG. Every field is schema-validated
 * (enums, clamped numbers, length-limited strings, hex colors); invalid fields fall back to defaults.
 */
export function mergeStudioConfig(
  partial: Partial<StudioConfig> | undefined | null
): StudioConfig {
  const clean = sanitizeStudioConfigPatch(partial);
  return {
    ...DEFAULT_CONFIG,
    ...clean,
    colors: clean.colors ?? ([...DEFAULT_CONFIG.colors] as [string, string, string, string]),
    audioRouting: { ...DEFAULT_CONFIG.audioRouting, ...clean.audioRouting },
    pose: { ...DEFAULT_CONFIG.pose, ...clean.pose },
    overlay: { ...DEFAULT_CONFIG.overlay, ...clean.overlay },
    customShader: { ...DEFAULT_CONFIG.customShader, ...clean.customShader },
    layers: clean.layers ?? DEFAULT_CONFIG.layers,
  };
}

export function serializeGlyphProject(project: AnyGlyphProjectFile): string {
  return JSON.stringify(project, null, 2);
}

function normalizeProjectName(rawName: unknown, fallback: string): string {
  return typeof rawName === 'string' && rawName.trim().length > 0
    ? cleanText(rawName.trim(), 120) || fallback
    : fallback;
}

export function parseGlyphProject(
  raw: string
):
  | { ok: true; project: GlyphProjectFile; isLegacyConfig: boolean }
  | { ok: false; error: string } {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return {
      ok: false,
      error: t('codec.empty'),
    };
  }

  if (raw.length > LIMITS.MAX_GLYPH_BYTES) {
    return {
      ok: false,
      error: t('app.fileTooLarge', { mb: Math.round(LIMITS.MAX_GLYPH_BYTES / 1024 / 1024) }),
    };
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    // Untrusted user file: the caller shows the Italian error below to the user.
    log.debug('Project JSON.parse failed', err);
    return {
      ok: false,
      error: t('codec.invalidJson'),
    };
  }

  if (!isRecord(parsed)) {
    return {
      ok: false,
      error: t('codec.invalidPayload'),
    };
  }

  if (parsed.format === GLYPH_FORMAT || parsed.format === LEGACY_GLYPH_FORMAT) {
    const name = normalizeProjectName(parsed.name, t('codec.defaultName'));
    const savedAt =
      typeof parsed.savedAt === 'number' && Number.isFinite(parsed.savedAt)
        ? parsed.savedAt
        : Date.now();
    const config = mergeStudioConfig(
      isRecord(parsed.config) ? (parsed.config as Partial<StudioConfig>) : undefined
    );

    const project: GlyphProjectFile = {
      format: GLYPH_FORMAT,
      version: GLYPH_PROJECT_VERSION,
      name,
      savedAt,
      config,
      timeline: normalizeTimeline(parsed.timeline),
      sceneObjects: normalizeSceneObjects(parsed.sceneObjects),
      paint: normalizePaintSnapshot(parsed.paint),
      nodeGraph: normalizeNodeGraphSnapshot(parsed.nodeGraph),
    };
    const remixOf = normalizeRemixOf(parsed.remixOf);
    if (remixOf) project.remixOf = remixOf;

    return {
      ok: true,
      project,
      isLegacyConfig: false,
    };
  }

  if (parsed.format === GLYPH_MULTI_FORMAT) {
    // A v7 multi-scene project is opened only by the Studio import (`parseGlyphDocument`); callers that
    // need one v5 project (gallery, community) get a clear message instead of "unknown format".
    return { ok: false, error: t('codec.multiSceneNotHere') };
  }

  const isLegacyStudioConfig =
    'scene' in parsed || 'colors' in parsed || 'cellSize' in parsed;

  if (isLegacyStudioConfig) {
    const legacyName = normalizeProjectName(parsed.name, t('codec.legacyName'));

    const project: GlyphProjectFile = {
      format: GLYPH_FORMAT,
      version: GLYPH_PROJECT_VERSION,
      name: legacyName,
      savedAt: Date.now(),
      config: mergeStudioConfig(parsed as Partial<StudioConfig>),
      timeline: {
        duration: DEFAULT_TIMELINE_DURATION,
        keyframes: [],
      },
      sceneObjects: [],
      paint: null,
      nodeGraph: null,
    };

    return {
      ok: true,
      project,
      isLegacyConfig: true,
    };
  }

  return {
    ok: false,
    error:
      t('codec.unknownFormat'),
  };
}

/**
 * Saves the project as a .glyph download. Returns an error message (and saves nothing) when the
 * output is larger than the import limit: such a file could not be re-opened (TD-070).
 */
export function downloadGlyphProject(
  project: AnyGlyphProjectFile,
  filename?: string
): string | null {
  const safeName = sanitizeProjectFilename(filename ?? project.name ?? 'glyphart-project');
  const json = serializeGlyphProject(project);
  if (json.length > LIMITS.MAX_GLYPH_BYTES) {
    return t('app.saveTooLarge', {
      mb: Math.round(json.length / 1024 / 1024),
      max: Math.round(LIMITS.MAX_GLYPH_BYTES / 1024 / 1024),
    });
  }
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = safeName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return null;
}
