import React from 'react';
import { Box, Code2, FileCode, FileJson, Film, MonitorSmartphone, Terminal } from 'lucide-react';
import { useI18n } from '../../i18n/i18n';
import { handleRovingKeyDown } from '../ui/roving';
import type { ExportTab } from './types';

interface ExportTabListProps {
  tab: ExportTab;
  setTab: (tab: ExportTab) => void;
}

/** Roving-tabindex tab strip of the export dialog. */
export const ExportTabList: React.FC<ExportTabListProps> = ({ tab, setTab }) => {
  const { t } = useI18n();
  return (
    <div
      role="tablist"
      aria-label={t('export.formats')}
      onKeyDown={(e) => handleRovingKeyDown(e, { selector: '[role="tab"]', activate: true })}
      className="px-5 pt-3 flex flex-wrap gap-1.5 border-b border-white/10 pb-3"
    >
      {[
        { id: 'media' as ExportTab, label: 'MP4 / GIF / ZIP / PNG', icon: <Film className="w-3.5 h-3.5" /> },
        { id: 'wallpaper' as ExportTab, label: t('export.tabWallpaper'), icon: <MonitorSmartphone className="w-3.5 h-3.5" /> },
        { id: 'terminal' as ExportTab, label: 'ANSI 24-Bit (.ans / .sh)', icon: <Terminal className="w-3.5 h-3.5" /> },
        { id: 'embed' as ExportTab, label: '<glyph-embed>', icon: <Box className="w-3.5 h-3.5" /> },
        { id: 'react' as ExportTab, label: 'React (.jsx)', icon: <Code2 className="w-3.5 h-3.5" /> },
        { id: 'html' as ExportTab, label: 'HTML', icon: <FileCode className="w-3.5 h-3.5" /> },
        { id: 'json' as ExportTab, label: t('export.tabProject'), icon: <FileJson className="w-3.5 h-3.5" /> },
      ].map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          id={`export-tab-${item.id}`}
          aria-selected={tab === item.id}
          aria-controls="export-tabpanel"
          tabIndex={tab === item.id ? 0 : -1}
          onClick={() => setTab(item.id)}
          className={`px-2.5 py-1.5 rounded-lg text-xs font-medium flex items-center gap-1.5 border transition-colors ${
            tab === item.id
              ? 'bg-sky-500/20 border-sky-400/50 text-white'
              : 'bg-white/[0.03] border-white/10 text-white/60 hover:text-white'
          }`}
        >
          {item.icon}
          <span>{item.label}</span>
        </button>
      ))}
    </div>
  );
};
