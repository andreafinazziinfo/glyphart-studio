import { useId, useRef, useState, type FormEvent } from 'react';
import { Modal } from '../ui/Modal';
import { useI18n } from '../../i18n/i18n';

const PANEL = 'w-full max-w-md rounded-2xl bg-[#0a0a0f] border border-white/15 shadow-2xl p-5';
const BTN = 'px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors';

export interface NameDialogProps {
  open: boolean;
  title: string;
  description?: string;
  initialName: string;
  submitLabel: string;
  maxLength: number;
  busy?: boolean;
  /** Error of the last attempt, shown inside the dialog (the page behind it is inert). */
  error?: string | null;
  onSubmit: (name: string) => void;
  onClose: () => void;
}

/** Small dialog with one text field (save / rename). Built on the shared accessible Modal. */
export function NameDialog({ open, title, description, initialName, submitLabel, maxLength, busy, error, onSubmit, onClose }: NameDialogProps) {
  const { t } = useI18n();
  const headingId = useId();
  const inputId = useId();
  const descId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(initialName);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (!busy) onSubmit(name);
  };

  return (
    <Modal open={open} onClose={onClose} labelledBy={headingId} panelClassName={PANEL} initialFocusRef={inputRef} dismissible={!busy}>
      <form onSubmit={submit}>
        <h2 id={headingId} className="text-sm font-semibold text-white">
          {title}
        </h2>
        {description && (
          <p id={descId} className="mt-1 text-xs text-glyph-muted">
            {description}
          </p>
        )}
        <label htmlFor={inputId} className="mt-4 block text-xs text-white/80">
          {t('gallery.workName')}
        </label>
        <input
          id={inputId}
          ref={inputRef}
          value={name}
          maxLength={maxLength}
          onChange={(e) => setName(e.target.value)}
          onFocus={(e) => e.currentTarget.select()}
          aria-describedby={description ? descId : undefined}
          className="mt-1 w-full rounded-lg bg-black/60 border border-white/20 px-3 py-2 text-sm text-white focus:outline-none focus:border-sky-400"
        />
        {error && (
          <p role="alert" className="mt-3 text-xs text-red-300">
            {error}
          </p>
        )}
        <div className="mt-5 flex justify-end gap-2">
          <button type="button" onClick={onClose} disabled={busy} className={`${BTN} border-white/20 text-white/80 hover:bg-white/10`}>
            {t('gallery.cancel')}
          </button>
          <button type="submit" disabled={busy} className={`${BTN} bg-sky-500 border-sky-400 text-black hover:bg-sky-400 disabled:opacity-60`}>
            {busy ? t('gallery.wait') : submitLabel}
          </button>
        </div>
      </form>
    </Modal>
  );
}

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  busy?: boolean;
  error?: string | null;
  onConfirm: () => void;
  onClose: () => void;
  /** Selector focused afterwards when the opener no longer exists (e.g. a deleted card). */
  fallbackFocusSelector?: string;
}

/** Destructive-action confirmation: focus starts on t('gallery.cancel') (safe default). */
export function ConfirmDialog({ open, title, message, confirmLabel, busy, error, onConfirm, onClose, fallbackFocusSelector }: ConfirmDialogProps) {
  const { t } = useI18n();
  const headingId = useId();
  const descId = useId();
  return (
    <Modal
      open={open}
      onClose={onClose}
      labelledBy={headingId}
      panelClassName={PANEL}
      dismissible={!busy}
      fallbackFocusSelector={fallbackFocusSelector}
    >
      <h2 id={headingId} className="text-sm font-semibold text-white">
        {title}
      </h2>
      <p id={descId} className="mt-2 text-xs text-white/80">
        {message}
      </p>
      {error && (
        <p role="alert" className="mt-3 text-xs text-red-300">
          {error}
        </p>
      )}
      <div className="mt-5 flex justify-end gap-2">
        <button type="button" data-autofocus="" onClick={onClose} disabled={busy} className={`${BTN} border-white/20 text-white/80 hover:bg-white/10`}>
          {t('gallery.cancel')}
        </button>
        <button type="button" onClick={onConfirm} disabled={busy} className={`${BTN} bg-red-600 border-red-400 text-white hover:bg-red-500 disabled:opacity-60`}>
          {busy ? t('gallery.wait') : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}
