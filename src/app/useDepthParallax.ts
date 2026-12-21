import { useEffect, type MutableRefObject } from 'react';
import { hasDepthParallax, presentDepthFrame, restoreOriginalMedia } from '../depth/presenter';
import { offsetKey, parallaxOffset } from '../depth/parallax';
import type { AsciiWebGLEngine } from '../engine/AsciiWebGLEngine';
import { usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion';
import type { DepthSlice } from '../state/depthStore';
import { useStore } from '../state/createStore';
import type { StudioConfig } from '../types/studio';

/** Pointer position eases toward the target at this rate per second, so the view glides instead of jumping. */
const POINTER_EASE = 8;

/**
 * Live depth parallax of the uploaded image (Piano v10 F7). The engine is not touched except through the
 * same `setMediaElement` the media upload uses: this hook warps a working copy on the CPU and hands it over
 * as the media texture. Without `config.depthParallax` it does nothing (no engine call at all). With
 * `prefers-reduced-motion` the image stays flat. Offline exports use `createDepthExportDriver` instead.
 */
export function useDepthParallax(
  engineRef: MutableRefObject<AsciiWebGLEngine | null>,
  config: StudioConfig,
  depth: DepthSlice
): void {
  const reduced = usePrefersReducedMotion();
  const revision = useStore(depth.store, (s) => s.revision);
  const active = hasDepthParallax(config);
  const { depthParallax, depthMotion, depthInvert, scene } = config;

  useEffect(() => {
    const engine = engineRef.current;
    const { session } = depth;
    if (!active || !engine || !session.hasSource() || reduced) return;
    const cfg = { scene, depthParallax, depthMotion, depthInvert };
    const motion = depthMotion ?? 'sway';
    const target = { x: 0, y: 0 };
    const pointer = { x: 0, y: 0 };
    const onMove = (e: PointerEvent) => {
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      target.x = Math.max(-1, Math.min(1, (e.clientX / w) * 2 - 1));
      target.y = Math.max(-1, Math.min(1, (e.clientY / h) * 2 - 1));
    };

    let cancelled = false;
    let raf = 0;
    let started = false;
    const start = () => {
      if (cancelled) return;
      started = true;
      if (motion === 'pointer') window.addEventListener('pointermove', onMove, { passive: true });
      const startedAt = performance.now();
      let last = startedAt;
      let lastKey = '';
      const tick = (now: number) => {
        const dt = Math.min(0.1, (now - last) / 1000);
        last = now;
        if (!session.isLocked()) {
          const k = 1 - Math.exp(-POINTER_EASE * dt);
          pointer.x += (target.x - pointer.x) * k;
          pointer.y += (target.y - pointer.y) * k;
          const offset = parallaxOffset({ motion, time: (now - startedAt) / 1000, pointer });
          const key = `${offsetKey(offset)}|${session.epoch()}`;
          if (key !== lastKey) {
            if (presentDepthFrame(session, engine, cfg, offset)) {
              lastKey = key;
            } else {
              depth.actions.mapFailed('unsupported'); // no 2D canvas / blocked readback: plain image, stop looping
              return;
            }
          }
        }
        raf = requestAnimationFrame(tick);
      };
      tick(startedAt); // first frame now: no flat frame between a parameter change and the new warp
    };

    if (session.hasCompute()) {
      start();
    } else {
      // First use: the pixel math is a separate chunk. The image stays flat until it arrives.
      session.ensureCompute().then(start, () => {
        if (!cancelled) depth.actions.mapFailed('unsupported');
      });
    }
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      window.removeEventListener('pointermove', onMove);
      if (started && !session.isLocked()) restoreOriginalMedia(session, engine);
    };
  }, [engineRef, depth, active, reduced, revision, scene, depthParallax, depthMotion, depthInvert]);
}
