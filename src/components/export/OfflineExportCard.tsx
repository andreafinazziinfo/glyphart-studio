import React from 'react';
import { Sparkles } from 'lucide-react';
import { useI18n } from '../../i18n/i18n';
import { OfflineButtons } from './OfflineButtons';
import { OfflineProgress } from './OfflineProgress';
import type { OfflineExportKind, WebmAlphaStatus } from './types';

interface OfflineExportCardProps {
  busyKind: OfflineExportKind | null;
  encoderLoading: boolean;
  progress: number;
  exportError: string | null;
  exportDuration: number;
  setExportDuration: (v: number) => void;
  exportFps: number;
  /** Several scenes in the project: shows the "whole sequence" option. */
  sequence?: { count: number; seconds: number };
  wholeSequence?: boolean;
  setWholeSequence?: (v: boolean) => void;
  setExportFps: (v: number) => void;
  durationOptions: number[];
  timelineKeyframesCount: number;
  timelineDuration: number;
  transparent: boolean;
  setTransparent: (v: boolean) => void;
  transparentHelpId: string;
  showWebmAlpha: boolean;
  webmAlpha: WebmAlphaStatus;
  webmHelpId: string;
  hasPngZip: boolean;
  onRun: (kind: OfflineExportKind) => Promise<void>;
  onCancel: () => void;
}

/** "Broadcast offline" card: duration / fps / transparency settings and the MP4 / GIF / WebM / ZIP buttons. */
export const OfflineExportCard: React.FC<OfflineExportCardProps> = ({
  busyKind,
  encoderLoading,
  progress,
  exportError,
  exportDuration,
  setExportDuration,
  sequence,
  wholeSequence = false,
  setWholeSequence,
  exportFps,
  setExportFps,
  durationOptions,
  timelineKeyframesCount,
  timelineDuration,
  transparent,
  setTransparent,
  transparentHelpId,
  showWebmAlpha,
  webmAlpha,
  webmHelpId,
  hasPngZip,
  onRun,
  onCancel,
}) => {
  const { t } = useI18n();
  return (
    <div className="p-4 rounded-xl bg-gradient-to-br from-blue-950/35 via-[#0b0d16] to-purple-950/35 border border-sky-400/30 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <div className="text-xs font-semibold text-white flex flex-wrap items-center gap-2">
            <span className="flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-sky-400" />
              <span>{t('export.offlineTitle')}</span>
            </span>
            {timelineKeyframesCount >= 2 && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 font-mono text-[10px] text-emerald-200">
                {t('export.timelineBaked', { count: timelineKeyframesCount })}
              </span>
            )}
          </div>
          <p className="text-[11px] text-white/55 mt-0.5">
            {t('export.offlineDesc')}
          </p>
        </div>
        <div className="flex items-center gap-2 font-mono text-[11px]">
          <select
            aria-label={t('export.duration')}
            value={exportDuration}
            onChange={(e) => setExportDuration(Number(e.target.value))}
            disabled={busyKind !== null || wholeSequence}
            className="bg-black border border-white/15 rounded-lg px-2 py-1 text-white"
          >
            {wholeSequence && <option value={exportDuration}>{exportDuration} sec</option>}
            {durationOptions.map((sec) => (
              <option key={sec} value={sec}>
                {sec} sec{timelineKeyframesCount >= 2 && sec === Math.round(timelineDuration) ? t('export.timelineOption') : ''}
              </option>
            ))}
          </select>
          <select
            aria-label={t('export.fps')}
            value={exportFps}
            onChange={(e) => setExportFps(Number(e.target.value))}
            disabled={busyKind !== null}
            className="bg-black border border-white/15 rounded-lg px-2 py-1 text-white"
          >
            <option value={24}>24 FPS</option>
            <option value={30}>30 FPS</option>
            <option value={60}>60 FPS</option>
          </select>
        </div>
      </div>

      {sequence && (
        <div className="space-y-1">
          <label className="inline-flex items-center gap-2 text-[11px] font-mono text-white/80 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={wholeSequence}
              onChange={(e) => setWholeSequence?.(e.target.checked)}
              disabled={busyKind !== null}
              className="accent-sky-400"
            />
            <span>{t('sequence.exportAll', { count: sequence.count, seconds: sequence.seconds.toFixed(1) })}</span>
          </label>
          {wholeSequence && <p className="text-[11px] text-white/75">{t('sequence.exportHint')}</p>}
        </div>
      )}

      <div className="space-y-1">
        <label className="inline-flex items-center gap-2 text-[11px] font-mono text-white/80 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={transparent}
            onChange={(e) => setTransparent(e.target.checked)}
            disabled={busyKind !== null}
            aria-describedby={transparentHelpId}
            className="accent-sky-400"
          />
          <span>{t('export.transparent')}</span>
        </label>
        <p id={transparentHelpId} className="text-[11px] text-white/55">
          {transparent
            ? t('export.transparentOn')
            : t('export.transparentOff')}
        </p>
      </div>

      {busyKind ? (
        <OfflineProgress busyKind={busyKind} encoderLoading={encoderLoading} progress={progress} onCancel={onCancel} />
      ) : (
        <OfflineButtons
          transparent={transparent}
          transparentHelpId={transparentHelpId}
          showWebmAlpha={showWebmAlpha}
          webmAlpha={webmAlpha}
          webmHelpId={webmHelpId}
          hasPngZip={hasPngZip}
          exportDuration={exportDuration}
          exportFps={exportFps}
          onRun={onRun}
        />
      )}

      {showWebmAlpha && webmAlpha === 'unsupported' && !busyKind && (
        <p id={webmHelpId} className="text-[11px] text-amber-200/80">
          {t('export.webmAlphaUnsupported')}
        </p>
      )}

      {exportError && (
        <p role="alert" className="text-[11px] font-mono text-red-300 bg-red-500/10 border border-red-400/30 rounded-lg px-3 py-2">
          {exportError}
        </p>
      )}
    </div>
  );
};
