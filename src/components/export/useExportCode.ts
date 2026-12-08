import { useMemo } from 'react';
import type { StudioConfig } from '../../types/studio';
import {
  generateHtmlExport,
  generateReactExport,
  generateWebComponentEmbed,
} from '../../utils/codeExporter';
import type { ExportTab } from './types';

export interface ExportCode {
  reactCode: string;
  htmlCode: string;
  embedCode: string;
  jsonCode: string;
  /** The code shown for the active tab (the project JSON for every non-code tab). */
  activeCode: string;
}

/** Generated code per tab; only the visible tab is generated. */
export function useExportCode(open: boolean, tab: ExportTab, config: StudioConfig): ExportCode {
  const reactCode = useMemo(() => (open && tab === 'react' ? generateReactExport(config) : ''), [open, tab, config]);
  const htmlCode = useMemo(() => (open && tab === 'html' ? generateHtmlExport(config) : ''), [open, tab, config]);
  const embedCode = useMemo(
    () => (open && tab === 'embed' ? generateWebComponentEmbed(config) : ''),
    [open, tab, config]
  );
  const jsonCode = useMemo(() => JSON.stringify(config, null, 2), [config]);
  const byTab: Partial<Record<ExportTab, string>> = { react: reactCode, html: htmlCode, embed: embedCode };
  return { reactCode, htmlCode, embedCode, jsonCode, activeCode: byTab[tab] ?? jsonCode };
}
