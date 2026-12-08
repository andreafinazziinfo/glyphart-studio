import {
  Activity,
  Boxes,
  Brush,
  Code2,
  Columns2,
  Command,
  Download,
  EyeOff,
  GitBranch,
  Images,
  Languages,
  Layers,
  LayoutGrid,
  PanelLeft,
  PanelRight,
  Pause,
  Play,
  Radio,
  Redo2,
  Save,
  Sparkles,
  Undo2,
} from 'lucide-react';
import { useAppStores } from '../state/appStores';
import { useStore } from '../state/createStore';
import type { TelemetryState } from '../state/telemetryStore';
import type { AspectRatioId, StudioConfig, WorkspaceMode } from '../types/studio';
import { useI18n } from '../i18n/i18n';
import { HeaderOverflowMenu } from './HeaderOverflowMenu';
import { LanguageSwitcher } from './LanguageSwitcher';

const selectFps = (s: TelemetryState) => s.fps;
const selectFrameMs = (s: TelemetryState) => s.telemetry.frameMs;

export interface StudioHeaderProps {
  playing: boolean;
  aspectRatio: AspectRatioId;
  splitView: boolean;
  /** The `App` `updateConfig` facade (history-aware). */
  onUpdateConfig: (patch: Partial<StudioConfig>, recordHistory?: boolean) => void;
  /** Optional overrides; by default the header subscribes to the telemetry slice itself. */
  fps?: number;
  frameMs?: number;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onToggleRecord: () => void;
  onSaveGlyphProject: () => void;
}

/**
 * Top toolbar, extracted verbatim from `App.tsx` (TD-001). Panel, workspace and modal state comes
 * from the UI store; live recording from the export store; config and history still
 * arrive as props from `App`. The FPS badge subscribes to the telemetry slice directly, so engine
 * reports re-render only the header, not `App`.
 */
