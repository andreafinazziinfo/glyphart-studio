import React from 'react';
import { Check, Copy, Download } from 'lucide-react';
import { useI18n } from '../../i18n/i18n';
import { runAsync } from '../../utils/asyncHandler';
import type { ExportTab } from './types';

interface CodeToolbarProps {
  tab: ExportTab;
  copied: boolean;
  onCopy: () => Promise<void>;
  onDownload: () => void;
}

/** Description of the active code tab plus the Copy / Download buttons. */
export const CodeToolbar: React.FC<CodeToolbarProps> = ({ tab, copied, onCopy, onDownload }) => {
  const { t } = useI18n();
  return (
    <div className="flex items-center justify-between gap-2">
      <span className="text-xs text-white/65">
        {tab === 'embed' &&
          t('export.embedDesc')}
        {tab === 'react' &&
          t('export.reactDesc')}
        {tab === 'html' &&
          t('export.htmlDesc')}
        {tab === 'json' &&
          t('export.jsonDesc')}
      </span>
      <div className="flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={() => runAsync(onCopy(), 'copyCode')}
          className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-medium text-white flex items-center gap-1.5"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-sky-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>{copied ? t('export.copied') : t('export.copy')}</span>
        </button>
        <button
          type="button"
          onClick={onDownload}
          className="px-3 py-1.5 rounded-lg bg-white text-black hover:bg-sky-100 text-xs font-medium flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" />
          <span>{t('export.download')}</span>
        </button>
      </div>
    </div>
  );
};
