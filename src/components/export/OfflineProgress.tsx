import React from 'react';
import { Loader2 } from 'lucide-react';
import { useI18n } from '../../i18n/i18n';
import type { OfflineExportKind } from './types';

interface OfflineProgressProps {
  busyKind: OfflineExportKind;
  encoderLoading: boolean;
  progress: number;
  onCancel: () => void;
}

/** Progress bar + cancel button shown while an offline export (MP4 / GIF / ZIP / WebM) runs. */
export const OfflineProgress: React.FC<OfflineProgressProps> = ({ busyKind, encoderLoading, progress, onCancel }) => {
  const { t } = useI18n();
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs font-mono text-sky-200">
        <span className="flex items-center gap-2">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
          <span>
            {encoderLoading
              ? t('export.loadingEncoder', { kind: busyKind.toUpperCase() })
              : t('export.rendering', { kind: busyKind === 'zip' ? 'PNG SEQUENCE ZIP' : busyKind === 'webm' ? 'WEBM ALPHA' : busyKind.toUpperCase(), percent: Math.round(progress) })}
          </span>
        </span>
        <button
          type="button"
          onClick={() => onCancel()}
          autoFocus
          className="px-2 py-0.5 rounded bg-red-500/20 border border-red-400/40 text-red-200 text-[11px]"
        >
          {t('export.cancel')}
        </button>
      </div>
      <div
        role="progressbar"
        aria-label={t('export.progress', { kind: busyKind.toUpperCase() })}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress)}
        aria-valuetext={`${Math.round(progress)}%`}
        className="h-2 rounded-full bg-black border border-white/10 overflow-hidden"
      >
        <div
          className="h-full bg-gradient-to-r from-blue-500 via-sky-400 to-purple-500 transition-all duration-100"
          style={{ width: `${Math.round(progress)}%` }}
        />
      </div>
    </div>
  );
};
