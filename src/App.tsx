import { ThreeLoadingBadge } from './components/ThreeLoadingBadge';
import { VIEWPORT_SUMMARY_ID, ViewportDescription } from './components/ViewportDescription';
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AsciiPaintRestoredSnapshot,
  AsciiPaintSnapshot,
} from './components/AsciiPaintStudio';
import {
  CommandPaletteAction,
  CommandPaletteModal,
} from './components/CommandPaletteModal';
import { ExportModal } from './components/ExportModal';
import { LeftSidebar } from './components/LeftSidebar';
import { MultiTrackTimeline } from './components/MultiTrackTimeline';
import { PanelErrorBoundary } from './components/ui/PanelErrorBoundary';
import type {
  NodeGraphRestoredSnapshot,
  NodeGraphSnapshot,
} from './components/NodeGraphEditor';
import { RightInspector } from './components/RightInspector';
import { StudioHeader } from './components/StudioHeader';
import { ToastViewport } from './components/ToastViewport';
import {
  GizmoModeToolbar,
  GlobalDropOverlay,
  LiveTelemetryHud,
  ZenExitButton,
} from './components/ViewportOverlays';
import { SCULPTURE_CATALOG } from './data/assetLibrary';
import {
  DEFAULT_CONFIG,
  RENDER_STYLES,
  SCENES,
  decodeConfigFromHash,
} from './data/presets';
import { TEMPLATES } from './data/templates';
import { AsciiWebGLEngine } from './engine/AsciiWebGLEngine';
import {
  extractOfflineAudioBands,
  type OfflineAudioBandFrame,
} from './engine/AudioReactiveEngine';
import { MidiEngine } from './engine/MidiEngine';
import { WebcamVisionEngine } from './engine/WebcamVisionEngine';
import { loadCustomFontFile } from './engine/glyphAtlas';
import { useAiBridge } from './hooks/useAiBridge';
import { useAutosave } from './hooks/useAutosave';
import { usePauseOnReducedMotion } from './hooks/usePrefersReducedMotion';
import { buildAutosaveChangeKey, bumpRevision } from './utils/autosaveScope';
import { AppStoresContext, createAppStores } from './state/appStores';
import { useStore } from './state/createStore';
import type { ConfigState } from './state/configStore';
import type { TelemetryState } from './state/telemetryStore';
import { describeAudioFailure } from './utils/audioFeedback';
import {
  TimelineSampleResult,
  sampleTimelineAt,
} from './hooks/useTimeline';
import { GLYPH_FORMAT, GLYPH_PROJECT_VERSION, GlyphProjectFile } from './types/project';
import {
  LEGACY_PRESETS_STORAGE_KEY,
  PRESETS_STORAGE_KEY,
  readWithLegacyFallback,
} from './utils/storageMigration';
import {
  AspectRatioId,
  AudioTelemetry,
  BuiltInSculptureId,
  MidiMapping,
  MidiTargetParam,
  SavedPreset,
  SceneObject3D,
  StudioConfig,
  TemplateItem,
  TimelineKeyframe,
  TimelineTrackId,
  WebcamVisionMode,
} from './types/studio';
import type { GlyphArtAutomationHooks } from './utils/aiAutomationApi';
import {
  AsciiGridFrame,
  buildTerminalShellScript,
  exportPngSequenceZip,
  frameToAnsi24Bit,
} from './utils/ansiAndZipExporter';
import { exportAnimatedGif, exportOfflineMp4, exportOfflineWebmAlpha } from './utils/broadcastExporter';
import { ENCODER_LOAD_ERROR_IT } from './utils/exportCodecs';
import type { ExportFrameOptions } from './utils/transparentExport';
import { logger } from './utils/logger';
import { runAsync } from './utils/asyncHandler';
import { sanitizeStudioConfigPatch, stripShaderActivation, LIMITS } from './utils/configValidation';
import {
  downloadGlyphProject,
  mergeStudioConfig,
  normalizeTimeline,
  parseGlyphProject,
} from './utils/projectCodec';

export { sampleTimelineAt, type TimelineSampleResult };

const NodeGraphEditor = lazy(() =>
  import('./components/NodeGraphEditor').then((m) => ({ default: m.NodeGraphEditor }))
);
const AsciiPaintStudio = lazy(() =>
  import('./components/AsciiPaintStudio').then((m) => ({ default: m.AsciiPaintStudio }))
);
const GlslLabEditor = lazy(() =>
  import('./components/GlslLabEditor').then((m) => ({ default: m.GlslLabEditor }))
);
const TemplateGalleryModal = lazy(() =>
  import('./components/TemplateGalleryModal').then((m) => ({ default: m.TemplateGalleryModal }))
);
const AssetLibraryModal = lazy(() =>
  import('./components/AssetLibraryModal').then((m) => ({ default: m.AssetLibraryModal }))
);
const AiCopilotDrawer = lazy(() =>
  import('./components/AiCopilotDrawer').then((m) => ({ default: m.AiCopilotDrawer }))
);


const ASPECT_CLASSES: Record<AspectRatioId, string> = {
  full: 'w-full h-full',
  '16:9': 'aspect-video max-w-full max-h-full w-full',
  '1:1': 'aspect-square max-w-full max-h-full h-full',
  '9:16': 'aspect-[9/16] max-w-full max-h-full h-full',
};

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const log = logger.scope('app');

