import type { TemplateItem } from '../types/studio';
import { GALLERY_LIMITS, isSafeThumbnail } from './galleryStorage';

export const THUMB_WIDTH = 320;
export const THUMB_HEIGHT = 180;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Thumbnail source image could not be decoded.'));
    img.src = src;
  });
}

/**
 * Downscales a captured frame (data URL) to a small cover-fit thumbnail. PNG first (as specified);
 * when that exceeds the storage cap (noisy frames) it falls back to JPEG, at lower quality.
 * Returns null when nothing small enough could be produced; never throws.
 */
export async function makeThumbnail(sourceDataUrl: string | null | undefined): Promise<string | null> {
  if (!sourceDataUrl || !/^data:image\/(?:png|jpeg|webp);base64,/.test(sourceDataUrl)) return null;
  try {
    const img = await loadImage(sourceDataUrl);
    const canvas = document.createElement('canvas');
    canvas.width = THUMB_WIDTH;
    canvas.height = THUMB_HEIGHT;
    const ctx = canvas.getContext('2d');
    if (!ctx || !img.width || !img.height) return null;
    ctx.fillStyle = '#05060a';
    ctx.fillRect(0, 0, THUMB_WIDTH, THUMB_HEIGHT);
    const scale = Math.max(THUMB_WIDTH / img.width, THUMB_HEIGHT / img.height);
    const w = img.width * scale;
    const h = img.height * scale;
    ctx.drawImage(img, (THUMB_WIDTH - w) / 2, (THUMB_HEIGHT - h) / 2, w, h);
    for (const [type, quality] of [
      ['image/png', undefined],
      ['image/jpeg', 0.8],
      ['image/jpeg', 0.6],
    ] as const) {
      const url = canvas.toDataURL(type, quality);
      if (isSafeThumbnail(url) && url.length <= GALLERY_LIMITS.MAX_THUMBNAIL_CHARS) return url;
    }
    return null;
  } catch {
    // A thumbnail is cosmetic: the work is saved without one.
    return null;
  }
}

const featuredCache = new Map<string, string>();

function rgb(hex: string): string {
  return /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : '#38bdf8';
}

/**
 * Lazily generated thumbnail of a built-in template, cached per template id. It is a static 2D
 * rendition of the template's accent palette and ASCII signature (the same data the template
 * gallery shows): painting it never touches the live engine, so browsing featured works cannot
 * disturb the project being edited.
 */
export function getFeaturedThumbnail(template: TemplateItem): string | null {
  const cached = featuredCache.get(template.id);
  if (cached) return cached;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = THUMB_WIDTH;
    canvas.height = THUMB_HEIGHT;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    const [a, b, c] = template.accent.map(rgb);
    ctx.fillStyle = '#05060a';
    ctx.fillRect(0, 0, THUMB_WIDTH, THUMB_HEIGHT);
    const grad = ctx.createRadialGradient(THUMB_WIDTH / 2, THUMB_HEIGHT / 2, 8, THUMB_WIDTH / 2, THUMB_HEIGHT / 2, THUMB_WIDTH * 0.7);
    grad.addColorStop(0, `${b}66`);
    grad.addColorStop(0.55, `${a}44`);
    grad.addColorStop(1, '#05060a00');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, THUMB_WIDTH, THUMB_HEIGHT);
    ctx.font = '600 14px ui-monospace, SFMono-Regular, Menlo, monospace';
    ctx.textBaseline = 'top';
    const lines = template.asciiPreview.slice(0, 6);
    const lineHeight = 21;
    const startY = Math.round((THUMB_HEIGHT - lines.length * lineHeight) / 2);
    const text = ctx.createLinearGradient(12, 0, THUMB_WIDTH - 12, 0);
    text.addColorStop(0, b);
    text.addColorStop(0.6, c);
    text.addColorStop(1, '#ffffff');
    ctx.fillStyle = text;
    lines.forEach((line, i) => ctx.fillText(line.slice(0, 40), 14, startY + i * lineHeight));
    const url = canvas.toDataURL('image/png');
    if (!isSafeThumbnail(url)) return null;
    featuredCache.set(template.id, url);
    return url;
  } catch {
    return null;
  }
}

/** Test hook: forget cached featured thumbnails. */
export function clearFeaturedThumbnailCache(): void {
  featuredCache.clear();
}
