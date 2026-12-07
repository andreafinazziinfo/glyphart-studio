/**
 * Pure render-scheduling helpers for AsciiWebGLEngine ("zero idle GPU" optimisation).
 * Kept free of WebGL/DOM dependencies so they can be unit-tested directly.
 */

/** Two independent pause sources: the browser document (tab hidden) and the UI (viewport covered). */
export class PauseSources {
  private byDocument = false;
  private byUi = false;

  constructor(initialDocumentHidden = false) {
    this.byDocument = initialDocumentHidden;
  }

  /** True when either source requests a pause. */
  get effective(): boolean {
    return this.byDocument || this.byUi;
  }

  get documentHidden(): boolean {
    return this.byDocument;
  }

  get uiCovered(): boolean {
    return this.byUi;
  }

  /** Returns true when the effective paused state changed. */
  setDocumentHidden(hidden: boolean): boolean {
    const before = this.effective;
    this.byDocument = hidden;
    return before !== this.effective;
  }

  /** Returns true when the effective paused state changed. */
  setUiCovered(covered: boolean): boolean {
    const before = this.effective;
    this.byUi = covered;
    return before !== this.effective;
  }
}

export interface FrameSkipInput {
  /** True for the live rAF loop; false for exports/captures, which must always render. */
  trackFps: boolean;
  /** config.playing */
  playing: boolean;
  /** Something changed what would be drawn since the last rendered frame. */
  dirty: boolean;
  /** Orbit and pointer damping have converged on their targets. */
  settled: boolean;
  /** A live source (audio-reactive, playing video/webcam) changes the frame on its own. */
  liveSource: boolean;
}

/** True when the frame can be skipped with zero GPU work. */
export function shouldSkipFrame(i: FrameSkipInput): boolean {
  if (!i.trackFps) return false;
  if (i.playing) return false;
  if (i.dirty) return false;
  if (i.liveSource) return false;
  return i.settled;
}

/** True when |current - target| < eps for every pair. */
export function isSettled(pairs: ReadonlyArray<readonly [number, number]>, eps = 1e-4): boolean {
  return pairs.every(([a, b]) => Math.abs(a - b) < eps);
}
