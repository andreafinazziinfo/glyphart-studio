import { useEffect, useRef, type MutableRefObject } from 'react';
import type { StudioConfig } from '../../types/studio';
import { computeLfoTick } from './lfo';
import type { StudioFlowNode } from './types';

/** Minimum time between two modulation pushes (~30 fps). */
const LFO_PUSH_INTERVAL_MS = 33;

/**
 * Lightweight ~30 fps LFO modulation loop while any LFO node is enabled (persists across Studio switch).
 * Returns the live peak energy as a ref for the node meters.
 */
export function useLfoModulation(
  nodesRef: MutableRefObject<StudioFlowNode[]>,
  hasEnabledLfo: boolean,
  onChangeRef: MutableRefObject<(patch: Partial<StudioConfig>) => void>
): MutableRefObject<number> {
  const lfoEnergyRef = useRef<number>(0);

  useEffect(() => {
    if (!hasEnabledLfo) {
      lfoEnergyRef.current = 0;
      return;
    }
    let rafId = 0;
    const startTime = performance.now();
    let lastPush = 0;

    const tick = (now: number) => {
      if (now - lastPush >= LFO_PUSH_INTERVAL_MS) {
        lastPush = now;
        const result = computeLfoTick(nodesRef.current, (now - startTime) / 1000);
        lfoEnergyRef.current = result.peakEnergy;
        if (result.hasPatch) onChangeRef.current(result.patch);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      lfoEnergyRef.current = 0;
    };
  }, [hasEnabledLfo, nodesRef, onChangeRef]);

  return lfoEnergyRef;
}
