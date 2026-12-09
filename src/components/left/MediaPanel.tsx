import React, { useRef } from 'react';
import { Camera, Film, Image as ImageIcon, Upload, X } from 'lucide-react';
import { useI18n } from '../../i18n/i18n';
import type { WebcamVisionMode } from '../../types/studio';
import { VideoScrub } from './VideoScrub';
import { WebcamVisionControls } from './WebcamVisionControls';

interface MediaPanelProps {
  onMediaFile: (file: File) => void;
  onToggleWebcam: () => void;
  webcamActive: boolean;
  webcamVisionMode: WebcamVisionMode;
  onChangeWebcamVisionMode?: (mode: WebcamVisionMode) => void;
  onRecalibrateWebcamBg?: () => void;
  webcamSensitivity: number;
  onChangeWebcamSensitivity?: (v: number) => void;
  mediaLabel: string | null;
  onClearMedia: () => void;
  videoInfo?: { duration: number; currentTime: number; paused: boolean } | null;
  onVideoTogglePlay?: () => void;
  onVideoSeek?: (sec: number) => void;
}

/** Contextual panel: media upload, webcam toggle + vision mode, loaded media label and video scrub. */
export const MediaPanel: React.FC<MediaPanelProps> = ({
  onMediaFile,
  onToggleWebcam,
  webcamActive,
  webcamVisionMode,
  onChangeWebcamVisionMode,
  onRecalibrateWebcamBg,
  webcamSensitivity,
  onChangeWebcamSensitivity,
  mediaLabel,
  onClearMedia,
  videoInfo,
  onVideoTogglePlay,
  onVideoSeek,
}) => {
  const { t } = useI18n();
  const fileInputRef = useRef<HTMLInputElement>(null);
  return (
    <div className="mt-2 p-3 rounded-xl bg-purple-500/[0.08] border border-purple-400/25 space-y-2">
      <span className="text-[11px] font-mono text-purple-200 flex items-center gap-1.5">
        <Film className="w-3.5 h-3.5" />
        {t('left.media')}
      </span>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onMediaFile(file);
          e.target.value = '';
        }}
      />

      <button
        type="button"
        onClick={() => fileInputRef.current?.click()}
        className="w-full py-2 px-3 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-medium text-white flex items-center justify-center gap-2"
      >
        <Upload className="w-3.5 h-3.5 text-sky-400" />
        <span>{t('left.loadMedia')}</span>
      </button>

      <button
        type="button"
        onClick={onToggleWebcam}
        className={`w-full py-2 px-3 rounded-lg border text-xs font-medium flex items-center justify-center gap-2 ${
          webcamActive
            ? 'bg-red-500/20 border-red-400/50 text-red-200'
            : 'bg-white/5 hover:bg-white/10 border-white/10 text-white/80'
        }`}
      >
        <Camera className="w-3.5 h-3.5" />
        <span>{webcamActive ? t('left.stopWebcam') : t('left.startWebcam')}</span>
      </button>

      {/* v5.0 Webcam Vision Mode: Silhouette & 3D Pose MoCap */}
      {webcamActive && onChangeWebcamVisionMode && (
        <WebcamVisionControls
          webcamVisionMode={webcamVisionMode}
          onChangeWebcamVisionMode={onChangeWebcamVisionMode}
          webcamSensitivity={webcamSensitivity}
          onChangeWebcamSensitivity={onChangeWebcamSensitivity}
          onRecalibrateWebcamBg={onRecalibrateWebcamBg}
        />
      )}

      {mediaLabel && (
        <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-black/70 border border-white/10 text-[10px] font-mono text-sky-200">
          <span className="flex items-center gap-1.5 truncate">
            <ImageIcon className="w-3 h-3 shrink-0 text-purple-300" />
            <span className="truncate">{mediaLabel}</span>
          </span>
          <button type="button" onClick={onClearMedia} aria-label={t('left.removeMedia')} title={t('left.removeMedia')} className="text-glyph-muted hover:text-white shrink-0">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {videoInfo && videoInfo.duration > 0 && (
        <VideoScrub videoInfo={videoInfo} onVideoTogglePlay={onVideoTogglePlay} onVideoSeek={onVideoSeek} />
      )}
    </div>
  );
};
