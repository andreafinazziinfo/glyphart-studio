import { useMemo } from 'react';
import { useI18n } from '../i18n/i18n';
import type { GpuTelemetry, StudioConfig } from '../types/studio';
import { compareWithMeasured, estimateFrameCost, type PerfBand } from './costEstimator';

const BAND_CLASS: Record<PerfBand, string> = {
  light: 'bg-emerald-500/20 text-emerald-200',
  medium: 'bg-amber-500/25 text-amber-200',
  heavy: 'bg-rose-500/25 text-rose-200',
};

/** HUD fragment: light / medium / heavy badge with the estimated ms/frame, the top cost and a slowdown flag. */
export function PerfBadge({ telemetry, config }: { telemetry: GpuTelemetry; config: StudioConfig }) {
  const { t } = useI18n();
  const dpr = typeof window !== 'undefined' && window.devicePixelRatio > 0 ? window.devicePixelRatio : 1;
  const estimate = useMemo(
    () => estimateFrameCost({ config, width: telemetry.width, height: telemetry.height, dpr }),
    [config, telemetry.width, telemetry.height, dpr]
  );
  const measured = compareWithMeasured(estimate, telemetry);
  const topLabel = t(`perf.factor.${estimate.top}`);
  const measuredLabel = measured.measuredMs === null ? t('perf.measuredNone') : t('perf.measured', { ms: measured.measuredMs });
  return (
    <>
      <span
        data-testid="perf-estimate"
        data-band={estimate.band}
        title={t('perf.estimateTitle', { ms: estimate.ms, fps: estimate.fps, top: topLabel, measured: measuredLabel })}
        className={`px-1.5 py-0.2 rounded uppercase ${BAND_CLASS[estimate.band]}`}
      >
        {t(`perf.band.${estimate.band}`)} · {t('perf.estimate', { ms: estimate.ms.toFixed(1) })}
      </span>
      <span className="text-white/45" data-testid="perf-top">
        {t('perf.top', { factor: topLabel })}
      </span>
      {measured.slowerThanEstimated && (
        <span className="text-rose-300" data-testid="perf-slower">
          {t('perf.slower')}
        </span>
      )}
    </>
  );
}
