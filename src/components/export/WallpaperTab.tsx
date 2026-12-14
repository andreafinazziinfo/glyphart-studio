import React, { useId } from 'react';
import { AlertTriangle, Download, Film, Image as ImageIcon, Package, Smartphone } from 'lucide-react';
import { useI18n } from '../../i18n/i18n';
import type { SceneId } from '../../types/studio';
import {
  getWallpaperPreset,
  WALLPAPER_EXPORT_PRESETS,
  type WallpaperPresetId,
} from '../../utils/wallpaperPresets';
import type { OfflineExportKind } from './types';

export interface WallpaperTabProps {
  scene: SceneId;
  title: string;
  setTitle: (title: string) => void;
  presetId: WallpaperPresetId;
  setPresetId: (id: WallpaperPresetId) => void;
  loopDuration: number;
  setLoopDuration: (sec: number) => void;
  loopFps: number;
  setLoopFps: (fps: number) => void;
  busyKind: OfflineExportKind | null;
  encoderLoading: boolean;
  progress: number;
  exportError: string | null;
  hasZipHandler: boolean;
  hasPng4KHandler: boolean;
  hasMobileMp4Handler: boolean;
  onRun: (kind: OfflineExportKind) => Promise<void>;
  onCancel: () => void;
}

const PRESET_LABEL_KEYS = {
  'desktop-4k': 'export.wallpaperPreset.desktop-4k',
  'ultrawide-qhd': 'export.wallpaperPreset.ultrawide-qhd',
  'super-ultrawide': 'export.wallpaperPreset.super-ultrawide',
  'mobile-fhd': 'export.wallpaperPreset.mobile-fhd',
  'mobile-4k': 'export.wallpaperPreset.mobile-4k',
  'phone-lockscreen': 'export.wallpaperPreset.phone-lockscreen',
} as const;

