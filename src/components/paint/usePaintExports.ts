import { useState } from 'react';
import { buildTerminalShellScript } from '../../utils/ansiAndZipExporter';
import { logger } from '../../utils/logger';
import { triggerBlobDownload, triggerDownload } from './download';
import { encodePaintGif, renderGpuCanvas, renderSpritesheetCanvas } from './exportCanvas';
import { buildPaintSvg, buildTerminalGridFrames, generateAnsi24Bit } from './exporters';
import { compositeLayersToGrid, gridToPlainText } from './grid';
import type { PaintDocument } from './usePaintDocument';
import { useFlash } from './usePaintSettings';

/**
 * Single-frame exports (clipboard text, TXT, SVG, ANSI) of the composited active frame, multi-frame
 * exports (GIF, PNG spritesheet, terminal .sh) of every frame, and "send to GPU". Each has its own
 * short-lived button feedback.
 */
export function usePaintExports(
  doc: PaintDocument,
  sendToGpuCallback: ((canvas: HTMLCanvasElement) => void) | undefined,
  onNotify: ((msg: string) => void) | undefined
) {
  const { frames, activeFrame, activeFrameIdx, effectiveSoloId, gridCols, gridRows, fps } = doc;
  const [copyFeedback, flashCopy] = useFlash(1600);
  const [ansiFeedback, flashAnsi] = useFlash(1600);
  const [gifFeedback, flashGif] = useFlash(1800);
  const [sheetFeedback, flashSheet] = useFlash(1800);
  const [shFeedback, flashSh] = useFlash(1800);
  const [gpuFeedback, flashGpu] = useFlash(1800);
  const [gifExporting, setGifExporting] = useState<boolean>(false);

  const compositeActive = () => compositeLayersToGrid(activeFrame.layers, effectiveSoloId, gridCols, gridRows);
  const buildCompositedPlainText = () => gridToPlainText(compositeActive(), gridCols, gridRows);

  const handleCopyText = () => {
    const text = buildCompositedPlainText();
    if (navigator.clipboard?.writeText) {
      navigator.clipboard.writeText(text).then(flashCopy, (err: unknown) => {
        logger.scope('paint').warn('Copying paint text to clipboard failed', err);
        onNotify?.('Copia negli appunti non riuscita: usa "Scarica .txt" in alternativa.');
      });
    } else {
      onNotify?.('Appunti non disponibili in questo browser: usa "Scarica .txt".');
    }
  };

  const handleDownloadTxt = () => {
    triggerDownload(
      buildCompositedPlainText(),
      `glyphart-paint-frame-${activeFrameIdx + 1}.txt`,
      'text/plain;charset=utf-8'
    );
  };

  const handleDownloadAnsi = () => {
    triggerDownload(generateAnsi24Bit(compositeActive()), 'glyphart_paint.ans', 'text/plain;charset=utf-8');
    flashAnsi();
  };

  const handleDownloadSvg = () => {
    triggerDownload(
      buildPaintSvg(compositeActive(), gridCols, gridRows),
      `glyphart-paint-frame-${activeFrameIdx + 1}.svg`,
      'image/svg+xml;charset=utf-8'
    );
  };

  const handleDownloadAnimatedGif = async () => {
    if (gifExporting || frames.length === 0) return;
    setGifExporting(true);
    try {
      // Yield one tick so button feedback updates before encoding
      await new Promise((resolve) => window.setTimeout(resolve, 0));
      const bytes = encodePaintGif(frames, gridCols, gridRows, fps);
      if (!bytes) return;
      triggerBlobDownload(new Blob([bytes], { type: 'image/gif' }), 'glyphart_paint_anim.gif');
      flashGif();
    } finally {
      setGifExporting(false);
    }
  };

  const handleDownloadSpritesheetPng = () => {
    if (frames.length === 0) return;
    const sheet = renderSpritesheetCanvas(frames, gridCols, gridRows);
    sheet?.toBlob((blob) => {
      if (!blob) return;
      triggerBlobDownload(blob, 'glyphart_paint_spritesheet.png');
      flashSheet();
    }, 'image/png');
  };

  const handleDownloadTerminalSh = () => {
    if (frames.length === 0) return;
    const script = buildTerminalShellScript(buildTerminalGridFrames(frames, gridCols, gridRows), fps, true);
    triggerDownload(script, 'glyphart_paint_anim.sh', 'text/x-shellscript;charset=utf-8');
    flashSh();
  };

  const handleSendToGpu = () => {
    if (!sendToGpuCallback) return;
    const offscreen = renderGpuCanvas(activeFrame.layers, effectiveSoloId, gridCols, gridRows);
    if (!offscreen) return;
    sendToGpuCallback(offscreen);
    flashGpu();
  };

  return {
    feedback: {
      copy: copyFeedback,
      ansi: ansiFeedback,
      gif: gifFeedback,
      sheet: sheetFeedback,
      sh: shFeedback,
      gpu: gpuFeedback,
    },
    gifExporting,
    canSendToGpu: Boolean(sendToGpuCallback),
    handleCopyText,
    handleDownloadTxt,
    handleDownloadAnsi,
    handleDownloadSvg,
    handleDownloadAnimatedGif,
    handleDownloadSpritesheetPng,
    handleDownloadTerminalSh,
    handleSendToGpu,
  };
}

export type PaintExports = ReturnType<typeof usePaintExports>;
