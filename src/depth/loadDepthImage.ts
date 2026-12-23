import { DEPTH_LIMITS } from './types';

export interface DecodedImage {
  /** Owned by the caller: the depth session closes it once read, replaced or cleared. */
  image: ImageBitmap;
  width: number;
  height: number;
}

/** Hard cap so a hostile or huge file cannot stall the tab; 16 MiB is far above any 8-bit depth map. */
export const MAX_DEPTH_FILE_BYTES = 16 * 1024 * 1024;

/** Same per-side cap as the API path (`setDepthMap`), so the panel and the API accept the same maps. */
export const MAX_DEPTH_SIDE = DEPTH_LIMITS.maxMapSide;

/** `null` = not decodable as an image, `'too-large'` = file or dimensions over the caps. */
export type DecodeImageResult = DecodedImage | 'too-large' | null;

/**
 * Decodes an image file with `createImageBitmap`, like the API path: a corrupt file rejects instead of
 * yielding a blank picture (an `<img>` accepts a PNG with damaged data). Resolves (never rejects).
 * The size is only known after decoding, so the dimension cap bounds what is kept and processed, not
 * the decoder's transient work; the file is chosen by the user and capped at `MAX_DEPTH_FILE_BYTES`.
 */
export async function decodeImageFile(file: File): Promise<DecodeImageResult> {
  if (!file.type.startsWith('image/')) return null;
  if (file.size > MAX_DEPTH_FILE_BYTES) return 'too-large';
  if (typeof createImageBitmap !== 'function') return null;
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    return null;
  }
  if (bitmap.width > MAX_DEPTH_SIDE || bitmap.height > MAX_DEPTH_SIDE) {
    bitmap.close();
    return 'too-large';
  }
  return { image: bitmap, width: bitmap.width, height: bitmap.height };
}