function loadStoredPresets(): SavedPreset[] {
  try {
    const raw = readWithLegacyFallback(localStorage, PRESETS_STORAGE_KEY, LEGACY_PRESETS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    // Corrupt or unreadable stored presets: start with an empty list (safe, user presets are re-creatable).
    log.warn('Could not read stored presets', err);
    return [];
  }
}

/**
 * Config coming from a #preset= link is untrusted: it is schema-validated by mergeStudioConfig and
 * any custom GLSL it carries is NEVER compiled or enabled automatically (GPU hang / abuse). The
 * code is parked in `pendingShaderCode` and the user must click "Enable" in a banner.
 */
function loadInitialLoad(): { config: StudioConfig; pendingShaderCode: string | null } {
  if (typeof window !== 'undefined' && window.location.hash.startsWith('#preset=')) {
    const decoded = decodeConfigFromHash(window.location.hash);
    if (decoded) {
      const sanitized = sanitizeStudioConfigPatch(decoded);
      const { config, pendingShaderCode } = stripShaderActivation(sanitized);
      return { config: mergeStudioConfig(config), pendingShaderCode };
    }
  }
  return { config: DEFAULT_CONFIG, pendingShaderCode: null };
}
const INITIAL_LOAD = loadInitialLoad();

// Config slice selectors: module-level so `useStore` keeps a stable snapshot function.
const selectConfig = (s: ConfigState) => s.config;
const selectPendingShaderCode = (s: ConfigState) => s.pendingShaderCode;
const selectHistoryPastCount = (s: ConfigState) => s.historyPast.length;
const selectHistoryFutureCount = (s: ConfigState) => s.historyFuture.length;
const selectTelemetry = (s: TelemetryState) => s.telemetry;
const selectNothing = () => null;

export default function App() {
  // External per-instance stores (TD-001, ADR-008): UI, toast, export, config + history, telemetry.
  const [stores] = useState(() => createAppStores(INITIAL_LOAD));
  const config = useStore(stores.config.store, selectConfig);
  const pendingShaderCode = useStore(stores.config.store, selectPendingShaderCode);
  const historyPastCount = useStore(stores.config.store, selectHistoryPastCount);
  const historyFutureCount = useStore(stores.config.store, selectHistoryFutureCount);
  const {
    update: updateConfig,
    undo: handleUndo,
    redo: handleRedo,
    setConfig,
    setPendingShaderCode,
  } = stores.config.actions;
  const {
    workspaceMode,
    nodesMounted,
    paintMounted,
    zenMode,
    leftOpen,
    rightOpen,
    showTelemetry,
    gizmoMode,
    globalDragActive,
    templatesOpen,
    assetLibraryOpen,
    commandPaletteOpen,
    copilotOpen,
    exportOpen,
  } = useStore(stores.ui.store);
  const {
    switchWorkspace,
    setWorkspaceMode,
    setNodesMounted,
    setPaintMounted,
    setZenMode,
    setShowTelemetry,
    setGizmoMode,
    setGlobalDragActive,
    setTemplatesOpen,
    setAssetLibraryOpen,
    setCommandPaletteOpen,
    setCopilotOpen,
    setExportOpen,
  } = stores.ui.actions;

  // Engine telemetry lives in its own slice; App reads it only while the command palette is open
  // (its subtitle shows live numbers). The header and the HUD subscribe on their own.
  const paletteTelemetry = useStore(
    stores.telemetry.store,
    commandPaletteOpen ? selectTelemetry : selectNothing
  );
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);
  const [glslError, setGlslError] = useState<{ error: string; line: number | null } | null>(null);
  const audioFileRef = useRef<File | null>(null);

  // Toast slice: stable function, the banner subscribes on its own (<ToastViewport />).
  const showToast = stores.toast.show;

  /** Runs a single-frame export after the on-demand assets are ready; failures are logged and toasted. */
  const runFrameExport = useCallback(
    (job: () => Promise<void>) => {
      void job().catch((err: unknown) => {
        log.error('Frame export failed', err);
        showToast('Esportazione non riuscita: motore 3D non disponibile. Riprova.', 6000, 'error');
      });
    },
    [showToast]
  );

  // .glyph Persistence Refs for Paint Pro & Node Graph
  const paintSnapshotGetterRef = useRef<(() => AsciiPaintSnapshot) | null>(null);
  const nodeSnapshotGetterRef = useRef<(() => NodeGraphSnapshot) | null>(null);
  const [paintRestored, setPaintRestored] = useState<AsciiPaintRestoredSnapshot | null>(null);
  const [nodeRestored, setNodeRestored] = useState<NodeGraphRestoredSnapshot | null>(null);
  const restoreCounterRef = useRef<number>(0);

  // Latest config, read at call time by handlers that derive a patch from the current value
  // ({ ...cur.pose, ... }, toggles). The store is updated synchronously, so several calls in one
  // tick (Copilot, LLM, relay batches, window.__GLYPHART__) each see the previous one; the rendered
  // `config` (or a ref synced after commit) would lose all but the last update (TD-032).
  const latestConfig = useCallback(() => stores.config.store.getState().config, [stores]);

  // Media / 3D / Audio / Vision / MIDI State
  const [webcamActive, setWebcamActive] = useState<boolean>(false);
  const [webcamVisionMode, setWebcamVisionMode] = useState<WebcamVisionMode>('off');
  const [webcamSensitivity, setWebcamSensitivity] = useState<number>(0.45);
  const [mediaLabel, setMediaLabel] = useState<string | null>(null);
  const [videoInfo, setVideoInfo] = useState<{ duration: number; currentTime: number; paused: boolean } | null>(null);
  const [modelLabel, setModelLabel] = useState<string>('Cyber Humanoid (Built-in 3D)');
  const [animationClips, setAnimationClips] = useState<string[]>([]);
  const [activeClipIndex, setActiveClipIndex] = useState<number>(-1);
  const [sceneObjects, setSceneObjects] = useState<SceneObject3D[]>([]);

  const [audioMode, setAudioMode] = useState<'off' | 'mic' | 'file'>('off');
  const [audioLabel, setAudioLabel] = useState<string | null>(null);
  const [audioLevel, setAudioLevel] = useState<number>(0);
  const [audioTelemetry, setAudioTelemetry] = useState<AudioTelemetry | null>(null);

  // WebMIDI Live VJ State
  const [midiConnected, setMidiConnected] = useState<boolean>(false);
  const [midiInputs, setMidiInputs] = useState<string[]>([]);
  const [midiMappings, setMidiMappings] = useState<MidiMapping[]>([]);
  const [midiLearningTarget, setMidiLearningTarget] = useState<MidiTargetParam | null>(null);

  // Live WebM Recording (export slice; the header reads it directly, ExportModal via props)
  const { recording, recordSeconds } = useStore(stores.exports.store);

  // Multi-Track Timeline & Saved Presets
  const [savedPresets, setSavedPresets] = useState<SavedPreset[]>(loadStoredPresets);
  const [keyframes, setKeyframes] = useState<TimelineKeyframe[]>([]);
  const [timelineDuration, setTimelineDuration] = useState<number>(8);
  const [timelineTime, setTimelineTime] = useState<number>(0);
  const [playingTimeline, setPlayingTimeline] = useState<boolean>(false);
  const [orbitReadout, setOrbitReadout] = useState<{ yaw: number; pitch: number }>({ yaw: 0, pitch: 0 });

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<AsciiWebGLEngine | null>(null);
  const midiEngineRef = useRef<MidiEngine | null>(null);
  const visionEngineRef = useRef<WebcamVisionEngine | null>(null);
  const videoElRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const dragRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });
  const activeGizmoAxisRef = useRef<'x' | 'y' | 'z' | null>(null);

  // Mount WebGL Engine
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new AsciiWebGLEngine(
      canvas,
      config,
      stores.telemetry.actions.setFps,
      setAudioLevel,
      stores.telemetry.actions.setTelemetry
    );
    engineRef.current = engine;
    if (config.customShader.code) {
      const res = engine.compileCustomShader(config.customShader.code);
      if (!res.ok && res.error) {
        setGlslError({ error: res.error, line: res.line });
      }
    }
    engine.start();

    const ro = new ResizeObserver(() => engine.resize());
    ro.observe(canvas);

    return () => {
      ro.disconnect();
      engine.dispose();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    engineRef.current?.updateConfig(config);
  }, [config]);

  useEffect(() => {
    engineRef.current?.syncSceneObjects3D(sceneObjects);
  }, [sceneObjects]);

  useEffect(() => {
    const id = requestAnimationFrame(() => engineRef.current?.resize());
    return () => cancelAnimationFrame(id);
  }, [leftOpen, rightOpen, zenMode, config.aspectRatio, workspaceMode]);

  // Pause WebGL2 GPU passes when the viewport is hidden behind Paint Pro or a fullscreen modal
  useEffect(() => {
    const hiddenOrCovered =
      workspaceMode === 'paint' || templatesOpen || assetLibraryOpen || exportOpen;
    engineRef.current?.setPausedOffscreen(hiddenOrCovered);
  }, [workspaceMode, templatesOpen, assetLibraryOpen, exportOpen]);

  // Persist presets
  useEffect(() => {
    try {
      localStorage.setItem(PRESETS_STORAGE_KEY, JSON.stringify(savedPresets));
    } catch (err) {
      // Storage full or unavailable (private mode): presets stay in memory for this session only.
      log.debug('Could not persist presets', err);
    }
  }, [savedPresets]);

  // Video scrub polling
  useEffect(() => {
    const timer = window.setInterval(() => {
      const v = videoElRef.current;
      if (v && !webcamActive && Number.isFinite(v.duration) && v.duration > 0) {
        setVideoInfo({ duration: v.duration, currentTime: v.currentTime, paused: v.paused });
      }
    }, 200);
    return () => clearInterval(timer);
  }, [webcamActive]);

  // Evaluate Multi-Track Keyframes at timestamp t (supports independent Camera/Motion/VFX/Palette tracks)
  const evaluateTimelineAt = useCallback(
    (timeSec: number) => {
      const sample = sampleTimelineAt(keyframes, timeSec);
      if (!sample) return;
      if (sample.orbitYaw !== undefined && sample.orbitPitch !== undefined) {
        engineRef.current?.setOrbit(sample.orbitYaw, sample.orbitPitch);
      }
      if (Object.keys(sample.patch).length > 0) {
        updateConfig(sample.patch, false);
      }
    },
    [keyframes, updateConfig]
  );

  // Unified .glyph Project Snapshot Builder (Config + Timeline + 3D Objects + Paint Pro + Node Graph)
  const buildCurrentGlyphProject = useCallback(
    (): GlyphProjectFile => {
      const cfg = latestConfig();
      return {
        format: GLYPH_FORMAT,
        version: GLYPH_PROJECT_VERSION,
        name: `glyphart_${cfg.scene}`,
        savedAt: Date.now(),
        config: cfg,
        timeline: {
          duration: timelineDuration,
          keyframes,
        },
        sceneObjects,
        paint: paintSnapshotGetterRef.current ? paintSnapshotGetterRef.current() : null,
        nodeGraph: nodeSnapshotGetterRef.current ? nodeSnapshotGetterRef.current() : null,
      };
    },
    [latestConfig, timelineDuration, keyframes, sceneObjects]
  );

  // Crash-Recovery IndexedDB Autosave
  // Paint and Node Graph own their data (read through snapshot getters), so their edits are signalled via revisions.
  const [paintRevision, setPaintRevision] = useState<number>(0);
  const [nodeGraphRevision, setNodeGraphRevision] = useState<number>(0);
  const handlePaintContentChange = useCallback(() => setPaintRevision(bumpRevision), []);
  const handleNodeGraphContentChange = useCallback(() => setNodeGraphRevision(bumpRevision), []);
  const autosaveChangeKey = useMemo(
    () =>
      buildAutosaveChangeKey({
        config,
        keyframes,
        timelineDuration,
        sceneObjects,
        paintRevision,
        nodeGraphRevision,
      }),
    [config, keyframes, timelineDuration, sceneObjects, paintRevision, nodeGraphRevision]
  );
  const { recoverableEntry, dismissRecovery, consumeRecovery } = useAutosave({
    buildProject: buildCurrentGlyphProject,
    changeKey: autosaveChangeKey,
  });

  const handleSaveGlyphProject = useCallback(() => {
    const project = buildCurrentGlyphProject();
    downloadGlyphProject(project, project.name);
    showToast('Progetto .glyph salvato (Scene + Timeline + 3D + Paint + Nodi)');
  }, [buildCurrentGlyphProject, showToast]);

  const handleLoadGlyphRaw = useCallback(
    (rawOrPartial: string | Partial<StudioConfig>): string | null => {
      const raw =
        typeof rawOrPartial === 'string' ? rawOrPartial : JSON.stringify(rawOrPartial);
      const result = parseGlyphProject(raw);
      if (!result.ok) return result.error;
      const proj = result.project;
      setPlayingTimeline(false);
      updateConfig(proj.config);
      if (!result.isLegacyConfig) {
        setTimelineDuration(proj.timeline.duration);
        setKeyframes(proj.timeline.keyframes);
        setSceneObjects(proj.sceneObjects);
        if (proj.paint) {
          setPaintMounted(true);
          restoreCounterRef.current += 1;
          setPaintRestored({ version: restoreCounterRef.current, data: proj.paint });
        }
        if (proj.nodeGraph) {
          setNodesMounted(true);
          restoreCounterRef.current += 1;
          setNodeRestored({ version: restoreCounterRef.current, data: proj.nodeGraph });
        }
      }
      if (proj.config.customShader.enabled && proj.config.customShader.code) {
        const res = engineRef.current?.compileCustomShader(proj.config.customShader.code);
        if (res && !res.ok) {
          setGlslError({ error: res.error ?? 'Errore GLSL', line: res.line });
        } else {
          setGlslError(null);
        }
      }
      showToast(
        result.isLegacyConfig
          ? 'Preset JSON caricato!'
          : `Progetto "${proj.name}" caricato (.glyph v${proj.version})`
      );
      return null;
    },
    [updateConfig, showToast, setNodesMounted, setPaintMounted]
  );

  const handleRestoreAutosave = useCallback(() => {
    const proj = consumeRecovery();
    if (!proj) return;
    handleLoadGlyphRaw(JSON.stringify(proj));
  }, [consumeRecovery, handleLoadGlyphRaw]);

  const handleLoadGlyphFile = useCallback(
    async (file: File): Promise<string | null> => {
      try {
        if (file.size > LIMITS.MAX_GLYPH_BYTES) {
          return `File troppo grande (max ${Math.round(LIMITS.MAX_GLYPH_BYTES / 1024 / 1024)} MB).`;
        }
        const text = await file.text();
        return handleLoadGlyphRaw(text);
      } catch (err) {
        log.warn('Reading .glyph file failed', err);
        return 'Impossibile leggere il file selezionato.';
      }
    },
    [handleLoadGlyphRaw]
  );

  // Multi-Track Timeline Playback Loop
  useEffect(() => {
    if (!playingTimeline || keyframes.length < 2) return;
    let raf = 0;
    let last = performance.now();
    let cur = timelineTime;

    const tick = (now: number) => {
      const dt = Math.min((now - last) * 0.001, 0.05);
      last = now;
      cur = (cur + dt) % timelineDuration;
      setTimelineTime(cur);
      evaluateTimelineAt(cur);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playingTimeline, keyframes, timelineDuration, evaluateTimelineAt]);

  // Collision-Free Global Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      const keyLower = e.key.toLowerCase();

      // Always allow Cmd/Ctrl+K (Command Palette) & Cmd/Ctrl+S (Save .glyph)
      if (mod && keyLower === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((v) => !v);
        return;
      }
      if (mod && keyLower === 's') {
        e.preventDefault();
        handleSaveGlyphProject();
        return;
      }
      if (mod && keyLower === 'e') {
        e.preventDefault();
        setExportOpen(true);
        return;
      }

      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (
        tag === 'INPUT' ||
        tag === 'TEXTAREA' ||
        tag === 'SELECT' ||
        target?.isContentEditable
      ) {
        return;
      }
      // Single-letter shortcuts must not fire while a dialog or menu has focus.
      if (target?.closest('[role="dialog"], [role="menu"]')) return;

      // Never steal Undo/Redo or single-letter shortcuts from Paint Pro or GLSL Lab!
      if (workspaceMode === 'paint' || workspaceMode === 'glsl') {
        return;
      }

      if (mod && keyLower === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (mod && keyLower === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (mod || e.altKey) return;

      if (keyLower === 'h') setZenMode((z) => !z);
      else if (keyLower === 't') setTemplatesOpen((v) => !v);
      else if (keyLower === 'a') setAssetLibraryOpen((v) => !v);
      else if (e.key === '1') switchWorkspace('studio');
      else if (e.key === '2') switchWorkspace('nodes');
      else if (e.key === '3') switchWorkspace('paint');
      else if (e.key === '4') switchWorkspace('glsl');
      else if (e.code === 'Space' && workspaceMode === 'studio') {
        e.preventDefault();
        updateConfig({ playing: !latestConfig().playing }, false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [latestConfig, handleUndo, handleRedo, handleSaveGlyphProject, switchWorkspace, updateConfig, workspaceMode, setAssetLibraryOpen, setCommandPaletteOpen, setExportOpen, setTemplatesOpen, setZenMode]);

  const stopMediaStreams = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoElRef.current) {
      videoElRef.current.pause();
      videoElRef.current.srcObject = null;
      videoElRef.current.src = '';
      videoElRef.current = null;
    }
    setWebcamActive(false);
    setVideoInfo(null);
  }, []);

  useEffect(() => () => stopMediaStreams(), [stopMediaStreams]);

  // Media Upload
  const handleMediaFile = useCallback(
    (file: File) => {
      stopMediaStreams();
      const url = URL.createObjectURL(file);
      if (file.type.startsWith('video/')) {
        const video = document.createElement('video');
        video.src = url;
        video.loop = true;
        video.muted = true;
        video.playsInline = true;
        video.crossOrigin = 'anonymous';
        video.onloadedmetadata = () => {
          video.play().catch((err: unknown) => {
            // Autoplay can be blocked by the browser; the user can press play in the media controls.
            log.debug('Video autoplay blocked', err);
          });
          videoElRef.current = video;
          engineRef.current?.setMediaElement(video, video.videoWidth, video.videoHeight);
          setMediaLabel(file.name);
          setVideoInfo({ duration: video.duration, currentTime: 0, paused: false });
          updateConfig({ scene: 'media_upload', colorMode: 'source' });
        };
      } else {
        const img = new Image();
        img.onload = () => {
          engineRef.current?.setMediaElement(img, img.naturalWidth, img.naturalHeight);
          setMediaLabel(file.name);
          updateConfig({ scene: 'media_upload', colorMode: 'source' });
          URL.revokeObjectURL(url);
        };
        img.src = url;
      }
    },
    [stopMediaStreams, updateConfig]
  );

  // Send Hand-Drawn Frame from ASCII Paint Studio to GPU VFX Pipeline
  const handleSendPaintToGpu = useCallback(
    (paintCanvas: HTMLCanvasElement) => {
      stopMediaStreams();
      engineRef.current?.setMediaElement(paintCanvas, paintCanvas.width, paintCanvas.height);
      setMediaLabel('ASCII Paint Frame');
      updateConfig({ scene: 'media_upload', colorMode: 'source', cellSize: 8 });
      setWorkspaceMode('studio');
    },
    [stopMediaStreams, updateConfig, setWorkspaceMode]
  );

  const handleToggleWebcam = useCallback(async () => {
    if (webcamActive) {
      stopMediaStreams();
      engineRef.current?.setMediaElement(null);
      setMediaLabel(null);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 } },
        audio: false,
      });
      const video = document.createElement('video');
      video.srcObject = stream;
      video.muted = true;
      video.playsInline = true;
      await video.play();
      streamRef.current = stream;
      videoElRef.current = video;
      setWebcamActive(true);
      setMediaLabel('Webcam Live');
      engineRef.current?.setMediaElement(video, video.videoWidth || 1280, video.videoHeight || 720);
      updateConfig({ scene: 'media_upload' });
    } catch (err) {
      log.warn('Webcam start failed', err);
      setMediaLabel('Webcam non disponibile');
      showToast('Webcam non disponibile: controlla i permessi del browser e che nessun\u2019altra app la usi.', 6000, 'error');
    }
  }, [webcamActive, stopMediaStreams, updateConfig, showToast]);

  // 3D VRM / GLB / GLTF / OBJ Upload
  const handleModelFile = useCallback(
    async (file: File) => {
      if (!engineRef.current) return;
      try {
        const { name, clips } = await engineRef.current.load3DModel(file);
        setModelLabel(name);
        setAnimationClips(clips);
        setActiveClipIndex(clips.length > 0 ? 0 : -1);
        updateConfig({ scene: 'model_3d' });
      } catch (err) {
        log.error('3D model load failed', file.name, err);
        setModelLabel('Errore caricamento 3D');
        showToast(`Impossibile caricare il modello 3D "${file.name}": file corrotto o formato non supportato.`, 6000, 'error');
      }
    },
    [updateConfig, showToast]
  );

  const handleResetModel = useCallback(() => {
    if (!engineRef.current) return;
    const { name, clips } = engineRef.current.reset3DModel();
    setModelLabel(name);
    setAnimationClips(clips);
    setActiveClipIndex(-1);
    engineRef.current.resetOrbit();
  }, []);

  // Audio FFT
  const handleToggleAudioMic = useCallback(async () => {
    const ae = engineRef.current?.audioEngine;
    if (!ae) return;
    if (audioMode === 'mic') {
      ae.stop();
      setAudioMode('off');
      setAudioLabel(null);
      updateConfig({ audioReactive: false }, false);
      return;
    }
    const ok = await ae.startMic();
    if (ok) {
      setAudioMode('mic');
      setAudioLabel(ae.label);
      updateConfig({ audioReactive: true }, false);
    } else {
      setAudioLabel('Microfono non disponibile');
      showToast(describeAudioFailure(ae.getLastErrorKind() ?? 'other', 'mic'), 6000);
    }
  }, [audioMode, updateConfig, showToast]);

  const handleAudioFile = useCallback(
    async (file: File) => {
      const ae = engineRef.current?.audioEngine;
      if (!ae) return;
      const ok = await ae.startAudioFile(file);
      if (ok) {
        audioFileRef.current = file;
        setAudioMode('file');
        setAudioLabel(ae.label);
        updateConfig({ audioReactive: true }, false);
      } else {
        showToast(describeAudioFailure(ae.getLastErrorKind() ?? 'other', 'file', file.name), 6000);
      }
    },
    [updateConfig, showToast]
  );

  const handleStopAudio = useCallback(() => {
    engineRef.current?.audioEngine.stop();
    audioFileRef.current = null;
    setAudioMode('off');
    setAudioLabel(null);
    setAudioLevel(0);
    setAudioTelemetry(null);
    updateConfig({ audioReactive: false }, false);
  }, [updateConfig]);

  // v5.5 Asset Library Handlers (16 Offline 3D Sculptures, SVG -> 3D Extrusion, Online CC0 .glb URLs)
  const handleSelectSculpture = useCallback(
    (id: BuiltInSculptureId, name: string) => {
      engineRef.current?.setBuiltInSculpture(id);
      setModelLabel(`${name} (3D Built-in)`);
      setAnimationClips([]);
      setActiveClipIndex(-1);
      updateConfig({
        scene: 'model_3d',
        builtInSculpture: id,
        customShader: { ...latestConfig().customShader, enabled: false },
      });
      setAssetLibraryOpen(false);
      showToast(`Scultura 3D "${name}" caricata nello Studio!`);
    },
    [latestConfig, updateConfig, showToast, setAssetLibraryOpen]
  );

  const handleAddSvg3D = useCallback(
    (name: string, svgMarkup: string, color: string) => {
      const nextObj: SceneObject3D = {
        id: `svg3d_${Date.now()}`,
        name: name || 'SVG 3D',
        kind: 'svg3d',
        position: [0, 0, 0],
        rotation: [0, 0, 0],
        scale: [1.15, 1.15, 1.15],
        color,
        emissive: true,
        svgMarkup,
        extrudeDepth: 0.28,
        roughness: 0.22,
        metalness: 0.72,
        autoSpin: 0.55,
        visible: true,
      };
      setSceneObjects((prev) => [...prev, nextObj]);
      updateConfig({
        scene: 'model_3d',
        customShader: { ...latestConfig().customShader, enabled: false },
      });
      setGizmoMode('translate');
      setAssetLibraryOpen(false);
      showToast(`SVG "${name}" estruso in 3D con PBR & Auto-Spin!`);
    },
    [latestConfig, updateConfig, showToast, setAssetLibraryOpen, setGizmoMode]
  );

  const handleUploadSvgFile = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        if (!text.includes('<svg')) {
          showToast('File SVG non valido', undefined, 'error');
          return;
        }
        const label = file.name.replace(/\.svg$/i, '');
        handleAddSvg3D(label, text, latestConfig().colors[1] || '#38bdf8');
      } catch (err) {
        log.warn('SVG file read failed', file.name, err);
        showToast('Errore nella lettura del file .svg', undefined, 'error');
      }
    },
    [latestConfig, handleAddSvg3D, showToast]
  );

  const handleLoadGlbUrl = useCallback(
    async (url: string, name: string) => {
      const engine = engineRef.current;
      if (!engine) return;
      const res = await engine.loadModelFromUrl(url, name);
      setModelLabel(res.name);
      setAnimationClips(res.clips);
      setActiveClipIndex(res.clips.length > 0 ? 0 : -1);
      updateConfig({
        scene: 'model_3d',
        customShader: { ...latestConfig().customShader, enabled: false },
      });
      setAssetLibraryOpen(false);
      showToast(`Modello CC0 "${res.name}" caricato!`);
    },
    [latestConfig, updateConfig, showToast, setAssetLibraryOpen]
  );

  // Sync active 3D Gizmo overlay to ThreeModelRenderer
  useEffect(() => {
    const activeObj =
      config.scene === 'model_3d' && sceneObjects.length > 0
        ? sceneObjects[sceneObjects.length - 1]
        : null;
    engineRef.current?.setGizmoState(
      activeObj ? activeObj.id : null,
      activeObj ? gizmoMode : 'off'
    );
  }, [config.scene, sceneObjects, gizmoMode]);

  // Poll Audio FFT 2048 Telemetry (BPM, Beat Pulse, 16-bar spectrum, transport) when active
  useEffect(() => {
    if (audioMode === 'off') return;
    const timer = window.setInterval(() => {
      const tel = engineRef.current?.getAudioTelemetry();
      if (tel) setAudioTelemetry(tel);
    }, 85);
    return () => clearInterval(timer);
  }, [audioMode]);

  // Webcam Vision Engine Loop (Human Silhouette Segmentation + 3D Humanoid Pose MoCap)
  useEffect(() => {
    if (!webcamActive || webcamVisionMode === 'off') {
      const v = videoElRef.current;
      if (webcamActive && v) {
        engineRef.current?.setMediaElement(v, v.videoWidth || 640, v.videoHeight || 480);
      }
      return;
    }

    if (!visionEngineRef.current) {
      visionEngineRef.current = new WebcamVisionEngine();
    }
    const vision = visionEngineRef.current;
    vision.setMode(webcamVisionMode);
    vision.setSensitivity(webcamSensitivity);

    if (webcamVisionMode === 'silhouette') {
      const out = vision.getOutputCanvas();
      engineRef.current?.setMediaElement(out, out.width, out.height);
    }

    let raf = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = Math.min((now - lastTs) * 0.001, 0.1);
      lastTs = now;
      const video = videoElRef.current;
      if (video && video.readyState >= 2) {
        const poseOut = vision.processFrame(video, dt);
        if (webcamVisionMode === 'mocap' && poseOut && poseOut.confidence > 0.08) {
          setConfig((prev) => ({
            ...prev,
            pose: {
              ...prev.pose,
              headYaw: poseOut.headYaw,
              armsRaise: poseOut.armsRaise,
              torsoTwist: poseOut.torsoTwist,
            },
          }));
        }
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [webcamActive, webcamVisionMode, webcamSensitivity, setConfig]);

  // Dispose Vision & MIDI engines on unmount
  useEffect(() => {
    return () => {
      visionEngineRef.current?.dispose();
      midiEngineRef.current?.dispose();
    };
  }, []);

  // WebMIDI Live VJ Controller Handlers
  const MIDI_RANGES: Record<MidiTargetParam, [number, number]> = useMemo(
    () => ({
      speed: [0.1, 2.5],
      intensity: [0.3, 2.0],
      scale: [0.5, 2.0],
      bloom: [0, 1],
      trails: [0, 0.92],
      glitch: [0, 1],
      rgbSplit: [0, 1],
      cellSize: [6, 18],
      waveWarp: [0, 1],
      kaleidoscope: [0, 10],
      overlayOpacity: [0, 1],
    }),
    []
  );

  const handleConnectMidi = useCallback(async () => {
    if (!midiEngineRef.current) {
      const midi = new MidiEngine();
      midi.onParamChange = (target, value) => {
        if (target === 'overlayOpacity') {
          setConfig((prev) => ({ ...prev, overlay: { ...prev.overlay, opacity: value } }));
        } else if (target === 'cellSize' || target === 'kaleidoscope') {
          updateConfig({ [target]: Math.round(value) }, false);
        } else {
          updateConfig({ [target]: value }, false);
        }
      };
      midi.onLearnComplete = (mapping) => {
        setMidiLearningTarget(null);
        setMidiMappings(midi.getMappings());
        showToast(`MIDI mappato: CC${mapping.cc} → ${mapping.target}`);
      };
      midi.onDevicesChange = (inputs) => setMidiInputs(inputs);
      midiEngineRef.current = midi;
    }
    const res = await midiEngineRef.current.connect();
    if (res.ok) {
      setMidiConnected(true);
      setMidiInputs(res.inputs);
      showToast(
        res.inputs.length > 0
          ? `WebMIDI connesso (${res.inputs.length} controller)`
          : 'WebMIDI attivo (collega un controller USB/MIDI)'
      );
    } else {
      showToast(res.error ?? 'WebMIDI non supportato da questo browser');
    }
  }, [updateConfig, setConfig, showToast]);

  const handleStartMidiLearn = useCallback(
    (target: MidiTargetParam) => {
      const midi = midiEngineRef.current;
      if (!midi) return;
      const [min, max] = MIDI_RANGES[target];
      midi.startLearn(target, min, max);
      setMidiLearningTarget(target);
      showToast(`MIDI Learn: muovi un knob/fader per mappare "${target}"`);
    },
    [MIDI_RANGES, showToast]
  );

  const handleCancelMidiLearn = useCallback(() => {
    midiEngineRef.current?.cancelLearn();
    setMidiLearningTarget(null);
  }, []);

  const handleRemoveMidiMapping = useCallback((id: string) => {
    const midi = midiEngineRef.current;
    if (!midi) return;
    midi.removeMapping(id);
    setMidiMappings(midi.getMappings());
  }, []);

  // Live WebM Recorder (with real Audio Muxing when Audio FFT is active!)
  const handleToggleRecord = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const result = stores.exports.toggleRecording({
      canvas,
      audioStream: engineRef.current?.audioEngine.getAudioStream(),
      fileName: `glyphart_${config.scene}.webm`,
      download: downloadBlob,
    });
    if (result === 'failed') {
      showToast('Registrazione non avviata: il browser non supporta MediaRecorder o il canvas non è disponibile.', 6000);
    }
  }, [stores, config.scene, showToast]);

  // Helper: deterministic stepFrame that bakes Multi-Track Timeline AND Offline Audio FFT bands into offline exports!
  const createTimelineBakedStep = useCallback(
    (
      engine: AsciiWebGLEngine,
      offlineAudioFrames?: OfflineAudioBandFrame[] | null,
      frameOptions?: ExportFrameOptions
    ) => {
      const baseCfg = latestConfig();
      const baseOrbit = engine.getOrbit();
      const baseSimTime = engine.getSimTime();
      const kfs = keyframes;
      const dur = Math.max(0.5, timelineDuration);
      let elapsed = 0;
      let frameIdx = 0;

      const stepFrame = (dt: number) => {
        if (kfs.length >= 2) {
          const t = elapsed % dur;
          const sample = sampleTimelineAt(kfs, t);
          if (sample) {
            if (sample.orbitYaw !== undefined && sample.orbitPitch !== undefined) {
              engine.setOrbit(sample.orbitYaw, sample.orbitPitch);
            }
            if (Object.keys(sample.patch).length > 0) {
              engine.updateConfig({ ...baseCfg, ...sample.patch });
            }
          }
        }
        if (offlineAudioFrames && offlineAudioFrames.length > 0) {
          const bandFrame =
            offlineAudioFrames[Math.min(frameIdx, offlineAudioFrames.length - 1)];
          engine.setOfflineAudioOverride(bandFrame);
        }
        engine.renderDeterministicFrame(dt, frameOptions);
        elapsed += dt;
        frameIdx += 1;
      };

      const restore = () => {
        engine.setOfflineAudioOverride(null);
        engine.setOrbit(baseOrbit.yaw, baseOrbit.pitch);
        engine.setSimTime(baseSimTime);
        engine.updateConfig(baseCfg);
      };

      return { stepFrame, restore };
    },
    [latestConfig, keyframes, timelineDuration]
  );

  const extractOfflineAudioForExport = useCallback(
    async (
      durationSec: number,
      fpsVal: number
    ): Promise<OfflineAudioBandFrame[] | null> => {
      const file = audioFileRef.current;
      if (!file || !latestConfig().audioReactive) return null;
      try {
        return await extractOfflineAudioBands(file, fpsVal, durationSec);
      } catch (err) {
        // Export continues without audio-reactive bands; the visible export still succeeds.
        log.warn('Offline audio band extraction failed, exporting without audio reactivity', err);
        return null;
      }
    },
    [latestConfig]
  );

  // Broadcast Offline MP4 / GIF Handlers (Timeline + Offline Audio FFT Baked!)
  // A missing encoder chunk (ADR-009) is shown inline by ExportModal AND as a global toast, so it is
  // noticed even if the modal is closed while the chunk downloads (TD-029). The error still propagates.
  const toastEncoderLoadError = useCallback(
    (err: unknown) => {
      if (err instanceof Error && err.message === ENCODER_LOAD_ERROR_IT) showToast(ENCODER_LOAD_ERROR_IT, 6000, 'error');
    },
    [showToast]
  );

  const handleExportMp4 = useCallback(
    async (durationSec: number, fpsVal: number, onProgress: (p: number) => void, signal: AbortSignal) => {
      const canvas = canvasRef.current;
      const engine = engineRef.current;
      if (!canvas || !engine) return;
      await engine.whenAssetsReady(); // model_3d: the on-demand 3D chunk must be in before frame 0 (ADR-007)
      engine.stop();
      const offlineAudio = await extractOfflineAudioForExport(durationSec, fpsVal);
      const { stepFrame, restore } = createTimelineBakedStep(engine, offlineAudio);
      try {
        const blob = await exportOfflineMp4({
          canvas,
          stepFrame,
          durationSec,
          fps: fpsVal,
          audioFile: audioFileRef.current,
          onProgress,
          signal,
        });
        downloadBlob(blob, `glyphart_${config.scene}_${fpsVal}fps.mp4`);
      } catch (err) {
        toastEncoderLoadError(err);
        throw err;
      } finally {
        restore();
        engine.start();
      }
    },
    [config.scene, createTimelineBakedStep, extractOfflineAudioForExport, toastEncoderLoadError]
  );

  const handleExportGif = useCallback(
    async (
      durationSec: number,
      fpsVal: number,
      onProgress: (p: number) => void,
      signal: AbortSignal,
      options?: ExportFrameOptions
    ) => {
      const canvas = canvasRef.current;
      const engine = engineRef.current;
      if (!canvas || !engine) return;
      await engine.whenAssetsReady(); // model_3d: the on-demand 3D chunk must be in before frame 0 (ADR-007)
      engine.stop();
      const transparent = options?.transparent === true;
      const offlineAudio = await extractOfflineAudioForExport(durationSec, fpsVal);
      const { stepFrame, restore } = createTimelineBakedStep(engine, offlineAudio, options);
      try {
        const blob = await exportAnimatedGif({
          // Transparent (ADR-011): frames come from the engine's straight-alpha export canvas.
          canvas: transparent ? engine.prepareTransparentExport() : canvas,
          stepFrame,
          durationSec,
          fps: fpsVal,
          width: 640,
          transparent,
          onProgress,
          signal,
        });
        downloadBlob(blob, `glyphart_${config.scene}${transparent ? '_alpha' : ''}.gif`);
      } catch (err) {
        toastEncoderLoadError(err);
        throw err;
      } finally {
        restore();
        engine.start();
      }
    },
    [config.scene, createTimelineBakedStep, extractOfflineAudioForExport, toastEncoderLoadError]
  );

  // PNG Sequence ZIP Export (Timeline + Offline Audio FFT Baked!)
  const handleExportPngZip = useCallback(
    async (
      durationSec: number,
      fpsVal: number,
      onProgress: (p: number) => void,
      signal: AbortSignal,
      options?: ExportFrameOptions
    ) => {
      const canvas = canvasRef.current;
      const engine = engineRef.current;
      if (!canvas || !engine) return;
      await engine.whenAssetsReady(); // model_3d: the on-demand 3D chunk must be in before frame 0 (ADR-007)
      engine.stop();
      const transparent = options?.transparent === true;
      const offlineAudio = await extractOfflineAudioForExport(durationSec, fpsVal);
      const { stepFrame, restore } = createTimelineBakedStep(engine, offlineAudio, options);
      try {
        const blob = await exportPngSequenceZip({
          canvas: transparent ? engine.prepareTransparentExport() : canvas,
          stepFrame,
          durationSec,
          fps: fpsVal,
          onProgress,
          signal,
        });
        downloadBlob(blob, `glyphart_${config.scene}_${fpsVal}fps_${transparent ? 'alpha_' : ''}frames.zip`);
      } finally {
        restore();
        engine.start();
      }
    },
    [config.scene, createTimelineBakedStep, extractOfflineAudioForExport]
  );

  // WebM VP9/VP8 with alpha (ADR-011): always transparent, video only.
  const handleExportWebmAlpha = useCallback(
    async (durationSec: number, fpsVal: number, onProgress: (p: number) => void, signal: AbortSignal) => {
      const engine = engineRef.current;
      if (!engine) return;
      await engine.whenAssetsReady();
      engine.stop();
      const offlineAudio = await extractOfflineAudioForExport(durationSec, fpsVal);
      const { stepFrame, restore } = createTimelineBakedStep(engine, offlineAudio, { transparent: true });
      try {
        const blob = await exportOfflineWebmAlpha({
          canvas: engine.prepareTransparentExport(),
          stepFrame,
          durationSec,
          fps: fpsVal,
          onProgress,
          signal,
        });
        downloadBlob(blob, `glyphart_${config.scene}_${fpsVal}fps_alpha.webm`);
      } catch (err) {
        toastEncoderLoadError(err);
        throw err;
      } finally {
        restore();
        engine.start();
      }
    },
    [config.scene, createTimelineBakedStep, extractOfflineAudioForExport, toastEncoderLoadError]
  );

  // ANSI 24-Bit TrueColor (.ans) & Non-Blocking Async Executable Terminal Animation (.sh)
  const handleDownloadAnsiFrame = useCallback(
    (cols: number, rows: number, includeBg: boolean) =>
      runFrameExport(async () => {
        const engine = engineRef.current;
        if (!engine) return;
        await engine.whenAssetsReady();
        const grid = engine.captureAsciiGrid(cols, rows);
        const ans = frameToAnsi24Bit(grid, includeBg);
        downloadBlob(
          new Blob([ans], { type: 'text/plain;charset=utf-8' }),
          `glyphart_${config.scene}.ans`
        );
      }),
    [config.scene, runFrameExport]
  );

  const handleDownloadAnsiScript = useCallback(
    async (
      durationSec: number,
      fpsVal: number,
      cols: number,
      rows: number,
      includeBg: boolean,
      onProgress?: (pct: number) => void,
      signal?: AbortSignal
    ) => {
      const engine = engineRef.current;
      if (!engine) return;
      await engine.whenAssetsReady(); // model_3d: the on-demand 3D chunk must be in before frame 0 (ADR-007)
      engine.stop();
      const offlineAudio = await extractOfflineAudioForExport(durationSec, fpsVal);
      const { stepFrame, restore } = createTimelineBakedStep(engine, offlineAudio);
      try {
        const totalFrames = Math.max(1, Math.min(180, Math.round(durationSec * fpsVal)));
        const dt = 1 / Math.max(1, fpsVal);
        const frames: AsciiGridFrame[] = [];
        onProgress?.(0);
        for (let i = 0; i < totalFrames; i++) {
          if (signal?.aborted) {
            const abortErr = new Error('Esportazione annullata');
            abortErr.name = 'AbortError';
            throw abortErr;
          }
          stepFrame(dt);
          frames.push(engine.captureAsciiGrid(cols, rows));
          onProgress?.(((i + 1) / totalFrames) * 98);
          if (i % 3 === 2) {
            await new Promise<void>((resolve) => setTimeout(resolve, 0));
          }
        }
        const sh = buildTerminalShellScript(frames, fpsVal, includeBg);
        onProgress?.(100);
        downloadBlob(
          new Blob([sh], { type: 'text/x-shellscript;charset=utf-8' }),
          `glyphart_${config.scene}_anim.sh`
        );
      } finally {
        restore();
        engine.start();
      }
    },
    [config.scene, createTimelineBakedStep, extractOfflineAudioForExport]
  );

  // Custom Font Loader (.ttf / .otf / .woff2)
  const handleUploadCustomFont = useCallback(
    async (file: File) => {
      try {
        const familyName = await loadCustomFontFile(file);
        updateConfig({ customFontName: familyName });
        showToast(`Font custom "${file.name}" caricato nell'atlante GPU!`);
      } catch (err) {
        log.error('Custom font load failed', file.name, err);
        showToast(`Errore nel caricamento del font "${file.name}"`, undefined, 'error');
      }
    },
    [updateConfig, showToast]
  );

  // Global Drag & Drop File Router (.glyph/.json, .svg -> 3D, fonts, 3D models, audio, images/video)
  const handleGlobalFileDrop = useCallback(
    async (file: File) => {
      const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
      if (ext === 'glyph' || ext === 'json') {
        const err = await handleLoadGlyphFile(file);
        if (err) showToast(`Errore progetto: ${err}`);
      } else if (ext === 'svg') {
        await handleUploadSvgFile(file);
      } else if (['ttf', 'otf', 'woff', 'woff2'].includes(ext)) {
        await handleUploadCustomFont(file);
      } else if (['glb', 'gltf', 'vrm', 'obj'].includes(ext)) {
        await handleModelFile(file);
        showToast(`Modello 3D "${file.name}" caricato!`);
      } else if (file.type.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'flac'].includes(ext)) {
        await handleAudioFile(file);
        showToast(`Audio FFT "${file.name}" attivo!`);
      } else if (file.type.startsWith('image/') || file.type.startsWith('video/')) {
        handleMediaFile(file);
        showToast(`Media "${file.name}" caricato nel motore GPU!`);
      } else {
        showToast(`Formato non supportato: .${ext || 'file'}`);
      }
    },
    [
      handleLoadGlyphFile,
      handleUploadSvgFile,
      handleUploadCustomFont,
      handleModelFile,
      handleAudioFile,
      handleMediaFile,
      showToast,
    ]
  );

  // Live GLSL / Shadertoy Compile
  const handleCompileCustomShader = useCallback((code: string) => {
    const engine = engineRef.current;
    if (!engine) return;
    const res = engine.compileCustomShader(code);
    if (res.ok) {
      setGlslError(null);
    } else {
      setGlslError({ error: res.error ?? 'Errore di compilazione GLSL', line: res.line });
    }
  }, []);

  // A #preset= link carried custom GLSL: only compile/enable it after an explicit user click.
  const handleEnablePendingShader = useCallback(() => {
    if (!pendingShaderCode) return;
    const res = engineRef.current?.compileCustomShader(pendingShaderCode);
    if (res && !res.ok) {
      setGlslError({ error: res.error ?? 'Errore GLSL', line: res.line });
    } else {
      setGlslError(null);
      updateConfig({
        customShader: { ...latestConfig().customShader, code: pendingShaderCode, enabled: true },
      });
    }
    setPendingShaderCode(null);
  }, [latestConfig, pendingShaderCode, updateConfig, setPendingShaderCode]);

  // Template Gallery 1-Click Remix
  const handleApplyTemplate = useCallback(
    (tpl: TemplateItem) => {
      setPlayingTimeline(false);
      const next = mergeStudioConfig(tpl.config);
      updateConfig(next);
      setActiveTemplateId(tpl.id);
      if (next.scene === 'model_3d' && next.builtInSculpture) {
        engineRef.current?.setBuiltInSculpture(next.builtInSculpture);
        setModelLabel(`${tpl.name} (3D Built-in)`);
      }
      if (next.customShader.enabled && next.customShader.code) {
        const res = engineRef.current?.compileCustomShader(next.customShader.code);
        if (res && !res.ok) {
          setGlslError({ error: res.error ?? 'Errore GLSL', line: res.line });
        } else {
          setGlslError(null);
        }
      }
      setTemplatesOpen(false);
      showToast(`Template "${tpl.name}" applicato!`);
    },
    [updateConfig, showToast, setTemplatesOpen]
  );

  const handleResetAll = useCallback(() => {
    setPlayingTimeline(false);
    setActiveTemplateId(null);
    updateConfig(DEFAULT_CONFIG);
    engineRef.current?.resetOrbit();
    showToast('Configurazione ripristinata al default');
  }, [updateConfig, showToast]);

  // Command Palette (Cmd+K) Actions
  const commandPaletteActions = useMemo<CommandPaletteAction[]>(() => {
    const baseActions: CommandPaletteAction[] = [
      // Workspaces
      {
        id: 'ws_studio',
        label: '3D Studio',
        subtitle: 'Viewport principale + Inspector & Timeline',
        category: 'Workspace',
        shortcut: '1',
        active: workspaceMode === 'studio',
        onSelect: () => switchWorkspace('studio'),
      },
      {
        id: 'ws_nodes',
        label: 'Visual Node Graph',
        subtitle: 'Editor visuale pipeline a nodi & LFO modulari',
        category: 'Workspace',
        shortcut: '2',
        active: workspaceMode === 'nodes',
        onSelect: () => switchWorkspace('nodes'),
      },
      {
        id: 'ws_paint',
        label: 'ASCII Paint Pro',
        subtitle: 'Disegno Multi-Layer FG+BG, Smart Box-Draw & GIF/Spritesheet',
        category: 'Workspace',
        shortcut: '3',
        active: workspaceMode === 'paint',
        onSelect: () => switchWorkspace('paint'),
      },
      {
        id: 'ws_glsl',
        label: 'Live GLSL / Shadertoy Lab',
        subtitle: 'Syntax Highlighting, @slider live, u_audio & hot-reload',
        category: 'Workspace',
        shortcut: '4',
        active: workspaceMode === 'glsl',
        onSelect: () => switchWorkspace('glsl'),
      },
      // Project & Quick Actions
      {
        id: 'proj_assets',
        label: 'Apri Libreria Asset 3D & SVG (Animali, Oggetti, CC0)',
        subtitle: '16 Sculture 3D offline + 16 SVG → 3D + 12 Modelli .GLB CC0',
        category: 'Progetto',
        shortcut: 'A',
        keywords: 'animals wolf dragon skull svg 3d glb cc0 objects library',
        onSelect: () => setAssetLibraryOpen(true),
      },
      {
        id: 'proj_templates',
        label: 'Apri Galleria 60 Template (Preview Live)',
        subtitle: 'Esplora e remixa 60 preset pronti in 8 categorie',
        category: 'Progetto',
        shortcut: 'T',
        keywords: 'presets gallery remix templates',
        onSelect: () => setTemplatesOpen(true),
      },
      {
        id: 'proj_save',
        label: 'Salva Progetto Completo (.glyph)',
        subtitle: 'Esporta Scene + Timeline + 3D + Paint + Nodi',
        category: 'Progetto',
        shortcut: '⌘S',
        keywords: 'save export project file backup',
        onSelect: handleSaveGlyphProject,
      },
      {
        id: 'proj_export',
        label: 'Apri Broadcast Export Center',
        subtitle: 'MP4 con Audio Mux, GIF, PNG ZIP, ANSI .ans/.sh, <glyph-embed>, React',
        category: 'Progetto',
        shortcut: '⌘E',
        keywords: 'mp4 gif zip ansi html react embed',
        onSelect: () => setExportOpen(true),
      },
      {
        id: 'fx_split',
        label: config.splitView ? 'Disattiva Split-View' : 'Attiva Split-View Originale vs GPU',
        subtitle: 'Confronto in tempo reale prima/dopo',
        category: 'VFX & Azioni',
        active: config.splitView,
        onSelect: () => updateConfig({ splitView: !latestConfig().splitView }),
      },
      {
        id: 'fx_loop',
        label: config.seamlessLoop ? 'Disattiva Seamless Loop' : 'Attiva Seamless Loop Armonico',
        subtitle: `Ciclo perfetto senza stacchi (${config.loopDuration}s)`,
        category: 'VFX & Azioni',
        active: config.seamlessLoop,
        onSelect: () => updateConfig({ seamlessLoop: !latestConfig().seamlessLoop }),
      },
      {
        id: 'fx_overlay',
        label: config.overlay.enabled ? 'Disattiva Multi-Layer Overlay' : 'Attiva Multi-Layer Compositor',
        subtitle: `Layer 2: ${config.overlay.scene} (${config.overlay.blendMode})`,
        category: 'VFX & Azioni',
        active: config.overlay.enabled,
        onSelect: () => {
          const { overlay } = latestConfig();
          updateConfig({ overlay: { ...overlay, enabled: !overlay.enabled } });
        },
      },
      {
        id: 'fx_zen',
        label: zenMode ? 'Esci da Zen Mode' : 'Attiva Zen Mode (Schermo Pulito)',
        subtitle: 'Nascondi tutti i pannelli UI',
        category: 'VFX & Azioni',
        shortcut: 'H',
        active: zenMode,
        onSelect: () => setZenMode((z) => !z),
      },
      {
        id: 'fx_telemetry',
        label: showTelemetry ? 'Nascondi GPU Telemetry HUD' : 'Mostra GPU Telemetry HUD',
        subtitle: (() => {
          const t = paletteTelemetry ?? stores.telemetry.store.getState().telemetry;
          return `${t.fps} FPS · ${t.passes} pass GPU · ${t.vramMb.toFixed(1)} MB`;
        })(),
        category: 'VFX & Azioni',
        active: showTelemetry,
        onSelect: () => setShowTelemetry((v) => !v),
      },
      {
        id: 'fx_undo',
        label: 'Annulla (Undo)',
        subtitle: `${historyPastCount} passi disponibili`,
        category: 'VFX & Azioni',
        shortcut: '⌘Z',
        onSelect: handleUndo,
      },
      {
        id: 'fx_redo',
        label: 'Ripeti (Redo)',
        subtitle: `${historyFutureCount} passi disponibili`,
        category: 'VFX & Azioni',
        shortcut: '⌘⇧Z',
        onSelect: handleRedo,
      },
      {
        id: 'fx_reset',
        label: 'Ripristina Configurazione Default',
        subtitle: 'Reset completo parametri e camera',
        category: 'VFX & Azioni',
        onSelect: handleResetAll,
      },
    ];

    const styleActions: CommandPaletteAction[] = RENDER_STYLES.map((st) => ({
      id: `style_${st.id}`,
      label: `Stile: ${st.name}`,
      subtitle: st.desc,
      category: 'Stile GPU',
      keywords: `${st.tag} render style`,
      active: config.renderStyle === st.id,
      onSelect: () => updateConfig({ renderStyle: st.id }),
    }));

    const sceneActions: CommandPaletteAction[] = SCENES.map((sc) => ({
      id: `scene_${sc.id}`,
      label: `Scena: ${sc.name}`,
      subtitle: sc.description,
      category: 'Scena',
      keywords: `${sc.category} ${sc.tag}`,
      active: config.scene === sc.id,
      onSelect: () => {
        updateConfig({ scene: sc.id, customShader: { ...latestConfig().customShader, enabled: false } });
        if (workspaceMode !== 'studio') switchWorkspace('studio');
      },
    }));

    const templateActions: CommandPaletteAction[] = TEMPLATES.map((tpl) => ({
      id: `tpl_${tpl.id}`,
      label: tpl.name,
      subtitle: `${tpl.category} · ${tpl.description}`,
      category: 'Template',
      keywords: `${tpl.badge} ${tpl.category}`,
      active: activeTemplateId === tpl.id,
      onSelect: () => handleApplyTemplate(tpl),
    }));

    return [...baseActions, ...styleActions, ...sceneActions, ...templateActions];
  }, [
    latestConfig,
    workspaceMode,
    switchWorkspace,
    handleSaveGlyphProject,
    handleResetAll,
    config,
    zenMode,
    showTelemetry,
    paletteTelemetry,
    stores,
    historyPastCount,
    historyFutureCount,
    handleUndo,
    handleRedo,
    updateConfig,
    activeTemplateId,
    handleApplyTemplate,
    setAssetLibraryOpen,
    setExportOpen,
    setShowTelemetry,
    setTemplatesOpen,
    setZenMode,
  ]);

  // Canvas Pointer + 360° Drag Orbit OR Interactive Per-Axis 3D Viewport Gizmo Drag
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    dragRef.current = { active: true, x: e.clientX, y: e.clientY };
    e.currentTarget.setPointerCapture(e.pointerId);
    if (gizmoMode !== 'off' && config.scene === 'model_3d' && sceneObjects.length > 0) {
      const rect = e.currentTarget.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        const ndcX = ((e.clientX - rect.left) / rect.width) * 2 - 1;
        const ndcY = -(((e.clientY - rect.top) / rect.height) * 2 - 1);
        const picked = engineRef.current?.pickGizmoAxis(ndcX, ndcY) ?? null;
        activeGizmoAxisRef.current = picked;
        engineRef.current?.setGizmoActiveAxis(picked);
      }
    } else {
      activeGizmoAxisRef.current = null;
    }
  };
  const handlePointerUp = () => {
    dragRef.current.active = false;
    activeGizmoAxisRef.current = null;
    engineRef.current?.setGizmoActiveAxis(null);
    if (engineRef.current) setOrbitReadout(engineRef.current.getOrbit());
  };
  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width && rect.height) {
      engineRef.current?.setPointer(
        (e.clientX - rect.left) / rect.width,
        1 - (e.clientY - rect.top) / rect.height
      );
    }
    if (dragRef.current.active && config.interactive) {
      const dx = e.clientX - dragRef.current.x;
      const dy = e.clientY - dragRef.current.y;
      dragRef.current.x = e.clientX;
      dragRef.current.y = e.clientY;

      if (gizmoMode !== 'off' && config.scene === 'model_3d' && sceneObjects.length > 0) {
        const targetObj = sceneObjects[sceneObjects.length - 1];
        const patch = engineRef.current?.applyViewportGizmoDrag(
          targetObj.id,
          dx,
          dy,
          gizmoMode,
          targetObj,
          activeGizmoAxisRef.current
        );
        if (patch) {
          setSceneObjects((prev) =>
            prev.map((o) => (o.id === targetObj.id ? { ...o, ...patch } : o))
          );
        }
      } else {
        engineRef.current?.addOrbitDelta(dx * 0.0085, dy * 0.0065);
      }
    }
  };

  const handleAddKeyframe = (track?: TimelineTrackId) => {
    const orb = engineRef.current?.getOrbit() ?? { yaw: 0, pitch: 0 };
    const trackLabel = track ? ` [${track.toUpperCase()}]` : '';
    const kf: TimelineKeyframe = {
      id: `kf_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
      time: Number(timelineTime.toFixed(2)),
      easing: 'easeInOut',
      label: `KF ${keyframes.length + 1}${trackLabel}`,
      trackMask: track ? [track] : undefined,
      values: {
        speed: config.speed,
        intensity: config.intensity,
        scale: config.scale,
        cellSize: config.cellSize,
        bloom: config.bloom,
        trails: config.trails,
        glitch: config.glitch,
        rgbSplit: config.rgbSplit,
        kaleidoscope: config.kaleidoscope,
        waveWarp: config.waveWarp,
        orbitYaw: orb.yaw,
        orbitPitch: orb.pitch,
        colors: [...config.colors],
      },
    };
    setKeyframes((prev) => {
      const filtered = prev.filter((k) => {
        if (Math.abs(k.time - kf.time) > 0.08) return true;
        const aMask = (k.trackMask ?? []).join(',');
        const bMask = (kf.trackMask ?? []).join(',');
        return aMask !== bMask;
      });
      return [...filtered, kf].sort((a, b) => a.time - b.time);
    });
  };

  // Modular AI-Native Browser Automation Bridge (window.__GLYPHART__ + structured postMessage RPC)
  const aiHooks = useMemo<GlyphArtAutomationHooks>(
    () => ({
      getState: () => ({
        workspace: workspaceMode,
        config: latestConfig(),
        sceneObjects,
        keyframes,
        timelineDuration,
        gpuTelemetry: stores.telemetry.store.getState().telemetry,
      }),
      setConfig: (patch) => {
        // Untrusted channel (postMessage / live relay): validate, then merge nested objects.
        const clean = sanitizeStudioConfigPatch(patch);
        const cur = latestConfig();
        updateConfig({
          ...clean,
          ...(clean.pose ? { pose: { ...cur.pose, ...clean.pose } } : {}),
          ...(clean.overlay ? { overlay: { ...cur.overlay, ...clean.overlay } } : {}),
          ...(clean.audioRouting ? { audioRouting: { ...cur.audioRouting, ...clean.audioRouting } } : {}),
          ...(clean.customShader ? { customShader: { ...cur.customShader, ...clean.customShader } } : {}),
        });
      },
      setWorkspace: (mode) => switchWorkspace(mode),
      applyTemplate: (templateId) => {
        const tpl = TEMPLATES.find((t) => t.id === templateId);
        if (!tpl) return false;
        handleApplyTemplate(tpl);
        return true;
      },
      selectSculpture: (sculptureId) => {
        const sc = SCULPTURE_CATALOG.find((s) => s.id === sculptureId);
        if (!sc) return false;
        handleSelectSculpture(sc.id, sc.name);
        return true;
      },
      add3DObject: (obj) => {
        const nextObj: SceneObject3D = {
          id: obj.id ?? `obj_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
          name: obj.name ?? 'AI 3D Object',
          kind: obj.kind ?? 'torus',
          position: obj.position ?? [0, 0, 0],
          rotation: obj.rotation ?? [0, 0, 0],
          scale: obj.scale ?? [1, 1, 1],
          color: obj.color ?? '#38bdf8',
          emissive: obj.emissive ?? true,
          text: obj.text,
          svgMarkup: obj.svgMarkup,
          extrudeDepth: obj.extrudeDepth,
          roughness: obj.roughness ?? 0.25,
          metalness: obj.metalness ?? 0.65,
          autoSpin: obj.autoSpin ?? 0.4,
          visible: obj.visible ?? true,
        };
        setSceneObjects((prev) => [...prev, nextObj]);
        updateConfig({
          scene: 'model_3d',
          customShader: { ...latestConfig().customShader, enabled: false },
        });
        return nextObj;
      },
      setSceneObjects: (objects) => setSceneObjects(objects),
      extrudeSvg: (name, svgMarkup, color) => {
        handleAddSvg3D(name, svgMarkup, color ?? latestConfig().colors[1] ?? '#38bdf8');
        return true;
      },
      setGlslShader: (code, enable = true) => {
        const engine = engineRef.current;
        const res = engine
          ? engine.compileCustomShader(code)
          : { ok: true, error: null, line: null };
        if (res.ok) {
          setGlslError(null);
          updateConfig({
            customShader: { ...latestConfig().customShader, code, enabled: enable },
          });
        } else {
          setGlslError({ error: res.error ?? 'Errore GLSL', line: res.line });
        }
        return res;
      },
      setLayers: (layers) =>
        updateConfig({ layers: sanitizeStudioConfigPatch({ layers }).layers ?? [] }),
      setKeyframes: (nextKeyframes, duration) => {
        // Relay / Copilot / postMessage input is untrusted: same normalizer as the .glyph import.
        const next = normalizeTimeline({
          duration: duration ?? timelineDuration,
          keyframes: nextKeyframes,
        });
        setKeyframes(next.keyframes);
        if (typeof duration === 'number') setTimelineDuration(next.duration);
      },
      loadGlyphProject: (rawJson) => {
        const err = handleLoadGlyphRaw(rawJson);
        return err ? { ok: false, error: err } : { ok: true };
      },
      exportGlyphProject: () => buildCurrentGlyphProject(),
      // Captures wait for the on-demand 3D chunk (ADR-007), so they return a Promise.
      capturePng: async (options) => {
        await engineRef.current?.whenAssetsReady();
        return engineRef.current?.capturePNG(options) ?? null;
      },
      captureSvg: async (options) => {
        await engineRef.current?.whenAssetsReady();
        return engineRef.current?.captureAsciiFrame('svg', options) ?? null;
      },
      captureTxt: async () => {
        await engineRef.current?.whenAssetsReady();
        return engineRef.current?.captureAsciiFrame('txt') ?? null;
      },
      captureAnsi: async (cols = 80, rows = 32, includeBg = true) => {
        await engineRef.current?.whenAssetsReady();
        const grid = engineRef.current?.captureAsciiGrid(cols, rows);
        return grid ? frameToAnsi24Bit(grid, includeBg) : null;
      },
    }),
    [
      latestConfig,
      workspaceMode,
      sceneObjects,
      keyframes,
      timelineDuration,
      stores,
      updateConfig,
      switchWorkspace,
      handleApplyTemplate,
      handleSelectSculpture,
      handleAddSvg3D,
      handleLoadGlyphRaw,
      buildCurrentGlyphProject,
    ]
  );
  useAiBridge(aiHooks);
  // prefers-reduced-motion: do not autoplay the canvas (the user can still press play).
  usePauseOnReducedMotion(() => updateConfig({ playing: false }, false));

  return (
    <AppStoresContext.Provider value={stores}>
    <div
      className="w-screen h-screen bg-black text-white flex flex-col overflow-hidden select-none relative"
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          if (!globalDragActive) setGlobalDragActive(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setGlobalDragActive(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setGlobalDragActive(false);
        const file = e.dataTransfer.files?.[0];
        if (file) void handleGlobalFileDrop(file);
      }}
    >
      {/* Skip link (first tab stop) */}
      <a
        href="#main-content"
        onClick={(e) => {
          e.preventDefault();
          (document.getElementById('main-content')?.offsetParent
            ? document.getElementById('main-content')
            : document.getElementById('workspace-root'))?.focus();
        }}
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:px-3 focus:py-2 focus:rounded-lg focus:bg-white focus:text-black focus:text-xs focus:font-semibold"
      >
        Vai al contenuto principale
      </a>

      {/* Global Drag & Drop Overlay */}
      {globalDragActive && <GlobalDropOverlay />}

      {/* Toast Notification Banner */}
      <ToastViewport />

      {/* Untrusted #preset= link carried a custom GLSL shader: opt-in only */}
      {pendingShaderCode && (
        <div
          role="alert"
          data-testid="pending-shader-banner"
          className="fixed bottom-20 right-4 z-40 max-w-sm rounded-xl bg-[#090d18]/95 border border-amber-400/40 shadow-[0_12px_36px_rgba(0,0,0,0.75)] px-3.5 py-2.5 flex items-center gap-3"
        >
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-amber-200">Shader GLSL dal link non attivato</div>
            <div className="text-[10px] font-mono text-white/60">
              Il link contiene uno shader personalizzato ({pendingShaderCode.length} caratteri). Attivalo solo se ti fidi della fonte.
            </div>
          </div>
          <button
            type="button"
            onClick={handleEnablePendingShader}
            className="px-2.5 py-1 rounded-lg bg-amber-500/25 hover:bg-amber-500/40 border border-amber-400/45 text-[11px] font-mono text-amber-100"
          >
            Attiva
          </button>
          <button
            type="button"
            onClick={() => setPendingShaderCode(null)}
            className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-mono text-white/60"
          >
            Ignora
          </button>
        </div>
      )}

      {/* IndexedDB Crash-Recovery Autosave Banner */}
      {recoverableEntry && !zenMode && (
        <div role="status" className="fixed bottom-4 right-4 z-40 max-w-sm rounded-xl bg-[#090d18]/95 border border-purple-400/40 shadow-[0_12px_36px_rgba(0,0,0,0.75)] px-3.5 py-2.5 flex items-center gap-3">
          <div className="min-w-0 flex-1">
            <div className="text-xs font-semibold text-purple-200">Sessione precedente trovata</div>
            <div className="text-[10px] font-mono text-white/60 truncate">
              Autosave: {new Date(recoverableEntry.savedAt).toLocaleTimeString()}
            </div>
          </div>
          <button
            type="button"
            onClick={handleRestoreAutosave}
            className="px-2.5 py-1 rounded-lg bg-purple-500/25 hover:bg-purple-500/40 border border-purple-400/45 text-[11px] font-mono text-purple-100"
          >
            Ripristina
          </button>
          <button
            type="button"
            onClick={dismissRecovery}
            className="px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-mono text-white/60"
          >
            Ignora
          </button>
        </div>
      )}

      {/* TOP TOOLBAR — responsive: secondary actions collapse into the overflow menu below 900 px */}
      {!zenMode && (
        <StudioHeader
          playing={config.playing}
          aspectRatio={config.aspectRatio}
          splitView={config.splitView}
          onUpdateConfig={updateConfig}
          canUndo={historyPastCount > 0}
          canRedo={historyFutureCount > 0}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onToggleRecord={handleToggleRecord}
          onSaveGlyphProject={handleSaveGlyphProject}
        />
      )}

      {/* MAIN WORKSPACE */}
      <div id="workspace-root" tabIndex={-1} className="flex-1 flex min-h-0 relative overflow-hidden focus:outline-none">
        {/* Left Sidebar (Studio mode — slide-over drawer on mobile/tablet, docked on lg+) */}
        {!zenMode && workspaceMode === 'studio' && leftOpen && (
          <div className="fixed inset-y-12 left-0 z-30 lg:static lg:z-auto h-[calc(100vh-3rem)] lg:h-full shadow-2xl lg:shadow-none">
            <LeftSidebar
              config={config}
              onChange={updateConfig}
              onMediaFile={handleMediaFile}
              onToggleWebcam={() => runAsync(handleToggleWebcam(), 'handleToggleWebcam')}
              webcamActive={webcamActive}
              webcamVisionMode={webcamVisionMode}
              onChangeWebcamVisionMode={(mode) => {
                setWebcamVisionMode(mode);
                if (mode === 'mocap' && config.scene === 'media_upload') {
                  updateConfig({ scene: 'humanoid_3d' });
                  showToast('3D MoCap attivo: muoviti davanti alla webcam per guidare l’umanoide!');
                } else if (mode === 'silhouette') {
                  updateConfig({ scene: 'media_upload' });
                  showToast('Silhouette attiva: premi "Ricalibra Sfondo" se serve');
                }
              }}
              onRecalibrateWebcamBg={() => {
                visionEngineRef.current?.recalibrateBackground();
                showToast('Sfondo webcam ricalibrato!');
              }}
              webcamSensitivity={webcamSensitivity}
              onChangeWebcamSensitivity={setWebcamSensitivity}
              mediaLabel={mediaLabel}
              onClearMedia={() => {
                stopMediaStreams();
                setWebcamVisionMode('off');
                engineRef.current?.setMediaElement(null);
                setMediaLabel(null);
              }}
              videoInfo={videoInfo}
              onVideoTogglePlay={() => {
                const v = videoElRef.current;
                if (!v) return;
                if (v.paused) {
                  v.play().catch((err: unknown) => {
                    log.warn('Video play failed', err);
                    showToast('Impossibile riprodurre il video.', undefined, 'error');
                  });
                }
                else v.pause();
              }}
              onVideoSeek={(sec) => {
                const v = videoElRef.current;
                if (v) v.currentTime = sec;
              }}
              onModelFile={(file) => runAsync(handleModelFile(file), 'handleModelFile')}
              modelLabel={modelLabel}
              onResetModel={handleResetModel}
              animationClips={animationClips}
              activeClipIndex={activeClipIndex}
              onSelectClip={(idx) => {
                setActiveClipIndex(idx);
                engineRef.current?.selectAnimationClip(idx);
              }}
              sceneObjects={sceneObjects}
              onSceneObjectsChange={setSceneObjects}
              audioMode={audioMode}
              audioLabel={audioLabel}
              audioLevel={audioLevel}
              audioTelemetry={audioTelemetry}
              onToggleAudioMic={() => runAsync(handleToggleAudioMic(), 'handleToggleAudioMic')}
              onAudioFile={(file) => runAsync(handleAudioFile(file), 'handleAudioFile')}
              onStopAudio={handleStopAudio}
              onAudioTogglePlay={() => engineRef.current?.audioEngine.togglePlay()}
              onAudioSeek={(sec) => engineRef.current?.audioEngine.seek(sec)}
              onAudioVolume={(vol) => engineRef.current?.audioEngine.setVolume(vol)}
              onAudioTapTempo={() => engineRef.current?.audioEngine.tapTempo()}
              midiConnected={midiConnected}
              midiInputs={midiInputs}
              midiMappings={midiMappings}
              midiLearningTarget={midiLearningTarget}
              onConnectMidi={() => runAsync(handleConnectMidi(), 'handleConnectMidi')}
              onStartMidiLearn={handleStartMidiLearn}
              onCancelMidiLearn={handleCancelMidiLearn}
              onRemoveMidiMapping={handleRemoveMidiMapping}
            />
          </div>
        )}

        {/* Visual Node Graph Editor — Persistently mounted once opened so node layout/edges NEVER reset on tab switch! */}
        {nodesMounted && (
          <div
            className={
              workspaceMode === 'nodes' && !zenMode
                ? 'flex-[1.35] min-w-0 h-full border-r border-white/10'
                : 'hidden'
            }
          >
            <PanelErrorBoundary name="Node Graph" resetKey={nodeRestored?.version}>
              <Suspense
                fallback={
                  <div className="w-full h-full flex items-center justify-center bg-[#05060a] font-mono text-xs text-sky-300">
                    Caricamento Visual Node Graph...
                  </div>
                }
              >
                <NodeGraphEditor
                  config={config}
                  onChange={updateConfig}
                  isActive={workspaceMode === 'nodes' && !zenMode}
                  audioLevel={audioLevel}
                  snapshotGetterRef={nodeSnapshotGetterRef}
                  onContentChange={handleNodeGraphContentChange}
                  restoredSnapshot={nodeRestored}
                />
              </Suspense>
            </PanelErrorBoundary>
          </div>
        )}

        {/* Live GLSL / Shadertoy Lab (takes left split in 'glsl' mode while live GPU canvas stays visible on right!) */}
        {workspaceMode === 'glsl' && !zenMode && (
          <div className="flex-[1.15] min-w-[340px] max-w-[680px] h-full border-r border-white/10">
            <Suspense
              fallback={
                <div className="w-full h-full flex items-center justify-center bg-[#07070c] font-mono text-xs text-purple-300">
                  Caricamento Live GLSL / Shadertoy Lab...
                </div>
              }
            >
              <GlslLabEditor
                code={config.customShader.code}
                enabled={config.customShader.enabled}
                compileError={glslError}
                onChangeCode={(code) =>
                  updateConfig({ customShader: { ...latestConfig().customShader, code } }, false)
                }
                onUniformChange={(uniforms) => {
                  engineRef.current?.setCustomShaderUniforms(uniforms);
                }}
                onToggleEnabled={(enabled) => {
                  const shader = latestConfig().customShader;
                  updateConfig({ customShader: { ...shader, enabled } });
                  if (enabled) handleCompileCustomShader(shader.code);
                }}
                onCompileNow={(code) => {
                  handleCompileCustomShader(code);
                  const shader = latestConfig().customShader;
                  if (!shader.enabled) {
                    updateConfig({ customShader: { ...shader, code, enabled: true } });
                  }
                }}
                onBackToStudio={() => switchWorkspace('studio')}
              />
            </Suspense>
          </div>
        )}

        {/* ASCII Paint Pro Studio — Persistently mounted once opened so artwork/layers/frames NEVER vanish on tab switch or Send to GPU! */}
        {paintMounted && (
          <div
            className={
              workspaceMode === 'paint' && !zenMode ? 'flex-1 min-w-0 h-full' : 'hidden'
            }
          >
            <PanelErrorBoundary name="ASCII Paint" resetKey={paintRestored?.version}>
              <Suspense
                fallback={
                  <div className="w-full h-full flex items-center justify-center bg-black font-mono text-xs text-sky-300">
                    Caricamento ASCII Paint Pro...
                  </div>
                }
              >
                <AsciiPaintStudio
                  palette={config.colors}
                  onSendToGpu={handleSendPaintToGpu}
                  onBackToStudio={() => switchWorkspace('studio')}
                  isActive={workspaceMode === 'paint' && !zenMode}
                  snapshotGetterRef={paintSnapshotGetterRef}
                  onContentChange={handlePaintContentChange}
                  onNotify={showToast}
                  restoredSnapshot={paintRestored}
                />
              </Suspense>
            </PanelErrorBoundary>
          </div>
        )}

        {/* Live GPU WebGL Viewport (Full in Studio, Live Split Preview in Nodes & GLSL, hidden in Paint without unmounting GL context!) */}
        <main
          id="main-content"
          tabIndex={-1}
          aria-label="Anteprima GPU live"
          className={`${
            workspaceMode === 'paint' && !zenMode
              ? 'hidden'
              : (workspaceMode === 'nodes' || workspaceMode === 'glsl') && !zenMode
                ? 'flex-1 min-w-[300px]'
                : 'flex-1 min-w-0'
          } min-h-0 bg-black flex items-center justify-center relative overflow-hidden`}
        >
          <div className={config.aspectRatio === 'full' ? 'w-full h-full' : 'p-4 w-full h-full flex items-center justify-center'}>
            <div
              className={`relative overflow-hidden bg-black ${ASPECT_CLASSES[config.aspectRatio]} ${
                config.aspectRatio !== 'full' ? 'rounded-2xl border border-white/15 shadow-[0_0_60px_rgba(56,189,248,0.12)]' : ''
              }`}
            >
              <canvas
                ref={canvasRef}
                onPointerDown={handlePointerDown}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onPointerMove={handlePointerMove}
                onDoubleClick={() => {
                  engineRef.current?.resetOrbit();
                  setOrbitReadout({ yaw: 0, pitch: 0 });
                }}
                role="img"
                aria-label="Anteprima ASCII GPU live. Trascina per orbitare, doppio clic per ricentrare."
                aria-describedby={VIEWPORT_SUMMARY_ID}
                className="w-full h-full block bg-black cursor-grab active:cursor-grabbing"
              />
              <ThreeLoadingBadge />
              <ViewportDescription
                config={config}
                getTextFrame={async () => {
                  await engineRef.current?.whenAssetsReady();
                  return engineRef.current?.captureAsciiFrame('txt') ?? null;
                }}
              />

              {config.splitView && !zenMode && (
                <>
                  <div className="pointer-events-none absolute top-3 left-3 px-2 py-0.5 rounded bg-black/70 border border-white/15 font-mono text-[10px] text-white/80">
                    ORIGINALE
                  </div>
                  <div className="pointer-events-none absolute top-3 right-3 px-2 py-0.5 rounded bg-black/70 border border-sky-400/35 font-mono text-[10px] text-sky-300">
                    {config.renderStyle.toUpperCase()} GPU
                  </div>
                </>
              )}

              {/* Floating 3D Viewport Gizmo Mode Selector (when custom 3D/SVG objects exist) */}
              {!zenMode && config.scene === 'model_3d' && sceneObjects.length > 0 && <GizmoModeToolbar />}

              {/* GPU Performance Telemetry HUD */}
              {showTelemetry && !zenMode && <LiveTelemetryHud config={config} />}
            </div>
          </div>

          {zenMode && <ZenExitButton />}
        </main>

        {/* Right Inspector (Studio mode — slide-over drawer on mobile/tablet, docked on lg+) */}
        {!zenMode && workspaceMode === 'studio' && rightOpen && (
          <div className="fixed inset-y-12 right-0 z-30 lg:static lg:z-auto h-[calc(100vh-3rem)] lg:h-full shadow-2xl lg:shadow-none">
            <RightInspector
              config={config}
              onChange={updateConfig}
              onReset={() => {
                setPlayingTimeline(false);
                setActiveTemplateId(null);
                updateConfig(DEFAULT_CONFIG);
                engineRef.current?.resetOrbit();
              }}
              onUploadCustomFont={(file) => runAsync(handleUploadCustomFont(file), 'handleUploadCustomFont')}
              onClearCustomFont={() => updateConfig({ customFontName: null })}
              onOpenGlslLab={() => switchWorkspace('glsl')}
            />
          </div>
        )}
      </div>

      {/* BOTTOM MULTI-TRACK TIMELINE & SAVED PRESETS DOCK */}
      {!zenMode && workspaceMode !== 'paint' && (
        <PanelErrorBoundary name="Timeline" resetKey={keyframes}>
          <MultiTrackTimeline
            config={config}
            orbit={orbitReadout}
            keyframes={keyframes}
            duration={timelineDuration}
            currentTime={timelineTime}
            playingTimeline={playingTimeline}
            onDurationChange={setTimelineDuration}
            onSeek={(t) => {
              setTimelineTime(t);
              evaluateTimelineAt(t);
            }}
            onTogglePlay={() => setPlayingTimeline((p) => !p)}
            onAddKeyframe={handleAddKeyframe}
            onDeleteKeyframe={(id) => setKeyframes((prev) => prev.filter((k) => k.id !== id))}
            onMoveKeyframe={(id, newTime) =>
              setKeyframes((prev) =>
                prev
                  .map((k) => (k.id === id ? { ...k, time: Number(newTime.toFixed(2)) } : k))
                  .sort((a, b) => a.time - b.time)
              )
            }
            onDuplicateKeyframe={(id) =>
              setKeyframes((prev) => {
                const src = prev.find((k) => k.id === id);
                if (!src) return prev;
                const nextTime = Math.min(timelineDuration, Number((src.time + 0.5).toFixed(2)));
                const copy: TimelineKeyframe = {
                  ...src,
                  id: `kf_${Date.now()}_${prev.length}`,
                  time: nextTime,
                  label: `${src.label}*`,
                  values: { ...src.values, colors: [...src.values.colors] },
                };
                return [...prev, copy].sort((a, b) => a.time - b.time);
              })
            }
            audioSpectrum={audioTelemetry?.spectrum}
            onUpdateKeyframeEasing={(id, easing) =>
              setKeyframes((prev) => prev.map((k) => (k.id === id ? { ...k, easing } : k)))
            }
            onUpdateKeyframeTracks={(id, tracks) =>
              setKeyframes((prev) =>
                prev.map((k) =>
                  k.id === id
                    ? { ...k, trackMask: tracks.length === 4 ? undefined : tracks }
                    : k
                )
              )
            }
            onUpdateKeyframeBezier={(id, cubicBezier) =>
              setKeyframes((prev) =>
                prev.map((k) =>
                  k.id === id ? { ...k, easing: 'bezier', cubicBezier } : k
                )
              )
            }
            presets={savedPresets}
            onSavePreset={(name) =>
              setSavedPresets((prev) => [
                { id: `${Date.now()}`, name, createdAt: Date.now(), config: { ...config } },
                ...prev.slice(0, 9),
              ])
            }
            onLoadPreset={(p) => {
              setPlayingTimeline(false);
              updateConfig({ ...p.config });
            }}
            onDeletePreset={(id) => setSavedPresets((prev) => prev.filter((p) => p.id !== id))}
          />
        </PanelErrorBoundary>
      )}

      {/* COMMAND PALETTE (Cmd+K / Ctrl+K) */}
      <CommandPaletteModal
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        actions={commandPaletteActions}
      />

      {/* OPTIONAL IN-APP AI COPILOT & LIVE MCP RELAY DRAWER */}
      {copilotOpen && (
        <Suspense fallback={null}>
          <AiCopilotDrawer
            open={copilotOpen}
            onClose={() => setCopilotOpen(false)}
            onNotify={showToast}
          />
        </Suspense>
      )}

      {/* 60 REMIXABLE TEMPLATES GALLERY MODAL (LIVE PREVIEWS) */}
      {templatesOpen && (
        <Suspense fallback={null}>
          <TemplateGalleryModal
            open={templatesOpen}
            onClose={() => setTemplatesOpen(false)}
            onApplyTemplate={handleApplyTemplate}
            activeTemplateId={activeTemplateId}
          />
        </Suspense>
      )}

      {/* 3D SCULPTURES, SVG->3D & CC0 ASSET LIBRARY MODAL */}
      {assetLibraryOpen && (
        <Suspense fallback={null}>
          <AssetLibraryModal
            open={assetLibraryOpen}
            onClose={() => setAssetLibraryOpen(false)}
            activeSculpture={config.builtInSculpture}
            onSelectSculpture={handleSelectSculpture}
            onAddSvg3D={handleAddSvg3D}
            onLoadGlbUrl={handleLoadGlbUrl}
            onUploadModelFile={(file) => {
              void handleModelFile(file);
              setAssetLibraryOpen(false);
            }}
            onUploadSvgFile={(file) => {
              void handleUploadSvgFile(file);
            }}
          />
        </Suspense>
      )}

      {/* BROADCAST & PRO EXPORT CENTER */}
      <ExportModal
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        config={config}
        timelineKeyframesCount={keyframes.length}
        timelineDuration={timelineDuration}
        onUpdateConfig={updateConfig}
        onImportJson={handleLoadGlyphRaw}
        onSaveGlyphProject={handleSaveGlyphProject}
        onLoadGlyphFile={handleLoadGlyphFile}
        onDownloadPng={(options) =>
          runFrameExport(async () => {
            await engineRef.current?.whenAssetsReady();
            const dataUrl = engineRef.current?.capturePNG(options);
            if (!dataUrl) return;
            const a = document.createElement('a');
            a.href = dataUrl;
            a.download = `glyphart_${config.scene}${options?.transparent ? '_alpha' : ''}.png`;
            a.click();
          })
        }
        onDownloadSvg={(options) =>
          runFrameExport(async () => {
            await engineRef.current?.whenAssetsReady();
            const svg = engineRef.current?.captureAsciiFrame('svg', options);
            if (svg) downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `glyphart_${config.scene}${options?.transparent ? '_alpha' : ''}.svg`);
          })
        }
        onDownloadTxt={() =>
          runFrameExport(async () => {
            await engineRef.current?.whenAssetsReady();
            const txt = engineRef.current?.captureAsciiFrame('txt');
            if (txt) downloadBlob(new Blob([txt], { type: 'text/plain;charset=utf-8' }), `glyphart_${config.scene}.txt`);
          })
        }
        onExportMp4={handleExportMp4}
        onExportGif={handleExportGif}
        onExportPngZip={handleExportPngZip}
        onExportWebmAlpha={handleExportWebmAlpha}
        onDownloadAnsiFrame={handleDownloadAnsiFrame}
        onDownloadAnsiScript={handleDownloadAnsiScript}
        recording={recording}
        recordSeconds={recordSeconds}
        onToggleRecord={handleToggleRecord}
      />
    </div>
    </AppStoresContext.Provider>
  );
}
