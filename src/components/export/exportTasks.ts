import type { ExportFrameOptions } from '../../utils/transparentExport';
import type { WallpaperPresetId } from '../../utils/wallpaperPresets';
import type { OfflineExportKind } from './types';

type ProgressFn = (pct: number) => void;

/** Everything an offline export kind needs, captured when the user presses the button. */
export interface OfflineExportContext {
  exportDuration: number;
  exportFps: number;
  /** Set only when "Sfondo trasparente" is on: opaque exports keep their exact pre-ADR-011 call. */
  frameOptions: ExportFrameOptions | undefined;
  ansi: { duration: number; fps: number; cols: number; rows: number; includeBg: boolean };
  wallpaper?: { title: string; presetId: WallpaperPresetId; loopDuration: number; loopFps: number };
  onExportMp4: (d: number, fps: number, onProgress: ProgressFn, signal: AbortSignal) => Promise<void>;
  onExportGif: (
    d: number,
    fps: number,
    onProgress: ProgressFn,
    signal: AbortSignal,
    options?: ExportFrameOptions
  ) => Promise<void>;
  onExportPngZip?: (
    d: number,
    fps: number,
    onProgress: ProgressFn,
    signal: AbortSignal,
    options?: ExportFrameOptions
  ) => Promise<void>;
  onExportWebmAlpha?: (d: number, fps: number, onProgress: ProgressFn, signal: AbortSignal) => Promise<void>;
  onDownloadAnsiScript?: (
    d: number,
    fps: number,
    cols: number,
    rows: number,
    includeBg: boolean,
    onProgress?: ProgressFn,
    signal?: AbortSignal
  ) => Promise<void> | void;
  onExportWallpaperZip?: (target: 'wallpaper-engine' | 'lively', title?: string) => Promise<void>;
  onExportWallpaperPng4K?: (presetId: WallpaperPresetId) => Promise<void>;
  onExportMobileLoopMp4?: (d: number, fps: number, onProgress: ProgressFn, signal: AbortSignal) => Promise<void>;
}

type OfflineTask = (ctx: OfflineExportContext, onProgress: ProgressFn, signal: AbortSignal) => Promise<void> | void;

/** One task per export kind. A missing optional handler is a silent no-op (the button is not rendered then). */
const OFFLINE_TASKS: Record<OfflineExportKind, OfflineTask> = {
  mp4: (ctx, onProgress, signal) => ctx.onExportMp4(ctx.exportDuration, ctx.exportFps, onProgress, signal),
  gif: (ctx, onProgress, signal) => {
    // Opaque exports keep the exact pre-ADR-011 call; options are passed only when opted in.
    const gifArgs = [ctx.exportDuration, Math.min(ctx.exportFps, 24), onProgress, signal] as const;
    return ctx.frameOptions ? ctx.onExportGif(...gifArgs, ctx.frameOptions) : ctx.onExportGif(...gifArgs);
  },
  zip: (ctx, onProgress, signal) => {
    if (!ctx.onExportPngZip) return;
    const zipArgs = [ctx.exportDuration, Math.min(ctx.exportFps, 30), onProgress, signal] as const;
    return ctx.frameOptions ? ctx.onExportPngZip(...zipArgs, ctx.frameOptions) : ctx.onExportPngZip(...zipArgs);
  },
  webm: (ctx, onProgress, signal) =>
    ctx.onExportWebmAlpha?.(ctx.exportDuration, ctx.exportFps, onProgress, signal),
  ansi: (ctx, onProgress, signal) =>
    ctx.onDownloadAnsiScript?.(
      ctx.ansi.duration,
      ctx.ansi.fps,
      ctx.ansi.cols,
      ctx.ansi.rows,
      ctx.ansi.includeBg,
      onProgress,
      signal
    ),
  wallpaperWe: (ctx) => ctx.onExportWallpaperZip?.('wallpaper-engine', ctx.wallpaper?.title),
  wallpaperLively: (ctx) => ctx.onExportWallpaperZip?.('lively', ctx.wallpaper?.title),
  wallpaperPng: (ctx) => ctx.onExportWallpaperPng4K?.(ctx.wallpaper?.presetId ?? 'desktop-4k'),
  wallpaperMp4: (ctx, onProgress, signal) =>
    ctx.onExportMobileLoopMp4?.(
      ctx.wallpaper?.loopDuration ?? ctx.exportDuration,
      ctx.wallpaper?.loopFps ?? ctx.exportFps,
      onProgress,
      signal
    ),
};

/** Runs the export for `kind`; resolves when the handler resolves, rejects with its error. */
export async function runOfflineTask(
  kind: OfflineExportKind,
  ctx: OfflineExportContext,
  onProgress: ProgressFn,
  signal: AbortSignal
): Promise<void> {
  await OFFLINE_TASKS[kind](ctx, onProgress, signal);
}
