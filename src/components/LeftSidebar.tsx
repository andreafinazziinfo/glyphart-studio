import React, { useRef, useState } from 'react';
import {
  Activity,
  Camera,
  Film,
  Image as ImageIcon,
  Mic,
  Music,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Sliders,
  Sparkles,
  Trash2,
  Type,
  Upload,
  Volume2,
  X,
} from 'lucide-react';
import { SCENES } from '../data/presets';
import {
  AudioTelemetry,
  HumanoidPoseState,
  MidiMapping,
  MidiTargetParam,
  SceneId,
  SceneObject3D,
  StudioConfig,
  WebcamVisionMode,
} from '../types/studio';
import { useStore } from '../state/createStore';
import { selectAudioLevel, type AudioLevelStore } from '../state/audioStore';
import { SceneBuilder3DPanel } from './SceneBuilder3DPanel';
import { useI18n } from '../i18n/i18n';
import { dataText } from '../i18n/dataText';

export interface LeftSidebarProps {
  config: StudioConfig;
  onChange: (patch: Partial<StudioConfig>) => void;
  onMediaFile: (file: File) => void;
  onToggleWebcam: () => void;
  webcamActive: boolean;
  webcamVisionMode?: WebcamVisionMode;
  onChangeWebcamVisionMode?: (mode: WebcamVisionMode) => void;
  onRecalibrateWebcamBg?: () => void;
  webcamSensitivity?: number;
  onChangeWebcamSensitivity?: (v: number) => void;
  mediaLabel: string | null;
  onClearMedia: () => void;
  videoInfo?: { duration: number; currentTime: number; paused: boolean } | null;
  onVideoTogglePlay?: () => void;
  onVideoSeek?: (sec: number) => void;
  onModelFile: (file: File) => void;
  modelLabel: string;
  onResetModel: () => void;
  animationClips: string[];
  activeClipIndex: number;
  onSelectClip: (idx: number) => void;
  sceneObjects: SceneObject3D[];
  onSceneObjectsChange: (objs: SceneObject3D[]) => void;
  audioMode: 'off' | 'mic' | 'file';
  audioLabel: string | null;
  /** Static level (tests, standalone use). Ignored when `audioLevelStore` is given. */
  audioLevel?: number;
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
  // WebMIDI Live VJ
  midiConnected?: boolean;
  midiInputs?: string[];
  midiMappings?: MidiMapping[];
  midiLearningTarget?: MidiTargetParam | null;
  onConnectMidi?: () => void;
  onStartMidiLearn?: (target: MidiTargetParam) => void;
  onCancelMidiLearn?: () => void;
  onRemoveMidiMapping?: (id: string) => void;
}

/** MIDI-mappable parameters; labels come from the catalogue (`left.midiTarget.<id>`). */
const MIDI_TARGETS: readonly MidiTargetParam[] = [
  'bloom',
  'glitch',
  'rgbSplit',
  'trails',
  'intensity',
  'speed',
  'scale',
  'cellSize',
  'waveWarp',
  'kaleidoscope',
  'overlayOpacity',
];

