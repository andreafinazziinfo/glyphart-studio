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
}
