import { useEffect, useRef, type MutableRefObject } from 'react';
import type { AudioLevelStore } from '../../state/audioStore';
import { clampNum } from './lfo';

const sanitizeLevel = (level: number) => (Number.isFinite(level) ? clampNum(level, 0, 1) : 0);

/**
 * Live audio level as a ref (0..1). With a store the graph follows it by subscription, so level updates
 * never re-render the graph; otherwise it mirrors the `audioLevel` prop.
 */
export function useAudioLevelRef(audioLevel: number, audioLevelStore?: AudioLevelStore): MutableRefObject<number> {
  const audioLevelRef = useRef<number>(sanitizeLevel(audioLevel));

  useEffect(() => {
    if (audioLevelStore) return;
    audioLevelRef.current = sanitizeLevel(audioLevel);
  }, [audioLevel, audioLevelStore]);

  useEffect(() => {
    if (!audioLevelStore) return;
    const sync = () => {
      audioLevelRef.current = sanitizeLevel(audioLevelStore.getState().level);
    };
    sync();
    return audioLevelStore.subscribe(sync);
  }, [audioLevelStore]);

  return audioLevelRef;
}
