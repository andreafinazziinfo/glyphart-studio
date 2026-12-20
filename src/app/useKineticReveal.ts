import { useEffect, type MutableRefObject } from 'react';
import {
  hasKineticReveal,
  kineticRevealFrames,
  kineticRevealSettled,
  usesKineticText,
} from '../animation/textReveal/kineticReveal';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion';
import type { AsciiWebGLEngine } from '../engine/AsciiWebGLEngine';
import type { StudioConfig } from '../types/studio';

/**
 * Live playback of the kinetic text reveal (Piano v10 F5). The engine only draws the text texture; this
 * hook feeds it one frame per animation frame from `kineticRevealFrames`, the same function the offline
 * exports call with their own deterministic clock. Without `config.kineticReveal` it does nothing (no
 * engine call at all), and with `prefers-reduced-motion` the final text is shown at once.
 */
export function useKineticReveal(
  engineRef: MutableRefObject<AsciiWebGLEngine | null>,
  config: StudioConfig
): void {
  const reduced = usePrefersReducedMotion();
  const active = hasKineticReveal(config) && usesKineticText(config);
  const { kineticReveal, kineticText, kineticRevealDuration, kineticRevealSeed, kineticRevealLoop } = config;

  useEffect(() => {
    const engine = engineRef.current;
    if (!active || !engine) return;
    const cfg = { kineticReveal, kineticText, kineticRevealDuration, kineticRevealSeed, kineticRevealLoop };
    if (reduced) {
      engine.setKineticRevealFrame(null);
      return;
    }
    const startedAt = performance.now();
    let raf = 0;
    const tick = () => {
      const t = (performance.now() - startedAt) / 1000;
      if (kineticRevealSettled(cfg, t)) {
        engine.setKineticRevealFrame(null); // finished: the plain static text path
        return;
      }
      engine.setKineticRevealFrame(kineticRevealFrames(cfg, t));
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => {
      cancelAnimationFrame(raf);
      engine.setKineticRevealFrame(null);
    };
  }, [
    engineRef,
    active,
    reduced,
    kineticReveal,
    kineticText,
    kineticRevealDuration,
    kineticRevealSeed,
    kineticRevealLoop,
  ]);
}
