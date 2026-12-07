import { ThreeLoadingBadge } from './components/ThreeLoadingBadge';
import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  Boxes,
  Brush,
  Code2,
  Columns2,
  Command,
  Download,
  Eye,
  EyeOff,
  GitBranch,
  Layers,
  LayoutGrid,
  Maximize2,
  Move,
  PanelLeft,
  PanelRight,
  Pause,
  Play,
  Radio,
  Redo2,
  RotateCw,
  Save,
  Sparkles,
  Undo2,
} from 'lucide-react';
import type {
  AsciiPaintRestoredSnapshot,
  AsciiPaintSnapshot,
} from './components/AsciiPaintStudio';
import {
  CommandPaletteAction,
  CommandPaletteModal,
} from './components/CommandPaletteModal';
import { ExportModal } from './components/ExportModal';
import { HeaderOverflowMenu } from './components/HeaderOverflowMenu';
import { LeftSidebar } from './components/LeftSidebar';
import { MultiTrackTimeline } from './components/MultiTrackTimeline';
import type {
  NodeGraphRestoredSnapshot,
  NodeGraphSnapshot,
} from './components/NodeGraphEditor';
import { RightInspector } from './components/RightInspector';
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
import { buildAutosaveChangeKey, bumpRevision } from './utils/autosaveScope';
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
  GpuTelemetry,
  MidiMapping,
  MidiTargetParam,
  SavedPreset,
  SceneObject3D,
  StudioConfig,
  TemplateItem,
  TimelineKeyframe,
  TimelineTrackId,
  WebcamVisionMode,
  WorkspaceMode,
} from './types/studio';
import type { GlyphArtAutomationHooks } from './utils/aiAutomationApi';
import {
  AsciiGridFrame,
  buildTerminalShellScript,
  exportPngSequenceZip,
  frameToAnsi24Bit,
} from './utils/ansiAndZipExporter';
import { exportAnimatedGif, exportOfflineMp4 } from './utils/broadcastExporter';
import { logger } from './utils/logger';
import { runAsync } from './utils/asyncHandler';
import { sanitizeStudioConfigPatch, stripShaderActivation, LIMITS } from './utils/configValidation';
import {
  downloadGlyphProject,
  mergeStudioConfig,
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

export default function App() {
  const [config, setConfig] = useState<StudioConfig>(INITIAL_LOAD.config);
  const [pendingShaderCode, setPendingShaderCode] = useState<string | null>(
    INITIAL_LOAD.pendingShaderCode
  );
  const [workspaceMode, setWorkspaceMode] = useState<WorkspaceMode>('studio');
  // Keep heavy authoring workspaces mounted once opened so tab switching NEVER loses Paint/Node state!
  const [nodesMounted, setNodesMounted] = useState<boolean>(false);
  const [paintMounted, setPaintMounted] = useState<boolean>(false);

  const [fps, setFps] = useState<number>(60);
  const [telemetry, setTelemetry] = useState<GpuTelemetry>({
    fps: 60,
    frameMs: 16.6,
    passes: 5,
    width: 1280,
    height: 720,
    vramMb: 18,
    pausedOffscreen: false,
  });
  const [showTelemetry, setShowTelemetry] = useState<boolean>(true);
  const [templatesOpen, setTemplatesOpen] = useState<boolean>(false);
  const [assetLibraryOpen, setAssetLibraryOpen] = useState<boolean>(false);
  const [commandPaletteOpen, setCommandPaletteOpen] = useState<boolean>(false);
  const [copilotOpen, setCopilotOpen] = useState<boolean>(false);
  const [activeTemplateId, setActiveTemplateId] = useState<string | null>(null);
  const [glslError, setGlslError] = useState<{ error: string; line: number | null } | null>(null);
  const [zenMode, setZenMode] = useState<boolean>(false);
  const [leftOpen, setLeftOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [rightOpen, setRightOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true
  );
  const [gizmoMode, setGizmoMode] = useState<'off' | 'translate' | 'rotate' | 'scale'>('off');
  const [exportOpen, setExportOpen] = useState<boolean>(false);
  const [globalDragActive, setGlobalDragActive] = useState<boolean>(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const audioFileRef = useRef<File | null>(null);

  const showToast = useCallback((msg: string, durationMs = 2800) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), durationMs);
  }, []);

  /** Runs a single-frame export after the on-demand assets are ready; failures are logged and toasted. */
  const runFrameExport = useCallback(
    (job: () => Promise<void>) => {
      void job().catch((err: unknown) => {
        log.error('Frame export failed', err);
        showToast('Esportazione non riuscita: motore 3D non disponibile. Riprova.', 6000);
      });
    },
    [showToast]
  );

  const switchWorkspace = useCallback((mode: WorkspaceMode) => {
    if (mode === 'nodes') setNodesMounted(true);
    if (mode === 'paint') setPaintMounted(true);
    setWorkspaceMode(mode);
  }, []);

  // .glyph Persistence Refs for Paint Pro & Node Graph
  const paintSnapshotGetterRef = useRef<(() => AsciiPaintSnapshot) | null>(null);
  const nodeSnapshotGetterRef = useRef<(() => NodeGraphSnapshot) | null>(null);
  const [paintRestored, setPaintRestored] = useState<AsciiPaintRestoredSnapshot | null>(null);
  const [nodeRestored, setNodeRestored] = useState<NodeGraphRestoredSnapshot | null>(null);
  const restoreCounterRef = useRef<number>(0);

  // Undo / Redo History (pure React 19 state updates)
  const [historyPast, setHistoryPast] = useState<StudioConfig[]>([]);
  const [historyFuture, setHistoryFuture] = useState<StudioConfig[]>([]);
  const lastHistoryPushRef = useRef<number>(0);
  const configRef = useRef<StudioConfig>(config);
  useEffect(() => {
    configRef.current = config;
  }, [config]);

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

  // Live WebM Recording
  const [recording, setRecording] = useState<boolean>(false);
  const [recordSeconds, setRecordSeconds] = useState<number>(0);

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
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recTimerRef = useRef<number | null>(null);
  const dragRef = useRef<{ active: boolean; x: number; y: number }>({ active: false, x: 0, y: 0 });
  const activeGizmoAxisRef = useRef<'x' | 'y' | 'z' | null>(null);

  const updateConfig = useCallback((patch: Partial<StudioConfig>, recordHistory = true) => {
    if (recordHistory) {
      const now = performance.now();
      if (now - lastHistoryPushRef.current > 350) {
        lastHistoryPushRef.current = now;
        const snapshot = configRef.current;
        setHistoryPast((past) => [...past.slice(-29), snapshot]);
        setHistoryFuture([]);
      }
    }
    setConfig((prev) => ({ ...prev, ...patch }));
  }, []);

  const handleUndo = useCallback(() => {
    if (historyPast.length === 0) return;
    const previous = historyPast[historyPast.length - 1];
    const current = configRef.current;
    setHistoryPast((past) => past.slice(0, -1));
    setHistoryFuture((fut) => [current, ...fut.slice(0, 29)]);
    setConfig(previous);
  }, [historyPast]);

  const handleRedo = useCallback(() => {
    if (historyFuture.length === 0) return;
    const next = historyFuture[0];
    const current = configRef.current;
    setHistoryFuture((fut) => fut.slice(1));
    setHistoryPast((past) => [...past.slice(-29), current]);
    setConfig(next);
  }, [historyFuture]);

  // Mount WebGL Engine
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new AsciiWebGLEngine(canvas, config, setFps, setAudioLevel, setTelemetry);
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
    (): GlyphProjectFile => ({
      format: GLYPH_FORMAT,
      version: GLYPH_PROJECT_VERSION,
      name: `glyphart_${configRef.current.scene}`,
      savedAt: Date.now(),
      config: configRef.current,
      timeline: {
        duration: timelineDuration,
        keyframes,
      },
      sceneObjects,
      paint: paintSnapshotGetterRef.current ? paintSnapshotGetterRef.current() : null,
      nodeGraph: nodeSnapshotGetterRef.current ? nodeSnapshotGetterRef.current() : null,
    }),
    [timelineDuration, keyframes, sceneObjects]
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
    [updateConfig, showToast]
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
        updateConfig({ playing: !configRef.current.playing }, false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, handleSaveGlyphProject, switchWorkspace, updateConfig, workspaceMode]);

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
    [stopMediaStreams, updateConfig]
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
      showToast('Webcam non disponibile: controlla i permessi del browser e che nessun\u2019altra app la usi.', 6000);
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
        showToast(`Impossibile caricare il modello 3D "${file.name}": file corrotto o formato non supportato.`, 6000);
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
        customShader: { ...configRef.current.customShader, enabled: false },
      });
      setAssetLibraryOpen(false);
      showToast(`Scultura 3D "${name}" caricata nello Studio!`);
    },
    [updateConfig, showToast]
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
        customShader: { ...configRef.current.customShader, enabled: false },
      });
      setGizmoMode('translate');
      setAssetLibraryOpen(false);
      showToast(`SVG "${name}" estruso in 3D con PBR & Auto-Spin!`);
    },
    [updateConfig, showToast]
  );

  const handleUploadSvgFile = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        if (!text.includes('<svg')) {
          showToast('File SVG non valido');
          return;
        }
        const label = file.name.replace(/\.svg$/i, '');
        handleAddSvg3D(label, text, configRef.current.colors[1] || '#38bdf8');
      } catch (err) {
        log.warn('SVG file read failed', file.name, err);
        showToast('Errore nella lettura del file .svg');
      }
    },
    [handleAddSvg3D, showToast]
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
        customShader: { ...configRef.current.customShader, enabled: false },
      });
      setAssetLibraryOpen(false);
      showToast(`Modello CC0 "${res.name}" caricato!`);
    },
    [updateConfig, showToast]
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
  }, [webcamActive, webcamVisionMode, webcamSensitivity]);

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
  }, [updateConfig, showToast]);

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
    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      setRecording(false);
      if (recTimerRef.current) {
        clearInterval(recTimerRef.current);
        recTimerRef.current = null;
      }
      return;
    }
    try {
      const videoStream = canvas.captureStream(60);
      const audioStream = engineRef.current?.audioEngine.getAudioStream();
      const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
      if (audioStream) {
        tracks.push(...audioStream.getAudioTracks());
      }
      const combinedStream = new MediaStream(tracks);
      const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
        ? 'video/webm;codecs=vp9,opus'
        : MediaRecorder.isTypeSupported('video/webm;codecs=vp9')
          ? 'video/webm;codecs=vp9'
          : 'video/webm';
      const chunks: Blob[] = [];
      const rec = new MediaRecorder(combinedStream, { mimeType, videoBitsPerSecond: 8_000_000 });
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunks.push(ev.data);
      };
      rec.onstop = () => {
        downloadBlob(new Blob(chunks, { type: mimeType }), `glyphart_${config.scene}.webm`);
        setRecordSeconds(0);
      };
      rec.start(100);
      recorderRef.current = rec;
      setRecording(true);
      setRecordSeconds(0);
      recTimerRef.current = window.setInterval(() => setRecordSeconds((s) => s + 1), 1000);
    } catch (err) {
      log.error('Screen recording failed to start', err);
      setRecording(false);
      showToast('Registrazione non avviata: il browser non supporta MediaRecorder o il canvas non è disponibile.', 6000);
    }
  }, [recording, config.scene, showToast]);

  // Helper: deterministic stepFrame that bakes Multi-Track Timeline AND Offline Audio FFT bands into offline exports!
  const createTimelineBakedStep = useCallback(
    (engine: AsciiWebGLEngine, offlineAudioFrames?: OfflineAudioBandFrame[] | null) => {
      const baseCfg = configRef.current;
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
        engine.renderDeterministicFrame(dt);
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
    [keyframes, timelineDuration]
  );

  const extractOfflineAudioForExport = useCallback(
    async (
      durationSec: number,
      fpsVal: number
    ): Promise<OfflineAudioBandFrame[] | null> => {
      const file = audioFileRef.current;
      if (!file || !configRef.current.audioReactive) return null;
      try {
        return await extractOfflineAudioBands(file, fpsVal, durationSec);
      } catch (err) {
        // Export continues without audio-reactive bands; the visible export still succeeds.
        log.warn('Offline audio band extraction failed, exporting without audio reactivity', err);
        return null;
      }
    },
    []
  );

  // Broadcast Offline MP4 / GIF Handlers (Timeline + Offline Audio FFT Baked!)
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
      } finally {
        restore();
        engine.start();
      }
    },
    [config.scene, createTimelineBakedStep, extractOfflineAudioForExport]
  );

  const handleExportGif = useCallback(
    async (durationSec: number, fpsVal: number, onProgress: (p: number) => void, signal: AbortSignal) => {
      const canvas = canvasRef.current;
      const engine = engineRef.current;
      if (!canvas || !engine) return;
      await engine.whenAssetsReady(); // model_3d: the on-demand 3D chunk must be in before frame 0 (ADR-007)
      engine.stop();
      const offlineAudio = await extractOfflineAudioForExport(durationSec, fpsVal);
      const { stepFrame, restore } = createTimelineBakedStep(engine, offlineAudio);
      try {
        const blob = await exportAnimatedGif({
          canvas,
          stepFrame,
          durationSec,
          fps: fpsVal,
          width: 640,
          onProgress,
          signal,
        });
        downloadBlob(blob, `glyphart_${config.scene}.gif`);
      } finally {
        restore();
        engine.start();
      }
    },
    [config.scene, createTimelineBakedStep, extractOfflineAudioForExport]
  );

  // PNG Sequence ZIP Export (Timeline + Offline Audio FFT Baked!)
  const handleExportPngZip = useCallback(
    async (
      durationSec: number,
      fpsVal: number,
      onProgress: (p: number) => void,
      signal: AbortSignal
    ) => {
      const canvas = canvasRef.current;
      const engine = engineRef.current;
      if (!canvas || !engine) return;
      await engine.whenAssetsReady(); // model_3d: the on-demand 3D chunk must be in before frame 0 (ADR-007)
      engine.stop();
      const offlineAudio = await extractOfflineAudioForExport(durationSec, fpsVal);
      const { stepFrame, restore } = createTimelineBakedStep(engine, offlineAudio);
      try {
        const blob = await exportPngSequenceZip({
          canvas,
          stepFrame,
          durationSec,
          fps: fpsVal,
          onProgress,
          signal,
        });
        downloadBlob(blob, `glyphart_${config.scene}_${fpsVal}fps_frames.zip`);
      } finally {
        restore();
        engine.start();
      }
    },
    [config.scene, createTimelineBakedStep, extractOfflineAudioForExport]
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
        showToast(`Errore nel caricamento del font "${file.name}"`);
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
        customShader: { ...configRef.current.customShader, code: pendingShaderCode, enabled: true },
      });
    }
    setPendingShaderCode(null);
  }, [pendingShaderCode, updateConfig]);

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
    [updateConfig, showToast]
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
        onSelect: () => updateConfig({ splitView: !config.splitView }),
      },
      {
        id: 'fx_loop',
        label: config.seamlessLoop ? 'Disattiva Seamless Loop' : 'Attiva Seamless Loop Armonico',
        subtitle: `Ciclo perfetto senza stacchi (${config.loopDuration}s)`,
        category: 'VFX & Azioni',
        active: config.seamlessLoop,
        onSelect: () => updateConfig({ seamlessLoop: !config.seamlessLoop }),
      },
      {
        id: 'fx_overlay',
        label: config.overlay.enabled ? 'Disattiva Multi-Layer Overlay' : 'Attiva Multi-Layer Compositor',
        subtitle: `Layer 2: ${config.overlay.scene} (${config.overlay.blendMode})`,
        category: 'VFX & Azioni',
        active: config.overlay.enabled,
        onSelect: () => updateConfig({ overlay: { ...config.overlay, enabled: !config.overlay.enabled } }),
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
        subtitle: `${telemetry.fps} FPS · ${telemetry.passes} pass GPU · ${telemetry.vramMb.toFixed(1)} MB`,
        category: 'VFX & Azioni',
        active: showTelemetry,
        onSelect: () => setShowTelemetry((v) => !v),
      },
      {
        id: 'fx_undo',
        label: 'Annulla (Undo)',
        subtitle: `${historyPast.length} passi disponibili`,
        category: 'VFX & Azioni',
        shortcut: '⌘Z',
        onSelect: handleUndo,
      },
      {
        id: 'fx_redo',
        label: 'Ripeti (Redo)',
        subtitle: `${historyFuture.length} passi disponibili`,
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
        updateConfig({ scene: sc.id, customShader: { ...config.customShader, enabled: false } });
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
    workspaceMode,
    switchWorkspace,
    handleSaveGlyphProject,
    handleResetAll,
    config,
    zenMode,
    showTelemetry,
    telemetry,
    historyPast.length,
    historyFuture.length,
    handleUndo,
    handleRedo,
    updateConfig,
    activeTemplateId,
    handleApplyTemplate,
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
        config: configRef.current,
        sceneObjects,
        keyframes,
        timelineDuration,
        gpuTelemetry: telemetry,
      }),
      setConfig: (patch) => {
        // Untrusted channel (postMessage / live relay): validate, then merge nested objects.
        const clean = sanitizeStudioConfigPatch(patch);
        const cur = configRef.current;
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
          customShader: { ...configRef.current.customShader, enabled: false },
        });
        return nextObj;
      },
      setSceneObjects: (objects) => setSceneObjects(objects),
      extrudeSvg: (name, svgMarkup, color) => {
        handleAddSvg3D(name, svgMarkup, color ?? configRef.current.colors[1] ?? '#38bdf8');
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
            customShader: { ...configRef.current.customShader, code, enabled: enable },
          });
        } else {
          setGlslError({ error: res.error ?? 'Errore GLSL', line: res.line });
        }
        return res;
      },
      setLayers: (layers) =>
        updateConfig({ layers: sanitizeStudioConfigPatch({ layers }).layers ?? [] }),
      setKeyframes: (nextKeyframes, duration) => {
        setKeyframes(nextKeyframes);
        if (typeof duration === 'number') setTimelineDuration(duration);
      },
      loadGlyphProject: (rawJson) => {
        const err = handleLoadGlyphRaw(rawJson);
        return err ? { ok: false, error: err } : { ok: true };
      },
      exportGlyphProject: () => buildCurrentGlyphProject(),
      // Captures wait for the on-demand 3D chunk (ADR-007), so they return a Promise.
      capturePng: async () => {
        await engineRef.current?.whenAssetsReady();
        return engineRef.current?.capturePNG() ?? null;
      },
      captureSvg: async () => {
        await engineRef.current?.whenAssetsReady();
        return engineRef.current?.captureAsciiFrame('svg') ?? null;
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
      workspaceMode,
      sceneObjects,
      keyframes,
      timelineDuration,
      telemetry,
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

  return (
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
      {globalDragActive && (
        <div className="pointer-events-none fixed inset-0 z-50 bg-black/80 backdrop-blur-md border-2 border-dashed border-sky-400/70 m-3 rounded-2xl flex flex-col items-center justify-center gap-2">
          <div className="text-sm font-semibold text-white">Rilascia il file per caricarlo subito</div>
          <div className="font-mono text-[11px] text-sky-300">
            .glyph / .json · .SVG → 3D Estruso · Font (.ttf/.woff2) · 3D (.glb/.vrm/.obj) · Audio · Foto / Video
          </div>
        </div>
      )}

      {/* Toast Notification Banner */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="pointer-events-none fixed top-14 left-1/2 -translate-x-1/2 z-50 max-w-[90vw] px-3.5 py-2 rounded-xl bg-[#090d18]/95 border border-sky-400/40 shadow-[0_8px_32px_rgba(0,0,0,0.7)] font-mono text-xs text-sky-100">
          {toastMessage}
        </div>
      )}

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
        <div className="fixed bottom-4 right-4 z-40 max-w-sm rounded-xl bg-[#090d18]/95 border border-purple-400/40 shadow-[0_12px_36px_rgba(0,0,0,0.75)] px-3.5 py-2.5 flex items-center gap-3">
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
        <header
          aria-label="Barra strumenti GlyphArt Studio"
          className="h-12 shrink-0 px-2 sm:px-3 border-b border-white/10 bg-[#05060a]/95 backdrop-blur-xl flex items-center justify-between gap-1.5 z-30"
        >
          <h1 className="sr-only">GlyphArt Studio</h1>
          {/* Left: Panel Toggle + Brand + Workspace Mode Switcher */}
          <div className="flex items-center gap-1.5 min-w-0">
            {workspaceMode === 'studio' && (
              <button
                type="button"
                onClick={() => setLeftOpen((v) => !v)}
                aria-label="Pannello sinistro"
                title="Mostra/Nascondi pannello sinistro"
                aria-pressed={leftOpen}
                className={`p-1.5 rounded-lg border transition-colors shrink-0 ${
                  leftOpen ? 'bg-white/10 border-white/15 text-white' : 'border-white/10 text-white/60 hover:text-white'
                }`}
              >
                <PanelLeft className="w-4 h-4" aria-hidden="true" />
              </button>
            )}

            <div className="flex items-center gap-2 shrink-0">
              <div className="w-7 h-7 rounded-lg bg-white/5 border border-sky-400/30 hidden sm:flex items-center justify-center" aria-hidden="true">
                <svg width="15" height="15" viewBox="0 0 24 24" fill="none">
                  <defs>
                    <linearGradient id="hubLogoGrad" x1="2" y1="2" x2="22" y2="22" gradientUnits="userSpaceOnUse">
                      <stop offset="0%" stopColor="#ffffff" />
                      <stop offset="45%" stopColor="#38bdf8" />
                      <stop offset="100%" stopColor="#a855f7" />
                    </linearGradient>
                  </defs>
                  <path d="M12 2.75L20 7.25V16.75L12 21.25L4 16.75V7.25L12 2.75Z" stroke="url(#hubLogoGrad)" strokeWidth="1.8" />
                  <path d="M9.5 16.2V8H13.1C14.7 8 15.9 9.2 15.9 10.8C15.9 12.4 14.7 13.6 13.1 13.6H9.5" stroke="#ffffff" strokeWidth="1.8" strokeLinecap="round" />
                </svg>
              </div>
              <span className="text-xs font-semibold hidden min-[1100px]:inline">
                GlyphArt Studio <span className="text-sky-300 font-mono">v6.0</span>
              </span>
            </div>

            {/* 4 No-Code & Code Workspace Modes (icon-only on phones, labelled from 700 px) */}
            <nav
              aria-label="Workspace"
              className="flex items-center p-0.5 rounded-lg bg-white/[0.04] border border-white/10 sm:ml-1 shrink-0"
            >
              {[
                { id: 'studio' as WorkspaceMode, label: '3D Studio', icon: <Layers className="w-3.5 h-3.5" aria-hidden="true" /> },
                { id: 'nodes' as WorkspaceMode, label: 'Node Graph', icon: <GitBranch className="w-3.5 h-3.5" aria-hidden="true" /> },
                { id: 'paint' as WorkspaceMode, label: 'Paint Pro', icon: <Brush className="w-3.5 h-3.5" aria-hidden="true" /> },
                { id: 'glsl' as WorkspaceMode, label: 'GLSL Lab', icon: <Code2 className="w-3.5 h-3.5" aria-hidden="true" /> },
              ].map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => switchWorkspace(m.id)}
                  aria-current={workspaceMode === m.id ? 'page' : undefined}
                  title={m.label}
                  className={`min-w-8 h-8 justify-center px-2 rounded-md text-[11px] font-medium flex items-center gap-1.5 transition-all ${
                    workspaceMode === m.id
                      ? 'bg-gradient-to-r from-blue-600/45 via-sky-500/35 to-purple-600/45 text-white border border-sky-400/40'
                      : 'text-white/70 hover:text-white border border-transparent'
                  }`}
                >
                  {m.icon}
                  <span className="sr-only min-[700px]:not-sr-only min-[900px]:sr-only min-[1280px]:not-sr-only">{m.label}</span>
                </button>
              ))}
            </nav>

            {/* 60 Remixable Templates Gallery Button */}
            <button
              id="hdr-templates"
              type="button"
              onClick={() => setTemplatesOpen(true)}
              className="hidden min-[900px]:flex px-2 py-1.5 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 border border-purple-400/35 text-[11px] font-mono text-purple-200 items-center gap-1.5 transition-colors shrink-0"
              title="Apri Galleria 60 Template con Preview Live [T]"
            >
              <LayoutGrid className="w-3.5 h-3.5 text-purple-300" aria-hidden="true" />
              <span className="sr-only 2xl:not-sr-only">Templates (60)</span>
            </button>

            {/* 3D Sculptures, SVG->3D & CC0 Asset Library Button */}
            <button
              id="hdr-assets"
              type="button"
              onClick={() => setAssetLibraryOpen(true)}
              className="hidden min-[900px]:flex px-2 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-[11px] font-mono text-sky-200 items-center gap-1.5 transition-colors shrink-0"
              title="Apri Libreria Asset 3D (Animali, Oggetti, SVG → 3D, CC0) [A]"
            >
              <Boxes className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
              <span className="sr-only 2xl:not-sr-only">Asset 3D</span>
            </button>

            {/* Optional AI Copilot & Live MCP Relay Drawer Button */}
            <button
              id="hdr-copilot"
              type="button"
              onClick={() => setCopilotOpen((v) => !v)}
              aria-expanded={copilotOpen}
              aria-haspopup="dialog"
              className={`hidden min-[900px]:flex px-2 py-1.5 rounded-lg border text-[11px] font-mono items-center gap-1.5 transition-colors shrink-0 ${
                copilotOpen
                  ? 'bg-emerald-500/25 border-emerald-400/55 text-emerald-100'
                  : 'bg-emerald-500/10 hover:bg-emerald-500/20 border-emerald-400/30 text-emerald-200'
              }`}
              title="AI Copilot (Offline Prompt, BYOK/Ollama & Live MCP Relay)"
            >
              <Sparkles className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
              <span className="sr-only 2xl:not-sr-only">AI Copilot</span>
            </button>

            {/* Command Palette Button (Cmd+K) */}
            <button
              id="hdr-palette"
              type="button"
              onClick={() => setCommandPaletteOpen(true)}
              className="hidden min-[1100px]:flex items-center gap-1.5 px-2 py-1.5 rounded-lg bg-white/[0.04] hover:bg-white/10 border border-white/10 font-mono text-[10px] text-white/70 hover:text-white transition-colors shrink-0"
              title="Command Palette (Cmd+K / Ctrl+K)"
            >
              <Command className="w-3 h-3 text-sky-400" aria-hidden="true" />
              <span className="sr-only">Command Palette</span>
              <span>⌘K</span>
            </button>
          </div>

          {/* Center: Undo/Redo + Playback + Aspect + Split + Telemetry */}
          <div className="flex items-center gap-1.5 shrink-0">
            <div className="hidden min-[900px]:flex items-center gap-0.5">
              <button
                type="button"
                disabled={historyPast.length === 0}
                onClick={handleUndo}
                title="Annulla (Ctrl+Z)"
                aria-label="Annulla"
                className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/10 disabled:opacity-40 border border-white/10 text-white/75"
              >
                <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                disabled={historyFuture.length === 0}
                onClick={handleRedo}
                title="Ripeti (Ctrl+Shift+Z)"
                aria-label="Ripeti"
                className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/10 disabled:opacity-40 border border-white/10 text-white/75"
              >
                <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => updateConfig({ playing: !config.playing }, false)}
              aria-label={config.playing ? 'Pausa animazione' : 'Riproduci animazione'}
              title={config.playing ? 'Pausa (Spazio)' : 'Riproduci (Spazio)'}
              className="px-2 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/10 border border-white/10 text-xs font-mono text-white flex items-center gap-1"
            >
              {config.playing ? <Pause className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" /> : <Play className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />}
            </button>

            <div role="group" aria-label="Proporzioni" className="hidden 2xl:flex items-center p-0.5 rounded-lg bg-white/[0.04] border border-white/10 font-mono text-[10px]">
              {(['full', '16:9', '1:1', '9:16'] as AspectRatioId[]).map((ratio) => (
                <button
                  key={ratio}
                  type="button"
                  onClick={() => updateConfig({ aspectRatio: ratio })}
                  aria-pressed={config.aspectRatio === ratio}
                  className={`px-2 py-1 rounded-md ${
                    config.aspectRatio === ratio ? 'bg-sky-500/25 text-white' : 'text-white/60 hover:text-white'
                  }`}
                >
                  {ratio === 'full' ? 'FULL' : ratio}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => updateConfig({ splitView: !config.splitView })}
              title="Split-View Originale vs ASCII"
              aria-label="Split-View Originale vs ASCII"
              aria-pressed={config.splitView}
              className={`hidden min-[900px]:flex px-2 py-1.5 rounded-lg border text-xs font-mono items-center gap-1 ${
                config.splitView
                  ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                  : 'bg-white/[0.04] border-white/10 text-white/70 hover:text-white'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setShowTelemetry((v) => !v)}
              title="Mostra/Nascondi GPU Telemetry HUD"
              aria-pressed={showTelemetry}
              className={`hidden min-[1280px]:flex items-center gap-1.5 px-2 py-1 rounded-lg border font-mono text-[11px] tabular-nums transition-colors ${
                showTelemetry
                  ? 'bg-sky-500/15 border-sky-400/40 text-sky-200'
                  : 'bg-black border-white/10 text-sky-300/80 hover:text-white'
              }`}
            >
              <span className="sr-only">Telemetria GPU</span>
              <Activity className="w-3 h-3 text-sky-400" aria-hidden="true" />
              <span>{fps} FPS</span>
              <span className="text-white/60" aria-hidden="true">·</span>
              <span className="text-white/70">{telemetry.frameMs.toFixed(1)}ms</span>
            </button>
          </div>

          {/* Right: Record, Zen, Export, Overflow menu, Inspector */}
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleToggleRecord}
              aria-pressed={recording}
              className={`${recording ? 'flex' : 'hidden min-[900px]:flex'} px-2.5 py-1.5 rounded-lg border text-xs font-mono items-center gap-1.5 ${
                recording
                  ? 'bg-red-500/25 border-red-400/60 text-red-100 animate-pulse'
                  : 'bg-white/[0.04] border-white/10 text-white/75 hover:text-white'
              }`}
            >
              <Radio className={`w-3.5 h-3.5 ${recording ? 'text-red-300' : 'text-purple-300'}`} aria-hidden="true" />
              <span className="sr-only min-[700px]:not-sr-only">{recording ? `REC ${recordSeconds}s` : 'REC'}</span>
            </button>

            <button
              type="button"
              onClick={handleSaveGlyphProject}
              title="Salva Progetto Completo .glyph (Cmd+S)"
              aria-label="Salva progetto .glyph"
              className="hidden min-[900px]:flex p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/10 border border-white/10 text-purple-300 hover:text-white"
            >
              <Save className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setZenMode(true)}
              title="Zen Mode [H]"
              aria-label="Modalità Zen"
              className="hidden min-[900px]:flex p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/10 border border-white/10 text-white/70 hover:text-white"
            >
              <EyeOff className="w-4 h-4" aria-hidden="true" />
            </button>

            <button
              id="hdr-export"
              type="button"
              onClick={() => setExportOpen(true)}
              aria-haspopup="dialog"
              title="Esporta (Ctrl+E)"
              className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-white hover:bg-sky-100 text-black text-xs font-semibold flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="sr-only min-[700px]:not-sr-only">Esporta</span>
            </button>

            <HeaderOverflowMenu
              triggerId="hdr-menu"
              className="min-[900px]:hidden"
              items={[
                { id: 'templates', label: 'Template (60)', icon: <LayoutGrid className="w-4 h-4" />, shortcut: 'T', onSelect: () => setTemplatesOpen(true) },
                { id: 'assets', label: 'Libreria Asset 3D', icon: <Boxes className="w-4 h-4" />, shortcut: 'A', onSelect: () => setAssetLibraryOpen(true) },
                { id: 'copilot', label: 'AI Copilot', icon: <Sparkles className="w-4 h-4" />, onSelect: () => setCopilotOpen(true) },
                { id: 'palette', label: 'Command Palette', icon: <Command className="w-4 h-4" />, shortcut: 'Ctrl+K', onSelect: () => setCommandPaletteOpen(true) },
                { id: 'undo', label: 'Annulla', icon: <Undo2 className="w-4 h-4" />, disabled: historyPast.length === 0, onSelect: handleUndo },
                { id: 'redo', label: 'Ripeti', icon: <Redo2 className="w-4 h-4" />, disabled: historyFuture.length === 0, onSelect: handleRedo },
                { id: 'split', label: 'Split-View Originale vs ASCII', icon: <Columns2 className="w-4 h-4" />, checked: config.splitView, onSelect: () => updateConfig({ splitView: !config.splitView }) },
                { id: 'telemetry', label: 'Telemetria GPU', icon: <Activity className="w-4 h-4" />, checked: showTelemetry, onSelect: () => setShowTelemetry((v) => !v) },
                { id: 'rec', label: recording ? `Ferma registrazione (${recordSeconds}s)` : 'Registra (REC)', icon: <Radio className="w-4 h-4" />, onSelect: handleToggleRecord },
                { id: 'save', label: 'Salva progetto .glyph', icon: <Save className="w-4 h-4" />, shortcut: 'Ctrl+S', onSelect: handleSaveGlyphProject },
                { id: 'zen', label: 'Modalità Zen', icon: <EyeOff className="w-4 h-4" />, shortcut: 'H', onSelect: () => setZenMode(true) },
              ]}
            />

            {workspaceMode === 'studio' && (
              <button
                type="button"
                onClick={() => setRightOpen((v) => !v)}
                aria-label="Pannello destro"
                title="Mostra/Nascondi pannello destro"
                aria-pressed={rightOpen}
                className={`p-1.5 rounded-lg border transition-colors ${
                  rightOpen ? 'bg-white/10 border-white/15 text-white' : 'border-white/10 text-white/60 hover:text-white'
                }`}
              >
                <PanelRight className="w-4 h-4" aria-hidden="true" />
              </button>
            )}
          </div>
        </header>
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
                    showToast('Impossibile riprodurre il video.');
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
                  updateConfig({ customShader: { ...config.customShader, code } }, false)
                }
                onUniformChange={(uniforms) => {
                  engineRef.current?.setCustomShaderUniforms(uniforms);
                }}
                onToggleEnabled={(enabled) => {
                  updateConfig({ customShader: { ...config.customShader, enabled } });
                  if (enabled) handleCompileCustomShader(config.customShader.code);
                }}
                onCompileNow={(code) => {
                  handleCompileCustomShader(code);
                  if (!config.customShader.enabled) {
                    updateConfig({ customShader: { code, enabled: true } });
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
                className="w-full h-full block bg-black cursor-grab active:cursor-grabbing"
              />
              <ThreeLoadingBadge />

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
              {!zenMode && config.scene === 'model_3d' && sceneObjects.length > 0 && (
                <div className="absolute top-3 left-1/2 -translate-x-1/2 z-20 flex items-center gap-1 p-1 rounded-xl bg-black/80 backdrop-blur-md border border-sky-400/35 shadow-[0_8px_28px_rgba(0,0,0,0.65)] font-mono text-[10px]">
                  <span className="px-1.5 text-sky-300/80 hidden sm:inline">GIZMO 3D:</span>
                  {(
                    [
                      { id: 'off', label: 'Orbita', icon: null },
                      { id: 'translate', label: 'Sposta', icon: <Move className="w-3 h-3" /> },
                      { id: 'rotate', label: 'Ruota', icon: <RotateCw className="w-3 h-3" /> },
                      { id: 'scale', label: 'Scala', icon: <Maximize2 className="w-3 h-3" /> },
                    ] as const
                  ).map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => setGizmoMode(g.id)}
                      className={`px-2 py-1 rounded-lg flex items-center gap-1 transition-colors ${
                        gizmoMode === g.id
                          ? 'bg-sky-500/30 text-white border border-sky-400/60'
                          : 'text-white/60 hover:text-white border border-transparent'
                      }`}
                    >
                      {g.icon}
                      <span>{g.label}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* GPU Performance Telemetry HUD */}
              {showTelemetry && !zenMode && (
                <div className="pointer-events-none absolute bottom-3 left-3 px-2.5 py-1.5 rounded-xl bg-black/70 backdrop-blur-md border border-white/10 font-mono text-[10px] text-white/75 flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                  <span className="text-sky-300 font-semibold">{telemetry.fps} FPS</span>
                  <span className="text-white/55">{telemetry.frameMs.toFixed(1)} ms</span>
                  <span className="text-white/55">{telemetry.passes} pass GPU</span>
                  <span className="text-white/55">
                    {telemetry.width}×{telemetry.height}
                  </span>
                  <span className="text-purple-300">~{telemetry.vramMb.toFixed(1)} MB VRAM</span>
                  <span className="px-1.5 py-0.2 rounded bg-sky-500/20 text-sky-200 uppercase">
                    {config.renderStyle}
                  </span>
                  {config.layers.length > 0 ? (
                    <span className="px-1.5 py-0.2 rounded bg-purple-500/25 text-purple-200 uppercase">
                      {config.layers.filter((l) => l.enabled).length + 1}-LAYER STACK
                    </span>
                  ) : (
                    config.overlay.enabled && (
                      <span className="px-1.5 py-0.2 rounded bg-purple-500/25 text-purple-200 uppercase">
                        2-LAYER · {config.overlay.blendMode}
                      </span>
                    )
                  )}
                  {config.seamlessLoop && (
                    <span className="px-1.5 py-0.2 rounded bg-amber-500/25 text-amber-200 uppercase">
                      LOOP {config.loopDuration}s
                    </span>
                  )}
                  {config.customShader.enabled && (
                    <span className="px-1.5 py-0.2 rounded bg-emerald-500/25 text-emerald-200 uppercase">
                      GLSL LIVE
                    </span>
                  )}
                </div>
              )}
            </div>
          </div>

          {zenMode && (
            <button
              type="button"
              onClick={() => setZenMode(false)}
              className="fixed top-4 right-4 z-30 px-3 py-1.5 rounded-full bg-black/70 hover:bg-white/10 backdrop-blur-md border border-white/15 text-xs font-mono text-sky-200 flex items-center gap-1.5"
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Mostra Studio [H]</span>
            </button>
          )}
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
        onDownloadPng={() =>
          runFrameExport(async () => {
            await engineRef.current?.whenAssetsReady();
            const dataUrl = engineRef.current?.capturePNG();
            if (!dataUrl) return;
            const a = document.createElement('a');
            a.href = dataUrl;
            a.download = `glyphart_${config.scene}.png`;
            a.click();
          })
        }
        onDownloadSvg={() =>
          runFrameExport(async () => {
            await engineRef.current?.whenAssetsReady();
            const svg = engineRef.current?.captureAsciiFrame('svg');
            if (svg) downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `glyphart_${config.scene}.svg`);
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
        onDownloadAnsiFrame={handleDownloadAnsiFrame}
        onDownloadAnsiScript={handleDownloadAnsiScript}
        recording={recording}
        recordSeconds={recordSeconds}
        onToggleRecord={handleToggleRecord}
      />
    </div>
  );
}
