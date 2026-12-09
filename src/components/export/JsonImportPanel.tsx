import React, { useRef } from 'react';
import { FolderOpen, Save, Upload } from 'lucide-react';
import { useI18n } from '../../i18n/i18n';
import { runAsync } from '../../utils/asyncHandler';

interface JsonImportPanelProps {
  jsonInput: string;
  setJsonInput: (v: string) => void;
  jsonError: string | null;
  setJsonError: (v: string | null) => void;
  onApply: () => void;
  onClose: () => void;
  onSaveGlyphProject?: () => void;
  onLoadGlyphFile?: (file: File) => Promise<string | null>;
}

/** Project tab extras: load a .glyph file, download it, or paste JSON to import. */
export const JsonImportPanel: React.FC<JsonImportPanelProps> = ({
  jsonInput,
  setJsonInput,
  jsonError,
  setJsonError,
  onApply,
  onClose,
  onSaveGlyphProject,
  onLoadGlyphFile,
}) => {
  const { t } = useI18n();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  return (
    <div className="pt-3 border-t border-white/10 space-y-3">
      {onLoadGlyphFile && (
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept=".glyph,.json"
            className="hidden"
            onChange={(e) => runAsync((async () => {
              const file = e.target.files?.[0];
              e.target.value = '';
              if (!file) return;
              const err = await onLoadGlyphFile(file);
              if (err) setJsonError(err);
              else {
                setJsonError(null);
                onClose();
              }
            })(), 'loadGlyphFile')}
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="px-3.5 py-2 rounded-xl bg-sky-500/20 hover:bg-sky-500/30 border border-sky-400/40 text-xs font-mono text-sky-100 flex items-center gap-2"
          >
            <FolderOpen className="w-3.5 h-3.5 text-sky-300" />
            <span>{t('export.loadProject')}</span>
          </button>
          {onSaveGlyphProject && (
            <button
              type="button"
              onClick={onSaveGlyphProject}
              className="px-3.5 py-2 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/40 text-xs font-mono text-purple-100 flex items-center gap-2"
            >
              <Save className="w-3.5 h-3.5 text-purple-300" />
              <span>{t('export.downloadProject')}</span>
            </button>
          )}
        </div>
      )}

      <label htmlFor="export-json-input" className="text-xs text-white/75 flex items-center gap-1.5">
        <Upload className="w-3.5 h-3.5 text-purple-400" aria-hidden="true" />
        <span>{t('export.pasteLabel')}</span>
      </label>
      <textarea
        id="export-json-input"
        rows={3}
        value={jsonInput}
        onChange={(e) => setJsonInput(e.target.value)}
        placeholder={t('export.pastePlaceholder')}
        className="w-full p-2.5 rounded-lg bg-black border border-white/15 focus:border-sky-400 font-mono text-xs text-white focus:outline-none"
      />
      {jsonError && <p role="alert" className="text-xs text-red-400 font-mono">{jsonError}</p>}
      <button
        type="button"
        onClick={onApply}
        disabled={!jsonInput.trim()}
        className="px-4 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-xs font-medium text-white"
      >
        {t('export.apply')}
      </button>
    </div>
  );
};