/** "Wallpaper" tab in ExportModal (F10, ADR-019): Wallpaper Engine/Lively .zip, 4K PNG, and 9:16 mobile loop MP4. */
export const WallpaperTab: React.FC<WallpaperTabProps> = ({
  scene,
  title,
  setTitle,
  presetId,
  setPresetId,
  loopDuration,
  setLoopDuration,
  loopFps,
  setLoopFps,
  busyKind,
  encoderLoading,
  progress,
  exportError,
  hasZipHandler,
  hasPng4KHandler,
  hasMobileMp4Handler,
  onRun,
  onCancel,
}) => {
  const { t } = useI18n();
  const titleInputId = useId();
  const presetSelectId = useId();
  const busy = busyKind !== null;
  const activePreset = getWallpaperPreset(presetId);
  const hasExternalAssets = scene === 'model_3d' || scene === 'media_upload';

  return (
    <div className="space-y-4">
      {/* Header & Wallpaper Title */}
      <div className="p-4 rounded-xl bg-gradient-to-br from-sky-500/10 via-purple-500/10 to-black border border-sky-400/25 space-y-3">
        <div>
          <div className="text-xs font-semibold text-white">{t('export.wallpaperTitle')}</div>
          <p className="text-[11px] text-white/60 mt-0.5">{t('export.wallpaperDesc')}</p>
        </div>

        <div className="space-y-1">
          <label htmlFor={titleInputId} className="block text-[10px] font-mono uppercase tracking-wider text-sky-300">
            {t('export.wallpaperNameLabel')}
          </label>
          <input
            id={titleInputId}
            type="text"
            maxLength={80}
            value={title}
            disabled={busy}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t('export.wallpaperNamePlaceholder')}
            className="w-full px-3 py-1.5 rounded-lg bg-black/80 border border-white/15 text-xs font-mono text-white placeholder:text-white/35 focus:outline-none focus:border-sky-400/60"
          />
        </div>

        {hasExternalAssets && (
          <div
            role="note"
            className="flex items-start gap-2 p-2.5 rounded-lg bg-amber-500/10 border border-amber-400/35 text-[11px] text-amber-200"
          >
            <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-300" aria-hidden="true" />
            <span>{t('export.wallpaperExternalNotice')}</span>
          </div>
        )}

        {busy && (
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-[11px] font-mono text-sky-200">
              <span>
                {encoderLoading
                  ? t('export.loadingEncoder', { kind: 'MP4' })
                  : t('export.rendering', { kind: busyKind.toUpperCase(), percent: Math.round(progress) })}
              </span>
              {busyKind === 'wallpaperMp4' && (
                <button
                  type="button"
                  onClick={onCancel}
                  className="px-2 py-0.5 rounded bg-red-500/20 hover:bg-red-500/35 border border-red-400/40 text-red-200 text-[10px]"
                >
                  {t('export.cancel')}
                </button>
              )}
            </div>
            <div
              role="progressbar"
              aria-label={t('export.progress', { kind: busyKind.toUpperCase() })}
              aria-valuenow={Math.round(progress)}
              aria-valuemin={0}
              aria-valuemax={100}
              className="h-1.5 rounded-full bg-white/10 overflow-hidden"
            >
              <div
                className="h-full bg-gradient-to-r from-sky-400 to-purple-400 transition-all"
                style={{ width: `${Math.max(5, Math.min(100, progress))}%` }}
              />
            </div>
          </div>
        )}

        {exportError && (
          <div role="alert" className="p-2.5 rounded-lg bg-red-500/15 border border-red-400/40 text-xs text-red-200">
            {exportError}
          </div>
        )}
      </div>

      {/* Desktop Live Wallpaper Bundles (Wallpaper Engine + Lively) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <Package className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />
              <span>{t('export.wallpaperWeTitle')}</span>
            </div>
            <p className="text-[11px] text-white/60 mt-1">{t('export.wallpaperWeDesc')}</p>
          </div>
          <button
            type="button"
            disabled={busy || !hasZipHandler}
            onClick={() => void onRun('wallpaperWe')}
            className="w-full py-2 px-3 rounded-lg bg-sky-500/20 hover:bg-sky-500/30 disabled:opacity-40 border border-sky-400/45 text-xs font-semibold text-white flex items-center justify-center gap-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t('export.wallpaperWeDownload')}</span>
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <Package className="w-3.5 h-3.5 text-purple-400" aria-hidden="true" />
              <span>{t('export.wallpaperLivelyTitle')}</span>
            </div>
            <p className="text-[11px] text-white/60 mt-1">{t('export.wallpaperLivelyDesc')}</p>
          </div>
          <button
            type="button"
            disabled={busy || !hasZipHandler}
            onClick={() => void onRun('wallpaperLively')}
            className="w-full py-2 px-3 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 disabled:opacity-40 border border-purple-400/45 text-xs font-semibold text-white flex items-center justify-center gap-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t('export.wallpaperLivelyDownload')}</span>
          </button>
        </div>
      </div>

      {/* 4K / Ultrawide Static PNG + Mobile 9:16 Seamless Loop MP4 */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 flex flex-col justify-between gap-3">
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <ImageIcon className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
              <span>{t('export.wallpaperPngTitle')}</span>
            </div>
            <p className="text-[11px] text-white/60">{t('export.wallpaperPngDesc')}</p>
            <div className="space-y-1">
              <label htmlFor={presetSelectId} className="block text-[10px] font-mono text-white/65">
                {t('export.wallpaperPresetLabel')}
              </label>
              <select
                id={presetSelectId}
                value={presetId}
                disabled={busy}
                onChange={(e) => setPresetId(e.target.value as WallpaperPresetId)}
                className="w-full bg-black border border-white/15 rounded-lg px-2 py-1.5 text-[11px] font-mono text-emerald-200 focus:outline-none"
              >
                {WALLPAPER_EXPORT_PRESETS.map((p) => (
                  <option key={p.id} value={p.id}>
                    {t(PRESET_LABEL_KEYS[p.id])}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <button
            type="button"
            disabled={busy || !hasPng4KHandler}
            onClick={() => void onRun('wallpaperPng')}
            className="w-full py-2 px-3 rounded-lg bg-emerald-500/20 hover:bg-emerald-500/30 disabled:opacity-40 border border-emerald-400/45 text-xs font-semibold text-white flex items-center justify-center gap-1.5 transition-colors"
          >
            <Download className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {t('export.wallpaperPngDownload', {
                resolution: `${activePreset.width}×${activePreset.height}`,
              })}
            </span>
          </button>
        </div>

        <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 flex flex-col justify-between gap-3">
          <div className="space-y-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold text-white">
              <Smartphone className="w-3.5 h-3.5 text-amber-400" aria-hidden="true" />
              <span>{t('export.wallpaperMobileMp4Title')}</span>
            </div>
            <p className="text-[11px] text-white/60">{t('export.wallpaperMobileMp4Desc')}</p>
            <div className="grid grid-cols-2 gap-1.5">
              <select
                aria-label={t('export.duration')}
                value={loopDuration}
                disabled={busy}
                onChange={(e) => setLoopDuration(Number(e.target.value))}
                className="bg-black border border-white/15 rounded-lg px-2 py-1.5 text-[11px] font-mono text-amber-200 focus:outline-none"
              >
                {[4, 6, 8, 10].map((s) => (
                  <option key={s} value={s}>
                    {s}s
                  </option>
                ))}
              </select>
              <select
                aria-label={t('export.fps')}
                value={loopFps}
                disabled={busy}
                onChange={(e) => setLoopFps(Number(e.target.value))}
                className="bg-black border border-white/15 rounded-lg px-2 py-1.5 text-[11px] font-mono text-amber-200 focus:outline-none"
              >
                {[30, 60].map((f) => (
                  <option key={f} value={f}>
                    {f} FPS
                  </option>
                ))}
              </select>
            </div>
          </div>
          <button
            type="button"
            disabled={busy || !hasMobileMp4Handler}
            onClick={() => void onRun('wallpaperMp4')}
            className="w-full py-2 px-3 rounded-lg bg-amber-500/20 hover:bg-amber-500/30 disabled:opacity-40 border border-amber-400/45 text-xs font-semibold text-white flex items-center justify-center gap-1.5 transition-colors"
          >
            <Film className="w-3.5 h-3.5" aria-hidden="true" />
            <span>
              {t('export.wallpaperMobileMp4Download', {
                seconds: loopDuration,
                fps: loopFps,
              })}
            </span>
          </button>
        </div>
      </div>
    </div>
  );
};
