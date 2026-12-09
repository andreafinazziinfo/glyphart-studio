import React, { useRef } from 'react';
import { Mic, Music, Upload } from 'lucide-react';
import type { AudioLevelStore } from '../../state/audioStore';
import type { AudioTelemetry } from '../../types/studio';
import { AudioTransport, BpmRow, SpectrumOrLevel } from './AudioParts';

interface AudioPanelProps {
  audioMode: 'off' | 'mic' | 'file';
  audioLabel: string | null;
  /** Static level (tests, standalone use). Ignored when `audioLevelStore` is given. */
  audioLevel: number;
  /** Live level: only the meter subscribes, so level updates never re-render the panel. */
  audioLevelStore?: AudioLevelStore;
  audioTelemetry?: AudioTelemetry | null;
  onToggleAudioMic: () => void;
  onAudioFile: (file: File) => void;
  onStopAudio: () => void;
  onAudioTogglePlay?: () => void;
  onAudioSeek?: (sec: number) => void;
  onAudioVolume?: (vol: number) => void;
  onAudioTapTempo?: () => void;
}

/** Audio-reactive FFT panel: mic / file input, BPM, spectrum or level meter and file transport. */
export const AudioPanel: React.FC<AudioPanelProps> = ({
  audioMode,
  audioLabel,
  audioLevel,
  audioLevelStore,
  audioTelemetry,
  onToggleAudioMic,
  onAudioFile,
  onStopAudio,
  onAudioTogglePlay,
  onAudioSeek,
  onAudioVolume,
  onAudioTapTempo,
}) => {
  const audioInputRef = useRef<HTMLInputElement>(null);
  return (
    <div className="mt-2 p-3 rounded-xl bg-white/[0.03] border border-white/10 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-mono text-purple-300 flex items-center gap-1.5">
          <Music className="w-3.5 h-3.5" />
          Audio FFT 2048 & BPM
        </span>
        {audioMode !== 'off' && (
          <button
            type="button"
            onClick={onStopAudio}
            className="text-[10px] font-mono text-red-300 hover:text-red-200"
          >
            [Off]
          </button>
        )}
      </div>

      <input
        ref={audioInputRef}
        type="file"
        accept="audio/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) onAudioFile(file);
          e.target.value = '';
        }}
      />

      <div className="grid grid-cols-2 gap-1.5">
        <button
          type="button"
          aria-pressed={audioMode === 'mic'}
          onClick={onToggleAudioMic}
          className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors ${
            audioMode === 'mic'
              ? 'bg-purple-500/25 border-purple-400/50 text-white'
              : 'bg-white/5 hover:bg-white/10 border-white/10 text-white/75'
          }`}
        >
          <Mic className="w-3 h-3" />
          <span>Mic</span>
        </button>
        <button
          type="button"
          aria-pressed={audioMode === 'file'}
          onClick={() => audioInputRef.current?.click()}
          className={`py-1.5 px-2 rounded-lg border text-[11px] font-medium flex items-center justify-center gap-1.5 transition-colors ${
            audioMode === 'file'
              ? 'bg-sky-500/25 border-sky-400/50 text-white'
              : 'bg-white/5 hover:bg-white/10 border-white/10 text-white/75'
          }`}
        >
          <Upload className="w-3 h-3" />
          <span>MP3/WAV</span>
        </button>
      </div>

      {audioMode !== 'off' && (
        <div className="space-y-2 pt-1">
          {/* Auto-BPM + Beat Pulse + Tap Tempo */}
          <BpmRow audioTelemetry={audioTelemetry} onAudioTapTempo={onAudioTapTempo} />

          {/* 16-bar live spectrum */}
          <SpectrumOrLevel audioTelemetry={audioTelemetry} audioLevel={audioLevel} audioLevelStore={audioLevelStore} />

          {/* File transport controls */}
          {audioMode === 'file' && audioTelemetry && audioTelemetry.duration > 0 && (
            <AudioTransport
              audioTelemetry={audioTelemetry}
              onAudioTogglePlay={onAudioTogglePlay}
              onAudioSeek={onAudioSeek}
              onAudioVolume={onAudioVolume}
            />
          )}

          {audioLabel && (
            <div className="text-[10px] font-mono text-sky-300/80 truncate">
              :: {audioLabel}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
