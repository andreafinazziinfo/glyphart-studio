import React from 'react';
import { Pause, Play, Volume2 } from 'lucide-react';
import { useI18n } from '../../i18n/i18n';
import { selectAudioLevel, type AudioLevelStore } from '../../state/audioStore';
import { useStore } from '../../state/createStore';
import type { AudioTelemetry } from '../../types/studio';

export function AudioLevelBar({ level }: { level: number }) {
  return (
    <div className="h-1.5 w-full rounded-full bg-black overflow-hidden border border-white/10">
      <div
        data-testid="audio-level-bar"
        className="h-full bg-gradient-to-r from-blue-500 via-sky-400 to-purple-500 transition-all duration-75"
        style={{ width: `${Math.round(level * 100)}%` }}
      />
    </div>
  );
}

export function LiveAudioLevelBar({ store }: { store: AudioLevelStore }) {
  return <AudioLevelBar level={useStore(store, selectAudioLevel)} />;
}

interface BpmRowProps {
  audioTelemetry?: AudioTelemetry | null;
  onAudioTapTempo?: () => void;
}

/** Auto-BPM readout, beat pulse dot and tap tempo button. */
export const BpmRow: React.FC<BpmRowProps> = ({ audioTelemetry, onAudioTapTempo }) => (
    <div className="flex items-center justify-between gap-1.5 px-2 py-1 rounded-lg bg-black/70 border border-white/10 font-mono text-[10px]">
      <span className="flex items-center gap-1.5 text-sky-200">
        <span
          className={`w-2 h-2 rounded-full transition-transform ${
            audioTelemetry && audioTelemetry.beatPulse > 0.35
              ? 'bg-purple-400 scale-125 shadow-[0_0_8px_#a855f7]'
              : 'bg-sky-400/50'
          }`}
        />
        <span>{audioTelemetry && audioTelemetry.bpm > 0 ? `${Math.round(audioTelemetry.bpm)} BPM` : 'AUTO BPM'}</span>
      </span>
      {onAudioTapTempo && (
        <button
          type="button"
          onClick={onAudioTapTempo}
          className="px-1.5 py-0.5 rounded bg-purple-500/20 hover:bg-purple-500/35 border border-purple-400/35 text-[9px] text-purple-200"
        >
          TAP
        </button>
      )}
    </div>
);

interface SpectrumOrLevelProps {
  audioTelemetry?: AudioTelemetry | null;
  audioLevel: number;
  audioLevelStore?: AudioLevelStore;
}

/** 16-bar live spectrum when telemetry is available, else the plain level meter. */
export const SpectrumOrLevel: React.FC<SpectrumOrLevelProps> = ({ audioTelemetry, audioLevel, audioLevelStore }) => (
  <>
    {audioTelemetry && audioTelemetry.spectrum.length > 0 ? (
      <div className="h-8 flex items-end gap-[2px] px-1 py-1 rounded-lg bg-black/80 border border-white/10">
        {audioTelemetry.spectrum.slice(0, 16).map((v, idx) => (
          <div
            key={idx}
            className="flex-1 rounded-t bg-gradient-to-t from-blue-600 via-sky-400 to-purple-400 transition-all duration-75"
            style={{ height: `${Math.max(10, Math.round(v * 100))}%` }}
          />
        ))}
      </div>
    ) : (
      audioLevelStore ? <LiveAudioLevelBar store={audioLevelStore} /> : <AudioLevelBar level={audioLevel} />
    )}
  </>
);

interface AudioTransportProps {
  audioTelemetry: AudioTelemetry;
  onAudioTogglePlay?: () => void;
  onAudioSeek?: (sec: number) => void;
  onAudioVolume?: (vol: number) => void;
}

/** File transport: play / pause, position and volume. */
export const AudioTransport: React.FC<AudioTransportProps> = ({
  audioTelemetry,
  onAudioTogglePlay,
  onAudioSeek,
  onAudioVolume,
}) => {
  const { t } = useI18n();
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <button
          type="button"
          onClick={onAudioTogglePlay}
          className="px-2 py-0.5 rounded bg-white/10 hover:bg-white/15 text-[10px] font-mono text-white flex items-center gap-1"
        >
          {audioTelemetry.paused ? <Play className="w-3 h-3" /> : <Pause className="w-3 h-3" />}
          <span>{audioTelemetry.paused ? t('left.play') : t('left.pause')}</span>
        </button>
        <span className="font-mono text-[9.5px] text-sky-300 tabular-nums">
          {audioTelemetry.currentTime.toFixed(0)}s / {audioTelemetry.duration.toFixed(0)}s
        </span>
      </div>
      <input
        type="range"
        aria-label={t('left.audioPosition')}
        aria-valuetext={t('left.secondsOf', { current: audioTelemetry.currentTime.toFixed(0), total: audioTelemetry.duration.toFixed(0) })}
        min={0}
        max={audioTelemetry.duration}
        step={0.1}
        value={audioTelemetry.currentTime}
        onChange={(e) => onAudioSeek?.(Number(e.target.value))}
        className="studio-slider"
      />
      <div className="flex items-center gap-1.5">
        <Volume2 className="w-3 h-3 text-glyph-muted shrink-0" />
        <input
          type="range"
          aria-label={t('left.audioVolume')}
          aria-valuetext={`${Math.round(audioTelemetry.volume * 100)}%`}
          min={0}
          max={1}
          step={0.05}
          value={audioTelemetry.volume}
          onChange={(e) => onAudioVolume?.(Number(e.target.value))}
          className="studio-slider"
        />
      </div>
    </div>
  );
};
