import React, { useContext, useEffect, useId, useState } from 'react';
import { encodeConfigToHash } from '../data/presets';
import { useI18n } from '../i18n/i18n';
import { assessExportLoad, type ExportLoad } from '../perf/exportLoad';
import { AppStoresContext } from '../state/appStores';
import { Modal } from './ui/Modal';
import { StudioConfig } from '../types/studio';
import { logger } from '../utils/logger';
import type { ExportFrameOptions } from '../utils/transparentExport';
import type { SequenceExportKind } from '../utils/sceneSequence';
import type { WallpaperPresetId } from '../utils/wallpaperPresets';
import { CodeTab } from './export/CodeTab';
import { describeCodeDownload, triggerDownload } from './export/codeDownload';
import { ExportHeader } from './export/ExportHeader';
import { ExportTabList } from './export/ExportTabList';
import { HeavyExportNotice } from './export/HeavyExportNotice';
import { MediaTab } from './export/MediaTab';
import { TerminalTab } from './export/TerminalTab';
import { WallpaperTab } from './export/WallpaperTab';
import { effectiveFps, isSequenceKind } from './export/exportTasks';
import type { ExportTab, OfflineExportKind } from './export/types';
import { useExportCode } from './export/useExportCode';
import { useOfflineExport } from './export/useOfflineExport';
import { useWebmAlphaProbe } from './export/useWebmAlphaProbe';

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
  /** Cell-grid JSON export (F3); the card is hidden when the host does not provide it. */
  onDownloadCellGridJson?: () => void;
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
  onExportWallpaperZip?: (target: 'wallpaper-engine' | 'lively', title?: string) => Promise<void>;
  onExportWallpaperPng4K?: (presetId: WallpaperPresetId) => Promise<void>;
  onExportMobileLoopMp4?: (
    durationSec: number,
    fps: number,
    onProgress: (pct: number) => void,
    signal: AbortSignal
  ) => Promise<void>;
  /** Project with several scenes: offers "whole sequence" for the video formats (TD-068). */
  sequence?: { count: number; seconds: number };
  onExportSequence?: (
    kind: SequenceExportKind,
    fps: number,
    onProgress: (pct: number) => void,
    signal: AbortSignal,
    options?: ExportFrameOptions
  ) => Promise<void>;
  recording: boolean;
  recordSeconds: number;
  onToggleRecord: () => void;
}

/** Escape closes the dialog, except while an export is running. */
function useEscapeToClose(open: boolean, busy: boolean, onClose: () => void) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, busy, onClose]);
}

