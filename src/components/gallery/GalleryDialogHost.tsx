import type { GalleryController } from './useGalleryController';
import { ConfirmDialog, NameDialog } from './GalleryDialogs';
import { PublishDialog } from './PublishDialog';
import { GALLERY_LIMITS } from '../../gallery/galleryStorage';

/** The save / rename / delete / publish dialogs of the gallery (Piano v10 Q7: moved out of `GalleryModal`). */
export function GalleryDialogHost({ gallery }: { gallery: GalleryController }) {
  const { dialog, setDialog, t, busy, error, suggestedName, openSceneName, handleSave, handleRename, handleDelete, copyLink, onNotify } = gallery;
  return (
    <>
    {dialog?.kind === 'save' && (
      <NameDialog
        open
        title={t('gallery.saveToGallery')}
        description={
          openSceneName === null ? t('gallery.saveDesc') : `${t('gallery.saveDesc')} ${t('gallery.multiSceneWarning', { name: openSceneName })}`
        }
        initialName={suggestedName()}
        submitLabel={t('gallery.save')}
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
        title={t('gallery.renameTitle')}
        initialName={dialog.work.name}
        submitLabel={t('gallery.rename')}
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
        title={t('gallery.deleteConfirm', { name: dialog.work.name })}
        message={t('gallery.deleteMessage')}
        confirmLabel={t('gallery.delete')}
        busy={busy}
        error={error}
        onConfirm={() => void handleDelete(dialog.work)}
        onClose={() => setDialog(null)}
        fallbackFocusSelector="[data-gallery-focus-fallback]"
      />
    )}
    {dialog?.kind === 'publish' && (
      <PublishDialog
        project={dialog.project}
        initialName={dialog.name}
        onCopyLink={(config, name) => void copyLink(config, name)}
        onNotify={onNotify}
        onClose={() => setDialog(null)}
      />
    )}
    </>
  );
}
