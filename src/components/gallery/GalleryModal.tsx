import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { Save, Share2, X } from 'lucide-react';
import { TEMPLATES } from '../../data/templates';
import {
  CommunityGalleryError,
  fetchCommunityWork,
  type CommunityWork,
  type FetchLike,
} from '../../gallery/communityGallery';
import { createGalleryService, buildShareLink, makeRemixProject, makeTemplateRemixProject, suggestWorkName, type GalleryService } from '../../gallery/galleryService';
import {
  GALLERY_LIMITS,
  createIndexedDbStorage,
  describeGalleryError,
  type GalleryStorage,
  type GalleryWorkMeta,
} from '../../gallery/galleryStorage';
import { makeThumbnail } from '../../gallery/galleryThumbnail';
import { useAppStores } from '../../state/appStores';
import { useStore } from '../../state/createStore';
import type { GlyphProjectFile } from '../../types/project';
import type { TemplateItem } from '../../types/studio';
import { downloadGlyphProject, mergeStudioConfig, serializeGlyphProject } from '../../utils/projectCodec';
import { logger } from '../../utils/logger';
import { Modal } from '../ui/Modal';
import { CommunityPanel } from './CommunityPanel';
import { FeaturedPanel } from './FeaturedPanel';
import { ConfirmDialog, NameDialog } from './GalleryDialogs';
import { ICON_BTN, PRIMARY_BTN } from './galleryUi';
import { MyWorksPanel, type MyWorkActions } from './MyWorksPanel';
import { PublishDialog } from './PublishDialog';
import { useCommunityGallery } from './useCommunityGallery';
import { useGalleryFeedback, useLocalWorks } from './useGalleryState';
import { useI18n } from '../../i18n/i18n';
import { dataText } from '../../i18n/dataText';

const log = logger.scope('gallery');

export interface GalleryModalProps {
  open: boolean;
  onClose: () => void;
  /** Snapshot of the project currently open in the studio. */
  getProject: () => GlyphProjectFile;
  /** Current viewport frame as a PNG data URL (null when the engine is not ready). */
  captureFrame: () => Promise<string | null>;
  /** Loads a serialized .glyph into the studio through the regular import path; returns an error or null. */
  onLoadProject: (json: string) => string | null;
  onApplyTemplate: (template: TemplateItem) => void;
  onNotify: (message: string) => void;
  /** Injected in tests; defaults to IndexedDB. */
  storage?: GalleryStorage;
  /** Injected in tests; defaults to `fetch` (community gallery, read-only). */
  communityFetch?: FetchLike;
}

type Tab = 'mine' | 'featured' | 'community';
const TABS: Tab[] = ['mine', 'featured', 'community'];
type Dialog =
  | { kind: 'save' }
  | { kind: 'rename'; work: GalleryWorkMeta }
  | { kind: 'delete'; work: GalleryWorkMeta }
  | { kind: 'publish'; project: GlyphProjectFile; name: string }
  | null;

const describeAnyError = (err: unknown): string =>
  err instanceof CommunityGalleryError ? err.message : describeGalleryError(err);

function matchesQuery(haystack: string, q: string): boolean {
  return haystack.toLowerCase().includes(q);
}

