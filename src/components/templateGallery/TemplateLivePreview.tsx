import React, { useEffect, useRef } from 'react';
import type { TemplateItem } from '../../types/studio';
import { PREVIEW_H, PREVIEW_W, createPreviewScene, drawPreviewFrame } from './previewDraw';

interface TemplateLivePreviewProps {
  template: TemplateItem;
  isHovered: boolean;
}

/**
 * Runs the preview animation only while the canvas is in the viewport (IntersectionObserver; always on when the
 * API is missing): ~24 fps idle, 60 fps while hovered. Returns the cleanup function.
 */
function startPreviewLoop(
  canvas: HTMLCanvasElement,
  hoveredRef: React.MutableRefObject<boolean>,
  drawAt: (timeSec: number, boosted: boolean) => void
): () => void {
  let rafId = 0;
  let isVisible = false;
  let lastDrawMs = 0;
  const startMs = performance.now();

  const tick = (now: number) => {
    if (!isVisible) return;
    const boosted = hoveredRef.current;
    const minInterval = boosted ? 16 : 42; // 60fps on hover, ~24fps idle in viewport
    if (now - lastDrawMs >= minInterval) {
      lastDrawMs = now;
      drawAt((now - startMs) * 0.001, boosted);
    }
    rafId = window.requestAnimationFrame(tick);
  };

  const startLoop = () => {
    if (isVisible) return;
    isVisible = true;
    rafId = window.requestAnimationFrame(tick);
  };

  const stopLoop = () => {
    isVisible = false;
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
  };

  if (typeof IntersectionObserver !== 'undefined') {
    const io = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry && entry.isIntersecting) {
          startLoop();
        } else {
          stopLoop();
        }
      },
      { threshold: 0.05 }
    );
    io.observe(canvas);
    return () => {
      stopLoop();
      io.disconnect();
    };
  }

  startLoop();
  return () => {
    stopLoop();
  };
}

export const TemplateLivePreview: React.FC<TemplateLivePreviewProps> = React.memo(
  ({ template, isHovered }) => {
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const hoveredRef = useRef(isHovered);

    useEffect(() => {
      hoveredRef.current = isHovered;
    }, [isHovered]);

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(PREVIEW_W * dpr);
      canvas.height = Math.round(PREVIEW_H * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

      const scene = createPreviewScene(template);
      const drawAt = (timeSec: number, boosted: boolean) => drawPreviewFrame(ctx, scene, timeSec, boosted);

      // Draw crisp initial frame right away
      drawAt(0, hoveredRef.current);

      return startPreviewLoop(canvas, hoveredRef, drawAt);
    }, [template]);

    return (
      <canvas
        ref={canvasRef}
        className="w-full h-[88px] block rounded-xl bg-[#050508] border border-white/10 transition-transform duration-300 group-hover:scale-[1.015]"
        aria-hidden="true"
      />
    );
  }
);
TemplateLivePreview.displayName = 'TemplateLivePreview';
