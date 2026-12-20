import React from 'react';
import { useI18n } from '../../i18n/i18n';
import type { ExportLoad } from '../../perf/exportLoad';

interface HeavyExportNoticeProps {
  load: ExportLoad;
  onConfirm: () => void;
  onDismiss: () => void;
}

/** TD-049 c: asks for a confirmation before an export that may exhaust memory or run for minutes. */
export const HeavyExportNotice: React.FC<HeavyExportNoticeProps> = ({ load, onConfirm, onDismiss }) => {
  const { t } = useI18n();
  return (
    <div
      role="alert"
      data-testid="heavy-export-notice"
      className="mx-5 mt-3 rounded-xl border border-amber-400/40 bg-amber-950/30 p-3 text-xs text-amber-100 space-y-2"
    >
      <p>
        {t('export.heavyWarning', {
          frames: load.frames,
          memory: load.memoryMb,
          minutes: Math.max(1, Math.round(load.seconds / 60)),
        })}
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onConfirm}
          className="px-3 py-1.5 rounded-lg bg-amber-500/25 hover:bg-amber-500/40 border border-amber-400/40"
        >
          {t('export.heavyContinue')}
        </button>
        <button
          type="button"
          onClick={onDismiss}
          className="px-3 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/15"
        >
          {t('export.heavyBack')}
        </button>
      </div>
    </div>
  );
};
