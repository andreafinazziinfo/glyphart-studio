import { Suspense, lazy, useEffect, type ComponentProps } from 'react';
import type { CommandPaletteHandlers } from '../app/useCommandPaletteActions';
import { useAppStores } from '../state/appStores';
import type { ConfigState } from '../state/configStore';
import { useStore } from '../state/createStore';
import type { TimelineState } from '../state/timelineStore';
import type { GlyphProjectFile } from '../types/project';
import { buildLiveSequence, sequenceDuration } from '../utils/sceneSequence';
import type { AssetLibraryModalProps } from './AssetLibraryModal';
import type { ExportModal as ExportModalComponent } from './ExportModal';

// Lazy like the other overlays (Piano v9 M2): the palette renders nothing until opened, and the
// chunk keeps the initial JS within its budget after the App split.
let paletteChunk: Promise<typeof import('./CommandPaletteContainer')> | null = null;
/** Loads the palette chunk once; called on idle after the first render and on first open. */
export function preloadCommandPalette() {
  // A failed download is not cached: the next attempt (e.g. the first Cmd+K) retries.
  paletteChunk ??= import('./CommandPaletteContainer').catch((err: unknown) => {
    paletteChunk = null;
    throw err;
  });
  return paletteChunk;
}
const CommandPaletteContainer = lazy(() =>
  preloadCommandPalette().then((m) => ({ default: m.CommandPaletteContainer }))
);

let exportModalChunk: Promise<typeof import('./ExportModal')> | null = null;
/** Loads ExportModal (and codeExporter) on demand when the export center opens (Piano v10 Q11). */
export function preloadExportModal() {
  exportModalChunk ??= import('./ExportModal').catch((err: unknown) => {
    exportModalChunk = null;
    throw err;
  });
  return exportModalChunk;
}
const ExportModal = lazy(() =>
  preloadExportModal().then((m) => ({ default: m.ExportModal }))
);

