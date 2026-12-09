import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import type { Edge } from '@xyflow/react';
import type { StudioConfig } from '../../types/studio';
import { computePipelineConnectivity, emptySavedStageValues, planStageTransitions } from './pipeline';

/**
 * Pipeline connectivity of the current edges, and the automatic bypass (zero the uniforms) / restore
 * of a stage when its edges are disconnected / reconnected. A project restore re-syncs without patching.
 */
export function useStageBypass(
  edges: Edge[],
  restoreSyncToken: number,
  configRef: MutableRefObject<StudioConfig>,
  onChangeRef: MutableRefObject<(patch: Partial<StudioConfig>) => void>
) {
  const connectivity = useMemo(() => computePipelineConnectivity(edges), [edges]);
  const prevConnectivityRef = useRef(connectivity);
  const lastRestoreSyncTokenRef = useRef<number>(restoreSyncToken);
  const savedRef = useRef(emptySavedStageValues());

  useEffect(() => {
    if (lastRestoreSyncTokenRef.current !== restoreSyncToken) {
      lastRestoreSyncTokenRef.current = restoreSyncToken;
      prevConnectivityRef.current = connectivity;
      return;
    }

    const prev = prevConnectivityRef.current;
    prevConnectivityRef.current = connectivity;

    const patch = planStageTransitions(prev, connectivity, configRef.current, savedRef.current);
    if (patch) onChangeRef.current(patch);
  }, [connectivity, restoreSyncToken, configRef, onChangeRef]);

  return { connectivity, prevConnectivityRef };
}
