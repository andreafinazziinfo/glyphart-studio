import { Copy, Download, FolderOpen, GitFork, Link2, Pencil, Share2, Trash2 } from 'lucide-react';
import { GALLERY_LIMITS, type GalleryWorkMeta } from '../../gallery/galleryStorage';
import { t as translateNow, useI18n } from '../../i18n/i18n';
import { EmptyNote, formatDate, GRID, ICON_BTN, onGridKeyDown, PRIMARY_BTN, Thumb, WorkCard } from './galleryUi';

export interface MyWorkActions {
  open: (work: GalleryWorkMeta) => void;
  remix: (work: GalleryWorkMeta) => void;
  duplicate: (work: GalleryWorkMeta) => void;
  rename: (work: GalleryWorkMeta) => void;
  exportGlyph: (work: GalleryWorkMeta) => void;
  share: (work: GalleryWorkMeta) => void;
  publish: (work: GalleryWorkMeta) => void;
  remove: (work: GalleryWorkMeta) => void;
}

function attributionLabel(meta: GalleryWorkMeta): string | null {
  if (!meta.remixOf) return null;
  return meta.remixOf.source === 'template'
    ? translateNow('gallery.remixOfTemplate', { name: meta.remixOf.name })
    : translateNow('gallery.remixOf', { name: meta.remixOf.name });
}

function details(work: GalleryWorkMeta) {
  const lines = [{ text: `${formatDate(work.updatedAt)} · ${Math.max(1, Math.round(work.bytes / 1024))} kB`, className: 'text-[11px] text-glyph-muted' }];
  const attribution = attributionLabel(work);
  if (attribution) lines.push({ text: attribution, className: 'text-[11px] text-fuchsia-200 truncate' });
  return lines;
}

/** "My works" tab: works saved on this device (IndexedDB). */
export function MyWorksPanel({ works, loading, busy, actions }: { works: GalleryWorkMeta[]; loading: boolean; busy: boolean; actions: MyWorkActions }) {
  const { t } = useI18n();
  if (loading) return <EmptyNote>{t('gallery.loading')}</EmptyNote>;
  if (works.length === 0) return <EmptyNote>{t('gallery.empty', { max: GALLERY_LIMITS.MAX_WORKS })}</EmptyNote>;
  return (
    <ul aria-label={t('gallery.mine')} onKeyDown={onGridKeyDown} className={GRID}>
      {works.map((work) => (
        <WorkCard
          key={work.id}
          thumb={<Thumb src={work.thumbnail} alt={t('gallery.previewOf', { name: work.name })} />}
          title={work.name}
          details={details(work)}
          actionsLabel={t('gallery.actionsFor', { name: work.name })}
        >
          <button type="button" data-card-primary="" disabled={busy} onClick={() => actions.open(work)} aria-label={t('gallery.openNamed', { name: work.name })} className={PRIMARY_BTN}>
            <FolderOpen className="w-3 h-3" aria-hidden="true" />
            {t('gallery.open')}
          </button>
          <button type="button" disabled={busy} onClick={() => actions.remix(work)} aria-label={t('gallery.remixNamed', { name: work.name })} className={ICON_BTN}>
            <GitFork className="w-3 h-3" aria-hidden="true" />
            Remix
          </button>
          <button type="button" disabled={busy} onClick={() => actions.duplicate(work)} aria-label={t('gallery.duplicateNamed', { name: work.name })} className={ICON_BTN}>
            <Copy className="w-3 h-3" aria-hidden="true" />
            {t('gallery.duplicate')}
          </button>
          <button type="button" disabled={busy} onClick={() => actions.rename(work)} aria-label={t('gallery.renameNamed', { name: work.name })} className={ICON_BTN}>
            <Pencil className="w-3 h-3" aria-hidden="true" />
            {t('gallery.rename')}
          </button>
          <button type="button" disabled={busy} onClick={() => actions.exportGlyph(work)} aria-label={t('gallery.exportNamed', { name: work.name })} className={ICON_BTN}>
            <Download className="w-3 h-3" aria-hidden="true" />
            .glyph
          </button>
          <button type="button" disabled={busy} onClick={() => actions.share(work)} aria-label={t('gallery.shareNamed', { name: work.name })} className={ICON_BTN}>
            <Link2 className="w-3 h-3" aria-hidden="true" />
            Link
          </button>
          <button type="button" disabled={busy} onClick={() => actions.publish(work)} aria-label={t('community.publishNamed', { name: work.name })} className={ICON_BTN}>
            <Share2 className="w-3 h-3" aria-hidden="true" />
            {t('community.publish')}
          </button>
          <button type="button" disabled={busy} onClick={() => actions.remove(work)} aria-label={t('gallery.deleteNamed', { name: work.name })} className={`${ICON_BTN} hover:!border-red-400/60 hover:!text-red-200`}>
            <Trash2 className="w-3 h-3" aria-hidden="true" />
            {t('gallery.delete')}
          </button>
        </WorkCard>
      ))}
    </ul>
  );
}
