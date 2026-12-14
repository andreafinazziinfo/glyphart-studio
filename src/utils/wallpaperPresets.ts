import type { AspectRatioId } from '../types/studio';

export type WallpaperPresetId =
  | 'desktop-4k'
  | 'ultrawide-qhd'
  | 'super-ultrawide'
  | 'mobile-fhd'
  | 'mobile-4k'
  | 'phone-lockscreen';

export interface WallpaperExportPreset {
  id: WallpaperPresetId;
  width: number;
  height: number;
  aspectRatio: AspectRatioId;
}

/** Target resolution presets for static 4K/Ultrawide PNG & mobile loop MP4 exports (F10, ADR-019). */
export const WALLPAPER_EXPORT_PRESETS: readonly WallpaperExportPreset[] = [
  { id: 'desktop-4k', width: 3840, height: 2160, aspectRatio: '16:9' },
  { id: 'ultrawide-qhd', width: 3440, height: 1440, aspectRatio: '21:9' },
  { id: 'super-ultrawide', width: 5120, height: 1440, aspectRatio: '32:9' },
  { id: 'mobile-fhd', width: 1080, height: 1920, aspectRatio: '9:16' },
  { id: 'mobile-4k', width: 2160, height: 3840, aspectRatio: '9:16' },
  { id: 'phone-lockscreen', width: 1290, height: 2796, aspectRatio: '9:19.5' },
] as const;

export function getWallpaperPreset(presetId: WallpaperPresetId): WallpaperExportPreset {
  return WALLPAPER_EXPORT_PRESETS.find((p) => p.id === presetId) ?? WALLPAPER_EXPORT_PRESETS[0];
}
