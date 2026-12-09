import React from 'react';
import { Check, Download, Link2, Save, X } from 'lucide-react';
import { useI18n } from '../../i18n/i18n';
import { runAsync } from '../../utils/asyncHandler';

interface ExportHeaderProps {
  titleId: string;
  busy: boolean;
  copiedLink: boolean;
  onCopyLink: () => Promise<void>;
  onSaveGlyphProject?: () => void;
  onClose: () => void;
}

/** Dialog title row: save .glyph, copy share link and close. */
export const ExportHeader: React.FC<ExportHeaderProps> = ({
  titleId,
  busy,
  copiedLink,
  onCopyLink,
  onSaveGlyphProject,
  onClose,
}) => {
  const { t } = useI18n();
  return (
    <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
      <div>
        <h2 id={titleId} className="text-sm font-semibold text-white flex items-center gap-2">
          <Download className="w-4 h-4 text-sky-400" />
          <span>{t('export.title')}</span>
        </h2>
        <p className="text-[11px] font-mono text-glyph-muted mt-0.5">
          {t('export.subtitle')}
        </p>
      </div>
      <div className="flex items-center gap-2">
        {onSaveGlyphProject && (
          <button
            type="button"
            onClick={onSaveGlyphProject}
            className="px-2.5 py-1.5 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 border border-purple-400/35 text-[11px] font-mono text-purple-200 flex items-center gap-1.5"
            title={t('export.saveGlyphTitle')}
          >
            <Save className="w-3.5 h-3.5" />
            <span>{t('export.saveGlyph')}</span>
          </button>
        )}
        <button
          type="button"
          onClick={() => runAsync(onCopyLink(), 'copyShareLink')}
          className="px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-[11px] font-mono text-sky-200 flex items-center gap-1.5"
        >
          {copiedLink ? <Check className="w-3.5 h-3.5 text-sky-300" /> : <Link2 className="w-3.5 h-3.5" />}
          <span>{copiedLink ? t('export.linkCopied') : t('export.copyLink')}</span>
        </button>
        <button
          type="button"
          onClick={onClose}
          disabled={busy}
          aria-label={t('export.close')}
          title={t('export.closeShort')}
          className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-40 text-white/60 hover:text-white"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
};
