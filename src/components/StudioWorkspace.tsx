import { Suspense, lazy, type MutableRefObject } from 'react';
import type { AsciiWebGLEngine } from '../engine/AsciiWebGLEngine';
import { t } from '../i18n/i18n';
import { useAppStores } from '../state/appStores';
import type { ConfigState } from '../state/configStore';
import { useStore } from '../state/createStore';
import { runAsync } from '../utils/asyncHandler';
import type { UiState } from '../state/uiStore';
import type { StudioConfig } from '../types/studio';
import type { AsciiPaintRestoredSnapshot, AsciiPaintSnapshot } from './AsciiPaintStudio';
import type { GlslLabEditorProps } from './GlslLabEditor';
import type { NodeGraphRestoredSnapshot, NodeGraphSnapshot } from './NodeGraphEditor';
import type { ProjectScenesHandlers } from '../app/useProjectScenesActions';
import { RightInspector } from './RightInspector';
import { StudioLeftSidebar, type StudioLeftSidebarProps } from './StudioLeftSidebar';
import { StudioTimelineDock, type StudioTimelineDockProps } from './StudioTimelineDock';
import { StudioViewport } from './StudioViewport';
import { PanelErrorBoundary } from './ui/PanelErrorBoundary';

const NodeGraphEditor = lazy(() =>
  import('./NodeGraphEditor').then((m) => ({ default: m.NodeGraphEditor }))
);
const AsciiPaintStudio = lazy(() =>
  import('./AsciiPaintStudio').then((m) => ({ default: m.AsciiPaintStudio }))
);
// Inspector "Project" tab (Piano v10 F4): only loaded when the tab is opened (bundle budget, TD-040).
const ProjectTab = lazy(() => import('./inspector/ProjectTab').then((m) => ({ default: m.ProjectTab })));
const GlslLabEditor = lazy(() =>
  import('./GlslLabEditor').then((m) => ({ default: m.GlslLabEditor }))
);

const selectConfig = (s: ConfigState) => s.config;
const selectWorkspaceMode = (s: UiState) => s.workspaceMode;
const selectNodesMounted = (s: UiState) => s.nodesMounted;
const selectPaintMounted = (s: UiState) => s.paintMounted;
const selectZenMode = (s: UiState) => s.zenMode;
const selectLeftOpen = (s: UiState) => s.leftOpen;
const selectRightOpen = (s: UiState) => s.rightOpen;
const selectShowLockscreenGuide = (s: UiState) => s.showLockscreenGuide;

/** GLSL Lab callbacks and compile error (the code and the enabled flag come from the config). */
export type GlslPanelProps = Pick<
  GlslLabEditorProps,
  'compileError' | 'onChangeCode' | 'onUniformChange' | 'onToggleEnabled' | 'onCompileNow'
>;

/** Left panel callbacks; the async ones are run with `runAsync` (rejections logged, not floating). */
export type LeftSidebarHandlers = Omit<
  StudioLeftSidebarProps,
  'onChange' | 'onToggleWebcam' | 'onModelFile' | 'onToggleAudioMic' | 'onAudioFile' | 'onConnectMidi'
> & {
  onToggleWebcam: () => Promise<void>;
  onModelFile: (file: File) => Promise<void>;
  onToggleAudioMic: () => Promise<void>;
  onAudioFile: (file: File) => Promise<void>;
  onConnectMidi: () => Promise<void>;
};

export interface StudioWorkspaceProps {
  canvasRef: MutableRefObject<HTMLCanvasElement | null>;
  engineRef: MutableRefObject<AsciiWebGLEngine | null>;
  leftSidebar: LeftSidebarHandlers;
  glsl: GlslPanelProps;
  nodes: {
    snapshotGetterRef: MutableRefObject<(() => NodeGraphSnapshot) | null>;
    restored: NodeGraphRestoredSnapshot | null;
    onContentChange: () => void;
  };
  paint: {
    snapshotGetterRef: MutableRefObject<(() => AsciiPaintSnapshot) | null>;
    restored: AsciiPaintRestoredSnapshot | null;
    onContentChange: () => void;
    onSendToGpu: (canvas: HTMLCanvasElement) => void;
  };
  inspector: {
    onReset: () => void;
    onUploadCustomFont: (file: File) => Promise<void>;
  };
  timeline: StudioTimelineDockProps;
  /** Inspector "Project" tab: scenes and variables of a multi-scene project (Piano v10 F4). */
  projectScenes: ProjectScenesHandlers;
  /** Plays the scene sequence on the preview, or stops it. */
  onToggleSequence: () => void;
}

