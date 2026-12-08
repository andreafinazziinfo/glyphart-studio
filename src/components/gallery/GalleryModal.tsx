import { useCallback, useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Copy, Download, FolderOpen, GitFork, Link2, Pencil, Save, Trash2, X } from 'lucide-react';
import { TEMPLATES } from '../../data/templates';
import { createGalleryService, buildShareLink, makeRemixProject, makeTemplateRemixProject, suggestWorkName, type GalleryService } from '../../gallery/galleryService';
import {
  GALLERY_LIMITS,
  createIndexedDbStorage,
  describeGalleryError,
  type GalleryStorage,
  type GalleryWorkMeta,
} from '../../gallery/galleryStorage';
import { getFeaturedThumbnail, makeThumbnail } from '../../gallery/galleryThumbnail';
import { useAppStores } from '../../state/appStores';
import { useStore } from '../../state/createStore';
import type { GlyphProjectFile } from '../../types/project';
import type { TemplateItem } from '../../types/studio';
import { downloadGlyphProject, mergeStudioConfig, serializeGlyphProject } from '../../utils/projectCodec';
import { logger } from '../../utils/logger';
import { Modal } from '../ui/Modal';
import { ConfirmDialog, NameDialog } from './GalleryDialogs';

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
}

type Tab = 'mine' | 'featured';
type Dialog =
  | { kind: 'save' }
  | { kind: 'rename'; work: GalleryWorkMeta }
  | { kind: 'delete'; work: GalleryWorkMeta }
  | null;

const ICON_BTN =
  'inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] border border-white/15 text-white/85 hover:bg-white/10 hover:border-white/30 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400';
const PRIMARY_BTN =
  'inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-sky-500 text-black hover:bg-sky-400 border border-sky-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white';

function formatDate(ts: number): string {
  try {
    return new Date(ts).toLocaleDateString('it-IT', { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return '';
  }
}

function attributionLabel(meta: GalleryWorkMeta): string | null {
  if (!meta.remixOf) return null;
  return `Remix di ${meta.remixOf.name}${meta.remixOf.source === 'template' ? ' (template)' : ''}`;
}

/** Arrow-key navigation between the primary action of each card (all buttons stay in the Tab order). */
function onGridKeyDown(e: KeyboardEvent<HTMLUListElement>) {
  const target = e.target as HTMLElement;
  if (!target.hasAttribute('data-card-primary')) return;
  const keys = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'];
  if (!keys.includes(e.key)) return;
  const items = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[data-card-primary]'));
  const index = items.indexOf(target);
  if (index < 0) return;
  const last = items.length - 1;
  const rowTop = items[index].closest('li')?.offsetTop ?? 0;
  const perRow = items.filter((el) => (el.closest('li')?.offsetTop ?? 0) === rowTop).length || 1;
  const steps: Record<string, number> = {
    ArrowRight: Math.min(last, index + 1),
    ArrowLeft: Math.max(0, index - 1),
    ArrowDown: Math.min(last, index + perRow),
    ArrowUp: Math.max(0, index - perRow),
    Home: 0,
    End: last,
  };
  const next = steps[e.key];
  e.preventDefault();
  items[next]?.focus();
}

function Thumb({ src, alt }: { src: string | null; alt: string }) {
  return src ? (
    <img src={src} alt={alt} width={320} height={180} loading="lazy" className="w-full aspect-video object-cover bg-black" />
  ) : (
    <div className="w-full aspect-video bg-black/70 flex items-center justify-center text-[11px] text-glyph-muted" role="img" aria-label={`${alt} (nessuna anteprima)`}>
      Nessuna anteprima
    </div>
  );
}

/** Featured thumbnail, painted only when its card scrolls into view and cached afterwards. */
function FeaturedThumb({ template }: { template: TemplateItem }) {
  const ref = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    const paint = () => setSrc(getFeaturedThumbnail(template));
    if (typeof IntersectionObserver === 'undefined') {
      paint();
      return;
    }
    const io = new IntersectionObserver((entries) => {
      if (entries.some((en) => en.isIntersecting)) {
        paint();
        io.disconnect();
      }
    });
    io.observe(node);
    return () => io.disconnect();
  }, [template]);
  return (
    <div ref={ref}>
      <Thumb src={src} alt={`Anteprima di ${template.name}`} />
    </div>
  );
}

