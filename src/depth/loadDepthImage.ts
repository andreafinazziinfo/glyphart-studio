export interface DecodedImage {
  image: HTMLImageElement;
  width: number;
  height: number;
}

/** Hard cap so a hostile or huge file cannot stall the tab; 16 MiB is far above any 8-bit depth map. */
export const MAX_DEPTH_FILE_BYTES = 16 * 1024 * 1024;

/** Decodes an image file with the browser decoder. Resolves null (never rejects) when it is not an image. */
export function decodeImageFile(file: File): Promise<DecodedImage | null> {
  if (!file.type.startsWith('image/') || file.size > MAX_DEPTH_FILE_BYTES) return Promise.resolve(null);
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    const done = (value: DecodedImage | null) => {
      URL.revokeObjectURL(url);
      resolve(value);
    };
    image.onload = () => done({ image, width: image.naturalWidth, height: image.naturalHeight });
    image.onerror = () => done(null);
    image.src = url;
  });
}
