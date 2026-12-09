import React from 'react';
import type { PipelineConnectivity } from './pipeline';

interface PipelineStatusPillProps {
  connectivity: PipelineConnectivity;
  lfoCount: number;
  enabledLfoCount: number;
  hasEnabledLfo: boolean;
}

/** Bottom pill summarising the signal path (SRC -> WARP -> VFX -> ASCII -> OUT), FFT and LFO state. */
export const PipelineStatusPill: React.FC<PipelineStatusPillProps> = ({
  connectivity,
  lfoCount,
  enabledLfoCount,
  hasEnabledLfo,
}) => (
  <div className="pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 z-10 hidden md:flex items-center gap-2 px-3 py-1.5 rounded-full bg-[#090c14]/90 border border-white/10 backdrop-blur-md text-[10px] font-mono">
    <span className="text-sky-300">SRC</span>
    <span className="text-glyph-muted">→</span>
    <span
      className={
        connectivity.geometryConnected ? 'text-sky-300' : 'text-amber-300 line-through'
      }
    >
      WARP
    </span>
    <span className="text-glyph-muted">→</span>
    <span
      className={
        connectivity.vfxConnected ? 'text-purple-300' : 'text-amber-300 line-through'
      }
    >
      VFX
    </span>
    <span className="text-glyph-muted">→</span>
    <span className="text-sky-300">ASCII HD</span>
    <span className="text-glyph-muted">→</span>
    <span className="text-emerald-300">OUT</span>
    <span className="mx-1 text-glyph-muted">|</span>
    <span className={connectivity.audioConnected ? 'text-purple-300' : 'text-glyph-muted'}>
      FFT {connectivity.audioConnected ? 'ON' : 'OFF'}
    </span>
    {lfoCount > 0 && (
      <>
        <span className="mx-1 text-glyph-muted">|</span>
        <span className={hasEnabledLfo ? 'text-emerald-300' : 'text-glyph-muted'}>
          LFO {enabledLfoCount}/{lfoCount}
        </span>
      </>
    )}
  </div>
);