export function GalleryModal({ open, onClose, getProject, captureFrame, onLoadProject, onApplyTemplate, onNotify, storage }: GalleryModalProps) {
  const { gallery } = useAppStores();
  const remixOf = useStore(gallery.store, (s) => s.remixOf);
  const headingId = useId();
  const searchId = useId();
  const service = useMemo<GalleryService>(() => createGalleryService(storage ?? createIndexedDbStorage()), [storage]);

  const [tab, setTab] = useState<Tab>('mine');
  const [works, setWorks] = useState<GalleryWorkMeta[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [query, setQuery] = useState('');

  const openDialog = (next: Dialog) => {
    setError(null);
    setDialog(next);
  };

  const announce = useCallback(
    (message: string) => {
      setStatus(message);
      onNotify(message);
    },
    [onNotify]
  );

  const refresh = useCallback(async () => {
    try {
      setWorks(await service.list());
      setError(null);
    } catch (err) {
      log.warn('Gallery list failed', err);
      setError(describeGalleryError(err));
    } finally {
      setLoading(false);
    }
  }, [service]);

  useEffect(() => {
    let cancelled = false;
    service
      .list()
      .then((list) => {
        if (cancelled) return;
        setWorks(list);
        setLoading(false);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        log.warn('Gallery list failed', err);
        setError(describeGalleryError(err));
        setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [service]);

  const run = useCallback(
    async (fn: () => Promise<void>) => {
      setBusy(true);
      try {
        await fn();
      } catch (err) {
        const message = describeGalleryError(err);
        setError(message);
        onNotify(message);
      } finally {
        setBusy(false);
      }
    },
    [onNotify]
  );

  const loadIntoStudio = (project: GlyphProjectFile, doneMessage: string) => {
    const err = onLoadProject(serializeGlyphProject(project));
    if (err) {
      setError(err);
      onNotify(err);
      return;
    }
    onClose();
    onNotify(doneMessage);
  };

  const copyLink = async (config: GlyphProjectFile['config'], label: string) => {
    const result = buildShareLink(config);
    if (!result.ok) {
      setError(result.error);
      onNotify(result.error);
      return;
    }
    try {
      await navigator.clipboard.writeText(result.url);
      setError(null);
      announce(`Link di condivisione di "${label}" copiato negli appunti`);
    } catch (err) {
      log.warn('Copying gallery share link failed', err);
      const message = 'Copia negli appunti non riuscita: consenti l’accesso agli appunti e riprova.';
      setError(message);
      onNotify(message);
    }
  };

  const handleSave = (name: string) =>
    run(async () => {
      const thumbnail = await makeThumbnail(await captureFrame().catch(() => null));
      const saved = await service.save({ project: getProject(), name, thumbnail, remixOf });
      setDialog(null);
      setTab('mine');
      await refresh();
      announce(`"${saved.name}" salvato nella galleria`);
    });

  const handleRename = (work: GalleryWorkMeta, name: string) =>
    run(async () => {
      const next = await service.rename(work.id, name);
      setDialog(null);
      await refresh();
      announce(`Lavoro rinominato in "${next.name}"`);
    });

  const handleDelete = (work: GalleryWorkMeta) =>
    run(async () => {
      await service.remove(work.id);
      setDialog(null);
      await refresh();
      announce(`"${work.name}" eliminato dalla galleria`);
      // The card that opened the confirmation is gone: keep focus inside the gallery, not on <body>.
      requestAnimationFrame(() => {
        const panel = document.querySelector('[data-gallery-focus-fallback]')?.closest<HTMLElement>('[data-modal-panel]');
        if (panel && !panel.contains(document.activeElement)) {
          panel.querySelector<HTMLElement>('[data-gallery-focus-fallback]')?.focus();
        }
      });
    });

  const handleDuplicate = (work: GalleryWorkMeta) =>
    run(async () => {
      const copy = await service.duplicate(work.id);
      await refresh();
      announce(`Creato "${copy.name}"`);
    });

  const handleOpen = (work: GalleryWorkMeta) =>
    run(async () => loadIntoStudio(await service.load(work.id), `Aperto "${work.name}"`));

  const handleRemix = (work: GalleryWorkMeta) =>
    run(async () => {
      const project = await service.load(work.id);
      loadIntoStudio(
        makeRemixProject(project, { id: work.id, name: work.name, source: 'gallery' }),
        `Remix di "${work.name}": nuovo progetto senza titolo`
      );
    });

  const handleExport = (work: GalleryWorkMeta) =>
    run(async () => {
      downloadGlyphProject(await service.load(work.id), work.name);
      announce(`"${work.name}" esportato come .glyph`);
    });

  const handleShare = (work: GalleryWorkMeta) =>
    run(async () => copyLink((await service.load(work.id)).config, work.name));

  const featured = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? TEMPLATES.filter((t) => `${t.name} ${t.category} ${t.badge}`.toLowerCase().includes(q)) : TEMPLATES;
  }, [query]);

  const tabButton = (id: Tab, label: string, count: number) => (
    <button
      type="button"
      role="tab"
      id={`${headingId}-tab-${id}`}
      aria-selected={tab === id}
      aria-controls={`${headingId}-panel-${id}`}
      tabIndex={tab === id ? 0 : -1}
      onClick={() => setTab(id)}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          const nextTab: Tab = id === 'mine' ? 'featured' : 'mine';
          setTab(nextTab);
          document.getElementById(`${headingId}-tab-${nextTab}`)?.focus();
        }
      }}
      className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
        tab === id ? 'bg-sky-500/20 border-sky-400/60 text-sky-100' : 'border-white/10 text-white/70 hover:bg-white/5'
      }`}
    >
      {label} ({count})
    </button>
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
            Galleria
          </h2>
          <p className="text-[11px] text-glyph-muted">
            I tuoi lavori restano su questo dispositivo (IndexedDB). Remixa un lavoro per partire da una copia che ne cita l&apos;origine.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button type="button" data-gallery-focus-fallback="" disabled={busy} onClick={() => openDialog({ kind: 'save' })} className={PRIMARY_BTN}>
            <Save className="w-3.5 h-3.5" aria-hidden="true" />
            Salva nella galleria
          </button>
          <button type="button" onClick={onClose} aria-label="Chiudi la galleria" className={ICON_BTN}>
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="px-5 pt-3 flex items-center gap-2 flex-wrap">
        <div role="tablist" aria-label="Sezioni della galleria" className="flex gap-2">
          {tabButton('mine', 'I miei lavori', works.length)}
          {tabButton('featured', 'In evidenza', TEMPLATES.length)}
        </div>
        {tab === 'featured' && (
          <div className="ml-auto flex items-center gap-2">
            <label htmlFor={searchId} className="text-[11px] text-white/80">
              Cerca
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
        {tab === 'mine' && (
          <div role="tabpanel" id={`${headingId}-panel-mine`} aria-labelledby={`${headingId}-tab-mine`}>
            {loading ? (
              <p className="text-xs text-glyph-muted py-8 text-center">Caricamento...</p>
            ) : works.length === 0 ? (
              <p className="text-xs text-glyph-muted py-8 text-center">
                Nessun lavoro salvato. Usa &quot;Salva nella galleria&quot; per conservare il progetto corrente (max {GALLERY_LIMITS.MAX_WORKS}).
              </p>
            ) : (
              <ul aria-label="I miei lavori" onKeyDown={onGridKeyDown} className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(230px,1fr))]">
                {works.map((work) => {
                  const attribution = attributionLabel(work);
                  return (
                    <li key={work.id} className="rounded-xl bg-[#0a0a0f] border border-white/10 overflow-hidden flex flex-col">
                      <Thumb src={work.thumbnail} alt={`Anteprima di ${work.name}`} />
                      <div className="p-3 flex-1 flex flex-col gap-2">
                        <div>
                          <h3 className="text-[13px] font-semibold text-white truncate" title={work.name}>
                            {work.name}
                          </h3>
                          <p className="text-[11px] text-glyph-muted">
                            {formatDate(work.updatedAt)} · {Math.max(1, Math.round(work.bytes / 1024))} kB
                          </p>
                          {attribution && <p className="text-[11px] text-fuchsia-200 truncate" title={attribution}>{attribution}</p>}
                        </div>
                        <div role="group" aria-label={`Azioni per ${work.name}`} className="flex flex-wrap gap-1.5 mt-auto">
                          <button type="button" data-card-primary="" disabled={busy} onClick={() => void handleOpen(work)} aria-label={`Apri ${work.name}`} className={PRIMARY_BTN}>
                            <FolderOpen className="w-3 h-3" aria-hidden="true" />
                            Apri
                          </button>
                          <button type="button" disabled={busy} onClick={() => void handleRemix(work)} aria-label={`Remix ${work.name}`} className={ICON_BTN}>
                            <GitFork className="w-3 h-3" aria-hidden="true" />
                            Remix
                          </button>
                          <button type="button" disabled={busy} onClick={() => void handleDuplicate(work)} aria-label={`Duplica ${work.name}`} className={ICON_BTN}>
                            <Copy className="w-3 h-3" aria-hidden="true" />
                            Duplica
                          </button>
                          <button type="button" disabled={busy} onClick={() => openDialog({ kind: 'rename', work })} aria-label={`Rinomina ${work.name}`} className={ICON_BTN}>
                            <Pencil className="w-3 h-3" aria-hidden="true" />
                            Rinomina
                          </button>
                          <button type="button" disabled={busy} onClick={() => void handleExport(work)} aria-label={`Esporta ${work.name} come .glyph`} className={ICON_BTN}>
                            <Download className="w-3 h-3" aria-hidden="true" />
                            .glyph
                          </button>
                          <button type="button" disabled={busy} onClick={() => void handleShare(work)} aria-label={`Copia il link di condivisione di ${work.name}`} className={ICON_BTN}>
                            <Link2 className="w-3 h-3" aria-hidden="true" />
                            Link
                          </button>
                          <button type="button" disabled={busy} onClick={() => openDialog({ kind: 'delete', work })} aria-label={`Elimina ${work.name}`} className={`${ICON_BTN} hover:!border-red-400/60 hover:!text-red-200`}>
                            <Trash2 className="w-3 h-3" aria-hidden="true" />
                            Elimina
                          </button>
                        </div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        )}

        {tab === 'featured' && (
          <div role="tabpanel" id={`${headingId}-panel-featured`} aria-labelledby={`${headingId}-tab-featured`}>
            {featured.length === 0 ? (
              <p className="text-xs text-glyph-muted py-8 text-center">Nessun lavoro in evidenza corrisponde alla ricerca.</p>
            ) : (
              <ul aria-label="Lavori in evidenza" onKeyDown={onGridKeyDown} className="grid gap-3 grid-cols-[repeat(auto-fill,minmax(230px,1fr))]">
                {featured.map((tpl) => (
                  <li key={tpl.id} className="rounded-xl bg-[#0a0a0f] border border-white/10 overflow-hidden flex flex-col">
                    <FeaturedThumb template={tpl} />
                    <div className="p-3 flex-1 flex flex-col gap-2">
                      <div>
                        <h3 className="text-[13px] font-semibold text-white truncate" title={tpl.name}>
                          {tpl.name}
                        </h3>
                        <p className="text-[11px] text-glyph-muted truncate">{tpl.category}</p>
                      </div>
                      <div role="group" aria-label={`Azioni per ${tpl.name}`} className="flex flex-wrap gap-1.5 mt-auto">
                        <button
                          type="button"
                          data-card-primary=""
                          onClick={() => {
                            onApplyTemplate(tpl);
                            onClose();
                          }}
                          aria-label={`Apri ${tpl.name}`}
                          className={PRIMARY_BTN}
                        >
                          <FolderOpen className="w-3 h-3" aria-hidden="true" />
                          Apri
                        </button>
                        <button
                          type="button"
                          onClick={() => loadIntoStudio(makeTemplateRemixProject(tpl), `Remix di "${tpl.name}": nuovo progetto senza titolo`)}
                          aria-label={`Remix ${tpl.name}`}
                          className={ICON_BTN}
                        >
                          <GitFork className="w-3 h-3" aria-hidden="true" />
                          Remix
                        </button>
                        <button
                          type="button"
                          onClick={() => void copyLink(mergeStudioConfig(tpl.config), tpl.name)}
                          aria-label={`Copia il link di condivisione di ${tpl.name}`}
                          className={ICON_BTN}
                        >
                          <Link2 className="w-3 h-3" aria-hidden="true" />
                          Link
                        </button>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>

      {dialog?.kind === 'save' && (
        <NameDialog
          open
          title="Salva nella galleria"
          description="Salva il progetto corrente (scena, timeline, 3D, Paint e nodi) con una miniatura. Viene sempre creato un nuovo lavoro."
          initialName={suggestWorkName(remixOf)}
          submitLabel="Salva"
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
          title="Rinomina lavoro"
          initialName={dialog.work.name}
          submitLabel="Rinomina"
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
          title={`Eliminare "${dialog.work.name}"?`}
          message="Il lavoro verrà rimosso da questo dispositivo e non potrà essere recuperato. Se l’hai già esportato come .glyph, il file resta intatto."
          confirmLabel="Elimina"
          busy={busy}
          error={error}
          onConfirm={() => void handleDelete(dialog.work)}
          onClose={() => setDialog(null)}
          fallbackFocusSelector="[data-gallery-focus-fallback]"
        />
      )}
    </Modal>
  );
}
