import { useId, useRef, useState, type FormEvent } from 'react';
import { buildPublishPlan, openGalleryRepoPage } from '../../gallery/publishLink';
import { GALLERY_LIMITS } from '../../gallery/galleryStorage';
import { useI18n } from '../../i18n/i18n';
import type { GlyphProjectFile } from '../../types/project';
import { downloadGlyphProject } from '../../utils/projectCodec';
import { Modal } from '../ui/Modal';

const PANEL = 'w-full max-w-lg rounded-2xl bg-[#0a0a0f] border border-white/15 shadow-2xl p-5';
const BTN = 'px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors';

export interface PublishDialogProps {
  project: GlyphProjectFile;
  initialName: string;
  onCopyLink: (config: GlyphProjectFile['config'], name: string) => void;
  onNotify: (message: string) => void;
  onClose: () => void;
}

/**
 * Publish to the community gallery: no account or token in the app. The work goes to GitHub's own
 * "new file" page of the gallery repository (prefilled); when it is too large for a URL the
 * `.glyph` is downloaded and GitHub's upload page opens instead. The `#preset` link is offered too.
 */
export function PublishDialog({ project, initialName, onCopyLink, onNotify, onClose }: PublishDialogProps) {
  const { t } = useI18n();
  const headingId = useId();
  const inputId = useId();
  const descId = useId();
  const inputRef = useRef<HTMLInputElement>(null);
  const [name, setName] = useState(initialName);
  const [status, setStatus] = useState('');

  const report = (message: string) => {
    setStatus(message);
    onNotify(message);
  };

  const publish = (e: FormEvent) => {
    e.preventDefault();
    const plan = buildPublishPlan(project, name);
    if (plan.newFileUrl) {
      openGalleryRepoPage(plan.newFileUrl);
      report(t('community.publishOpened', { file: plan.fileName }));
      return;
    }
    const error = downloadGlyphProject(plan.project, plan.fileName);
    if (error) {
      report(error);
      return;
    }
    openGalleryRepoPage(plan.uploadUrl);
    report(t('community.publishUpload', { file: plan.fileName }));
  };

  return (
    <Modal open onClose={onClose} labelledBy={headingId} panelClassName={PANEL} initialFocusRef={inputRef}>
      <form onSubmit={publish}>
        <h2 id={headingId} className="text-sm font-semibold text-white">
          {t('community.publishTitle')}
        </h2>
        <p id={descId} className="mt-1 text-xs text-glyph-muted">
          {t('community.publishDesc')}
        </p>
        <p className="mt-2 text-xs text-amber-200">{t('community.publishPublicWarning')}</p>
        <label htmlFor={inputId} className="mt-4 block text-xs text-white/80">
          {t('gallery.workName')}
        </label>
        <input
          id={inputId}
          ref={inputRef}
          value={name}
          maxLength={GALLERY_LIMITS.MAX_NAME_CHARS}
          onChange={(e) => setName(e.target.value)}
          aria-describedby={descId}
          className="mt-1 w-full rounded-lg bg-black/60 border border-white/20 px-3 py-2 text-sm text-white focus:outline-none focus:border-sky-400"
        />
        <p role="status" className="mt-3 text-xs text-sky-200 min-h-[1rem]">
          {status}
        </p>
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={onClose} className={`${BTN} border-white/20 text-white/80 hover:bg-white/10`}>
            {t('gallery.cancel')}
          </button>
          <button type="button" onClick={() => onCopyLink(project.config, name)} className={`${BTN} border-white/20 text-white/80 hover:bg-white/10`}>
            {t('community.copyPresetLink')}
          </button>
          <button type="submit" className={`${BTN} bg-sky-500 border-sky-400 text-black hover:bg-sky-400`}>
            {t('community.publishOnGithub')}
          </button>
        </div>
      </form>
    </Modal>
  );
}
