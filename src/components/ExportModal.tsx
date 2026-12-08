import React, { useEffect, useId, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import {
  Archive,
  Box,
  Check,
  Code2,
  Copy,
  Download,
  FileCode,
  FileJson,
  FileText,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Layers,
  Link2,
  Loader2,
  Save,
  Sparkles,
  Terminal,
  Upload,
  X,
} from 'lucide-react';
import { encodeConfigToHash } from '../data/presets';
import { Modal } from './ui/Modal';
import { StudioConfig } from '../types/studio';
import {
  generateHtmlExport,
  generateReactExport,
  generateWebComponentEmbed,
} from '../utils/codeExporter';
import { logger } from '../utils/logger';
import { runAsync } from '../utils/asyncHandler';
import { gifencModule, mediabunnyModule } from '../utils/exportCodecs';
import { handleRovingKeyDown } from './ui/roving';
import {
  probeWebmAlphaCodec,
  TRANSPARENCY_SUPPORT,
  type ExportFrameOptions,
  type WebmAlphaCodec,
} from '../utils/transparentExport';

const log = logger.scope('export');

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  config: StudioConfig;
  timelineKeyframesCount?: number;
  timelineDuration?: number;
  onUpdateConfig?: (patch: Partial<StudioConfig>) => void;
  onImportJson: (rawOrPartial: string | Partial<StudioConfig>) => string | null;
  onSaveGlyphProject?: () => void;
  onLoadGlyphFile?: (file: File) => Promise<string | null>;
  onDownloadPng: (options?: ExportFrameOptions) => void;
  onDownloadSvg: (options?: ExportFrameOptions) => void;
  onDownloadTxt: () => void;
  onExportMp4: (
    durationSec: number,
    fps: number,
    onProgress: (pct: number) => void,
    signal: AbortSignal
  ) => Promise<void>;
  onExportGif: (
    durationSec: number,
    fps: number,
    onProgress: (pct: number) => void,
    signal: AbortSignal,
    options?: ExportFrameOptions
  ) => Promise<void>;
  onExportPngZip?: (
    durationSec: number,
    fps: number,
    onProgress: (pct: number) => void,
    signal: AbortSignal,
    options?: ExportFrameOptions
  ) => Promise<void>;
  /** WebM VP9/VP8 with an alpha channel (ADR-011); the button only shows with "Sfondo trasparente". */
  onExportWebmAlpha?: (
    durationSec: number,
    fps: number,
    onProgress: (pct: number) => void,
    signal: AbortSignal
  ) => Promise<void>;
  onDownloadAnsiFrame?: (cols: number, rows: number, includeBg: boolean) => void;
  onDownloadAnsiScript?: (
    durationSec: number,
    fps: number,
    cols: number,
    rows: number,
    includeBg: boolean,
    onProgress?: (pct: number) => void,
    signal?: AbortSignal
  ) => Promise<void> | void;
  recording: boolean;
  recordSeconds: number;
  onToggleRecord: () => void;
}

type ExportTab = 'media' | 'terminal' | 'embed' | 'react' | 'html' | 'json';
type OfflineExportKind = 'mp4' | 'gif' | 'zip' | 'webm' | 'ansi';
type WebmAlphaStatus = 'checking' | WebmAlphaCodec | 'unsupported';

const WEBM_ALPHA_UNSUPPORTED_IT =
  'WebM con alpha non disponibile: questo browser non codifica VP9/VP8 con WebCodecs. Usa PNG Seq .ZIP o GIF.';

