import type { SceneObject3D, StudioConfig, TimelineKeyframe } from './studio';

export const GLYPH_PROJECT_VERSION = '5.0' as const;

/** Magic identifier written into `.glyph` files. */
export const GLYPH_FORMAT = 'glyphart-project' as const;
/** Magic identifier written by versions before 6.0 (GlyphForge, renamed in ADR-006); still accepted on import. */
export const LEGACY_GLYPH_FORMAT = 'glyphforge-project' as const;

export interface PaintProjectSnapshot {
  frames: unknown[];
  fps: number;
  activeFrameIdx: number;
  cols?: number;
  rows?: number;
}

export interface NodeGraphProjectSnapshot {
  nodes: unknown[];
  edges: unknown[];
}

/** Where a remixed project comes from (gallery work, built-in template or an imported file). */
export type RemixSource = 'template' | 'gallery' | 'file';

/**
 * Attribution carried by a remixed project. Optional and additive in `.glyph` v5.0: files written
 * before the gallery existed simply do not have it, and older readers ignore the unknown key.
 */
export interface RemixAttribution {
  source: RemixSource;
  /** Id of the original (template id or gallery work id); may be empty for `file`. */
  id: string;
  /** Display name of the original, sanitized plain text. */
  name: string;
}

export interface GlyphProjectFile {
  format: typeof GLYPH_FORMAT;
  version: '5.0';
  name: string;
  savedAt: number;
  config: StudioConfig;
  timeline: {
    duration: number;
    keyframes: TimelineKeyframe[];
  };
  sceneObjects: SceneObject3D[];
  paint: PaintProjectSnapshot | null;
  nodeGraph: NodeGraphProjectSnapshot | null;
  /** Remix attribution (gallery); absent on projects that are not remixes. */
  remixOf?: RemixAttribution;
}

/**
 * Multi-scene projects (`.glyph` v7, ADR-XXX). A different magic identifier on purpose: every reader
 * written before v7 (Studio <= 6.x, `@glyphart/mcp-bridge`, `cli-render`) rejects the file with its
 * "unknown format" message instead of silently opening only part of it. Single-scene projects are
 * still written as v5 (`GLYPH_FORMAT`), so nothing changes for them.
 */
export const GLYPH_MULTI_FORMAT = 'glyphart-multiscene' as const;
export const GLYPH_MULTI_VERSION = '7.0' as const;
/** Highest major version of `GLYPH_MULTI_FORMAT` this build understands. */
export const GLYPH_MULTI_MAJOR = 7;

export type ProjectVariableType = 'number' | 'color' | 'text';
/** A literal value, or a reference to another variable of the same type. */
export type ProjectVariableValue = number | string | { ref: string };

/** Project variable shared by every scene (Piano v10 F4). */
export interface ProjectVariable {
  name: string;
  type: ProjectVariableType;
  value: ProjectVariableValue;
}

export type SceneTransitionKind = 'cut' | 'fade';

/** Transition from a scene into the next one of the sequence (the last scene's one is unused). */
export interface SceneTransition {
  kind: SceneTransitionKind;
  /** Seconds, taken from the end of the outgoing scene; 0 for `cut`. */
  duration: number;
}

/** One scene of a multi-scene project: what a v5 file holds for its only scene, plus bindings. */
export interface ProjectScene {
  id: string;
  name: string;
  config: StudioConfig;
  timeline: GlyphProjectFile['timeline'];
  sceneObjects: SceneObject3D[];
  /** Bindable config field (see `BINDABLE_FIELDS`) -> project variable name. */
  bindings: Record<string, string>;
  transition: SceneTransition;
}

export interface GlyphMultiSceneProjectFile {
  format: typeof GLYPH_MULTI_FORMAT;
  version: typeof GLYPH_MULTI_VERSION;
  name: string;
  savedAt: number;
  /** Index into `scenes` of the scene open when the file was saved. */
  activeScene: number;
  scenes: ProjectScene[];
  variables: ProjectVariable[];
  /** Paint Pro and Node Graph stay project-wide, as in v5. */
  paint: PaintProjectSnapshot | null;
  nodeGraph: NodeGraphProjectSnapshot | null;
  remixOf?: RemixAttribution;
}

/** What the Studio can store or load: a v5 single-scene project or a v7 multi-scene one. */
export type AnyGlyphProjectFile = GlyphProjectFile | GlyphMultiSceneProjectFile;