function LeftSidebarPanel({ handlers }: { handlers: LeftSidebarHandlers }) {
  const stores = useAppStores();
  const { onToggleWebcam, onModelFile, onToggleAudioMic, onAudioFile, onConnectMidi, ...rest } = handlers;
  return (
    <div className="fixed inset-y-12 left-0 z-30 lg:static lg:z-auto h-[calc(100vh-3rem)] lg:h-full shadow-2xl lg:shadow-none">
      <StudioLeftSidebar
        {...rest}
        onChange={stores.config.actions.update}
        onToggleWebcam={() => runAsync(onToggleWebcam(), 'handleToggleWebcam')}
        onModelFile={(file) => runAsync(onModelFile(file), 'handleModelFile')}
        onToggleAudioMic={() => runAsync(onToggleAudioMic(), 'handleToggleAudioMic')}
        onAudioFile={(file) => runAsync(onAudioFile(file), 'handleAudioFile')}
        onConnectMidi={() => runAsync(onConnectMidi(), 'handleConnectMidi')}
      />
    </div>
  );
}

function NodeGraphPanel({ config, active, nodes }: { config: StudioConfig; active: boolean; nodes: StudioWorkspaceProps['nodes'] }) {
  const stores = useAppStores();
  return (
    <div className={active ? 'flex-[1.35] min-w-0 h-full border-r border-white/10' : 'hidden'}>
      <PanelErrorBoundary name="Node Graph" resetKey={nodes.restored?.version}>
        <Suspense
          fallback={
            <div className="w-full h-full flex items-center justify-center bg-[#05060a] font-mono text-xs text-sky-300">
              {t('app.loadingNodeGraph')}
            </div>
          }
        >
          <NodeGraphEditor
            config={config}
            onChange={stores.config.actions.update}
            isActive={active}
            audioLevelStore={stores.audio.store}
            snapshotGetterRef={nodes.snapshotGetterRef}
            onContentChange={nodes.onContentChange}
            restoredSnapshot={nodes.restored}
          />
        </Suspense>
      </PanelErrorBoundary>
    </div>
  );
}

function GlslPanel({ config, glsl }: { config: StudioConfig; glsl: GlslPanelProps }) {
  const stores = useAppStores();
  return (
    <div className="flex-[1.15] min-w-[340px] max-w-[680px] h-full border-r border-white/10">
      <Suspense
        fallback={
          <div className="w-full h-full flex items-center justify-center bg-[#07070c] font-mono text-xs text-purple-300">
            {t('app.loadingGlsl')}
          </div>
        }
      >
        <GlslLabEditor
          code={config.customShader.code}
          enabled={config.customShader.enabled}
          {...glsl}
          onBackToStudio={() => stores.ui.actions.switchWorkspace('studio')}
        />
      </Suspense>
    </div>
  );
}

function PaintPanel({ config, active, paint }: { config: StudioConfig; active: boolean; paint: StudioWorkspaceProps['paint'] }) {
  const stores = useAppStores();
  return (
    <div className={active ? 'flex-1 min-w-0 h-full' : 'hidden'}>
      <PanelErrorBoundary name="ASCII Paint" resetKey={paint.restored?.version}>
        <Suspense
          fallback={
            <div className="w-full h-full flex items-center justify-center bg-black font-mono text-xs text-sky-300">
              {t('app.loadingPaint')}
            </div>
          }
        >
          <AsciiPaintStudio
            palette={config.colors}
            onSendToGpu={paint.onSendToGpu}
            onBackToStudio={() => stores.ui.actions.switchWorkspace('studio')}
            isActive={active}
            snapshotGetterRef={paint.snapshotGetterRef}
            onContentChange={paint.onContentChange}
            onNotify={stores.toast.show}
            restoredSnapshot={paint.restored}
          />
        </Suspense>
      </PanelErrorBoundary>
    </div>
  );
}