/** Runs `job` when the browser is idle (fallback: a short timeout); returns a canceller. */
export function whenIdle(job: () => void): () => void {
  if (typeof window.requestIdleCallback === 'function') {
    const id = window.requestIdleCallback(job, { timeout: 3000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(job, 1500);
  return () => window.clearTimeout(id);
}
const TemplateGalleryModal = lazy(() =>
  import('./TemplateGalleryModal').then((m) => ({ default: m.TemplateGalleryModal }))
);
const GalleryModal = lazy(() =>
  import('./gallery/GalleryModal').then((m) => ({ default: m.GalleryModal }))
);
const AssetLibraryModal = lazy(() =>
  import('./AssetLibraryModal').then((m) => ({ default: m.AssetLibraryModal }))
);
const AiCopilotDrawer = lazy(() =>
  import('./AiCopilotDrawer').then((m) => ({ default: m.AiCopilotDrawer }))
);

const selectConfig = (s: ConfigState) => s.config;
const selectKeyframeCount = (s: TimelineState) => s.keyframes.length;
const selectDuration = (s: TimelineState) => s.duration;

type ExportModalProps = ComponentProps<typeof ExportModalComponent>;

/** Export handlers `App` passes through (open state, config, timeline and recording come from the stores). */
export type ExportModalHandlers = Pick<
  ExportModalProps,
  | 'onImportJson'
  | 'onSaveGlyphProject'
  | 'onLoadGlyphFile'
  | 'onDownloadPng'
  | 'onDownloadSvg'
  | 'onDownloadTxt'
  | 'onDownloadCellGridJson'
  | 'onExportMp4'
  | 'onExportGif'
  | 'onExportPngZip'
  | 'onExportWebmAlpha'
  | 'onDownloadAnsiFrame'
  | 'onDownloadAnsiScript'
  | 'onExportWallpaperZip'
  | 'onExportWallpaperPng4K'
  | 'onExportMobileLoopMp4'
  | 'onExportSequence'
  | 'onToggleRecord'
>;

export interface StudioModalsProps {
  palette: CommandPaletteHandlers;
  project: {
    getProject: () => GlyphProjectFile;
    captureFrame: () => Promise<string | null>;
    onLoadProject: (json: string) => string | null;
  };
  assets: Omit<AssetLibraryModalProps, 'open' | 'onClose' | 'activeSculpture'>;
  exports: ExportModalHandlers;
}

/**
 * Overlays of the studio (TD-001, Piano v9 M2): command palette, Copilot, templates, gallery, asset
 * library and the export center, moved from `App`'s JSX. Open flags, config, timeline and recording
 * state come from the stores; lazy chunks load on first open, as before.
 */
export function StudioModals({ palette, project, assets, exports }: StudioModalsProps) {
  const stores = useAppStores();
  const ui = stores.ui.actions;
  const { templatesOpen, assetLibraryOpen, commandPaletteOpen, copilotOpen, exportOpen } = useStore(stores.ui.store);
  const galleryOpen = useStore(stores.gallery.store, (s) => s.open);
  const config = useStore(stores.config.store, selectConfig);
  const keyframeCount = useStore(stores.timeline.store, selectKeyframeCount);
  const timelineDuration = useStore(stores.timeline.store, selectDuration);
  const { scenes, activeIndex } = useStore(stores.projectScenes.store);
  const { recording, recordSeconds } = useStore(stores.exports.store);
  const showToast = stores.toast.show;
  // Fetch the palette chunk while idle, so the first Cmd+K opens it without a visible wait.
  useEffect(() => whenIdle(() => void preloadCommandPalette().catch(() => undefined)), []);

  return (
    <>
      {/* COMMAND PALETTE (Cmd+K / Ctrl+K) */}
      {commandPaletteOpen && (
        <Suspense fallback={null}>
          <CommandPaletteContainer
            handlers={palette}
            open={commandPaletteOpen}
            onClose={() => ui.setCommandPaletteOpen(false)}
          />
        </Suspense>
      )}

      {/* OPTIONAL IN-APP AI COPILOT & LIVE MCP RELAY DRAWER */}
      {copilotOpen && (
        <Suspense fallback={null}>
          <AiCopilotDrawer open={copilotOpen} onClose={() => ui.setCopilotOpen(false)} onNotify={showToast} />
        </Suspense>
      )}

      {/* 60 REMIXABLE TEMPLATES GALLERY MODAL (LIVE PREVIEWS) */}
      {templatesOpen && (
        <Suspense fallback={null}>
          <TemplateGalleryModal
            open={templatesOpen}
            onClose={() => ui.setTemplatesOpen(false)}
            onApplyTemplate={palette.applyTemplate}
            activeTemplateId={palette.activeTemplateId}
          />
        </Suspense>
      )}

      {/* LOCAL GALLERY WITH REMIX (lazy chunk, IndexedDB) */}
      {galleryOpen && (
        <Suspense fallback={null}>
          <GalleryModal
            open={galleryOpen}
            onClose={() => stores.gallery.actions.setOpen(false)}
            getProject={project.getProject}
            captureFrame={project.captureFrame}
            onLoadProject={project.onLoadProject}
            onApplyTemplate={palette.applyTemplate}
            onNotify={showToast}
          />
        </Suspense>
      )}

      {/* 3D SCULPTURES, SVG->3D & CC0 ASSET LIBRARY MODAL */}
      {assetLibraryOpen && (
        <Suspense fallback={null}>
          <AssetLibraryModal
            open={assetLibraryOpen}
            onClose={() => ui.setAssetLibraryOpen(false)}
            activeSculpture={config.builtInSculpture}
            {...assets}
          />
        </Suspense>
      )}

      {/* BROADCAST & PRO EXPORT CENTER (lazy chunk, Piano v10 Q11) */}
      {exportOpen && (
        <Suspense fallback={null}>
          <ExportModal
            open={exportOpen}
            onClose={() => ui.setExportOpen(false)}
            config={config}
            timelineKeyframesCount={keyframeCount}
            timelineDuration={timelineDuration}
            sequence={
              scenes.length > 1
                ? { count: scenes.length, seconds: sequenceDuration(buildLiveSequence(scenes, activeIndex, timelineDuration)) }
                : undefined
            }
            onUpdateConfig={stores.config.actions.update}
            recording={recording}
            recordSeconds={recordSeconds}
            {...exports}
          />
        </Suspense>
      )}
    </>
  );
}
