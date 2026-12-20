import type { ReactNode } from 'react';
import { Save, Share2, X } from 'lucide-react';
import { Modal } from '../ui/Modal';
import { CommunityPanel } from './CommunityPanel';
import { FeaturedPanel } from './FeaturedPanel';
import { GalleryDialogHost } from './GalleryDialogHost';
import { ICON_BTN, PRIMARY_BTN } from './galleryUi';
import { MyWorksPanel } from './MyWorksPanel';
import { TABS, useGalleryController, type GalleryModalProps, type Tab } from './useGalleryController';

export type { GalleryModalProps } from './useGalleryController';

/**
 * Gallery modal: tabs (my works, featured templates, community), search and dialogs. State and
 * actions live in `useGalleryController` (Piano v10 Q7), this component only lays them out.
 */
export function GalleryModal(props: GalleryModalProps) {
  const gallery = useGalleryController(props);
  const {
    open,
    onClose,
    t,
    headingId,
    searchId,
    error,
    status,
    busy,
    works,
    loading,
    community,
    tab,
    setTab,
    openDialog,
    openPublishCurrent,
    query,
    setQuery,
    mineActions,
    loadCommunityWork,
    featured,
    featuredActions,
    communityWorks,
    tabLabels,
  } = gallery;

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
          <button type="button" disabled={busy} onClick={openPublishCurrent} className={ICON_BTN}>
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
          <FeaturedPanel templates={featured} {...featuredActions} />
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

      <GalleryDialogHost gallery={gallery} />
    </Modal>
  );
}
