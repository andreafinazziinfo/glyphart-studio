import type { DepthOutput, DepthRasterizer } from '../../depth/depthSession';
import type { RgbaImage } from '../../depth/types';

/** Deterministic RGBA test picture: red grows with x, green with y, blue is a diagonal. */
export function gradientImage(width: number, height: number): RgbaImage {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const o = (y * width + x) * 4;
      data[o] = Math.round((x / Math.max(1, width - 1)) * 255);
      data[o + 1] = Math.round((y / Math.max(1, height - 1)) * 255);
      data[o + 2] = Math.round((((x + y) % 32) / 31) * 255);
      data[o + 3] = 255;
    }
  }
  return { width, height, data };
}

export interface FakeSurface {
  width: number;
  height: number;
  /** What `commit()` last wrote. */
  pixels: Uint8ClampedArray;
  commits: number;
}

/**
 * `DepthRasterizer` without a DOM. `sources` maps an image object to the RGBA it "decodes" to (any size
 * is resampled by nearest neighbour to what `read` asks for); `available: false` models a browser
 * without 2D canvas.
 */
export function createFakeRasterizer(sources: Map<object, RgbaImage>, available = true) {
  const reads: { w: number; h: number }[] = [];
  const surfaces: FakeSurface[] = [];
  const rasterizer: DepthRasterizer = {
    read(source, width, height) {
      reads.push({ w: width, h: height });
      if (!available) return null;
      const src = sources.get(source);
      if (!src) return null;
      const data = new Uint8ClampedArray(width * height * 4);
      for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
          const sx = Math.min(src.width - 1, Math.floor((x / width) * src.width));
          const sy = Math.min(src.height - 1, Math.floor((y / height) * src.height));
          data.set(src.data.subarray((sy * src.width + sx) * 4, (sy * src.width + sx) * 4 + 4), (y * width + x) * 4);
        }
      }
      return { width, height, data };
    },
    output(width, height): DepthOutput | null {
      if (!available) return null;
      const surface: FakeSurface = { width, height, pixels: new Uint8ClampedArray(width * height * 4), commits: 0 };
      surfaces.push(surface);
      const buffer = new Uint8ClampedArray(width * height * 4);
      return {
        surface,
        buffer,
        commit() {
          surface.pixels = buffer.slice();
          surface.commits += 1;
        },
      };
    },
  };
  return { rasterizer, reads, surfaces };
}
