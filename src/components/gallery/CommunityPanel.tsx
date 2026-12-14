import { ExternalLink, FolderOpen, GitFork, RefreshCw } from 'lucide-react';
import { communityWorkPageUrl, type CommunityWork } from '../../gallery/communityGallery';
import { useI18n } from '../../i18n/i18n';
import { EmptyNote, GRID, ICON_BTN, onGridKeyDown, PRIMARY_BTN, Thumb, WorkCard } from './galleryUi';
import type { CommunityState } from './useCommunityGallery';

export interface CommunityPanelProps {
  state: CommunityState;
  works: CommunityWork[];
  busy: boolean;
  onRetry: () => void;
  onOpen: (work: CommunityWork) => void;
  onRemix: (work: CommunityWork) => void;
}

function workDetails(work: CommunityWork, byAuthor: (author: string) => string) {
  const lines: { text: string }[] = [];
  if (work.author) lines.push({ text: byAuthor(work.author) });
  const meta = [work.scene, work.license, ...work.tags].filter(Boolean).join(' · ');
  if (meta) lines.push({ text: meta });
  return lines;
}

/**
 * "Community" tab: works published in the public gallery repository. All text is plain (React text
 * nodes), thumbnails are pre-validated URLs, and opening a work goes through the untrusted import.
 */
export function CommunityPanel({ state, works, busy, onRetry, onOpen, onRemix }: CommunityPanelProps) {
  const { t } = useI18n();
  if (state.status === 'idle' || state.status === 'loading') return <EmptyNote>{t('community.loading')}</EmptyNote>;
  if (state.status === 'error') {
    return (
      <div className="py-8 flex flex-col items-center gap-3">
        <p className="text-xs text-amber-200 text-center">{state.message}</p>
        <button type="button" onClick={onRetry} className={ICON_BTN}>
          <RefreshCw className="w-3 h-3" aria-hidden="true" />
          {t('community.retry')}
        </button>
      </div>
    );
  }
  if (works.length === 0) return <EmptyNote>{t('community.empty')}</EmptyNote>;
  return (
    <ul aria-label={t('community.list')} onKeyDown={onGridKeyDown} className={GRID}>
      {works.map((work) => (
        <WorkCard
          key={work.id}
          thumb={<Thumb src={work.thumbnail} alt={t('gallery.previewOf', { name: work.name })} />}
          title={work.name}
          details={workDetails(work, (author) => t('community.byAuthor', { author }))}
          actionsLabel={t('gallery.actionsFor', { name: work.name })}
        >
          <button type="button" data-card-primary="" disabled={busy} onClick={() => onOpen(work)} aria-label={t('gallery.openNamed', { name: work.name })} className={PRIMARY_BTN}>
            <FolderOpen className="w-3 h-3" aria-hidden="true" />
            {t('gallery.open')}
          </button>
          <button type="button" disabled={busy} onClick={() => onRemix(work)} aria-label={t('gallery.remixNamed', { name: work.name })} className={ICON_BTN}>
            <GitFork className="w-3 h-3" aria-hidden="true" />
            Remix
          </button>
          <a
            href={communityWorkPageUrl(work)}
            target="_blank"
            rel="noopener noreferrer"
            referrerPolicy="no-referrer"
            aria-label={t('community.sourceNamed', { name: work.name })}
            className={ICON_BTN}
          >
            <ExternalLink className="w-3 h-3" aria-hidden="true" />
            {t('community.source')}
          </a>
        </WorkCard>
      ))}
    </ul>
  );
}
