import type { WebmAlphaCodec } from '../../utils/transparentExport';

export type ExportTab = 'media' | 'wallpaper' | 'terminal' | 'embed' | 'react' | 'html' | 'json';
export type OfflineExportKind =
  | 'mp4'
  | 'gif'
  | 'zip'
  | 'webm'
  | 'ansi'
  | 'wallpaperWe'
  | 'wallpaperLively'
  | 'wallpaperPng'
  | 'wallpaperMp4';
export type WebmAlphaStatus = 'checking' | WebmAlphaCodec | 'unsupported';
