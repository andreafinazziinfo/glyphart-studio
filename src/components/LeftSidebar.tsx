import React, { Suspense, lazy, useState } from "react";
import { Sparkles } from "lucide-react";
import { SCENES } from "../data/presets";
import {
  AudioTelemetry,
  HumanoidPoseState,
  MidiMapping,
  MidiTargetParam,
  SceneObject3D,
  StudioConfig,
  WebcamVisionMode,
} from "../types/studio";
import type { AudioLevelStore } from "../state/audioStore";
import { useI18n } from "../i18n/i18n";
import { AudioPanel } from "./left/AudioPanel";
import { KineticTextPanel } from "./left/KineticTextPanel";
import { DepthPanel, type DepthPanelProps } from "./left/DepthPanel";
import { MediaPanel } from "./left/MediaPanel";
import { MidiPanel } from "./left/MidiPanel";
import { SceneList } from "./left/SceneList";

// The 3D scene builder only shows for the 3D scenes: keep it out of the initial chunk.
const SceneBuilder3DPanel = lazy(() =>
  import("./SceneBuilder3DPanel").then((m) => ({
    default: m.SceneBuilder3DPanel,
  })),
);

export interface LeftSidebarProps {
  config: StudioConfig;
  onChange: (patch: Partial<StudioConfig>) => void;
  /** Show the text reveal controls (Piano v10 F5) in the kinetic text panel; the Studio workspace sets it. */
  showTextReveal?: boolean;
  /** Depth parallax controls (Piano v10 F7) under the media panel; the Studio workspace passes them. */
  depth?: Omit<DepthPanelProps, "config" | "onChange">;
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
  audioMode: "off" | "mic" | "file";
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

export const LeftSidebar: React.FC<LeftSidebarProps> = ({
  config,
  onChange,
  showTextReveal,
  depth,
  onMediaFile,
  onToggleWebcam,
  webcamActive,
  webcamVisionMode = "off",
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
  const [selectedMidiTarget, setSelectedMidiTarget] =
    useState<MidiTargetParam>("bloom");

  const handlePoseChange = (patch: Partial<HumanoidPoseState>) => {
    onChange({ pose: { ...config.pose, ...patch } });
  };

  return (
    <aside
      aria-label={t("left.sourceRegion")}
      className="w-68 shrink-0 border-r border-white/10 bg-[#05060a]/95 backdrop-blur-xl flex flex-col h-full overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Sparkles className="w-3.5 h-3.5 text-sky-400" />
          <span className="font-mono text-[11px] uppercase tracking-widest text-white/80">
            {t("left.sources")}
          </span>
        </div>
        <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white/5 text-sky-300/80 border border-white/10">
          {SCENES.length}
        </span>
      </div>

      <div className="flex-1 overflow-y-auto studio-scroll p-3 space-y-2">
        <SceneList
          activeScene={config.scene}
          onSelectScene={(id) => onChange({ scene: id })}
        />

        {/* Contextual Panel: 3D Humanoid Pose & No-Code 3D Scene Builder Pro */}
        {(config.scene === "humanoid_3d" || config.scene === "model_3d") && (
          <div className="mt-2">
            <Suspense
              fallback={
                <div
                  aria-hidden="true"
                  data-testid="scene-builder-fallback"
                  className="min-h-[320px] rounded-lg border border-white/10 bg-white/[0.02] animate-pulse"
                />
              }
            >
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
            </Suspense>
          </div>
        )}

        {/* Contextual Panel: Kinetic Typography */}
        {config.scene === "kinetic_text" && (
          <KineticTextPanel
            value={config.kineticText}
            onChange={(kineticText) => onChange({ kineticText })}
            reveal={showTextReveal ? { config, onChange } : undefined}
          />
        )}

        {/* Contextual Panel: Media Upload + Webcam Vision (Silhouette / 3D MoCap) + Video Scrub */}
        {(config.scene === "media_upload" || webcamActive) && (
          <MediaPanel
            onMediaFile={onMediaFile}
            onToggleWebcam={onToggleWebcam}
            webcamActive={webcamActive}
            webcamVisionMode={webcamVisionMode}
            onChangeWebcamVisionMode={onChangeWebcamVisionMode}
            onRecalibrateWebcamBg={onRecalibrateWebcamBg}
            webcamSensitivity={webcamSensitivity}
            onChangeWebcamSensitivity={onChangeWebcamSensitivity}
            mediaLabel={mediaLabel}
            onClearMedia={onClearMedia}
            videoInfo={videoInfo}
            onVideoTogglePlay={onVideoTogglePlay}
            onVideoSeek={onVideoSeek}
          />
        )}

        {config.scene === "media_upload" && depth && (
          <DepthPanel config={config} onChange={onChange} {...depth} />
        )}

        {/* v5.0 Audio-Reactive FFT 2048 + Auto-BPM + Transport */}
        <AudioPanel
          audioMode={audioMode}
          audioLabel={audioLabel}
          audioLevel={audioLevel}
          audioLevelStore={audioLevelStore}
          audioTelemetry={audioTelemetry}
          onToggleAudioMic={onToggleAudioMic}
          onAudioFile={onAudioFile}
          onStopAudio={onStopAudio}
          onAudioTogglePlay={onAudioTogglePlay}
          onAudioSeek={onAudioSeek}
          onAudioVolume={onAudioVolume}
          onAudioTapTempo={onAudioTapTempo}
        />

        {/* v5.0 WebMIDI Live VJ Controller Deck */}
        {onConnectMidi && (
          <MidiPanel
            midiConnected={midiConnected}
            midiInputs={midiInputs}
            midiMappings={midiMappings}
            midiLearningTarget={midiLearningTarget}
            selectedMidiTarget={selectedMidiTarget}
            setSelectedMidiTarget={setSelectedMidiTarget}
            onConnectMidi={onConnectMidi}
            onStartMidiLearn={onStartMidiLearn}
            onCancelMidiLearn={onCancelMidiLearn}
            onRemoveMidiMapping={onRemoveMidiMapping}
          />
        )}
      </div>
    </aside>
  );
};