/**
 * Main workspace and timeline dock (TD-001, Piano v9 M2): left panel, Node Graph, GLSL Lab, Paint
 * Pro, the live viewport and the inspector, moved from `App`'s JSX. Subscribes to the config and
 * the layout itself; `App` passes the domain handlers. Node Graph and Paint stay mounted once
 * opened (their state survives a workspace switch), as before.
 */
export function StudioWorkspace(props: StudioWorkspaceProps) {
  const stores = useAppStores();
  const config = useStore(stores.config.store, selectConfig);
  // Layout fields only: modals, gizmo or drag state changes do not re-render the workspace.
  const workspaceMode = useStore(stores.ui.store, selectWorkspaceMode);
  const nodesMounted = useStore(stores.ui.store, selectNodesMounted);
  const paintMounted = useStore(stores.ui.store, selectPaintMounted);
  const zenMode = useStore(stores.ui.store, selectZenMode);
  const leftOpen = useStore(stores.ui.store, selectLeftOpen);
  const rightOpen = useStore(stores.ui.store, selectRightOpen);
  const showLockscreenGuide = useStore(stores.ui.store, selectShowLockscreenGuide);
  const update = stores.config.actions.update;
  const studio = !zenMode && workspaceMode === 'studio';

  return (
    <>
      <div id="workspace-root" tabIndex={-1} className="flex-1 flex min-h-0 relative overflow-hidden focus:outline-none">
        {/* Left Sidebar (Studio mode — slide-over drawer on mobile/tablet, docked on lg+) */}
        {studio && leftOpen && <LeftSidebarPanel handlers={props.leftSidebar} />}

        {/* Visual Node Graph Editor — persistently mounted once opened */}
        {nodesMounted && (
          <NodeGraphPanel config={config} active={workspaceMode === 'nodes' && !zenMode} nodes={props.nodes} />
        )}

        {/* Live GLSL / Shadertoy Lab (left split in 'glsl' mode, live canvas stays visible) */}
        {workspaceMode === 'glsl' && !zenMode && <GlslPanel config={config} glsl={props.glsl} />}

        {/* ASCII Paint Pro Studio — persistently mounted once opened */}
        {paintMounted && (
          <PaintPanel config={config} active={workspaceMode === 'paint' && !zenMode} paint={props.paint} />
        )}

        <StudioViewport
          canvasRef={props.canvasRef}
          engineRef={props.engineRef}
          workspaceMode={workspaceMode}
          zenMode={zenMode}
        />

        {/* Right Inspector (Studio mode — slide-over drawer on mobile/tablet, docked on lg+) */}
        {studio && rightOpen && (
          <div className="fixed inset-y-12 right-0 z-30 lg:static lg:z-auto h-[calc(100vh-3rem)] lg:h-full shadow-2xl lg:shadow-none">
            <RightInspector
              config={config}
              onChange={update}
              onReset={props.inspector.onReset}
              onUploadCustomFont={(file) =>
                runAsync(props.inspector.onUploadCustomFont(file), 'handleUploadCustomFont')
              }
              onClearCustomFont={() => update({ customFontName: null })}
              onOpenGlslLab={() => stores.ui.actions.switchWorkspace('glsl')}
              showLockscreenGuide={showLockscreenGuide}
              onToggleLockscreenGuide={() => stores.ui.actions.setShowLockscreenGuide((v) => !v)}
              projectPanel={
                <PanelErrorBoundary name="Project">
                  <Suspense fallback={null}>
                    <ProjectTab handlers={props.projectScenes} onToggleSequence={props.onToggleSequence} />
                  </Suspense>
                </PanelErrorBoundary>
              }
            />
          </div>
        )}
      </div>

      {/* BOTTOM MULTI-TRACK TIMELINE & SAVED PRESETS DOCK */}
      {!zenMode && workspaceMode !== 'paint' && <StudioTimelineDock {...props.timeline} />}
    </>
  );
}
