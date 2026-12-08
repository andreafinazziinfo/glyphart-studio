import { useEffect, useState } from 'react';
import { runAsync } from '../../utils/asyncHandler';
import { probeWebmAlphaCodec } from '../../utils/transparentExport';
import type { WebmAlphaStatus } from './types';

/**
 * Feature-detects VP9/VP8 alpha encoding, only once transparency is requested
 * (native probe, no chunk download).
 */
export function useWebmAlphaProbe(open: boolean, transparent: boolean, hasWebmHandler: boolean): WebmAlphaStatus {
  const [webmAlpha, setWebmAlpha] = useState<WebmAlphaStatus>('checking');
  const needsWebmProbe = open && transparent && hasWebmHandler && webmAlpha === 'checking';
  useEffect(() => {
    if (!needsWebmProbe) return;
    let cancelled = false;
    runAsync(
      probeWebmAlphaCodec().then((codec) => {
        if (!cancelled) setWebmAlpha(codec ?? 'unsupported');
      }),
      'probe webm alpha'
    );
    return () => {
      cancelled = true;
    };
  }, [needsWebmProbe]);
  return webmAlpha;
}
