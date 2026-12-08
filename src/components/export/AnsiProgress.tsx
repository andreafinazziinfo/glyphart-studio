import React from 'react';
import { Loader2 } from 'lucide-react';
import { useI18n } from '../../i18n/i18n';

interface AnsiProgressProps {
  progress: number;
  onCancel: () => void;
}

/** Progress bar + cancel button shown while the ANSI animation (.sh) is generated. */
export const AnsiProgress: React.FC<AnsiProgressProps> = ({ progress, onCancel }) => {
  const { t } = useI18n();
  return (
    <div className="space-y-2 pt-1">
      <div className="flex items-center justify-between text-xs font-mono text-emerald-200">
        <span className="flex items-center gap-2">
          <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
          <span>{t('export.ansiGenerating', { percent: Math.round(progress) })}</span>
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
        aria-label={t('export.ansiProgress')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress)}
        aria-valuetext={`${Math.round(progress)}%`}
        className="h-2 rounded-full bg-black border border-white/10 overflow-hidden"
      >
        <div
          className="h-full bg-gradient-to-r from-emerald-500 to-sky-400 transition-all duration-100"
          style={{ width: `${Math.round(progress)}%` }}
        />
      </div>
    </div>
  );
};
