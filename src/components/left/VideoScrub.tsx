import React from 'react';
import { Pause, Play } from 'lucide-react';
import { useI18n } from '../../i18n/i18n';

interface VideoScrubProps {
  videoInfo: { duration: number; currentTime: number; paused: boolean };
  onVideoTogglePlay?: () => void;
  onVideoSeek?: (sec: number) => void;
}

/** Play / pause button and position slider of the loaded video. */
export const VideoScrub: React.FC<VideoScrubProps> = ({ videoInfo, onVideoTogglePlay, onVideoSeek }) => {
  const { t } = useI18n();
  return (
    <div className="pt-1.5 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onVideoTogglePlay}
          className="px-2 py-1 rounded bg-white/10 hover:bg-white/15 text-[10px] font-mono text-white flex items-center gap-1"
        >
          {videoInfo.paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
          <span>{videoInfo.paused ? t('left.play') : t('left.pause')}</span>
        </button>
        <span className="font-mono text-[10px] text-sky-300 tabular-nums">
          {videoInfo.currentTime.toFixed(1)}s / {videoInfo.duration.toFixed(1)}s
        </span>
      </div>
      <input
        type="range"
        aria-label={t('left.videoPosition')}
        aria-valuetext={t('left.secondsOf', { current: videoInfo.currentTime.toFixed(1), total: videoInfo.duration.toFixed(1) })}
        min={0}
        max={videoInfo.duration}
        step={0.05}
        value={videoInfo.currentTime}
        onChange={(e) => onVideoSeek?.(Number(e.target.value))}
        className="studio-slider"
      />
    </div>
  );
};
