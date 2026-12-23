import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { TEMPLATES } from '../../data/templates';
import {
  CommunityGalleryError,
  fetchCommunityWork,
  type CommunityWork,
  type FetchLike,
} from '../../gallery/communityGallery';
import { createGalleryService, buildShareLink, makeRemixProject, makeTemplateRemixProject, suggestWorkName, type GalleryService } from '../../gallery/galleryService';
import {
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
import type { MyWorkActions } from './MyWorksPanel';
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

export type Tab = 'mine' | 'featured' | 'community';
export const TABS: Tab[] = ['mine', 'featured', 'community'];
export type Dialog =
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

/**
 * State and actions of the gallery modal (Piano v10 Q7: moved verbatim out of `GalleryModal`, which
 * now only lays out the tabs, panels and dialogs). Same hooks in the same order as before.
 */
export function useGalleryController({ open, onClose, getProject, captureFrame, onLoadProject, onApplyTemplate, onNotify, storage, communityFetch }: GalleryModalProps) {
  const { t, locale } = useI18n();
  const { gallery, config: configSlice, projectScenes } = useAppStores();
  const remixOf = useStore(gallery.store, (s) => s.remixOf);
  // The gallery keeps a plain v5 project: for a multi-scene one that is the open scene only (TD-068 (6)).
  const openSceneName = useStore(projectScenes.store, (s) => (s.scenes.length > 1 ? (s.scenes[s.activeIndex]?.name ?? '') : null));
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
        const error = downloadGlyphProject(await service.load(work.id), work.name);
        announce(error ?? t('gallery.exported', { name: work.name }));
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
  const featuredActions = {
    onOpen: (tpl: TemplateItem) => {
      onApplyTemplate(tpl);
      onClose();
    },
    onRemix: (tpl: TemplateItem) => loadIntoStudio(makeTemplateRemixProject(tpl), t('gallery.remixStarted', { name: tpl.name })),
    onShare: (tpl: TemplateItem) => void copyLink(mergeStudioConfig(tpl.config), tpl.name),
  };

  return {
    open,
    onClose,
    onNotify,
    t,
    headingId,
    searchId,
    remixOf,
    suggestedName: () => suggestWorkName(remixOf),
    openSceneName,
    openPublishCurrent: () => openDialog({ kind: 'publish', project: getProject(), name: suggestWorkName(remixOf) }),
    error,
    status,
    busy,
    works,
    loading,
    community,
    tab,
    setTab,
    dialog,
    setDialog,
    openDialog,
    query,
    setQuery,
    copyLink,
    handleSave,
    handleRename,
    handleDelete,
    mineActions,
    loadCommunityWork,
    featured,
    featuredActions,
    communityWorks,
    tabLabels,
  };
}

export type GalleryController = ReturnType<typeof useGalleryController>;
