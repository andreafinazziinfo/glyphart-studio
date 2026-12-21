import type { DepthImageSource, DepthOutput, DepthRasterizer } from './depthSession';
import type { RgbaImage } from './types';

/**
 * Browser implementation of `DepthRasterizer`: a 2D canvas to read pixels back and another one that the
 * engine uses as its media texture source. Everything returns null instead of throwing when 2D canvas
 * is missing or the readback is blocked, so the feature degrades to "no parallax".
 */
export const domRasterizer: DepthRasterizer = {
  read(source: DepthImageSource, width: number, height: number): RgbaImage | null {
    if (typeof document === 'undefined') return null;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) return null;
      ctx.drawImage(source as CanvasImageSource, 0, 0, width, height);
      const px = ctx.getImageData(0, 0, width, height);
      return { width, height, data: px.data };
    } catch {
      return null; // tainted canvas, detached image, ...
    }
  },
  output(width: number, height: number): DepthOutput | null {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const image = ctx.createImageData(width, height);
    return {
      surface: canvas,
      buffer: image.data,
      commit: () => ctx.putImageData(image, 0, 0),
    };
  },
};
