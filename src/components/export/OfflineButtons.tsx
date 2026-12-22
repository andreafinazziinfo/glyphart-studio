import React from 'react';
import { Archive } from 'lucide-react';
import { useI18n } from '../../i18n/i18n';
import { runAsync } from '../../utils/asyncHandler';
import { TRANSPARENCY_SUPPORT } from '../../utils/transparentExport';
import type { OfflineExportKind, WebmAlphaStatus } from './types';

interface OfflineButtonsProps {
  transparent: boolean;
  transparentHelpId: string;
  showWebmAlpha: boolean;
  webmAlpha: WebmAlphaStatus;
  webmHelpId: string;
  hasPngZip: boolean;
  exportDuration: number;
  exportFps: number;
  onRun: (kind: OfflineExportKind) => Promise<void>;
}

/** Idle state of the offline export card: one button per format. */
export const OfflineButtons: React.FC<OfflineButtonsProps> = ({
  transparent,
  transparentHelpId,
  showWebmAlpha,
  webmAlpha,
  webmHelpId,
  hasPngZip,
  exportDuration,
  exportFps,
  onRun,
}) => {
  const { t } = useI18n();
  return (
    <div className={`grid grid-cols-1 gap-2 ${showWebmAlpha ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
      <button
        type="button"
        onClick={() => runAsync(onRun('mp4'), 'export mp4')}
        disabled={transparent}
        title={transparent ? TRANSPARENCY_SUPPORT.mp4.note : undefined}
        aria-describedby={transparent ? transparentHelpId : undefined}
        className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-blue-600 via-sky-500 to-purple-600 hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold shadow-[0_0_24px_rgba(56,189,248,0.28)]"
      >
        MP4 H.264 ({exportDuration}s · {exportFps}fps)
      </button>
      <button
        type="button"
        onClick={() => runAsync(onRun('gif'), 'export gif')}
        title={transparent ? TRANSPARENCY_SUPPORT.gif.note : undefined}
        className="py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-purple-400/40 text-white text-xs font-semibold"
      >
        {t('export.gifLabel', { seconds: String(exportDuration), fps: Math.min(exportFps, 24), alpha: transparent ? t('export.gifAlpha') : '' })}
      </button>
      {showWebmAlpha && (
        <button
          type="button"
          onClick={() => runAsync(onRun('webm'), 'export webm alpha')}
          disabled={webmAlpha === 'checking' || webmAlpha === 'unsupported'}
          title={webmAlpha === 'unsupported' ? t('export.webmAlphaUnsupported') : TRANSPARENCY_SUPPORT.webm.note}
          aria-describedby={webmAlpha === 'unsupported' ? webmHelpId : undefined}
          className="py-2.5 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-40 disabled:cursor-not-allowed border border-emerald-400/45 text-emerald-100 text-xs font-semibold"
        >
          {webmAlpha === 'checking'
            ? t('export.webmChecking')
            : t('export.webmAlpha', { seconds: String(exportDuration), fps: exportFps })}
        </button>
      )}
      {hasPngZip && (
        <button
          type="button"
          onClick={() => runAsync(onRun('zip'), 'export zip')}
          className="py-2.5 px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/45 text-sky-100 text-xs font-semibold flex items-center justify-center gap-1.5"
        >
          <Archive className="w-3.5 h-3.5" />
          <span>PNG Seq .ZIP</span>
        </button>
      )}
    </div>
  );
};
