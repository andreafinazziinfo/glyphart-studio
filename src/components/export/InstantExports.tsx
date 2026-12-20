import React from 'react';
import { FileJson, FileText, Film, Image as ImageIcon, Layers } from 'lucide-react';
import { useI18n } from '../../i18n/i18n';
import type { ExportFrameOptions } from '../../utils/transparentExport';

interface InstantExportsProps {
  frameOptions: ExportFrameOptions | undefined;
  recording: boolean;
  recordSeconds: number;
  onToggleRecord: () => void;
  onDownloadPng: (options?: ExportFrameOptions) => void;
  onDownloadSvg: (options?: ExportFrameOptions) => void;
  onDownloadTxt: () => void;
  onDownloadCellGridJson?: () => void;
}

/** Instant exports: live recording, PNG, SVG and TXT (no progress, no cancel). */
export const InstantExports: React.FC<InstantExportsProps> = ({
  frameOptions,
  recording,
  recordSeconds,
  onToggleRecord,
  onDownloadPng,
  onDownloadSvg,
  onDownloadTxt,
  onDownloadCellGridJson,
}) => {
  const { t } = useI18n();
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 flex flex-col justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-white mb-1">
            <Film className="w-4 h-4 text-purple-400" />
            <span>{t('export.recTitle')}</span>
          </div>
          <p className="text-[11px] text-white/55">{t('export.recDesc')}</p>
        </div>
        <button
          type="button"
          onClick={onToggleRecord}
          className={`w-full py-2 px-3 rounded-lg text-xs font-mono font-medium ${
            recording
              ? 'bg-red-500/25 border border-red-400/60 text-red-200'
              : 'bg-white/10 hover:bg-white/15 border border-white/15 text-white'
          }`}
        >
          {recording ? t('export.recStop', { seconds: recordSeconds }) : t('export.recStart')}
        </button>
      </div>

      <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 flex flex-col justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-white mb-1">
            <ImageIcon className="w-4 h-4 text-sky-400" />
            <span>{t('export.pngTitle')}</span>
          </div>
          <p className="text-[11px] text-white/55">{t('export.pngDesc')}</p>
        </div>
        <button
          type="button"
          onClick={() => (frameOptions ? onDownloadPng(frameOptions) : onDownloadPng())}
          className="w-full py-2 px-3 rounded-lg bg-white text-black hover:bg-sky-100 text-xs font-semibold"
        >
          {t('export.pngDownload')}
        </button>
      </div>

      <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 flex flex-col justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-white mb-1">
            <Layers className="w-4 h-4 text-sky-300" />
            <span>{t('export.svgTitle')}</span>
          </div>
          <p className="text-[11px] text-white/55">{t('export.svgDesc')}</p>
        </div>
        <button
          type="button"
          onClick={() => (frameOptions ? onDownloadSvg(frameOptions) : onDownloadSvg())}
          className="w-full py-2 px-3 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-medium"
        >
          {t('export.svgDownload')}
        </button>
      </div>

      <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 flex flex-col justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-white mb-1">
            <FileText className="w-4 h-4 text-blue-300" />
            <span>{t('export.txtTitle')}</span>
          </div>
          <p className="text-[11px] text-white/55">{t('export.txtDesc')}</p>
        </div>
        <button
          type="button"
          onClick={onDownloadTxt}
          className="w-full py-2 px-3 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-medium"
        >
          {t('export.txtDownload')}
        </button>
      </div>

      {onDownloadCellGridJson && (
        <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 flex flex-col justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-semibold text-white mb-1">
              <FileJson className="w-4 h-4 text-emerald-300" />
              <span>{t('export.cellJsonTitle')}</span>
            </div>
            <p className="text-[11px] text-white/55">{t('export.cellJsonDesc')}</p>
          </div>
          <button
            type="button"
            onClick={onDownloadCellGridJson}
            className="w-full py-2 px-3 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-medium"
          >
            {t('export.cellJsonDownload')}
          </button>
        </div>
      )}
    </div>
  );
};
