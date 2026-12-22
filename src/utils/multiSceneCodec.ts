import { t } from '../i18n/i18n';
import {
  GLYPH_FORMAT,
  GLYPH_MULTI_FORMAT,
  GLYPH_MULTI_MAJOR,
  GLYPH_MULTI_VERSION,
  GLYPH_PROJECT_VERSION,
  type AnyGlyphProjectFile,
  type GlyphMultiSceneProjectFile,
  type GlyphProjectFile,
  type ProjectScene,
  type ProjectVariable,
  type SceneTransition,
} from '../types/project';
import type { StudioConfig } from '../types/studio';
import { cleanText, LIMITS } from './configValidation';
import { logger } from './logger';
import {
  mergeStudioConfig,
  normalizeNodeGraphSnapshot,
  normalizePaintSnapshot,
  normalizeRemixOf,
  normalizeSceneObjects,
  normalizeTimeline,
  parseGlyphProject,
} from './projectCodec';
import { applyBindings, normalizeBindings, normalizeVariables, resolveVariables, type VariableIssue } from './projectVariables';

/**
 * Multi-scene `.glyph` v7 (ADR-027, Piano v10 F4): parsing of untrusted files, migration from v5 and
 * "publication" of one scene as a plain v5 project. Every scene goes through the same validators as
 * a v5 file (`mergeStudioConfig`, `normalizeTimeline`, `normalizeSceneObjects`), so v7 adds no new
 * way for a value to reach the engine. v5 input is handed to `parseGlyphProject` untouched.
 */
const log = logger.scope('project');

export const MULTI_SCENE_LIMITS = {
  MAX_SCENES: 32,
  /** Raw scene entries inspected at most. */
  MAX_RAW_SCENES: 1000,
  MAX_SCENE_NAME_CHARS: 60,
  MAX_SCENE_ID_CHARS: 64,
  MAX_TRANSITION_SECONDS: 10,
} as const;

const SCENE_ID = /^[A-Za-z0-9_.:-]+$/;
const VERSION = /^(\d{1,4})\.(\d{1,4})$/;

export interface MultiSceneImportReport {
  /** Raw scene entries dropped (not an object) or over the limit. */
  droppedScenes: number;
  variableIssues: VariableIssue[];
  /** Transitions of a kind this Studio does not know, turned into a dissolve of the same length. */
  replacedTransitions: number;
  /** `sceneName.field` of every binding dropped. */
  droppedBindings: string[];
}

export type GlyphDocumentResult =
  | { ok: true; kind: 'single'; project: GlyphProjectFile; isLegacyConfig: boolean }
  | { ok: true; kind: 'multi'; project: GlyphMultiSceneProjectFile; report: MultiSceneImportReport }
  | { ok: false; error: string };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Default name of the scene at `index` (0-based), in the active UI language. */
export function defaultSceneName(index: number): string {
  return t('scenes.defaultName', { n: String(index + 1) });
}

let sceneCounter = 0;
/** Unique id for a new scene (not persisted anywhere else; only needs to be unique in a project). */
export function createSceneId(now: number = Date.now()): string {
  sceneCounter += 1;
  return `scene_${now.toString(36)}_${sceneCounter}`;
}

/** An unknown kind with a duration (a file written by a later Studio) becomes a dissolve, not a cut. */
export function normalizeTransition(raw: unknown): SceneTransition {
  if (!isRecord(raw) || typeof raw.kind !== 'string' || raw.kind === 'cut') return { kind: 'cut', duration: 0 };
  const d = typeof raw.duration === 'number' && Number.isFinite(raw.duration) ? raw.duration : 0;
  if (raw.kind !== 'fade' && d <= 0) return { kind: 'cut', duration: 0 };
  return { kind: 'fade', duration: Math.min(MULTI_SCENE_LIMITS.MAX_TRANSITION_SECONDS, Math.max(0, d)) };
}

function normalizeSceneName(raw: unknown, index: number): string {
  const name =
    typeof raw === 'string' ? cleanText(raw, MULTI_SCENE_LIMITS.MAX_SCENE_NAME_CHARS * 4).replace(/\s+/g, ' ').trim() : '';
  return name.slice(0, MULTI_SCENE_LIMITS.MAX_SCENE_NAME_CHARS) || defaultSceneName(index);
}

