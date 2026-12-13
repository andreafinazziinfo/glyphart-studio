import { useEffect, useRef, useState } from 'react';
import { FolderOpen, GitFork, Link2 } from 'lucide-react';
import { getFeaturedThumbnail } from '../../gallery/galleryThumbnail';
import { useI18n } from '../../i18n/i18n';
import { dataText } from '../../i18n/dataText';
import type { TemplateItem } from '../../types/studio';
import { EmptyNote, GRID, ICON_BTN, onGridKeyDown, PRIMARY_BTN, Thumb, WorkCard } from './galleryUi';

/** Featured thumbnail, painted only when its card scrolls into view and cached afterwards. */
function FeaturedThumb({ template }: { template: TemplateItem }) {
  const { t, locale } = useI18n();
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
      <Thumb src={src} alt={t('gallery.previewOf', { name: dataText('template', template.id, 'name', template.name, locale) })} />
    </div>
  );
}

export interface FeaturedPanelProps {
  templates: TemplateItem[];
  onOpen: (template: TemplateItem) => void;
  onRemix: (template: TemplateItem) => void;
  onShare: (template: TemplateItem) => void;
}

/** "Featured" tab: the built-in templates, opened or remixed locally. */
export function FeaturedPanel({ templates, onOpen, onRemix, onShare }: FeaturedPanelProps) {
  const { t, locale } = useI18n();
  if (templates.length === 0) return <EmptyNote>{t('gallery.noFeatured')}</EmptyNote>;
  return (
    <ul aria-label={t('gallery.featuredList')} onKeyDown={onGridKeyDown} className={GRID}>
      {templates.map((tpl) => (
        <WorkCard
          key={tpl.id}
          thumb={<FeaturedThumb template={tpl} />}
          title={dataText('template', tpl.id, 'name', tpl.name, locale)}
          details={[{ text: dataText('templateCategory', tpl.category, 'name', tpl.category, locale) }]}
          actionsLabel={t('gallery.actionsFor', { name: tpl.name })}
        >
          <button type="button" data-card-primary="" onClick={() => onOpen(tpl)} aria-label={t('gallery.openNamed', { name: tpl.name })} className={PRIMARY_BTN}>
            <FolderOpen className="w-3 h-3" aria-hidden="true" />
            {t('gallery.open')}
          </button>
          <button type="button" onClick={() => onRemix(tpl)} aria-label={t('gallery.remixNamed', { name: tpl.name })} className={ICON_BTN}>
            <GitFork className="w-3 h-3" aria-hidden="true" />
            Remix
          </button>
          <button type="button" onClick={() => onShare(tpl)} aria-label={t('gallery.shareNamed', { name: tpl.name })} className={ICON_BTN}>
            <Link2 className="w-3 h-3" aria-hidden="true" />
            Link
          </button>
        </WorkCard>
      ))}
    </ul>
  );
}
