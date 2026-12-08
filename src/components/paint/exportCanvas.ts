/**
 * Raster exports of Paint frames on offscreen canvases: animated GIF (gifenc), horizontal PNG
 * spritesheet and the high-res composite sent to the GPU engine.
 */
// @ts-expect-error gifenc does not ship TypeScript declaration files
import { GIFEncoder as rawGIFEncoder, applyPalette as rawApplyPalette, quantize as rawQuantize } from 'gifenc';
import { drawLayersToContext, PAINT_FONT_STACK } from './canvasRender';
import { EXPORT_CELL_H, EXPORT_CELL_W } from './constants';
import type { PaintFrame, PaintLayer } from './types';

type GifColor = [number, number, number] | [number, number, number, number];
type GifPalette = GifColor[];

interface GifWriteFrameOptions {
  palette?: GifPalette | null;
  first?: boolean;
  transparent?: boolean;
  transparentIndex?: number;
  delay?: number;
  repeat?: number;
  colorDepth?: number;
  dispose?: number;
}

interface GifEncoderInstance {
  writeFrame: (
    index: Uint8Array,
    width: number,
    height: number,
    opts?: GifWriteFrameOptions
  ) => void;
  finish: () => void;
  bytes: () => Uint8Array<ArrayBuffer>;
  bytesView: () => Uint8Array<ArrayBuffer>;
  reset: () => void;
}

const GIFEncoder = rawGIFEncoder as (opts?: {
  initialCapacity?: number;
  auto?: boolean;
}) => GifEncoderInstance;

const quantize = rawQuantize as (
  rgba: Uint8Array | Uint8ClampedArray,
  maxColors: number,
  options?: { format?: 'rgb565' | 'rgb444' | 'rgba4444' }
) => GifPalette;

const applyPalette = rawApplyPalette as (
  rgba: Uint8Array | Uint8ClampedArray,
  palette: GifPalette,
  format?: 'rgb565' | 'rgb444' | 'rgba4444'
) => Uint8Array;

const EXPORT_FONT = `700 16px ${PAINT_FONT_STACK}`;

function setupExportText(ctx: CanvasRenderingContext2D, font: string): void {
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
}

/** Encodes every frame (all visible layers, no solo) as a looping GIF; null when no 2D context. */
export function encodePaintGif(
  frames: PaintFrame[],
  gridCols: number,
  gridRows: number,
  fps: number
): Uint8Array<ArrayBuffer> | null {
  const frameW = gridCols * EXPORT_CELL_W;
  const frameH = gridRows * EXPORT_CELL_H;
  const offscreen = document.createElement('canvas');
  offscreen.width = frameW;
  offscreen.height = frameH;
  const ctx = offscreen.getContext('2d', { willReadFrequently: true });
  if (!ctx) return null;

  const gif = GIFEncoder();
  const delayMs = Math.round(1000 / fps);

  for (let i = 0; i < frames.length; i++) {
    ctx.fillStyle = '#030407';
    ctx.fillRect(0, 0, frameW, frameH);
    setupExportText(ctx, EXPORT_FONT);

    drawLayersToContext(
      ctx,
      frames[i].layers,
      null,
      1,
      gridCols,
      gridRows,
      EXPORT_CELL_W,
      EXPORT_CELL_H,
      0,
      0,
      false
    );

    const { data } = ctx.getImageData(0, 0, frameW, frameH);
    const gifPalette = quantize(data, 256);
    const index = applyPalette(data, gifPalette);

    gif.writeFrame(index, frameW, frameH, {
      palette: gifPalette,
      delay: delayMs,
      repeat: 0,
    });
  }

  gif.finish();
  return gif.bytes();
}

/** All frames side by side on one canvas; null when no 2D context. */
export function renderSpritesheetCanvas(
  frames: PaintFrame[],
  gridCols: number,
  gridRows: number
): HTMLCanvasElement | null {
  const frameW = gridCols * EXPORT_CELL_W;
  const frameH = gridRows * EXPORT_CELL_H;
  const totalW = frames.length * frameW;

  const offscreen = document.createElement('canvas');
  offscreen.width = totalW;
  offscreen.height = frameH;
  const ctx = offscreen.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#030407';
  ctx.fillRect(0, 0, totalW, frameH);
  setupExportText(ctx, EXPORT_FONT);

  for (let i = 0; i < frames.length; i++) {
    drawLayersToContext(
      ctx,
      frames[i].layers,
      null,
      1,
      gridCols,
      gridRows,
      EXPORT_CELL_W,
      EXPORT_CELL_H,
      i * frameW,
      0,
      false
    );
  }
  return offscreen;
}

/** 1440x720 composite of the active frame (solo honoured, glow on) for the GPU pipeline; null when no 2D context. */
export function renderGpuCanvas(
  layers: PaintLayer[],
  soloLayerId: string | null,
  gridCols: number,
  gridRows: number
): HTMLCanvasElement | null {
  const outW = 1440;
  const outH = 720;
  const offscreen = document.createElement('canvas');
  offscreen.width = outW;
  offscreen.height = outH;
  const ctx = offscreen.getContext('2d');
  if (!ctx) return null;

  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, outW, outH);

  const padX = 36;
  const padY = 30;
  const cellW = (outW - padX * 2) / gridCols;
  const cellH = (outH - padY * 2) / gridRows;

  setupExportText(
    ctx,
    `700 ${Math.max(8, Math.round(Math.min(cellH * 0.88, cellW * 1.45)))}px ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace`
  );

  drawLayersToContext(ctx, layers, soloLayerId, 1, gridCols, gridRows, cellW, cellH, padX, padY, true);
  return offscreen;
}