export function GalleryModal({ open, onClose, getProject, captureFrame, onLoadProject, onApplyTemplate, onNotify, storage, communityFetch }: GalleryModalProps) {
  const { t, locale } = useI18n();
  const { gallery, config: configSlice } = useAppStores();
  const remixOf = useStore(gallery.store, (s) => s.remixOf);
  const headingId = useId();
  const searchId = useId();
  const service = useMemo<GalleryService>(() => createGalleryService(storage ?? createIndexedDbStorage()), [storage]);
  const { error, setError, status, busy, announce, reportError, run } = useGalleryFeedback(onNotify, describeAnyError);
  const { works, loading, refresh } = useLocalWorks(service, setError);
  const community = useCommunityGallery(communityFetch);

  const [tab, setTabState] = useState<Tab>('mine');
  const [dialog, setDialog] = useState<Dialog>(null);
  const [query, setQuery] = useState('');

  const setTab = (next: Tab) => {
    setTabState(next);
    // The community index is fetched only when its tab is opened (the gallery itself stays offline).
    if (next === 'community' && community.state.status === 'idle') void community.load();
  };

  const openDialog = (next: Dialog) => {
    setError(null);
    setDialog(next);
  };

  /** Hands a validated project to the studio's import path; true when it was loaded. */
  const loadIntoStudio = (project: GlyphProjectFile, doneMessage: string): boolean => {
    const err = onLoadProject(serializeGlyphProject(project));
    if (err) {
      reportError(err);
      return false;
    }
    onClose();
    onNotify(doneMessage);
    return true;
  };

  const copyLink = async (config: GlyphProjectFile['config'], label: string) => {
    const result = buildShareLink(config);
    if (!result.ok) {
      reportError(result.error);
      return;
    }
    try {
      await navigator.clipboard.writeText(result.url);
      setError(null);
      announce(t('gallery.linkCopied', { name: label }));
    } catch (err) {
      log.warn('Copying gallery share link failed', err);
      reportError(t('gallery.copyFailed'));
    }
  };

  const handleSave = (name: string) =>
    run(async () => {
      const thumbnail = await makeThumbnail(await captureFrame().catch(() => null));
      const saved = await service.save({ project: getProject(), name, thumbnail, remixOf });
      setDialog(null);
      setTabState('mine');
      await refresh();
      announce(t('gallery.saved', { name: saved.name }));
    });

  const handleRename = (work: GalleryWorkMeta, name: string) =>
    run(async () => {
      const next = await service.rename(work.id, name);
      setDialog(null);
      await refresh();
      announce(t('gallery.renamed', { name: next.name }));
    });

  const handleDelete = (work: GalleryWorkMeta) =>
    run(async () => {
      await service.remove(work.id);
      setDialog(null);
      await refresh();
      announce(t('gallery.deleted', { name: work.name }));
      // The card that opened the confirmation is gone: keep focus inside the gallery, not on <body>.
      requestAnimationFrame(() => {
        const panel = document.querySelector('[data-gallery-focus-fallback]')?.closest<HTMLElement>('[data-modal-panel]');
        if (panel && !panel.contains(document.activeElement)) {
          panel.querySelector<HTMLElement>('[data-gallery-focus-fallback]')?.focus();
        }
      });
    });

  const mineActions: MyWorkActions = {
    open: (work) => void run(async () => void loadIntoStudio(await service.load(work.id), t('gallery.opened', { name: work.name }))),
    remix: (work) =>
      void run(async () => {
        const project = await service.load(work.id);
        loadIntoStudio(makeRemixProject(project, { id: work.id, name: work.name, source: 'gallery' }), t('gallery.remixStarted', { name: work.name }));
      }),
    duplicate: (work) =>
      void run(async () => {
        const copy = await service.duplicate(work.id);
        await refresh();
        announce(t('gallery.created', { name: copy.name }));
      }),
    rename: (work) => openDialog({ kind: 'rename', work }),
    exportGlyph: (work) =>
      void run(async () => {
        downloadGlyphProject(await service.load(work.id), work.name);
        announce(t('gallery.exported', { name: work.name }));
      }),
    share: (work) => void run(async () => copyLink((await service.load(work.id)).config, work.name)),
    publish: (work) => void run(async () => openDialog({ kind: 'publish', project: await service.load(work.id), name: work.name })),
    remove: (work) => openDialog({ kind: 'delete', work }),
  };

  // One remote work download at a time; aborted when another starts or the gallery closes
  // (unmount), so a late answer can never replace the project the user went back to.
  const workDownloadRef = useRef<AbortController | null>(null);
  useEffect(() => () => workDownloadRef.current?.abort(), []);

  /** Remote work: size-capped download, `parseGlyphProject`, shader disarmed, then the regular import. */
  const loadCommunityWork = (work: CommunityWork, remix: boolean) => {
    workDownloadRef.current?.abort();
    const controller = new AbortController();
    workDownloadRef.current = controller;
    return run(async () => {
      let prepared: Awaited<ReturnType<typeof fetchCommunityWork>>;
      try {
        prepared = await fetchCommunityWork(work, { fetchImpl: communityFetch, signal: controller.signal });
      } catch (err) {
        if (controller.signal.aborted) return;
        throw err;
      }
      if (controller.signal.aborted) return;
      const project = remix ? makeRemixProject(prepared.project, { id: work.id, name: work.name, source: 'gallery' }) : prepared.project;
      const message = remix ? t('gallery.remixStarted', { name: work.name }) : t('gallery.opened', { name: work.name });
      if (loadIntoStudio(project, message) && prepared.pendingShaderCode) {
        configSlice.actions.setPendingShaderCode(prepared.pendingShaderCode);
      }
    });
  };

  const q = query.trim().toLowerCase();
  const featured = useMemo(
    () =>
      q
        ? TEMPLATES.filter((tpl) => matchesQuery(`${tpl.name} ${dataText('template', tpl.id, 'name', tpl.name, locale)} ${tpl.category} ${tpl.badge}`, q))
        : TEMPLATES,
    [q, locale]
  );
  const communityWorks = useMemo(() => {
    const all = community.state.status === 'ready' ? community.state.works : [];
    return q ? all.filter((w) => matchesQuery(`${w.name} ${w.author ?? ''} ${w.tags.join(' ')} ${w.scene ?? ''}`, q)) : all;
  }, [community.state, q]);

  const tabLabels: Record<Tab, string> = {
    mine: `${t('gallery.mine')} (${works.length})`,
    featured: `${t('gallery.featured')} (${TEMPLATES.length})`,
    community: t('community.tab'),
  };

  const tabButton = (id: Tab) => (
    <button
      key={id}
      type="button"
      role="tab"
      id={`${headingId}-tab-${id}`}
      aria-selected={tab === id}
      aria-controls={`${headingId}-panel-${id}`}
      tabIndex={tab === id ? 0 : -1}
      onClick={() => setTab(id)}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        e.preventDefault();
        const step = e.key === 'ArrowRight' ? 1 : TABS.length - 1;
        const nextTab = TABS[(TABS.indexOf(id) + step) % TABS.length];
        setTab(nextTab);
        document.getElementById(`${headingId}-tab-${nextTab}`)?.focus();
      }}
      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
        tab === id ? 'bg-sky-500/20 border-sky-400/60 text-sky-100' : 'border-white/10 text-white/70 hover:bg-white/5'
      }`}
    >
      {tabLabels[id]}
    </button>
  );

  const panel = (id: Tab, content: ReactNode) =>
    tab === id && (
      <div role="tabpanel" id={`${headingId}-panel-${id}`} aria-labelledby={`${headingId}-tab-${id}`}>
        {content}
      </div>
    );

  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy={headingId}
      overlayClassName="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/85"
      panelClassName="w-full max-w-6xl max-h-[92vh] flex flex-col rounded-2xl bg-[#07080d] border border-white/15 shadow-2xl"
      fallbackFocusSelector="#hdr-gallery, #hdr-menu"
    >
      <div className="flex items-center justify-between gap-3 px-5 py-3 border-b border-white/10">
        <div className="min-w-0">
          <h2 id={headingId} className="text-sm font-semibold text-white">
            {t('gallery.title')}
          </h2>
          <p className="text-[11px] text-glyph-muted">{t('gallery.intro')}</p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button type="button" data-gallery-focus-fallback="" disabled={busy} onClick={() => openDialog({ kind: 'save' })} className={PRIMARY_BTN}>
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            {t('gallery.saveToGallery')}
          </button>
          <button type="button" disabled={busy} onClick={() => openDialog({ kind: 'publish', project: getProject(), name: suggestWorkName(remixOf) })} className={ICON_BTN}>
            <Share2 className="w-3.5 h-3.5" aria-hidden="true" />
            {t('community.publishCurrent')}
          </button>
          <button type="button" onClick={onClose} aria-label={t('gallery.close')} className={ICON_BTN}>
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="px-5 pt-3 flex items-center gap-2 flex-wrap">
        <div role="tablist" aria-label={t('gallery.sections')} className="flex gap-2">
          {TABS.map(tabButton)}
        </div>
        {tab !== 'mine' && (
          <div className="ml-auto flex items-center gap-2">
            <label htmlFor={searchId} className="text-[11px] text-white/80">
              {t('gallery.search')}
            </label>
            <input
              id={searchId}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="rounded-md bg-black/60 border border-white/20 px-2 py-1 text-xs text-white focus:outline-none focus:border-sky-400"
            />
          </div>
        )}
      </div>

      <div className="px-5 pt-2 min-h-[1.25rem]">
        {error && (
          <p role="alert" className="text-xs text-red-300">
            {error}
          </p>
        )}
        <p role="status" className="sr-only">
          {status}
        </p>
      </div>

      <div className="flex-1 overflow-y-auto px-5 pb-5">
        {panel('mine', <MyWorksPanel works={works} loading={loading} busy={busy} actions={mineActions} />)}
        {panel(
          'featured',
          <FeaturedPanel
            templates={featured}
            onOpen={(tpl) => {
              onApplyTemplate(tpl);
              onClose();
            }}
            onRemix={(tpl) => loadIntoStudio(makeTemplateRemixProject(tpl), t('gallery.remixStarted', { name: tpl.name }))}
            onShare={(tpl) => void copyLink(mergeStudioConfig(tpl.config), tpl.name)}
          />
        )}
        {panel(
          'community',
          <>
            <p className="text-[11px] text-glyph-muted pb-3">{t('community.intro')}</p>
            <CommunityPanel
              state={community.state}
              works={communityWorks}
              busy={busy}
              onRetry={() => void community.load()}
              onOpen={(work) => void loadCommunityWork(work, false)}
              onRemix={(work) => void loadCommunityWork(work, true)}
            />
          </>
        )}
      </div>

      {dialog?.kind === 'save' && (
        <NameDialog
          open
          title={t('gallery.saveToGallery')}
          description={t('gallery.saveDesc')}
          initialName={suggestWorkName(remixOf)}
          submitLabel={t('gallery.save')}
          maxLength={GALLERY_LIMITS.MAX_NAME_CHARS}
          busy={busy}
          error={error}
          onSubmit={(name) => void handleSave(name)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'rename' && (
        <NameDialog
          open
          title={t('gallery.renameTitle')}
          initialName={dialog.work.name}
          submitLabel={t('gallery.rename')}
          maxLength={GALLERY_LIMITS.MAX_NAME_CHARS}
          busy={busy}
          error={error}
          onSubmit={(name) => void handleRename(dialog.work, name)}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'delete' && (
        <ConfirmDialog
          open
          title={t('gallery.deleteConfirm', { name: dialog.work.name })}
          message={t('gallery.deleteMessage')}
          confirmLabel={t('gallery.delete')}
          busy={busy}
          error={error}
          onConfirm={() => void handleDelete(dialog.work)}
          onClose={() => setDialog(null)}
          fallbackFocusSelector="[data-gallery-focus-fallback]"
        />
      )}
      {dialog?.kind === 'publish' && (
        <PublishDialog
          project={dialog.project}
          initialName={dialog.name}
          onCopyLink={(config, name) => void copyLink(config, name)}
          onNotify={onNotify}
          onClose={() => setDialog(null)}
        />
      )}
    </Modal>
  );
}
