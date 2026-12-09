import React from 'react';
import { Download, Terminal } from 'lucide-react';
import { useI18n } from '../../i18n/i18n';
import { runAsync } from '../../utils/asyncHandler';

interface AnsiActionsProps {
  ansiCols: number;
  ansiRows: number;
  ansiIncludeBg: boolean;
  ansiDuration: number;
  ansiFps: number;
  onDownloadAnsiFrame?: (cols: number, rows: number, includeBg: boolean) => void;
  onRunAnimation: () => Promise<void>;
}

/** Idle state of the ANSI card: single frame (.ans) and animation (.sh) buttons. */
export const AnsiActions: React.FC<AnsiActionsProps> = ({
  ansiCols,
  ansiRows,
  ansiIncludeBg,
  ansiDuration,
  ansiFps,
  onDownloadAnsiFrame,
  onRunAnimation,
}) => {
  const { t } = useI18n();
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
      <button
        type="button"
        onClick={() => onDownloadAnsiFrame?.(ansiCols, ansiRows, ansiIncludeBg)}
        className="py-2.5 px-4 rounded-xl bg-white text-black hover:bg-emerald-100 text-xs font-semibold flex items-center justify-center gap-2"
      >
        <Download className="w-3.5 h-3.5" />
        <span>{t('export.ansiFrame')}</span>
      </button>
      <button
        type="button"
        onClick={() => runAsync(onRunAnimation(), 'export ansi')}
        className="py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-sky-600 hover:opacity-90 text-white text-xs font-semibold flex items-center justify-center gap-2"
      >
        <Terminal className="w-3.5 h-3.5" />
        <span>{t('export.ansiAnim', { seconds: ansiDuration, fps: ansiFps })}</span>
      </button>
    </div>
  );
};
