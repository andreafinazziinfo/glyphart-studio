import type { KeyboardEvent, ReactNode } from 'react';
import { formatDate as formatLocaleDate, useI18n } from '../../i18n/i18n';

/** Shared presentation of the gallery tabs (local works, featured templates, community). */
export const ICON_BTN =
  'inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] border border-white/15 text-white/85 hover:bg-white/10 hover:border-white/30 disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-sky-400';
export const PRIMARY_BTN =
  'inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-sky-500 text-black hover:bg-sky-400 border border-sky-400 focus-visible:outline focus-visible:outline-2 focus-visible:outline-white';
export const GRID = 'grid gap-3 grid-cols-[repeat(auto-fill,minmax(230px,1fr))]';

export function formatDate(ts: number): string {
  try {
    return formatLocaleDate(ts, { day: '2-digit', month: 'short', year: 'numeric' });
  } catch {
    return '';
  }
}

/** Arrow-key navigation between the primary action of each card (all buttons stay in the Tab order). */
export function onGridKeyDown(e: KeyboardEvent<HTMLUListElement>) {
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

/**
 * Card thumbnail. `src` is always pre-validated by its source (`isSafeThumbnail` for local works,
 * `resolveCommunityThumbnail` for the community gallery): a raster data URL or a gallery-repo image.
 */
export function Thumb({ src, alt }: { src: string | null; alt: string }) {
  const { t } = useI18n();
  return src ? (
    <img src={src} alt={alt} width={320} height={180} loading="lazy" referrerPolicy="no-referrer" className="w-full aspect-video object-cover bg-black" />
  ) : (
    <div className="w-full aspect-video bg-black/70 flex items-center justify-center text-[11px] text-glyph-muted" role="img" aria-label={t('gallery.noPreviewLabel', { alt })}>
      {t('gallery.noPreview')}
    </div>
  );
}

export interface WorkCardProps {
  thumb: ReactNode;
  title: string;
  /** Plain-text lines under the title (dates, author, attribution). */
  details: { text: string; className?: string }[];
  actionsLabel: string;
  children: ReactNode;
}

/** One card of a gallery grid: thumbnail, title, details and a group of actions. */
export function WorkCard({ thumb, title, details, actionsLabel, children }: WorkCardProps) {
  return (
    <li className="rounded-xl bg-[#0a0a0f] border border-white/10 overflow-hidden flex flex-col">
      {thumb}
      <div className="p-3 flex-1 flex flex-col gap-2">
        <div>
          <h3 className="text-[13px] font-semibold text-white truncate" title={title}>
            {title}
          </h3>
          {details.map((d, i) => (
            <p key={i} className={d.className ?? 'text-[11px] text-glyph-muted truncate'} title={d.text}>
              {d.text}
            </p>
          ))}
        </div>
        <div role="group" aria-label={actionsLabel} className="flex flex-wrap gap-1.5 mt-auto">
          {children}
        </div>
      </div>
    </li>
  );
}

export function EmptyNote({ children }: { children: ReactNode }) {
  return <p className="text-xs text-glyph-muted py-8 text-center">{children}</p>;
}