function normalizeSceneId(raw: unknown, ids: Set<string>): string {
  const id = typeof raw === 'string' ? raw.slice(0, MULTI_SCENE_LIMITS.MAX_SCENE_ID_CHARS) : '';
  const ok = id.length > 0 && SCENE_ID.test(id) && !ids.has(id);
  const out = ok ? id : createSceneId();
  ids.add(out);
  return out;
}

function normalizeScene(
  raw: Record<string, unknown>,
  index: number,
  variables: readonly ProjectVariable[],
  ids: Set<string>,
  report: MultiSceneImportReport
): ProjectScene {
  const name = normalizeSceneName(raw.name, index);
  const { bindings, dropped } = normalizeBindings(raw.bindings, variables);
  for (const field of dropped) report.droppedBindings.push(`${name}.${field}`);
  const transition = normalizeTransition(raw.transition);
  if (transition.kind === 'fade' && isRecord(raw.transition) && raw.transition.kind !== 'fade') report.replacedTransitions += 1;
  return {
    id: normalizeSceneId(raw.id, ids),
    name,
    config: mergeStudioConfig(isRecord(raw.config) ? (raw.config as Partial<StudioConfig>) : undefined),
    timeline: normalizeTimeline(raw.timeline),
    sceneObjects: normalizeSceneObjects(raw.sceneObjects),
    bindings,
    transition,
  };
}

/**
 * Validates an already JSON-parsed v7 object. Fails (with a user-facing message) on a newer major
 * version, an unreadable version or no valid scene; everything else is repaired or dropped and
 * listed in the report. Never throws.
 */
export function normalizeMultiSceneProject(
  parsed: Record<string, unknown>
): { ok: true; project: GlyphMultiSceneProjectFile; report: MultiSceneImportReport } | { ok: false; error: string } {
  const version = typeof parsed.version === 'string' ? VERSION.exec(parsed.version) : null;
  if (!version) return { ok: false, error: t('codec.unknownFormat') };
  if (Number(version[1]) > GLYPH_MULTI_MAJOR) {
    return { ok: false, error: t('codec.newerVersion', { version: version[0] }) };
  }
  const report: MultiSceneImportReport = { droppedScenes: 0, replacedTransitions: 0, variableIssues: [], droppedBindings: [] };
  const { variables, issues } = normalizeVariables(parsed.variables);
  report.variableIssues.push(...issues, ...resolveVariables(variables).issues);

  const scenes: ProjectScene[] = [];
  const ids = new Set<string>();
  const rawScenes = Array.isArray(parsed.scenes) ? parsed.scenes : [];
  for (const item of rawScenes.slice(0, MULTI_SCENE_LIMITS.MAX_RAW_SCENES)) {
    if (!isRecord(item) || scenes.length >= MULTI_SCENE_LIMITS.MAX_SCENES) {
      report.droppedScenes += 1;
      continue;
    }
    scenes.push(normalizeScene(item, scenes.length, variables, ids, report));
  }
  report.droppedScenes += Math.max(0, rawScenes.length - MULTI_SCENE_LIMITS.MAX_RAW_SCENES);
  if (scenes.length === 0) return { ok: false, error: t('codec.noScenes') };

  const active =
    typeof parsed.activeScene === 'number' && Number.isInteger(parsed.activeScene) ? parsed.activeScene : 0;
  const name =
    typeof parsed.name === 'string' && parsed.name.trim().length > 0
      ? cleanText(parsed.name.trim(), 120) || t('codec.defaultName')
      : t('codec.defaultName');
  const project: GlyphMultiSceneProjectFile = {
    format: GLYPH_MULTI_FORMAT,
    version: GLYPH_MULTI_VERSION,
    name,
    savedAt: typeof parsed.savedAt === 'number' && Number.isFinite(parsed.savedAt) ? parsed.savedAt : Date.now(),
    activeScene: Math.min(scenes.length - 1, Math.max(0, active)),
    scenes,
    variables,
    paint: normalizePaintSnapshot(parsed.paint),
    nodeGraph: normalizeNodeGraphSnapshot(parsed.nodeGraph),
  };
  const remixOf = normalizeRemixOf(parsed.remixOf);
  if (remixOf) project.remixOf = remixOf;
  return { ok: true, project, report };
}

