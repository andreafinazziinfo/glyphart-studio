import { useSyncExternalStore } from 'react';
import { threeModelModule } from '../engine/threeModelLoader';
import { useI18n } from '../i18n/i18n';

/** Small status pill shown over the preview while the on-demand 3D engine chunk downloads. */
export function ThreeLoadingBadge() {
  const { t } = useI18n();
  const status = useSyncExternalStore(threeModelModule.subscribe, threeModelModule.getStatus);
  if (status !== 'loading' && status !== 'error') return null;
  const failed = status === 'error';
  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="three-loading"
      className={`pointer-events-none absolute bottom-3 left-3 px-2 py-0.5 rounded bg-black/70 border font-mono text-[10px] ${
        failed ? 'border-red-400/40 text-red-300' : 'border-sky-400/35 text-sky-300'
      }`}
    >
      {failed ? t('viewport.threeFailed') : t('viewport.threeLoading')}
    </div>
  );
}
