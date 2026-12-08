import { AppStoresContext } from './state/appStores';
import { EngineHost } from './app/EngineHost';
import { useStudioRuntime } from './app/useStudioRuntime';
import { useShaderActions } from './app/useShaderActions';
import { useProjectIO } from './app/useProjectIO';
import { useMediaActions } from './app/useMediaActions';
import { useSceneAssetActions } from './app/useSceneAssetActions';
import { useMidiActions } from './app/useMidiActions';
import { useExportActions } from './app/useExportActions';
import { useTimelineActions } from './app/useTimelineActions';
import { useKeyboardShortcuts } from './app/useKeyboardShortcuts';
import { useStudioAutomation } from './app/useStudioAutomation';
import { StudioShell } from './components/StudioShell';
import { StudioWorkspace } from './components/StudioWorkspace';
import { StudioModals } from './components/StudioModals';

export { sampleTimelineAt, type TimelineSampleResult } from './hooks/useTimeline';

/**
 * Composition root of the studio (TD-001, ADR-008, Piano v9 M2). State lives in per-instance
 * slices (`src/state/`), handlers in one hook per domain (`src/app/`), the JSX in containers that
 * subscribe to the fields they show. `App` reads no config itself: a config change re-renders the
 * engine host and the panels that show it, not `App`.
 */
export default function App() {
  const runtime = useStudioRuntime();
  const { stores } = runtime;
  const shader = useShaderActions(runtime);
  const project = useProjectIO(runtime, shader);
  const media = useMediaActions(runtime);
  const midi = useMidiActions(runtime);
  const assets = useSceneAssetActions(runtime, {
    loadGlyphFile: project.loadGlyphFile,
    audioFile: media.audioFile,
    mediaFile: media.mediaFile,
  });
  const exports = useExportActions(runtime);
  const timeline = useTimelineActions(runtime);
  const { undo, redo } = stores.config.actions;
  useKeyboardShortcuts(stores, {
    save: project.saveGlyphProject,
    undo,
    redo,
    updateConfig: runtime.updateConfig,
  });
  useStudioAutomation(runtime, { shader, project, assets });

  return (
    <AppStoresContext.Provider value={stores}>
      {/* First child: its effects run before App's, so the engine exists before any App effect. */}
      <EngineHost runtime={runtime} onShaderError={shader.setGlslError} />
      <StudioShell
        onDropFile={(file) => void assets.globalFileDrop(file)}
        onEnablePendingShader={shader.enablePendingShader}
        onDismissPendingShader={shader.dismissPendingShader}
        autosave={{
          buildProject: project.buildCurrentGlyphProject,
          paintRevision: project.paintRevision,
          nodeGraphRevision: project.nodeGraphRevision,
          onRestore: project.restoreProject,
        }}
        onToggleRecord={exports.toggleRecord}
        onSaveGlyphProject={project.saveGlyphProject}
      >
        <StudioWorkspace
          canvasRef={runtime.canvasRef}
          engineRef={runtime.engineRef}
          leftSidebar={{
            onMediaFile: media.mediaFile,
            onToggleWebcam: media.toggleWebcam,
            onChangeWebcamVisionMode: media.changeWebcamVisionMode,
            onRecalibrateWebcamBg: media.recalibrateWebcamBg,
            onClearMedia: media.clearMedia,
            onVideoTogglePlay: media.videoTogglePlay,
            onVideoSeek: media.videoSeek,
            onModelFile: assets.modelFile,
            onResetModel: assets.resetModel,
            onSelectClip: assets.selectClip,
            onToggleAudioMic: media.toggleAudioMic,
            onAudioFile: media.audioFile,
            onStopAudio: media.stopAudio,
            onAudioTogglePlay: media.audioTogglePlay,
            onAudioSeek: media.audioSeek,
            onAudioVolume: media.audioVolume,
            onAudioTapTempo: media.audioTapTempo,
            onConnectMidi: midi.connect,
            onStartMidiLearn: midi.startLearn,
            onCancelMidiLearn: midi.cancelLearn,
            onRemoveMidiMapping: midi.removeMapping,
          }}
          glsl={{ compileError: shader.glslError, ...shader.lab }}
          nodes={{
            snapshotGetterRef: runtime.nodeSnapshotGetterRef,
            restored: project.nodeRestored,
            onContentChange: project.onNodeGraphContentChange,
          }}
          paint={{
            snapshotGetterRef: runtime.paintSnapshotGetterRef,
            restored: project.paintRestored,
            onContentChange: project.onPaintContentChange,
            onSendToGpu: media.sendPaintToGpu,
          }}
          inspector={{ onReset: project.resetConfig, onUploadCustomFont: assets.uploadCustomFont }}
          timeline={{ onSeek: timeline.seek, onAddKeyframe: timeline.addKeyframe, onLoadPreset: project.loadPreset }}
        />
        <StudioModals
          palette={{
            saveGlyphProject: project.saveGlyphProject,
            resetAll: project.resetAll,
            applyTemplate: project.applyTemplate,
            activeTemplateId: project.activeTemplateId,
          }}
          project={{
            getProject: project.buildCurrentGlyphProject,
            captureFrame: project.captureGalleryFrame,
            onLoadProject: project.loadGlyphRaw,
          }}
          assets={{
            onSelectSculpture: assets.selectSculpture,
            onAddSvg3D: assets.addSvg3D,
            onLoadGlbUrl: assets.loadGlbUrl,
            onUploadModelFile: (file) => {
              void assets.modelFile(file);
              stores.ui.actions.setAssetLibraryOpen(false);
            },
            onUploadSvgFile: (file) => {
              void assets.uploadSvgFile(file);
            },
          }}
          exports={{
            onImportJson: project.loadGlyphRaw,
            onSaveGlyphProject: project.saveGlyphProject,
            onLoadGlyphFile: project.loadGlyphFile,
            onDownloadPng: exports.downloadPng,
            onDownloadSvg: exports.downloadSvg,
            onDownloadTxt: exports.downloadTxt,
            onExportMp4: exports.exportMp4,
            onExportGif: exports.exportGif,
            onExportPngZip: exports.exportPngZip,
            onExportWebmAlpha: exports.exportWebmAlpha,
            onDownloadAnsiFrame: exports.downloadAnsiFrame,
            onDownloadAnsiScript: exports.downloadAnsiScript,
            onToggleRecord: exports.toggleRecord,
          }}
        />
      </StudioShell>
    </AppStoresContext.Provider>
  );
}
