import { useRef } from 'react';
import { Upload } from 'lucide-react';
import { useI18n } from '../../i18n/i18n';
import { IMPORT_ACCEPT } from './import';
import type { PaintImport } from './usePaintImport';

/** Header button + hidden file input that feeds `usePaintImport`. */
export function PaintImportButton({ importer }: { importer: PaintImport }) {
  const { t } = useI18n();
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept={IMPORT_ACCEPT}
        className="hidden"
        data-testid="paint-import-input"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void importer.importFile(file);
        }}
      />
      <button
        type="button"
        onClick={() => inputRef.current?.click()}
        className="px-2 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/10 border border-white/10 font-mono text-[10px] text-white/80 hover:text-white flex items-center gap-1 transition-colors"
        title={t('paint.importHint')}
      >
        <Upload className="w-3 h-3 text-sky-300" />
        <span>{t('paint.import')}</span>
      </button>
    </>
  );
}