async function writeClipboardWithFallback(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text);
  } catch (err) {
    // Async Clipboard API denied/unavailable: fall back to the legacy execCommand path below.
    log.debug('navigator.clipboard unavailable, using execCommand fallback', err);
    const ta = document.createElement('textarea');
    ta.value = text;
    document.body.appendChild(ta);
    ta.select();
    document.execCommand('copy');
    document.body.removeChild(ta);
  }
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
  onDownloadCellGridJson,
  onExportMp4,
  onExportGif,
  onExportPngZip,
  onExportWebmAlpha,
  onDownloadAnsiFrame,
  onDownloadAnsiScript,
  onExportWallpaperZip,
  onExportWallpaperPng4K,
  onExportMobileLoopMp4,
  sequence,
  onExportSequence,
  recording,
  recordSeconds,
  onToggleRecord,
}) => {
  const { t } = useI18n();
  const [tab, setTab] = useState<ExportTab>('media');
  const [copied, setCopied] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [jsonInput, setJsonInput] = useState('');
  const [jsonError, setJsonError] = useState<string | null>(null);

  const [exportDuration, setExportDuration] = useState<number>(4);
  const [exportFps, setExportFps] = useState<number>(30);
  // "Sfondo trasparente" (ADR-011): opt-in, off by default so every export stays as before.
  const [transparent, setTransparent] = useState(false);
  const [wantsSequence, setWantsSequence] = useState(false);
  const wholeSequence = wantsSequence && sequence !== undefined;
  const mediaDuration = wholeSequence ? Math.round(sequence.seconds * 10) / 10 : exportDuration;
  const frameOptions: ExportFrameOptions | undefined = transparent ? { transparent: true } : undefined;
  const { busyKind, progress, exportError, setExportError, encoderLoading, liveText, run, cancel } =
    useOfflineExport();
  const busy = busyKind !== null;

  // ANSI Terminal export settings
  const [ansiCols, setAnsiCols] = useState<number>(100);
  const [ansiRows, setAnsiRows] = useState<number>(40);
  const [ansiBgOverride, setAnsiBgOverride] = useState<boolean | null>(null);
  const ansiIncludeBg = ansiBgOverride ?? config.ansiBg;
  const [ansiDuration, setAnsiDuration] = useState<number>(3);
  const [ansiFps, setAnsiFps] = useState<number>(15);

  // Wallpaper Studio export settings (F10, ADR-019)
  const [wallpaperTitle, setWallpaperTitle] = useState<string>('GlyphArt Wallpaper');
  const [wallpaperPresetId, setWallpaperPresetId] = useState<WallpaperPresetId>('desktop-4k');
  const [wallpaperLoopDuration, setWallpaperLoopDuration] = useState<number>(6);
  const [wallpaperLoopFps, setWallpaperLoopFps] = useState<number>(30);

  // TD-049 c: confirmation before a very heavy export (null context in isolated tests: default size).
  const appStores = useContext(AppStoresContext);
  const [heavyPending, setHeavyPending] = useState<{ kind: OfflineExportKind; load: ExportLoad } | null>(null);

  useEscapeToClose(open, busy, onClose);
  const webmAlpha = useWebmAlphaProbe(open, transparent, Boolean(onExportWebmAlpha));
  const { reactCode, htmlCode, embedCode, jsonCode, activeCode } = useExportCode(open, tab, config);

  const titleId = useId();
  const transparentHelpId = useId();
  const webmHelpId = useId();
  const showWebmAlpha = transparent && Boolean(onExportWebmAlpha);

  if (!open) return null;

  const handleCopy = async () => {
    await writeClipboardWithFallback(activeCode);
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
      setExportError(t('export.copyLinkFailed'));
    }
    window.history.replaceState(null, '', `#preset=${hash}`);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  };

  const handleDownloadCode = () => {
    const download = describeCodeDownload(tab, config.scene);
    if (!download) return;
    const content = { react: reactCode, html: htmlCode, embed: embedCode, json: jsonCode }[
      tab as 'react' | 'html' | 'embed' | 'json'
    ];
    triggerDownload(content, download.filename, download.mime);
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

  const runOfflineExport = (kind: OfflineExportKind, confirmedHeavy = false) => {
    if (!confirmedHeavy && isSequenceKind(kind)) {
      const size = appStores?.telemetry.store.getState().telemetry;
      const load = assessExportLoad({
        config,
        kind,
        durationSec: mediaDuration,
        fps: effectiveFps(kind, exportFps),
        width: size?.width ?? 1280,
        height: size?.height ?? 720,
      });
      if (load.heavy) {
        setHeavyPending({ kind, load });
        return Promise.resolve();
      }
    }
    setHeavyPending(null);
    return run(kind, {
      exportDuration,
      exportFps,
      frameOptions,
      ansi: { duration: ansiDuration, fps: ansiFps, cols: ansiCols, rows: ansiRows, includeBg: ansiIncludeBg },
      wallpaper: {
        title: wallpaperTitle,
        presetId: wallpaperPresetId,
        loopDuration: wallpaperLoopDuration,
        loopFps: wallpaperLoopFps,
      },
      onExportMp4,
      onExportGif,
      onExportPngZip,
      onExportWebmAlpha,
      onDownloadAnsiScript,
      onExportWallpaperZip,
      onExportWallpaperPng4K,
      onExportMobileLoopMp4,
      onExportSequence: wholeSequence ? onExportSequence : undefined,
    });
  };

  const durationOptions = Array.from(
    new Set([2, 4, 6, 8, 12, Math.round(timelineDuration)])
  ).sort((a, b) => a - b);

  return (
    <Modal
      open
      onClose={onClose}
      dismissible={!busy}
      labelledBy={titleId}
      fallbackFocusSelector="#hdr-export"
      overlayClassName="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/85"
      panelClassName="w-full max-w-3xl max-h-[88vh] rounded-2xl bg-[#090b12] border border-sky-400/25 shadow-[0_24px_80px_rgba(0,0,0,0.9)] flex flex-col overflow-hidden"
    >
      <>
        <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">
          {liveText}
        </div>
        <ExportHeader
          titleId={titleId}
          busy={busy}
          copiedLink={copiedLink}
          onCopyLink={handleCopyShareLink}
          onSaveGlyphProject={onSaveGlyphProject}
          onClose={onClose}
        />
        <ExportTabList tab={tab} setTab={setTab} />
        {heavyPending && !busy && (
          <HeavyExportNotice
            load={heavyPending.load}
            onConfirm={() => void runOfflineExport(heavyPending.kind, true)}
            onDismiss={() => setHeavyPending(null)}
          />
        )}

        {/* Body */}
        <div
          role="tabpanel"
          id="export-tabpanel"
          aria-labelledby={`export-tab-${tab}`}
          tabIndex={-1}
          className="focus:outline-none flex-1 overflow-y-auto studio-scroll p-5"
        >
          {tab === 'media' && (
            <MediaTab
              busyKind={busyKind}
              encoderLoading={encoderLoading}
              progress={progress}
              exportError={exportError}
              exportDuration={mediaDuration}
              sequence={sequence}
              wholeSequence={wholeSequence}
              setWholeSequence={setWantsSequence}
              setExportDuration={setExportDuration}
              exportFps={exportFps}
              setExportFps={setExportFps}
              durationOptions={durationOptions}
              timelineKeyframesCount={timelineKeyframesCount}
              timelineDuration={timelineDuration}
              transparent={transparent}
              setTransparent={setTransparent}
              transparentHelpId={transparentHelpId}
              showWebmAlpha={showWebmAlpha}
              webmAlpha={webmAlpha}
              webmHelpId={webmHelpId}
              hasPngZip={Boolean(onExportPngZip)}
              onRun={runOfflineExport}
              onCancel={cancel}
              frameOptions={frameOptions}
              recording={recording}
              recordSeconds={recordSeconds}
              onToggleRecord={onToggleRecord}
              onDownloadPng={onDownloadPng}
              onDownloadSvg={onDownloadSvg}
              onDownloadTxt={onDownloadTxt}
              onDownloadCellGridJson={onDownloadCellGridJson}
            />
          )}
          {tab === 'wallpaper' && (
            <WallpaperTab
              scene={config.scene}
              title={wallpaperTitle}
              setTitle={setWallpaperTitle}
              presetId={wallpaperPresetId}
              setPresetId={setWallpaperPresetId}
              loopDuration={wallpaperLoopDuration}
              setLoopDuration={setWallpaperLoopDuration}
              loopFps={wallpaperLoopFps}
              setLoopFps={setWallpaperLoopFps}
              busyKind={busyKind}
              encoderLoading={encoderLoading}
              progress={progress}
              exportError={exportError}
              hasZipHandler={Boolean(onExportWallpaperZip)}
              hasPng4KHandler={Boolean(onExportWallpaperPng4K)}
              hasMobileMp4Handler={Boolean(onExportMobileLoopMp4)}
              onRun={runOfflineExport}
              onCancel={cancel}
            />
          )}
          {tab === 'terminal' && (
            <TerminalTab
              scene={config.scene}
              busy={busyKind === 'ansi'}
              progress={progress}
              ansiCols={ansiCols}
              setAnsiCols={setAnsiCols}
              ansiRows={ansiRows}
              setAnsiRows={setAnsiRows}
              ansiDuration={ansiDuration}
              setAnsiDuration={setAnsiDuration}
              ansiFps={ansiFps}
              setAnsiFps={setAnsiFps}
              ansiIncludeBg={ansiIncludeBg}
              setAnsiBgOverride={setAnsiBgOverride}
              onDownloadAnsiFrame={onDownloadAnsiFrame}
              onRunAnimation={() => runOfflineExport('ansi')}
              onCancel={cancel}
            />
          )}
          {tab !== 'media' && tab !== 'wallpaper' && tab !== 'terminal' && (
            <CodeTab
              tab={tab}
              config={config}
              activeCode={activeCode}
              copied={copied}
              onCopy={handleCopy}
              onDownload={handleDownloadCode}
              onUpdateConfig={onUpdateConfig}
              jsonInput={jsonInput}
              setJsonInput={setJsonInput}
              jsonError={jsonError}
              setJsonError={setJsonError}
              onApply={handleApplyJson}
              onClose={onClose}
              onSaveGlyphProject={onSaveGlyphProject}
              onLoadGlyphFile={onLoadGlyphFile}
            />
          )}
        </div>
      </>
    </Modal>
  );
};