/**
 * Entry point of the Studio import for any `.glyph` text. A v5 / legacy input is passed to
 * `parseGlyphProject` exactly as before (same result, same errors); only a text that carries the v7
 * magic identifier is parsed here.
 */
export function parseGlyphDocument(raw: string): GlyphDocumentResult {
  if (typeof raw !== 'string' || raw.length > LIMITS.MAX_GLYPH_BYTES || !raw.includes(GLYPH_MULTI_FORMAT)) {
    return toSingle(parseGlyphProject(raw));
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (err) {
    log.debug('Multi-scene JSON.parse failed', err);
    return toSingle(parseGlyphProject(raw));
  }
  if (!isRecord(parsed) || parsed.format !== GLYPH_MULTI_FORMAT) return toSingle(parseGlyphProject(raw));
  const result = normalizeMultiSceneProject(parsed);
  return result.ok ? { ok: true, kind: 'multi', project: result.project, report: result.report } : result;
}

function toSingle(result: ReturnType<typeof parseGlyphProject>): GlyphDocumentResult {
  return result.ok
    ? { ok: true, kind: 'single', project: result.project, isLegacyConfig: result.isLegacyConfig }
    : result;
}

/** v5 -> v7 migration: the only scene of a v5 project becomes scene 1; no variables, no bindings. */
export function migrateToMultiScene(project: GlyphProjectFile, sceneId: string = createSceneId()): GlyphMultiSceneProjectFile {
  const out: GlyphMultiSceneProjectFile = {
    format: GLYPH_MULTI_FORMAT,
    version: GLYPH_MULTI_VERSION,
    name: project.name,
    savedAt: project.savedAt,
    activeScene: 0,
    scenes: [
      {
        id: sceneId,
        name: defaultSceneName(0),
        config: project.config,
        timeline: project.timeline,
        sceneObjects: project.sceneObjects,
        bindings: {},
        transition: { kind: 'cut', duration: 0 },
      },
    ],
    variables: [],
    paint: project.paint,
    nodeGraph: project.nodeGraph,
  };
  if (project.remixOf) out.remixOf = project.remixOf;
  return out;
}

/** Config of a scene with the project variables applied (what the engine gets for that scene). */
export function effectiveSceneConfig(scene: ProjectScene, variables: readonly ProjectVariable[]): StudioConfig {
  return applyBindings(scene.config, scene.bindings, resolveVariables(variables).values);
}

/**
 * "Publish" one scene: a plain v5 project (readable by every reader, `@glyphart/player` and
 * `cli-render` included) with the variables already applied to its config.
 */
export function sceneToSingleProject(project: GlyphMultiSceneProjectFile, index: number): GlyphProjectFile {
  const scene = project.scenes[Math.min(project.scenes.length - 1, Math.max(0, index))];
  const out: GlyphProjectFile = {
    format: GLYPH_FORMAT,
    version: GLYPH_PROJECT_VERSION,
    name: project.scenes.length > 1 ? `${project.name} - ${scene.name}` : project.name,
    savedAt: project.savedAt,
    config: effectiveSceneConfig(scene, project.variables),
    timeline: scene.timeline,
    sceneObjects: scene.sceneObjects,
    paint: project.paint,
    nodeGraph: project.nodeGraph,
  };
  if (project.remixOf) out.remixOf = project.remixOf;
  return out;
}

/**
 * What "Save .glyph" writes: the oldest format that holds the whole project. One scene and no
 * variables -> v5 (as before F4, readable everywhere); otherwise v7.
 */
export function toSavableProject(project: GlyphMultiSceneProjectFile): AnyGlyphProjectFile {
  if (project.scenes.length === 1 && project.variables.length === 0) {
    return { ...sceneToSingleProject(project, 0), name: project.name };
  }
  return project;
}

export function isMultiSceneProject(project: unknown): project is GlyphMultiSceneProjectFile {
  return isRecord(project) && project.format === GLYPH_MULTI_FORMAT && Array.isArray(project.scenes);
}
