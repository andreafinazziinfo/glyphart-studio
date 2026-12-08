import { Check, Copy, Download, FileCode2, FileTerminal, Film, Image, Terminal, Wand2 } from 'lucide-react';
import type { PaintExports } from './usePaintExports';
import { useI18n } from '../../i18n/i18n';

/** Single-frame text exports of the composited active frame: clipboard, TXT, SVG, ANSI. */
function FrameTextExports({ exports }: { exports: PaintExports }) {
  const { t } = useI18n();
  const { handleCopyText, handleDownloadTxt, handleDownloadSvg, handleDownloadAnsi } = exports;
  const copyFeedback = exports.feedback.copy;
  const ansiFeedback = exports.feedback.ansi;
  return (
    <>
      <button
        type="button"
        onClick={handleCopyText}
        className={`px-2 py-1.5 rounded-lg border font-mono text-[10px] flex items-center gap-1 transition-colors ${
          copyFeedback
            ? 'bg-emerald-500/20 border-emerald-400/50 text-emerald-200'
            : 'bg-white/[0.04] hover:bg-white/10 border-white/10 text-white/80 hover:text-white'
        }`}
        title={t('paint.copyText')}
      >
        {copyFeedback ? (
          <Check className="w-3 h-3 text-emerald-300" />
        ) : (
          <Copy className="w-3 h-3 text-white/70" />
        )}
        <span className="hidden sm:inline">{copyFeedback ? t('copilot.copied') : t('copilot.copy')}</span>
      </button>

      <button
        type="button"
        onClick={handleDownloadTxt}
        className="px-2 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/10 border border-white/10 font-mono text-[10px] text-white/80 hover:text-white flex items-center gap-1 transition-colors"
        title={t('paint.downloadTxt')}
      >
        <Download className="w-3 h-3 text-sky-300" />
        <span>.TXT</span>
      </button>

      <button
        type="button"
        onClick={handleDownloadSvg}
        className="px-2 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/10 border border-white/10 font-mono text-[10px] text-white/80 hover:text-white flex items-center gap-1 transition-colors"
        title={t('paint.downloadSvg')}
      >
        <FileCode2 className="w-3 h-3 text-purple-300" />
        <span>.SVG</span>
      </button>

      <button
        type="button"
        onClick={handleDownloadAnsi}
        className={`px-2 py-1.5 rounded-lg border font-mono text-[10px] font-medium flex items-center gap-1 transition-all ${
          ansiFeedback
            ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200'
            : 'bg-emerald-500/12 hover:bg-emerald-500/22 border-emerald-400/35 text-emerald-200'
        }`}
        title={t('paint.exportAns')}
      >
        <Terminal className="w-3 h-3 text-emerald-300" />
        <span>{ansiFeedback ? t('paint.downloaded') : '.ANS'}</span>
      </button>
    </>
  );
}

/** Multi-frame exports (GIF, spritesheet, terminal .sh) and "send to GPU". */
function AnimationExports({ exports, frameCount, fps }: { exports: PaintExports; frameCount: number; fps: number }) {
  const { t } = useI18n();
  const { gifExporting, handleDownloadAnimatedGif, handleDownloadSpritesheetPng, handleDownloadTerminalSh, handleSendToGpu } =
    exports;
  const { gif: gifFeedback, sheet: sheetFeedback, sh: shFeedback, gpu: gpuFeedback } = exports.feedback;
  return (
    <>
      {/* Multi-Frame Animation Exports */}
      <button
        type="button"
        disabled={gifExporting}
        onClick={() => {
          void handleDownloadAnimatedGif();
        }}
        className={`px-2 py-1.5 rounded-lg border font-mono text-[10px] font-medium flex items-center gap-1 transition-all disabled:opacity-50 ${
          gifFeedback
            ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200'
            : 'bg-fuchsia-500/15 hover:bg-fuchsia-500/25 border-fuchsia-400/40 text-fuchsia-200'
        }`}
        title={t('paint.exportGif', { frames: frameCount, fps })}
      >
        <Film className="w-3 h-3 text-fuchsia-300" />
        <span>
          {gifExporting
            ? 'Encoding...'
            : gifFeedback
              ? t('paint.gifSaved')
              : t('paint.gif')}
        </span>
      </button>

      <button
        type="button"
        onClick={handleDownloadSpritesheetPng}
        className={`px-2 py-1.5 rounded-lg border font-mono text-[10px] font-medium flex items-center gap-1 transition-all ${
          sheetFeedback
            ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200'
            : 'bg-cyan-500/15 hover:bg-cyan-500/25 border-cyan-400/40 text-cyan-200'
        }`}
        title={t('paint.exportSheet', { frames: frameCount })}
      >
        <Image className="w-3 h-3 text-cyan-300" />
        <span>{sheetFeedback ? t('paint.pngSaved') : 'Spritesheet'}</span>
      </button>

      <button
        type="button"
        onClick={handleDownloadTerminalSh}
        className={`px-2 py-1.5 rounded-lg border font-mono text-[10px] font-medium flex items-center gap-1 transition-all ${
          shFeedback
            ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200'
            : 'bg-amber-500/15 hover:bg-amber-500/25 border-amber-400/40 text-amber-200'
        }`}
        title={t('paint.exportSh', { frames: frameCount, fps })}
      >
        <FileTerminal className="w-3 h-3 text-amber-300" />
        <span>{shFeedback ? t('paint.shSaved') : 'Anim .SH'}</span>
      </button>

      <button
        type="button"
        onClick={handleSendToGpu}
        disabled={!exports.canSendToGpu}
        className={`px-3 py-1.5 rounded-lg border font-mono text-[10px] font-semibold flex items-center gap-1.5 transition-all disabled:opacity-40 ${
          gpuFeedback
            ? 'bg-emerald-500/25 border-emerald-400/60 text-emerald-200 shadow-[0_0_18px_rgba(16,185,129,0.3)]'
            : 'bg-gradient-to-r from-blue-600/80 via-sky-500/80 to-purple-600/80 hover:from-blue-500 hover:via-sky-400 hover:to-purple-500 border-sky-300/50 text-white shadow-[0_0_20px_rgba(56,189,248,0.28)]'
        }`}
        title={t('paint.sendGpuHint')}
      >
        <Wand2 className="w-3.5 h-3.5" />
        <span>{gpuFeedback ? t('paint.sentGpu') : t('paint.sendGpu')}</span>
      </button>
    </>
  );
}

/** Right side of the Paint header. */
export function PaintExportBar({ exports, frameCount, fps }: { exports: PaintExports; frameCount: number; fps: number }) {
  return (
    <div className="flex items-center gap-1.5 flex-wrap">
      <FrameTextExports exports={exports} />

      <div className="h-4 w-px bg-white/10 hidden sm:block" />

      <AnimationExports exports={exports} frameCount={frameCount} fps={fps} />
    </div>
  );
}
