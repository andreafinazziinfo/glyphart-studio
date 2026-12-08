/**
 * Readback helpers for the transparent-background export pass (ADR-011).
 *
 * The transparent master pass writes PREMULTIPLIED RGBA (rgb <= alpha) into an RGBA8 target;
 * `gl.readPixels` returns it bottom-up. Canvas 2D `ImageData` wants STRAIGHT (non-premultiplied)
 * RGBA, top-down. Pure functions so they can be unit-tested without a GPU.
 */

/**
 * Converts a premultiplied, bottom-up RGBA8 readback into straight, top-down RGBA8.
 * Fully transparent pixels become (0, 0, 0, 0); colour channels are clamped to 255 so a
 * slightly over-bright premultiplied value (rounding on the GPU) cannot wrap.
 */
export function premultipliedBottomUpToStraight(
  pixels: Uint8Array,
  width: number,
  height: number,
  out: Uint8ClampedArray = new Uint8ClampedArray(width * height * 4)
): Uint8ClampedArray {
  const rowBytes = width * 4;
  if (pixels.length < rowBytes * height || out.length < rowBytes * height) {
    throw new RangeError('Transparent readback: buffer smaller than width * height * 4.');
  }
  for (let y = 0; y < height; y++) {
    const src = (height - 1 - y) * rowBytes;
    const dst = y * rowBytes;
    for (let x = 0; x < rowBytes; x += 4) {
      const a = pixels[src + x + 3];
      if (a === 0) {
        out[dst + x] = 0;
        out[dst + x + 1] = 0;
        out[dst + x + 2] = 0;
        out[dst + x + 3] = 0;
        continue;
      }
      const k = 255 / a;
      out[dst + x] = Math.min(255, Math.round(pixels[src + x] * k));
      out[dst + x + 1] = Math.min(255, Math.round(pixels[src + x + 1] * k));
      out[dst + x + 2] = Math.min(255, Math.round(pixels[src + x + 2] * k));
      out[dst + x + 3] = a;
    }
  }
  return out;
}
