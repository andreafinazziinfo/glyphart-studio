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
