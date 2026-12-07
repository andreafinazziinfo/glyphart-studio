import { DEFAULT_CONFIG } from '../data/presets';
import {
  GLYPH_PROJECT_VERSION,
  GLYPH_FORMAT,
  LEGACY_GLYPH_FORMAT,
  type GlyphProjectFile,
  type NodeGraphProjectSnapshot,
  type PaintProjectSnapshot,
} from '../types/project';
import { cleanText, LIMITS, sanitizeStudioConfigPatch } from './configValidation';
import type { SceneObject3D, StudioConfig, TimelineKeyframe } from '../types/studio';
import { logger } from './logger';

const log = logger.scope('project');

const DEFAULT_TIMELINE_DURATION = 8;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function normalizeTimeline(raw: unknown): GlyphProjectFile['timeline'] {
  if (!isRecord(raw)) {
    return { duration: DEFAULT_TIMELINE_DURATION, keyframes: [] };
  }
  const duration =
    typeof raw.duration === 'number' && Number.isFinite(raw.duration) && raw.duration > 0
      ? Math.min(raw.duration, 3600)
      : DEFAULT_TIMELINE_DURATION;
  const keyframes = Array.isArray(raw.keyframes)
    ? (raw.keyframes.filter(
        (item) =>
          isRecord(item) &&
          typeof item.id === 'string' &&
          typeof item.time === 'number' &&
          Number.isFinite(item.time) &&
          isRecord(item.values)
      ).slice(0, 2000) as unknown as TimelineKeyframe[])
    : [];
  return { duration, keyframes };
}

function normalizeSceneObjects(raw: unknown): SceneObject3D[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (item) =>
      isRecord(item) &&
      typeof item.id === 'string' &&
      typeof item.name === 'string' &&
      typeof item.kind === 'string'
  ).slice(0, 500) as unknown as SceneObject3D[];
}

type PaintSnapshotWithDimensions = PaintProjectSnapshot & {
  cols?: number;
  rows?: number;
};

function clampInt(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(value)));
}

function normalizePaintSnapshot(raw: unknown): PaintSnapshotWithDimensions | null {
  if (!isRecord(raw) || !Array.isArray(raw.frames)) return null;
  const fps =
    typeof raw.fps === 'number' && Number.isFinite(raw.fps) && raw.fps > 0
      ? raw.fps
      : 12;
  const activeFrameIdx =
    typeof raw.activeFrameIdx === 'number' &&
    Number.isFinite(raw.activeFrameIdx) &&
    raw.activeFrameIdx >= 0
      ? Math.floor(raw.activeFrameIdx)
      : 0;
  const snapshot: PaintSnapshotWithDimensions = {
    frames: raw.frames,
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

function normalizeNodeGraphSnapshot(raw: unknown): NodeGraphProjectSnapshot | null {
  if (!isRecord(raw) || !Array.isArray(raw.nodes) || !Array.isArray(raw.edges)) {
    return null;
  }
  return {
    nodes: raw.nodes,
    edges: raw.edges,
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

export function serializeGlyphProject(project: GlyphProjectFile): string {
  return JSON.stringify(project, null, 2);
}

export function parseGlyphProject(
  raw: string
):
  | { ok: true; project: GlyphProjectFile; isLegacyConfig: boolean }
  | { ok: false; error: string } {
  if (typeof raw !== 'string' || raw.trim().length === 0) {
    return {
      ok: false,
      error: 'Il file di progetto è vuoto.',
    };
  }

  if (raw.length > LIMITS.MAX_GLYPH_BYTES) {
    return {
      ok: false,
      error: `File troppo grande (max ${Math.round(LIMITS.MAX_GLYPH_BYTES / 1024 / 1024)} MB).`,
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
      error: 'JSON non valido: impossibile leggere il file di progetto.',
    };
  }

  if (!isRecord(parsed)) {
    return {
      ok: false,
      error: 'Payload non valido: il file deve contenere un oggetto JSON.',
    };
  }

  if (parsed.format === GLYPH_FORMAT || parsed.format === LEGACY_GLYPH_FORMAT) {
    const name =
      typeof parsed.name === 'string' && parsed.name.trim().length > 0
        ? cleanText(parsed.name.trim(), 120) || 'Progetto GlyphArt'
        : 'Progetto GlyphArt';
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

    return {
      ok: true,
      project,
      isLegacyConfig: false,
    };
  }

  const isLegacyStudioConfig =
    'scene' in parsed || 'colors' in parsed || 'cellSize' in parsed;

  if (isLegacyStudioConfig) {
    const legacyName =
      typeof parsed.name === 'string' && parsed.name.trim().length > 0
        ? cleanText(parsed.name.trim(), 120) || 'Progetto Importato (Legacy)'
        : 'Progetto Importato (Legacy)';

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
      'Formato non riconosciuto: carica un file .glyph v5.0 oppure un preset StudioConfig JSON.',
  };
}

export function downloadGlyphProject(
  project: GlyphProjectFile,
  filename?: string
): void {
  const safeName = sanitizeProjectFilename(filename ?? project.name ?? 'glyphart-project');
  const json = serializeGlyphProject(project);
  const blob = new Blob([json], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = safeName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