function triggerDownload(content: string, filename: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  onClose,
  config,
  timelineKeyframesCount = 0,
  timelineDuration = 8,
  onUpdateConfig,
  onImportJson,
  onSaveGlyphProject,
  onLoadGlyphFile,
  onDownloadPng,
  onDownloadSvg,
  onDownloadTxt,
  onExportMp4,
  onExportGif,
  onExportPngZip,
  onExportWebmAlpha,
  onDownloadAnsiFrame,
  onDownloadAnsiScript,
  recording,
  recordSeconds,
  onToggleRecord,
}) => {
  const [tab, setTab] = useState<ExportTab>('media');
  const [copied, setCopied] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [jsonInput, setJsonInput] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);

  const [exportDuration, setExportDuration] = useState<number>(4);
  const [exportFps, setExportFps] = useState<number>(30);
  const [busyKind, setBusyKind] = useState<OfflineExportKind | null>(null);
  // "Sfondo trasparente" (ADR-011): opt-in, off by default so every export stays as before.
  const [transparent, setTransparent] = useState(false);
  const [webmAlpha, setWebmAlpha] = useState<WebmAlphaStatus>('checking');
  const frameOptions: ExportFrameOptions | undefined = transparent ? { transparent: true } : undefined;
  const [progress, setProgress] = useState<number>(0);
  const [exportError, setExportError] = useState<string | null>(null);
  /** Text of the always-mounted polite live region (start / 25% steps / done / cancelled). */
  const [announcement, setAnnouncement] = useState('');
  // On-demand encoder chunk (ADR-009): shown instead of "0%" while it downloads.
  const mediabunnyStatus = useSyncExternalStore(mediabunnyModule.subscribe, mediabunnyModule.getStatus);
  const gifencStatus = useSyncExternalStore(gifencModule.subscribe, gifencModule.getStatus);
  const encoderLoading =
    ((busyKind === 'mp4' || busyKind === 'webm') && mediabunnyStatus === 'loading') ||
    (busyKind === 'gif' && gifencStatus === 'loading');
  const abortRef = useRef<AbortController | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // ANSI Terminal export settings
  const [ansiCols, setAnsiCols] = useState<number>(100);
  const [ansiRows, setAnsiRows] = useState<number>(40);
  const [ansiBgOverride, setAnsiBgOverride] = useState<boolean | null>(null);
  const ansiIncludeBg = ansiBgOverride ?? config.ansiBg;
  const [ansiDuration, setAnsiDuration] = useState<number>(3);
  const [ansiFps, setAnsiFps] = useState<number>(15);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && busyKind === null) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busyKind, onClose]);

  // Screen readers hear progress in 25% steps, not on every frame.
  const progressBucket = Math.min(100, Math.floor(progress / 25) * 25);
  const liveText =
    busyKind && progressBucket > 0 ? `Esportazione ${busyKind.toUpperCase()} in corso: ${progressBucket}%` : announcement;

  // The "Annulla" button that held focus unmounts when a job ends: keep focus inside the dialog.
  const wasBusyRef = useRef(false);
  useEffect(() => {
    if (wasBusyRef.current && busyKind === null) document.getElementById('export-tabpanel')?.focus({ preventScroll: true });
    wasBusyRef.current = busyKind !== null;
  }, [busyKind]);

  // Feature-detect VP9/VP8 alpha encoding only once transparency is requested (native probe, no chunk download).
  const needsWebmProbe = open && transparent && Boolean(onExportWebmAlpha) && webmAlpha === 'checking';
  useEffect(() => {
    if (!needsWebmProbe) return;
    let cancelled = false;
    runAsync(
      probeWebmAlphaCodec().then((codec) => {
        if (!cancelled) setWebmAlpha(codec ?? 'unsupported');
      }),
      'probe webm alpha'
    );
    return () => {
      cancelled = true;
    };
  }, [needsWebmProbe]);

  const reactCode = useMemo(
    () => (open && tab === 'react' ? generateReactExport(config) : ''),
    [open, tab, config]
  );
  const htmlCode = useMemo(
    () => (open && tab === 'html' ? generateHtmlExport(config) : ''),
    [open, tab, config]
  );
  const embedCode = useMemo(
    () => (open && tab === 'embed' ? generateWebComponentEmbed(config) : ''),
    [open, tab, config]
  );
  const jsonCode = useMemo(() => JSON.stringify(config, null, 2), [config]);

  const titleId = useId();
  const transparentHelpId = useId();
  const webmHelpId = useId();
  const showWebmAlpha = transparent && Boolean(onExportWebmAlpha);

  if (!open) return null;

  const activeCode =
    tab === 'react'
      ? reactCode
      : tab === 'html'
      ? htmlCode
      : tab === 'embed'
      ? embedCode
      : jsonCode;

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(activeCode);
    } catch (err) {
      // Async Clipboard API denied/unavailable: fall back to the legacy execCommand path below.
      log.debug('navigator.clipboard unavailable, using execCommand fallback', err);
      const ta = document.createElement('textarea');
      ta.value = activeCode;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const handleCopyShareLink = async () => {
    const hash = encodeConfigToHash(config);
    const shareUrl = `${window.location.origin}${window.location.pathname}#preset=${hash}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
    } catch (err) {
      log.warn('Copying share link to clipboard failed', err);
      setExportError('Copia negli appunti non riuscita: il link di condivisione è comunque nella barra degli indirizzi.');
    }
    window.history.replaceState(null, '', `#preset=${hash}`);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleDownloadCode = () => {
    if (tab === 'react') {
      triggerDownload(reactCode, `GlyphArt_${config.scene}.jsx`, 'text/javascript;charset=utf-8');
    } else if (tab === 'html') {
      triggerDownload(htmlCode, `glyphart_${config.scene}.html`, 'text/html;charset=utf-8');
    } else if (tab === 'embed') {
      triggerDownload(
        embedCode,
        `glyphart_embed_${config.scene}.html`,
        'text/html;charset=utf-8'
      );
    } else if (tab === 'json') {
      triggerDownload(jsonCode, `glyphart_preset_${config.scene}.json`, 'application/json;charset=utf-8');
    }
  };

  const handleApplyJson = () => {
    const errMsg = onImportJson(jsonInput);
    if (errMsg) {
      setJsonError(errMsg);
    } else {
      setJsonError(null);
      setJsonInput('');
      onClose();
    }
  };

  const runOfflineExport = async (kind: OfflineExportKind) => {
    setExportError(null);
    setBusyKind(kind);
    setProgress(0);
    setAnnouncement(`Esportazione ${kind.toUpperCase()} avviata`);
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      if (kind === 'mp4') {
        await onExportMp4(exportDuration, exportFps, setProgress, controller.signal);
      } else if (kind === 'gif') {
        // Opaque exports keep the exact pre-ADR-011 call; options are passed only when opted in.
        const gifArgs = [exportDuration, Math.min(exportFps, 24), setProgress, controller.signal] as const;
        await (frameOptions ? onExportGif(...gifArgs, frameOptions) : onExportGif(...gifArgs));
      } else if (kind === 'zip' && onExportPngZip) {
        const zipArgs = [exportDuration, Math.min(exportFps, 30), setProgress, controller.signal] as const;
        await (frameOptions ? onExportPngZip(...zipArgs, frameOptions) : onExportPngZip(...zipArgs));
      } else if (kind === 'webm' && onExportWebmAlpha) {
        await onExportWebmAlpha(exportDuration, exportFps, setProgress, controller.signal);
      } else if (kind === 'ansi' && onDownloadAnsiScript) {
        await onDownloadAnsiScript(
          ansiDuration,
          ansiFps,
          ansiCols,
          ansiRows,
          ansiIncludeBg,
          setProgress,
          controller.signal
        );
      }
      setAnnouncement(`Esportazione ${kind.toUpperCase()} completata`);
    } catch (err) {
      if ((err as Error)?.name !== 'AbortError') {
        log.error('Export failed', err);
        setExportError(err instanceof Error ? err.message : 'Errore durante la esportazione');
        setAnnouncement('');
      } else {
        setAnnouncement(`Esportazione ${kind.toUpperCase()} annullata`);
      }
    } finally {
      setBusyKind(null);
      setProgress(0);
      abortRef.current = null;
    }
  };

  const isCodeEmbedTab = tab === 'embed' || tab === 'react' || tab === 'html';
  const durationOptions = Array.from(
    new Set([2, 4, 6, 8, 12, Math.round(timelineDuration)])
  ).sort((a, b) => a - b);

  return (
    <Modal
      open
      onClose={onClose}
      dismissible={busyKind === null}
      labelledBy={titleId}
      fallbackFocusSelector="#hdr-export"
      overlayClassName="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85"
      panelClassName="w-full max-w-3xl max-h-[88vh] rounded-2xl bg-[#090b12] border border-sky-400/25 shadow-[0_24px_80px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden"
    >
      <>
        <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {liveText}
        </div>
        {/* Header */}
        <div className="px-5 py-4 border-b border-white/10 flex items-center justify-between gap-3">
          <div>
            <h2 id={titleId} className="text-sm font-semibold text-white flex items-center gap-2">
              <Download className="w-4 h-4 text-sky-400" />
              <span>Broadcast & Pro Export Center — GlyphArt Studio v6.0</span>
            </h2>
            <p className="text-[11px] font-mono text-glyph-muted mt-0.5">
              MP4 H.264, GIF, PNG Sequence ZIP, Progetto .glyph, ANSI 24-Bit (.ans/.sh) e &lt;glyph-embed&gt;.
            </p>
          </div>
          <div className="flex items-center gap-2">
            {onSaveGlyphProject && (
              <button
                type="button"
                onClick={onSaveGlyphProject}
                className="px-2.5 py-1.5 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 border border-purple-400/35 text-[11px] font-mono text-purple-200 flex items-center gap-1.5"
                title="Salva intero progetto (.glyph) inclusi Timeline, 3D, Paint e Nodi"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Salva .glyph</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => runAsync(handleCopyShareLink(), 'copyShareLink')}
              className="px-2.5 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-[11px] font-mono text-sky-200 flex items-center gap-1.5"
            >
              {copiedLink ? <Check className="w-3.5 h-3.5 text-sky-300" /> : <Link2 className="w-3.5 h-3.5" />}
              <span>{copiedLink ? 'Link Copiato!' : 'Copia Link'}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              disabled={busyKind !== null}
              aria-label="Chiudi esportazione"
              title="Chiudi"
              className="p-1.5 rounded-lg bg-white/5 hover:bg-white/10 disabled:opacity-40 text-white/60 hover:text-white"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        <div
          role="tablist"
          aria-label="Formato di esportazione"
          onKeyDown={(e) => handleRovingKeyDown(e, { selector: '[role="tab"]', activate: true })}
          className="px-5 pt-3 flex flex-wrap gap-1.5 border-b border-white/10 pb-3"
        >
          {[
            { id: 'media' as ExportTab, label: 'MP4 / GIF / ZIP / PNG', icon: <Film className="w-3.5 h-3.5" /> },
            { id: 'terminal' as ExportTab, label: 'ANSI 24-Bit (.ans / .sh)', icon: <Terminal className="w-3.5 h-3.5" /> },
            { id: 'embed' as ExportTab, label: '<glyph-embed>', icon: <Box className="w-3.5 h-3.5" /> },
            { id: 'react' as ExportTab, label: 'React (.jsx)', icon: <Code2 className="w-3.5 h-3.5" /> },
            { id: 'html' as ExportTab, label: 'HTML', icon: <FileCode className="w-3.5 h-3.5" /> },
            { id: 'json' as ExportTab, label: 'Progetto .glyph / JSON', icon: <FileJson className="w-3.5 h-3.5" /> },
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

        {/* Body */}
        <div
          role="tabpanel"
          id="export-tabpanel"
          aria-labelledby={`export-tab-${tab}`}
          tabIndex={-1}
          className="focus:outline-none flex-1 overflow-y-auto studio-scroll p-5"
        >
          {tab === 'media' ? (
            <div className="space-y-4">
              {/* Broadcast Offline MP4 / GIF / PNG Sequence ZIP Section */}
              <div className="p-4 rounded-xl bg-gradient-to-br from-blue-950/35 via-[#0b0d16] to-purple-950/35 border border-sky-400/30 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-white flex flex-wrap items-center gap-2">
                      <span className="flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-sky-400" />
                        <span>Render Offline Frame-Accurate (Zero Frame Drop)</span>
                      </span>
                      {timelineKeyframesCount >= 2 && (
                        <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 font-mono text-[10px] text-emerald-200">
                          ✓ Timeline Baked ({timelineKeyframesCount} KF)
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-white/55 mt-0.5">
                      Esporta ogni fotogramma deterministicamente (includendo i keyframe Timeline): MP4 H.264, GIF o PNG Sequence .zip.
                    </p>
                  </div>
                  <div className="flex items-center gap-2 font-mono text-[11px]">
                    <select
                      aria-label="Durata esportazione"
                      value={exportDuration}
                      onChange={(e) => setExportDuration(Number(e.target.value))}
                      disabled={busyKind !== null}
                      className="bg-black border border-white/15 rounded-lg px-2 py-1 text-white"
                    >
                      {durationOptions.map((sec) => (
                        <option key={sec} value={sec}>
                          {sec} sec{timelineKeyframesCount >= 2 && sec === Math.round(timelineDuration) ? ' (Timeline)' : ''}
                        </option>
                      ))}
                    </select>
                    <select
                      aria-label="Fotogrammi al secondo"
                      value={exportFps}
                      onChange={(e) => setExportFps(Number(e.target.value))}
                      disabled={busyKind !== null}
                      className="bg-black border border-white/15 rounded-lg px-2 py-1 text-white"
                    >
                      <option value={24}>24 FPS</option>
                      <option value={30}>30 FPS</option>
                      <option value={60}>60 FPS</option>
                    </select>
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="inline-flex items-center gap-2 text-[11px] font-mono text-white/80 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={transparent}
                      onChange={(e) => setTransparent(e.target.checked)}
                      disabled={busyKind !== null}
                      aria-describedby={transparentHelpId}
                      className="accent-sky-400"
                    />
                    <span>Sfondo trasparente</span>
                  </label>
                  <p id={transparentHelpId} className="text-[11px] text-white/55">
                    {transparent
                      ? 'Lo sfondo diventa trasparente (alpha 0) in PNG, PNG Seq .ZIP, SVG, WebM con alpha e GIF (1 bit). MP4 non supporta la trasparenza.'
                      : 'PNG, PNG Seq .ZIP, SVG, WebM con alpha e GIF (1 bit) possono avere lo sfondo trasparente.'}
                  </p>
                </div>

                {busyKind ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-mono text-sky-200">
                      <span className="flex items-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-sky-400" />
                        <span>
                          {encoderLoading
                            ? `Caricamento codificatore ${busyKind.toUpperCase()}...`
                            : `Rendering ${busyKind === 'zip' ? 'PNG SEQUENCE ZIP' : busyKind === 'webm' ? 'WEBM ALPHA' : busyKind.toUpperCase()}... ${Math.round(progress)}%`}
                        </span>
                      </span>
                      <button
                        type="button"
                        onClick={() => abortRef.current?.abort()}
                        autoFocus
                        className="px-2 py-0.5 rounded bg-red-500/20 border border-red-400/40 text-red-200 text-[11px]"
                      >
                        Annulla
                      </button>
                    </div>
                    <div
                      role="progressbar"
                      aria-label={`Avanzamento esportazione ${busyKind.toUpperCase()}`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(progress)}
                      aria-valuetext={`${Math.round(progress)}%`}
                      className="h-2 rounded-full bg-black border border-white/10 overflow-hidden"
                    >
                      <div
                        className="h-full bg-gradient-to-r from-blue-500 via-sky-400 to-purple-500 transition-all duration-100"
                        style={{ width: `${Math.round(progress)}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className={`grid grid-cols-1 gap-2 ${showWebmAlpha ? 'sm:grid-cols-4' : 'sm:grid-cols-3'}`}>
                    <button
                      type="button"
                      onClick={() => runAsync(runOfflineExport('mp4'), 'export mp4')}
                      disabled={transparent}
                      title={transparent ? TRANSPARENCY_SUPPORT.mp4.note : undefined}
                      aria-describedby={transparent ? transparentHelpId : undefined}
                      className="py-2.5 px-3 rounded-xl bg-gradient-to-r from-blue-600 via-sky-500 to-purple-600 hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold shadow-[0_0_24px_rgba(56,189,248,0.28)]"
                    >
                      MP4 H.264 ({exportDuration}s · {exportFps}fps)
                    </button>
                    <button
                      type="button"
                      onClick={() => runAsync(runOfflineExport('gif'), 'export gif')}
                      title={transparent ? TRANSPARENCY_SUPPORT.gif.note : undefined}
                      className="py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-purple-400/40 text-white text-xs font-semibold"
                    >
                      GIF ({exportDuration}s · {Math.min(exportFps, 24)}fps{transparent ? ' · alpha 1 bit' : ''})
                    </button>
                    {showWebmAlpha && (
                      <button
                        type="button"
                        onClick={() => runAsync(runOfflineExport('webm'), 'export webm alpha')}
                        disabled={webmAlpha === 'checking' || webmAlpha === 'unsupported'}
                        title={webmAlpha === 'unsupported' ? WEBM_ALPHA_UNSUPPORTED_IT : TRANSPARENCY_SUPPORT.webm.note}
                        aria-describedby={webmAlpha === 'unsupported' ? webmHelpId : undefined}
                        className="py-2.5 px-3 rounded-xl bg-emerald-500/15 hover:bg-emerald-500/25 disabled:opacity-40 disabled:cursor-not-allowed border border-emerald-400/45 text-emerald-100 text-xs font-semibold"
                      >
                        {webmAlpha === 'checking'
                          ? 'WebM con alpha (verifica...)'
                          : `WebM con alpha (${exportDuration}s · ${exportFps}fps)`}
                      </button>
                    )}
                    {onExportPngZip && (
                      <button
                        type="button"
                        onClick={() => runAsync(runOfflineExport('zip'), 'export zip')}
                        className="py-2.5 px-3 rounded-xl bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/45 text-sky-100 text-xs font-semibold flex items-center justify-center gap-1.5"
                      >
                        <Archive className="w-3.5 h-3.5" />
                        <span>PNG Seq .ZIP</span>
                      </button>
                    )}
                  </div>
                )}

                {showWebmAlpha && webmAlpha === 'unsupported' && !busyKind && (
                  <p id={webmHelpId} className="text-[11px] text-amber-200/80">
                    {WEBM_ALPHA_UNSUPPORTED_IT}
                  </p>
                )}

                {exportError && (
                  <p role="alert" className="text-[11px] font-mono text-red-300 bg-red-500/10 border border-red-400/30 rounded-lg px-3 py-2">
                    {exportError}
                  </p>
                )}
              </div>

              {/* Instant Exports Grid */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-semibold text-white mb-1">
                      <Film className="w-4 h-4 text-purple-400" />
                      <span>Registrazione Live WebM (60 FPS)</span>
                    </div>
                    <p className="text-[11px] text-white/55">Registra in tempo reale mentre muovi camera e mouse.</p>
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
                    {recording ? `[■] Ferma & Scarica (${recordSeconds}s)` : '[●] Avvia REC Live'}
                  </button>
                </div>

                <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-semibold text-white mb-1">
                      <ImageIcon className="w-4 h-4 text-sky-400" />
                      <span>Snapshot PNG Alta Risoluzione</span>
                    </div>
                    <p className="text-[11px] text-white/55">Fotogramma nitido con Bloom, RGB Split e tutti i VFX.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => (frameOptions ? onDownloadPng(frameOptions) : onDownloadPng())}
                    className="w-full py-2 px-3 rounded-lg bg-white text-black hover:bg-sky-100 text-xs font-semibold"
                  >
                    Scarica PNG
                  </button>
                </div>

                <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-semibold text-white mb-1">
                      <Layers className="w-4 h-4 text-sky-300" />
                      <span>Frame Vettoriale SVG</span>
                    </div>
                    <p className="text-[11px] text-white/55">SVG scalabile con caratteri &lt;text&gt; colorati per stampa/web.</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => (frameOptions ? onDownloadSvg(frameOptions) : onDownloadSvg())}
                    className="w-full py-2 px-3 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-medium"
                  >
                    Scarica SVG
                  </button>
                </div>

                <div className="p-3.5 rounded-xl bg-white/[0.03] border border-white/10 flex flex-col justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2 text-xs font-semibold text-white mb-1">
                      <FileText className="w-4 h-4 text-blue-300" />
                      <span>Testo ASCII Puro (.txt)</span>
                    </div>
                    <p className="text-[11px] text-white/55">Pronto per README, terminale o banner CLI.</p>
                  </div>
                  <button
                    type="button"
                    onClick={onDownloadTxt}
                    className="w-full py-2 px-3 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-white text-xs font-medium"
                  >
                    Scarica .TXT
                  </button>
                </div>
              </div>
            </div>
          ) : tab === 'terminal' ? (
            <div className="space-y-4">
              <div className="p-4 rounded-xl bg-gradient-to-br from-emerald-950/30 via-[#0a0d12] to-sky-950/30 border border-emerald-400/25 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-white flex items-center gap-2">
                      <Terminal className="w-4 h-4 text-emerald-400" />
                      <span>Export Terminale ANSI 24-Bit TrueColor</span>
                    </div>
                    <p className="text-[11px] text-white/55 mt-0.5">
                      Genera codici escape RGB <code className="text-emerald-300">\x1b[38;2;R;G;Bm</code> riproducibili su macOS, Linux, iTerm2, Kitty, Warp e Windows Terminal.
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[11px] font-mono">
                  <label className="space-y-1">
                    <span className="text-white/55 block">Colonne</span>
                    <input
                      type="number"
                      min={40}
                      max={200}
                      value={ansiCols}
                      onChange={(e) => setAnsiCols(Math.max(40, Math.min(200, Number(e.target.value) || 100)))}
                      className="w-full bg-black border border-white/15 rounded-lg px-2 py-1.5 text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-white/55 block">Righe</span>
                    <input
                      type="number"
                      min={16}
                      max={80}
                      value={ansiRows}
                      onChange={(e) => setAnsiRows(Math.max(16, Math.min(80, Number(e.target.value) || 40)))}
                      className="w-full bg-black border border-white/15 rounded-lg px-2 py-1.5 text-white"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-white/55 block">Durata .sh</span>
                    <select
                      value={ansiDuration}
                      onChange={(e) => setAnsiDuration(Number(e.target.value))}
                      className="w-full bg-black border border-white/15 rounded-lg px-2 py-1.5 text-white"
                    >
                      <option value={2}>2 sec</option>
                      <option value={3}>3 sec</option>
                      <option value={5}>5 sec</option>
                    </select>
                  </label>
                  <label className="space-y-1">
                    <span className="text-white/55 block">FPS .sh</span>
                    <select
                      value={ansiFps}
                      onChange={(e) => setAnsiFps(Number(e.target.value))}
                      className="w-full bg-black border border-white/15 rounded-lg px-2 py-1.5 text-white"
                    >
                      <option value={10}>10 FPS</option>
                      <option value={15}>15 FPS</option>
                      <option value={24}>24 FPS</option>
                    </select>
                  </label>
                </div>

                <label className="flex items-center gap-2 text-xs text-white/80 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={ansiIncludeBg}
                    onChange={(e) => setAnsiBgOverride(e.target.checked)}
                    className="rounded border-white/20 bg-black"
                  />
                  <span>Includi colori di sfondo cella TrueColor (\x1b[48;2;...m)</span>
                </label>

                {busyKind === 'ansi' ? (
                  <div className="space-y-2 pt-1">
                    <div className="flex items-center justify-between text-xs font-mono text-emerald-200">
                      <span className="flex items-center gap-2">
                        <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-400" />
                        <span>Generazione script ANSI .SH... {Math.round(progress)}%</span>
                      </span>
                      <button
                        type="button"
                        onClick={() => abortRef.current?.abort()}
                        autoFocus
                        className="px-2 py-0.5 rounded bg-red-500/20 border border-red-400/40 text-red-200 text-[11px]"
                      >
                        Annulla
                      </button>
                    </div>
                    <div
                      role="progressbar"
                      aria-label={`Avanzamento esportazione ANSI`}
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={Math.round(progress)}
                      aria-valuetext={`${Math.round(progress)}%`}
                      className="h-2 rounded-full bg-black border border-white/10 overflow-hidden"
                    >
                      <div
                        className="h-full bg-gradient-to-r from-emerald-500 to-sky-400 transition-all duration-100"
                        style={{ width: `${Math.round(progress)}%` }}
                      />
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => onDownloadAnsiFrame?.(ansiCols, ansiRows, ansiIncludeBg)}
                      className="py-2.5 px-4 rounded-xl bg-white text-black hover:bg-emerald-100 text-xs font-semibold flex items-center justify-center gap-2"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Scarica Frame .ANS (cat frame.ans)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => runAsync(runOfflineExport('ansi'), 'export ansi')}
                      className="py-2.5 px-4 rounded-xl bg-gradient-to-r from-emerald-600 to-sky-600 hover:opacity-90 text-white text-xs font-semibold flex items-center justify-center gap-2"
                    >
                      <Terminal className="w-3.5 h-3.5" />
                      <span>Scarica Animazione .SH ({ansiDuration}s · {ansiFps}fps)</span>
                    </button>
                  </div>
                )}
              </div>

              <div className="p-3.5 rounded-xl bg-black border border-white/10 font-mono text-[11px] text-white/65 space-y-1.5">
                <div className="text-emerald-300 font-semibold"># Come riprodurre nel tuo terminale:</div>
                <div>$ cat glyphart_{config.scene}.ans</div>
                <div>$ bash glyphart_{config.scene}_anim.sh  <span className="text-glyph-muted"># Ctrl+C per uscire</span></div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {/* v4.0 Web Embed Pro Interactive Trigger Toggles */}
              {isCodeEmbedTab && onUpdateConfig && (
                <div className="p-3 rounded-xl bg-sky-500/[0.06] border border-sky-400/20 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <span className="font-mono text-sky-200 uppercase text-[10px]">
                    Web Embed Pro Triggers:
                  </span>
                  <div className="flex flex-wrap items-center gap-3">
                    <label className="flex items-center gap-1.5 text-white/85 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.embedAutoPause}
                        onChange={(e) => onUpdateConfig({ embedAutoPause: e.target.checked })}
                      />
                      <span>Auto-Pause Offscreen</span>
                    </label>
                    <label className="flex items-center gap-1.5 text-white/85 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.embedScrollReactive}
                        onChange={(e) => onUpdateConfig({ embedScrollReactive: e.target.checked })}
                      />
                      <span>Scroll Reactive</span>
                    </label>
                    <label className="flex items-center gap-1.5 text-white/85 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={config.embedHoverBoost}
                        onChange={(e) => onUpdateConfig({ embedHoverBoost: e.target.checked })}
                      />
                      <span>Hover Boost</span>
                    </label>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-2">
                <span className="text-xs text-white/65">
                  {tab === 'embed' &&
                    'Custom Element <glyph-embed> zero-dipendenze per Webflow, Framer, WordPress e siti statici (con variabili CSS/JS runtime).'}
                  {tab === 'react' &&
                    'Componente React single-file autonomo (include Multi-Style, Bloom, Trails, Auto-Pause, Scroll e Hover props).'}
                  {tab === 'html' &&
                    'File HTML singolo pronto da aprire in qualsiasi browser senza dipendenze.'}
                  {tab === 'json' &&
                    'Salva/carica un file di progetto completo (.glyph: Scene + Timeline + 3D + Paint + Nodi) o preset JSON.'}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => runAsync(handleCopy(), 'copyCode')}
                    className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-medium text-white flex items-center gap-1.5"
                  >
                    {copied ? <Check className="w-3.5 h-3.5 text-sky-400" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copied ? 'Copiato!' : 'Copia'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleDownloadCode}
                    className="px-3 py-1.5 rounded-lg bg-white text-black hover:bg-sky-100 text-xs font-medium flex items-center gap-1.5"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Scarica</span>
                  </button>
                </div>
              </div>

              <pre
                tabIndex={0}
                aria-label="Codice generato"
                className="p-4 rounded-xl bg-black border border-white/10 font-mono text-[11px] text-sky-100/85 overflow-x-auto max-h-64 studio-scroll"
              >
                {activeCode}
              </pre>

              {tab === 'json' && (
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
                        <span>Carica File Progetto (.glyph / .json)</span>
                      </button>
                      {onSaveGlyphProject && (
                        <button
                          type="button"
                          onClick={onSaveGlyphProject}
                          className="px-3.5 py-2 rounded-xl bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/40 text-xs font-mono text-purple-100 flex items-center gap-2"
                        >
                          <Save className="w-3.5 h-3.5 text-purple-300" />
                          <span>Scarica Progetto Completo (.glyph)</span>
                        </button>
                      )}
                    </div>
                  )}

                  <label htmlFor="export-json-input" className="text-xs text-white/75 flex items-center gap-1.5">
                    <Upload className="w-3.5 h-3.5 text-purple-400" aria-hidden="true" />
                    <span>Oppure incolla JSON / .glyph</span>
                  </label>
                  <textarea
                    id="export-json-input"
                    rows={3}
                    value={jsonInput}
                    onChange={(e) => setJsonInput(e.target.value)}
                    placeholder="Incolla qui un file .glyph o un preset JSON..."
                    className="w-full p-2.5 rounded-lg bg-black border border-white/15 focus:border-sky-400 font-mono text-xs text-white focus:outline-none"
                  />
                  {jsonError && <p role="alert" className="text-xs text-red-400 font-mono">{jsonError}</p>}
                  <button
                    type="button"
                    onClick={handleApplyJson}
                    disabled={!jsonInput.trim()}
                    className="px-4 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-500 disabled:opacity-40 text-xs font-medium text-white"
                  >
                    Applica Progetto / Preset
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </>
    </Modal>
  );
};
