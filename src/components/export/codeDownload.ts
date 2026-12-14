import type { ExportTab } from './types';

export interface CodeDownload {
  filename: string;
  mime: string;
}

type CodeTabId = Exclude<ExportTab, 'media' | 'wallpaper' | 'terminal'>;

const HTML_MIME = 'text/html;charset=utf-8';

const CODE_DOWNLOADS: Record<CodeTabId, (scene: string) => CodeDownload> = {
  react: (scene) => ({ filename: `GlyphArt_${scene}.jsx`, mime: 'text/javascript;charset=utf-8' }),
  html: (scene) => ({ filename: `glyphart_${scene}.html`, mime: HTML_MIME }),
  embed: (scene) => ({ filename: `glyphart_embed_${scene}.html`, mime: HTML_MIME }),
  json: (scene) => ({ filename: `glyphart_preset_${scene}.json`, mime: 'application/json;charset=utf-8' }),
};

/** File name and mime type for the "Scarica" button of a code tab; null for non-code tabs. */
export function describeCodeDownload(tab: ExportTab, scene: string): CodeDownload | null {
  return tab === 'media' || tab === 'wallpaper' || tab === 'terminal' ? null : CODE_DOWNLOADS[tab](scene);
}

export function triggerDownload(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