function AudioLevelBar({ level }: { level: number }) {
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

function LiveAudioLevelBar({ store }: { store: AudioLevelStore }) {
  return <AudioLevelBar level={useStore(store, selectAudioLevel)} />;
}

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  config,
  onChange,
  onMediaFile,
  onToggleWebcam,
  webcamActive,
  webcamVisionMode = 'off',
  onChangeWebcamVisionMode,
  onRecalibrateWebcamBg,
  webcamSensitivity = 0.45,
  onChangeWebcamSensitivity,
  mediaLabel,
  onClearMedia,
  videoInfo,
  onVideoTogglePlay,
  onVideoSeek,
  onModelFile,
  modelLabel,
  onResetModel,
  animationClips,
  activeClipIndex,
  onSelectClip,
  sceneObjects,
  onSceneObjectsChange,
  audioMode,
  audioLabel,
  audioLevel = 0,
  audioLevelStore,
  audioTelemetry,
  onToggleAudioMic,
  onAudioFile,
  onStopAudio,
  onAudioTogglePlay,
  onAudioSeek,
  onAudioVolume,
  onAudioTapTempo,
  midiConnected = false,
  midiInputs = [],
  midiMappings = [],
  midiLearningTarget = null,
  onConnectMidi,
  onStartMidiLearn,
  onCancelMidiLearn,
  onRemoveMidiMapping,
}) => {
  const { t } = useI18n();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const audioInputRef = useRef<HTMLInputElement>(null);
  const [selectedMidiTarget, setSelectedMidiTarget] = useState<MidiTargetParam>('bloom');

  const handleSelectScene = (id: SceneId) => {
    onChange({ scene: id });
  };

  const handlePoseChange = (patch: Partial<HumanoidPoseState>) => {
    onChange({ pose: { ...config.pose, ...patch } });
  };

  return (
    <aside aria-label={t('left.sourceRegion')} className="w-68 shrink-0 border-r border-white/10 bg-[#05060a]/95 backdrop-blur-xl flex flex-col h-full overflow-hidden">
      <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-sky-400" />
          <span className="font-mono text-[11px] uppercase tracking-widest text-white/80">
            {t('left.sources')}
          </span>
        </div>
        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-sky-300/80 border border-white/10">
          {SCENES.length}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto studio-scroll p-3 space-y-2">
        {SCENES.map((scene) => {
          const active = config.scene === scene.id;
          return (
            <button
              key={scene.id}
              type="button"
              aria-pressed={active}
              onClick={() => handleSelectScene(scene.id)}
              className={`w-full text-left p-2.5 rounded-xl border transition-all group ${
                active
                  ? 'bg-white/[0.08] border-sky-400/50 shadow-[0_0_24px_rgba(56,189,248,0.14)]'
                  : 'bg-white/[0.02] border-white/[0.06] hover:border-white/20 hover:bg-white/[0.04]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 mb-1">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-2 h-2 rounded-full bg-gradient-to-r ${scene.accent} shrink-0 ${
                      active ? 'scale-125' : 'opacity-70 group-hover:opacity-100'
                    }`}
                  />
                  <span className="text-xs font-semibold text-white truncate">
                    {dataText('scene', scene.id, 'name', scene.name)}
                  </span>
                </div>
                <span
                  className={`font-mono text-[9px] px-1.5 py-0.5 rounded shrink-0 ${
                    active
                      ? 'bg-sky-500/25 text-sky-200 border border-sky-400/40'
                      : 'bg-white/5 text-glyph-muted'
                  }`}
                >
                  {scene.tag}
                </span>
              </div>
              <p className="text-[10.5px] leading-snug text-glyph-muted group-hover:text-white/65">
                {dataText('scene', scene.id, 'description', scene.description)}
              </p>
            </button>
          );
        })}

        {/* Contextual Panel: 3D Humanoid Pose & No-Code 3D Scene Builder Pro */}
        {(config.scene === 'humanoid_3d' || config.scene === 'model_3d') && (
          <div className="mt-2">
            <SceneBuilder3DPanel
              modelLabel={modelLabel}
              onModelFile={onModelFile}
              onResetModel={onResetModel}
              animationClips={animationClips}
              activeClipIndex={activeClipIndex}
              onSelectClip={onSelectClip}
              pose={config.pose}
              onPoseChange={handlePoseChange}
              sceneObjects={sceneObjects}
              onSceneObjectsChange={onSceneObjectsChange}
              pbrEnvironment={config.pbrEnvironment}
              vrmLipSync={config.vrmLipSync}
              onTogglePbr={(pbrEnvironment) => onChange({ pbrEnvironment })}
              onToggleLipSync={(vrmLipSync) => onChange({ vrmLipSync })}
            />
          </div>
        )}

        {/* Contextual Panel: Kinetic Typography */}
        {config.scene === 'kinetic_text' && (
          <div className="mt-2 p-3 rounded-xl bg-sky-500/[0.07] border border-sky-400/25 space-y-2">
            <label htmlFor="ls-kinetic-text" className="flex items-center gap-1.5 text-[11px] font-mono text-sky-300">
              <Type className="w-3.5 h-3.5" aria-hidden="true" />
              <span>{t('left.kineticText')}</span>
            </label>
            <input
              id="ls-kinetic-text"
              type="text"
              maxLength={24}
              value={config.kineticText}
              onChange={(e) => onChange({ kineticText: e.target.value })}
              placeholder={t('left.kineticPlaceholder')}
              className="w-full px-2.5 py-1.5 rounded-lg bg-black/80 border border-white/15 focus:border-sky-400 text-xs font-mono text-white focus:outline-none"
            />
          </div>
        )}

        {/* Contextual Panel: Media Upload + Webcam Vision (Silhouette / 3D MoCap) + Video Scrub */}
        {(config.scene === 'media_upload' || webcamActive) && (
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
              <div className="pt-1.5 border-t border-white/10 space-y-2">
                <div className="text-[10px] font-mono text-sky-300 uppercase">
                  AI Vision / MoCap Webcam
                </div>
                <div className="grid grid-cols-3 gap-1">
                  {(
                    [
                      { id: 'off', label: 'Raw' },
                      { id: 'silhouette', label: 'Silhouette' },
                      { id: 'mocap', label: '3D MoCap' },
                    ] as { id: WebcamVisionMode; label: string }[]
                  ).map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      aria-pressed={webcamVisionMode === m.id}
                      onClick={() => onChangeWebcamVisionMode(m.id)}
                      className={`py-1 px-1.5 rounded-md border text-[10px] font-mono transition-colors ${
                        webcamVisionMode === m.id
                          ? 'bg-sky-500/25 border-sky-400/60 text-white'
                          : 'bg-black/50 border-white/10 text-white/60 hover:text-white'
                      }`}
                    >
                      {m.label}
                    </button>
                  ))}
                </div>
                {webcamVisionMode !== 'off' && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between text-[10px] font-mono text-white/60">
                      <span>{t('left.maskSensitivity')}</span>
                      <span className="text-sky-300">{Math.round(webcamSensitivity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      aria-label={t('left.webcamSensitivity')}
                      aria-valuetext={`${Math.round(webcamSensitivity * 100)}%`}
                      min={0.1}
                      max={0.95}
                      step={0.05}
                      value={webcamSensitivity}
                      onChange={(e) => onChangeWebcamSensitivity?.(Number(e.target.value))}
                      className="studio-slider"
                    />
                    {onRecalibrateWebcamBg && (
                      <button
                        type="button"
                        onClick={onRecalibrateWebcamBg}
                        className="w-full py-1 px-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-mono text-white/75 flex items-center justify-center gap-1.5"
                      >
                        <RefreshCw className="w-3 h-3 text-sky-300" />
                        <span>{t('left.recalibrate')}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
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
            )}
          </div>
        )}

        {/* v5.0 Audio-Reactive FFT 2048 + Auto-BPM + Transport */}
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

              {/* 16-bar live spectrum */}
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

              {/* File transport controls */}
              {audioMode === 'file' && audioTelemetry && audioTelemetry.duration > 0 && (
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
              )}

              {audioLabel && (
                <div className="text-[10px] font-mono text-sky-300/80 truncate">
                  :: {audioLabel}
                </div>
              )}
            </div>
          )}
        </div>

        {/* v5.0 WebMIDI Live VJ Controller Deck */}
        {onConnectMidi && (
          <div className="mt-2 p-3 rounded-xl bg-white/[0.025] border border-white/10 space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-mono text-sky-300 flex items-center gap-1.5">
                <Sliders className="w-3.5 h-3.5" />
                WebMIDI Live VJ
              </span>
              <span
                className={`text-[9px] font-mono px-1.5 py-0.5 rounded ${
                  midiConnected
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
                    : 'bg-white/5 text-glyph-muted'
                }`}
              >
                {midiConnected ? `${midiInputs.length} DEV` : 'OFF'}
              </span>
            </div>

            {!midiConnected ? (
              <button
                type="button"
                onClick={onConnectMidi}
                className="w-full py-1.5 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-mono text-white/80 flex items-center justify-center gap-1.5"
              >
                <Radio className="w-3 h-3 text-sky-400" />
                <span>{t('left.connectMidi')}</span>
              </button>
            ) : (
              <div className="space-y-2">
                <div className="flex items-center gap-1.5">
                  <select aria-label={t('left.midiTargetParam')}
                    value={selectedMidiTarget}
                    onChange={(e) => setSelectedMidiTarget(e.target.value as MidiTargetParam)}
                    className="flex-1 bg-black border border-white/15 rounded-lg px-2 py-1 text-[10px] font-mono text-sky-200 focus:outline-none"
                  >
                    {MIDI_TARGETS.map((target) => (
                      <option key={target} value={target}>
                        {t(`left.midiTarget.${target}`)}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    onClick={() =>
                      midiLearningTarget
                        ? onCancelMidiLearn?.()
                        : onStartMidiLearn?.(selectedMidiTarget)
                    }
                    className={`px-2 py-1 rounded-lg border text-[10px] font-mono shrink-0 ${
                      midiLearningTarget
                        ? 'bg-amber-500/25 border-amber-400/60 text-amber-200 animate-pulse'
                        : 'bg-sky-500/20 border-sky-400/40 text-sky-100 hover:bg-sky-500/30'
                    }`}
                  >
                    {midiLearningTarget ? t('left.moveKnob') : 'Learn'}
                  </button>
                </div>

                {midiMappings.length > 0 && (
                  <div className="space-y-1 max-h-24 overflow-y-auto studio-scroll">
                    {midiMappings.map((m) => (
                      <div
                        key={m.id}
                        className="flex items-center justify-between px-2 py-1 rounded bg-black/60 border border-white/10 font-mono text-[9.5px] text-white/75"
                      >
                        <span className="truncate">
                          <span className="text-sky-300">CC{m.cc}</span> → {m.target}
                        </span>
                        <button
                          type="button"
                          onClick={() => onRemoveMidiMapping?.(m.id)}
                          aria-label={t('left.removeMappingCc', { cc: String(m.cc) })}
                          title={t('left.removeMapping')}
                          className="text-glyph-muted hover:text-red-300 shrink-0"
                        >
                          <Trash2 className="w-3 h-3" />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

                {midiInputs.length > 0 && (
                  <div className="text-[9.5px] font-mono text-emerald-300/75 truncate flex items-center gap-1">
                    <Activity className="w-2.5 h-2.5 shrink-0" />
                    <span className="truncate">{midiInputs.join(', ')}</span>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
};
