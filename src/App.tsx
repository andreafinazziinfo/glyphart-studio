import { AppStoresContext } from './state/appStores';
import { EngineHost } from './app/EngineHost';
import { useStudioRuntime } from './app/useStudioRuntime';
import { useStudioActions } from './app/useStudioActions';
import { StudioShell } from './components/StudioShell';
import { StudioWorkspace } from './components/StudioWorkspace';
import { StudioModals } from './components/StudioModals';

export { sampleTimelineAt, type TimelineSampleResult } from './hooks/useTimeline';

/**
 * Composition root of the studio (TD-001, ADR-008, Piano v9 M2, Piano v10 Q7). State lives in
 * per-instance slices (`src/state/`), handlers in one hook per domain (`src/app/`, wired by
 * `useStudioActions`), the JSX in containers that subscribe to the fields they show. `App` reads
 * no config itself: a config change re-renders the engine host and the panels that show it, not `App`.
 */
export default function App() {
  const runtime = useStudioRuntime();
  const { stores } = runtime;
  const { shader, project, media, midi, assets, exports, timeline, scenes, toggleSequence } = useStudioActions(runtime);

  return (
    <AppStoresContext.Provider value={stores}>
      {/* First child: its effects run before App's, so the engine exists before any App effect. */}
      <EngineHost runtime={runtime} onShaderError={shader.setGlslError} />
      <StudioShell
        onDropFile={(file) => void assets.globalFileDrop(file)}
        onEnablePendingShader={shader.enablePendingShader}
        onDismissPendingShader={shader.dismissPendingShader}
        autosave={{
          buildProject: project.buildProjectForSave,
          paintRevision: project.paintRevision,
          nodeGraphRevision: project.nodeGraphRevision,
          onRestore: project.restoreProject,
        }}
        onToggleRecord={exports.onToggleRecord}
        onSaveGlyphProject={project.saveGlyphProject}
      >
        <StudioWorkspace
          canvasRef={runtime.canvasRef}
          engineRef={runtime.engineRef}
          leftSidebar={{
            ...media.sidebar,
            ...midi,
            onModelFile: assets.onModelFile,
            onResetModel: assets.onResetModel,
            onSelectClip: assets.onSelectClip,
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
          inspector={{ onReset: project.resetConfig, onUploadCustomFont: assets.onUploadCustomFont }}
          timeline={{ onSeek: timeline.seek, onAddKeyframe: timeline.addKeyframe, onLoadPreset: project.loadPreset }}
          projectScenes={scenes}
          onToggleSequence={toggleSequence}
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
            onSelectSculpture: assets.onSelectSculpture,
            onAddSvg3D: assets.onAddSvg3D,
            onLoadGlbUrl: assets.onLoadGlbUrl,
            onUploadModelFile: (file) => {
              void assets.onModelFile(file);
              stores.ui.actions.setAssetLibraryOpen(false);
            },
            onUploadSvgFile: (file) => {
              void assets.uploadSvgFile(file);
            },
          }}
          exports={{
            ...exports,
            onImportJson: project.loadGlyphRaw,
            onSaveGlyphProject: project.saveGlyphProject,
            onLoadGlyphFile: project.loadGlyphFile,
          }}
        />
      </StudioShell>
    </AppStoresContext.Provider>
  );
}
