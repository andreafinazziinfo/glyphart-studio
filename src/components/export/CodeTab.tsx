import React from 'react';
import { useI18n } from '../../i18n/i18n';
import type { StudioConfig } from '../../types/studio';
import { CodeToolbar } from './CodeToolbar';
import { EmbedTriggers } from './EmbedTriggers';
import { JsonImportPanel } from './JsonImportPanel';
import type { ExportTab } from './types';

type JsonImportProps = React.ComponentProps<typeof JsonImportPanel>;

interface CodeTabProps extends JsonImportProps {
  tab: Exclude<ExportTab, 'media' | 'terminal'>;
  config: StudioConfig;
  activeCode: string;
  copied: boolean;
  onCopy: () => Promise<void>;
  onDownload: () => void;
  onUpdateConfig?: (patch: Partial<StudioConfig>) => void;
}

/** React / HTML / <glyph-embed> / project JSON tabs: generated code, copy / download and import. */
export const CodeTab: React.FC<CodeTabProps> = ({
  tab,
  config,
  activeCode,
  copied,
  onCopy,
  onDownload,
  onUpdateConfig,
  ...json
}) => {
  const { t } = useI18n();
  const isCodeEmbedTab = tab === 'embed' || tab === 'react' || tab === 'html';
  return (
    <div className="space-y-3">
      {/* v4.0 Web Embed Pro Interactive Trigger Toggles */}
      {isCodeEmbedTab && onUpdateConfig && <EmbedTriggers config={config} onUpdateConfig={onUpdateConfig} />}

      <CodeToolbar tab={tab} copied={copied} onCopy={onCopy} onDownload={onDownload} />

      <pre
        tabIndex={0}
        aria-label={t('export.code')}
        className="p-4 rounded-xl bg-black border border-white/10 font-mono text-[11px] text-sky-100/85 overflow-x-auto max-h-64 studio-scroll"
      >
        {activeCode}
      </pre>

      {tab === 'json' && <JsonImportPanel {...json} />}
    </div>
  );
};
