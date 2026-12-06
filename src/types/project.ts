import type { SceneObject3D, StudioConfig, TimelineKeyframe } from './studio';

export const GLYPH_PROJECT_VERSION = '5.0' as const;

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
  format: 'glyphforge-project';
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