export function StudioHeader({
  playing,
  aspectRatio,
  splitView,
  onUpdateConfig,
  fps,
  frameMs,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onToggleRecord,
  onSaveGlyphProject,
}: StudioHeaderProps) {
  const { t, locale, setLocale } = useI18n();
  const { ui, exports, telemetry, gallery } = useAppStores();
  const liveFps = useStore(telemetry.store, selectFps);
  const liveFrameMs = useStore(telemetry.store, selectFrameMs);
  const shownFps = fps ?? liveFps;
  const shownFrameMs = frameMs ?? liveFrameMs;
  const { recording, recordSeconds } = useStore(exports.store);
  const { workspaceMode, leftOpen, rightOpen, copilotOpen, showTelemetry } = useStore(ui.store);
  const {
    switchWorkspace,
    setLeftOpen,
    setRightOpen,
    setTemplatesOpen,
    setAssetLibraryOpen,
    setCopilotOpen,
    setCommandPaletteOpen,
    setShowTelemetry,
    setZenMode,
    setExportOpen,
  } = ui.actions;

  return (
    <header
      aria-label={t('header.toolbar')}
      className="h-12 shrink-0 px-2 sm:px-3 border-b border-white/10 bg-[#05060a]/95 backdrop-blur-xl flex items-center justify-between gap-1.5 z-30"
    >
      <h1 className="sr-only">GlyphArt Studio</h1>
      {/* Left: Panel Toggle + Brand + Workspace Mode Switcher */}
      <div className="flex items-center gap-1.5 min-w-0">
        {workspaceMode === 'studio' && (
          <button
            type="button"
            onClick={() => setLeftOpen((v) => !v)}
            aria-label={t('header.leftPanel')}
            title={t('header.leftPanelTitle')}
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
              <span className="sr-only min-[700px]:not-sr-only min-[900px]:sr-only min-[1440px]:not-sr-only">{m.label}</span>
            </button>
          ))}
        </nav>

        {/* 60 Remixable Templates Gallery Button */}
        <button
          id="hdr-templates"
          type="button"
          onClick={() => setTemplatesOpen(true)}
          className="hidden min-[900px]:flex px-2 py-1.5 rounded-lg bg-purple-500/15 hover:bg-purple-500/25 border border-purple-400/35 text-[11px] font-mono text-purple-200 items-center gap-1.5 transition-colors shrink-0"
          title={t('header.templatesTitle')}
        >
          <LayoutGrid className="w-3.5 h-3.5 text-purple-300" aria-hidden="true" />
          <span className="sr-only min-[1920px]:not-sr-only">{t('header.templatesShort')}</span>
        </button>

        {/* Local gallery of saved works with remix */}
        <button
          id="hdr-gallery"
          type="button"
          onClick={() => gallery.actions.setOpen(true)}
          aria-haspopup="dialog"
          className="hidden min-[900px]:flex px-2 py-1.5 rounded-lg bg-fuchsia-500/15 hover:bg-fuchsia-500/25 border border-fuchsia-400/35 text-[11px] font-mono text-fuchsia-200 items-center gap-1.5 transition-colors shrink-0"
          title={t('header.galleryTitle')}
        >
          <Images className="w-3.5 h-3.5 text-fuchsia-300" aria-hidden="true" />
          <span className="sr-only min-[1920px]:not-sr-only">{t('header.gallery')}</span>
        </button>

        {/* 3D Sculptures, SVG->3D & CC0 Asset Library Button */}
        <button
          id="hdr-assets"
          type="button"
          onClick={() => setAssetLibraryOpen(true)}
          className="hidden min-[900px]:flex px-2 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 border border-sky-400/35 text-[11px] font-mono text-sky-200 items-center gap-1.5 transition-colors shrink-0"
          title={t('header.assetsTitle')}
        >
          <Boxes className="w-3.5 h-3.5 text-sky-300" aria-hidden="true" />
          <span className="sr-only min-[1920px]:not-sr-only">{t('header.assetsShort')}</span>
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
          title={t('header.copilotTitle')}
        >
          <Sparkles className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
          <span className="sr-only min-[1920px]:not-sr-only">AI Copilot</span>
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
            disabled={!canUndo}
            onClick={onUndo}
            title={t('header.undoTitle')}
            aria-label={t('header.undo')}
            className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/10 disabled:opacity-40 border border-white/10 text-white/75"
          >
            <Undo2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
          <button
            type="button"
            disabled={!canRedo}
            onClick={onRedo}
            title={t('header.redoTitle')}
            aria-label={t('header.redo')}
            className="p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/10 disabled:opacity-40 border border-white/10 text-white/75"
          >
            <Redo2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>

        <button
          type="button"
          onClick={() => onUpdateConfig({ playing: !playing }, false)}
          aria-label={playing ? t('header.pause') : t('header.play')}
          title={playing ? t('header.pauseTitle') : t('header.playTitle')}
          className="px-2 py-1.5 rounded-lg bg-white/[0.06] hover:bg-white/10 border border-white/10 text-xs font-mono text-white flex items-center gap-1"
        >
          {playing ? <Pause className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" /> : <Play className="w-3.5 h-3.5 text-sky-400" aria-hidden="true" />}
        </button>

        <div role="group" aria-label={t('header.aspect')} className="hidden min-[1600px]:flex items-center p-0.5 rounded-lg bg-white/[0.04] border border-white/10 font-mono text-[10px]">
          {(['full', '16:9', '1:1', '9:16'] as AspectRatioId[]).map((ratio) => (
            <button
              key={ratio}
              type="button"
              onClick={() => onUpdateConfig({ aspectRatio: ratio })}
              aria-pressed={aspectRatio === ratio}
              className={`px-2 py-1 rounded-md ${
                aspectRatio === ratio ? 'bg-sky-500/25 text-white' : 'text-white/60 hover:text-white'
              }`}
            >
              {ratio === 'full' ? 'FULL' : ratio}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => onUpdateConfig({ splitView: !splitView })}
          title={t('header.split')}
          aria-label={t('header.split')}
          aria-pressed={splitView}
          className={`hidden min-[900px]:flex px-2 py-1.5 rounded-lg border text-xs font-mono items-center gap-1 ${
            splitView
              ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
              : 'bg-white/[0.04] border-white/10 text-white/70 hover:text-white'
          }`}
        >
          <Columns2 className="w-3.5 h-3.5" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => setShowTelemetry((v) => !v)}
          title={t('header.telemetryTitle')}
          aria-pressed={showTelemetry}
          className={`hidden min-[1280px]:flex items-center gap-1.5 px-2 py-1 rounded-lg border font-mono text-[11px] tabular-nums transition-colors ${
            showTelemetry
              ? 'bg-sky-500/15 border-sky-400/40 text-sky-200'
              : 'bg-black border-white/10 text-sky-300/80 hover:text-white'
          }`}
        >
          <span className="sr-only">{t('header.telemetry')}</span>
          <Activity className="w-3 h-3 text-sky-400" aria-hidden="true" />
          <span>{shownFps} FPS</span>
          <span className="text-white/60" aria-hidden="true">·</span>
          <span className="text-white/70">{shownFrameMs.toFixed(1)}ms</span>
        </button>
      </div>

      {/* Right: Record, Zen, Export, Overflow menu, Inspector */}
      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={onToggleRecord}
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
          onClick={onSaveGlyphProject}
          title={t('header.saveTitle')}
          aria-label={t('header.save')}
          className="hidden min-[900px]:flex p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/10 border border-white/10 text-purple-300 hover:text-white"
        >
          <Save className="w-4 h-4" aria-hidden="true" />
        </button>

        <button
          type="button"
          onClick={() => setZenMode(true)}
          title="Zen Mode [H]"
          aria-label={t('header.zen')}
          className="hidden min-[900px]:flex p-1.5 rounded-lg bg-white/[0.04] hover:bg-white/10 border border-white/10 text-white/70 hover:text-white"
        >
          <EyeOff className="w-4 h-4" aria-hidden="true" />
        </button>

        <button
          id="hdr-export"
          type="button"
          onClick={() => setExportOpen(true)}
          aria-haspopup="dialog"
          title={t('header.exportTitle')}
          className="px-2.5 sm:px-3 py-1.5 rounded-lg bg-white hover:bg-sky-100 text-black text-xs font-semibold flex items-center gap-1.5"
        >
          <Download className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="sr-only min-[700px]:not-sr-only">{t('header.export')}</span>
        </button>

        <LanguageSwitcher className="hidden min-[1100px]:flex" />

        <HeaderOverflowMenu
          triggerId="hdr-menu"
          className="min-[900px]:hidden"
          items={[
            { id: 'templates', label: t('header.templatesMenu'), icon: <LayoutGrid className="w-4 h-4" />, shortcut: 'T', onSelect: () => setTemplatesOpen(true) },
            { id: 'gallery', label: t('header.gallery'), icon: <Images className="w-4 h-4" />, shortcut: 'G', onSelect: () => gallery.actions.setOpen(true) },
            { id: 'assets', label: t('header.assetsMenu'), icon: <Boxes className="w-4 h-4" />, shortcut: 'A', onSelect: () => setAssetLibraryOpen(true) },
            { id: 'copilot', label: 'AI Copilot', icon: <Sparkles className="w-4 h-4" />, onSelect: () => setCopilotOpen(true) },
            { id: 'palette', label: 'Command Palette', icon: <Command className="w-4 h-4" />, shortcut: 'Ctrl+K', onSelect: () => setCommandPaletteOpen(true) },
            { id: 'undo', label: t('header.undo'), icon: <Undo2 className="w-4 h-4" />, disabled: !canUndo, onSelect: onUndo },
            { id: 'redo', label: t('header.redo'), icon: <Redo2 className="w-4 h-4" />, disabled: !canRedo, onSelect: onRedo },
            { id: 'split', label: t('header.split'), icon: <Columns2 className="w-4 h-4" />, checked: splitView, onSelect: () => onUpdateConfig({ splitView: !splitView }) },
            { id: 'telemetry', label: t('header.telemetry'), icon: <Activity className="w-4 h-4" />, checked: showTelemetry, onSelect: () => setShowTelemetry((v) => !v) },
            { id: 'rec', label: recording ? t('header.stopRec', { seconds: String(recordSeconds) }) : t('header.rec'), icon: <Radio className="w-4 h-4" />, onSelect: onToggleRecord },
            { id: 'save', label: t('header.save'), icon: <Save className="w-4 h-4" />, shortcut: 'Ctrl+S', onSelect: onSaveGlyphProject },
            { id: 'language', label: t('lang.switchTo'), icon: <Languages className="w-4 h-4" />, onSelect: () => void setLocale(locale === 'it' ? 'en' : 'it') },
            { id: 'zen', label: t('header.zen'), icon: <EyeOff className="w-4 h-4" />, shortcut: 'H', onSelect: () => setZenMode(true) },
          ]}
        />

        {workspaceMode === 'studio' && (
          <button
            type="button"
            onClick={() => setRightOpen((v) => !v)}
            aria-label={t('header.rightPanel')}
            title={t('header.rightPanelTitle')}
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
  );
}
