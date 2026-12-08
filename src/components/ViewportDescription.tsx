import { useEffect, useId, useRef, useState } from 'react';
import { FileText, X } from 'lucide-react';
import { useI18n } from '../i18n/i18n';
import { describeScene } from '../utils/sceneDescription';
import type { StudioConfig } from '../types/studio';

export const VIEWPORT_SUMMARY_ID = 'viewport-summary';

export interface ViewportDescriptionProps {
  config: StudioConfig;
  /** Returns the current frame as plain ASCII text (the same capture as the TXT export). */
  getTextFrame: () => Promise<string | null>;
}

/**
 * Text alternative of the canvas (TD-024). Renders a visually hidden summary that the canvas points to with
 * `aria-describedby`, plus a "Descrivi la scena" button (revealed on keyboard focus) that opens a panel with the
 * summary and the live frame as text. The panel is a labelled region, not a modal, so the studio stays usable.
 */
export function ViewportDescription({ config, getTextFrame }: ViewportDescriptionProps) {
  const { t, locale } = useI18n();
  const headingId = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const [open, setOpen] = useState(false);
  const [frame, setFrame] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const summary = describeScene(config, locale);

  const refresh = async () => {
    setStatus(t('viewport.describeCapturing'));
    try {
      const txt = await getTextFrame();
      setFrame(txt);
      setStatus(txt ? t('viewport.describeUpdated') : t('viewport.describeNoFrame'));
    } catch {
      setFrame(null);
      setStatus(t('viewport.describeFailed'));
    }
  };

  useEffect(() => {
    if (open) panelRef.current?.focus({ preventScroll: true });
  }, [open]);

  const close = () => {
    setOpen(false);
    setStatus('');
    buttonRef.current?.focus({ preventScroll: true });
  };

  return (
    <>
      <p id={VIEWPORT_SUMMARY_ID} className="sr-only">
        {summary}
      </p>
      <button
        ref={buttonRef}
        type="button"
        aria-expanded={open}
        aria-controls={`${headingId}-panel`}
        onClick={() => {
          if (open) {
            close();
            return;
          }
          setOpen(true);
          void refresh();
        }}
        className="sr-only focus-visible:not-sr-only focus-visible:absolute focus-visible:top-3 focus-visible:right-3 focus-visible:z-30 focus-visible:flex focus-visible:items-center focus-visible:gap-1.5 focus-visible:px-2.5 focus-visible:py-1.5 focus-visible:rounded-lg focus-visible:bg-black/90 focus-visible:border focus-visible:border-sky-400/60 focus-visible:text-[11px] focus-visible:font-mono focus-visible:text-sky-100"
      >
        <FileText className="w-3.5 h-3.5" aria-hidden="true" />
        <span>{t('viewport.describeButton')}</span>
      </button>
      {open && (
        <section
          ref={panelRef}
          id={`${headingId}-panel`}
          tabIndex={-1}
          aria-labelledby={headingId}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.stopPropagation();
              close();
            }
          }}
          className="absolute inset-x-3 bottom-3 top-12 z-30 flex flex-col gap-2 overflow-hidden rounded-xl border border-sky-400/40 bg-[#05070d]/95 p-3 text-xs text-white/90 shadow-[0_12px_40px_rgba(0,0,0,0.8)] focus:outline-none"
        >
          <div className="flex items-center justify-between gap-2">
            <h2 id={headingId} className="text-[12px] font-semibold text-sky-200">
              {t('viewport.describeHeading')}
            </h2>
            <button
              type="button"
              onClick={close}
              aria-label={t('viewport.describeClose')}
              className="rounded-md border border-white/15 p-1 text-white/70 hover:text-white"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
          <p>{summary}</p>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void refresh()}
              className="rounded-md border border-sky-400/40 bg-sky-500/15 px-2 py-1 font-mono text-[11px] text-sky-100"
            >
              {t('viewport.describeRefresh')}
            </button>
          </div>
          <div role="status" aria-live="polite" className="sr-only">
            {status}
          </div>
          {frame && (
            <details className="min-h-0 flex-1 overflow-hidden">
              <summary className="cursor-pointer font-mono text-[11px] text-sky-200">
                {t('viewport.describeFrame')}
              </summary>
              <pre
                tabIndex={0}
                aria-label={t('viewport.describeFrameLabel')}
                className="mt-2 max-h-full overflow-auto rounded-md border border-white/10 bg-black p-2 font-mono text-[7px] leading-[7px] text-white/85"
              >
                {frame}
              </pre>
            </details>
          )}
        </section>
      )}
    </>
  );
}
