/**
 * ASCII Paint data model (TD-002). Pure types shared by the Paint modules, hooks and panels.
 */

export interface AsciiPaintSnapshot {
  frames: unknown[];
  fps: number;
  activeFrameIdx: number;
  cols?: number;
  rows?: number;
}

export interface AsciiPaintRestoredSnapshot {
  version: number;
  data: AsciiPaintSnapshot;
}

export type PaintTool =
  | 'brush'
  | 'boxdraw'
  | 'line'
  | 'rect'
  | 'circle'
  | 'fill'
  | 'picker'
  | 'text'
  | 'eraser';
export type BoxDrawStyle = 'single' | 'double';
export type CharCategory = 'symbols' | 'letters' | 'digits' | 'blocks';
export type FpsOption = 4 | 8 | 12 | 24;
export type ZoomOption = 75 | 100 | 125 | 150;

export interface GridSizePreset {
  label: string;
  cols: number;
  rows: number;
}

export interface PaintCell {
  char: string;
  color: string;
  bg: string; // '' means transparent background
}

export interface PaintLayer {
  id: string;
  name: string;
  visible: boolean;
  opacity: number; // 0..1
  grid: PaintCell[][]; // [rows][cols]
}

export interface PaintFrame {
  id: string;
  layers: PaintLayer[];
}

export interface GridPoint {
  col: number;
  row: number;
}

/** Result of sanitizing an untrusted snapshot: always a valid, fully populated document. */
export interface HydratedPaintDocument {
  frames: PaintFrame[];
  fps: FpsOption;
  activeFrameIdx: number;
  activeLayerId: string;
  cols: number;
  rows: number;
}
