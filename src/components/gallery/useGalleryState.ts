import { useCallback, useEffect, useState } from 'react';
import type { GalleryService } from '../../gallery/galleryService';
import { describeGalleryError, type GalleryWorkMeta } from '../../gallery/galleryStorage';
import { logger } from '../../utils/logger';

const log = logger.scope('gallery');

/**
 * Feedback shared by every tab of the gallery modal: one error line, one polite status for screen
 * readers, and a `busy` flag while an async action runs. Errors are also sent to the toast.
 */
export function useGalleryFeedback(onNotify: (message: string) => void, describe: (err: unknown) => string = describeGalleryError) {
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);

  const announce = useCallback(
    (message: string) => {
      setStatus(message);
      onNotify(message);
    },
    [onNotify]
  );

  const reportError = useCallback(
    (message: string) => {
      setError(message);
      onNotify(message);
    },
    [onNotify]
  );

  const run = useCallback(
    async (fn: () => Promise<void>) => {
      setBusy(true);
      try {
        await fn();
      } catch (err) {
        reportError(describe(err));
      } finally {
        setBusy(false);
      }
    },
    [reportError, describe]
  );

  return { error, setError, status, busy, announce, reportError, run };
}

/** Works saved on this device: listed once on mount, refreshed after every change. */
export function useLocalWorks(service: GalleryService, setError: (message: string | null) => void) {
  const [works, setWorks] = useState<GalleryWorkMeta[]>([]);
  const [loading, setLoading] = useState(true);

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
  }, [service, setError]);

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
  }, [service, setError]);

  return { works, loading, refresh };
}
