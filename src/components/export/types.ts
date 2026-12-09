import type { WebmAlphaCodec } from '../../utils/transparentExport';

export type ExportTab = 'media' | 'terminal' | 'embed' | 'react' | 'html' | 'json';
export type OfflineExportKind = 'mp4' | 'gif' | 'zip' | 'webm' | 'ansi';
export type WebmAlphaStatus = 'checking' | WebmAlphaCodec | 'unsupported';
