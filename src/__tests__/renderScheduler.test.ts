import { describe, expect, it } from 'vitest';
import { PauseSources, isSettled, shouldSkipFrame, type FrameSkipInput } from '../engine/renderScheduler';

const base: FrameSkipInput = {
  trackFps: true,
  playing: false,
  dirty: false,
  settled: true,
  liveSource: false,
};

describe('shouldSkipFrame', () => {
  it('skips only when paused, clean, settled, no live source, live loop', () => {
    expect(shouldSkipFrame(base)).toBe(true);
  });
  it('renders while playing', () => {
    expect(shouldSkipFrame({ ...base, playing: true })).toBe(false);
  });
  it('renders when dirty (config, uniforms, sculpture, gizmo, model load, audio override, context restore)', () => {
    expect(shouldSkipFrame({ ...base, dirty: true })).toBe(false);
  });
  it('renders while orbit/pointer damping is unsettled', () => {
    expect(shouldSkipFrame({ ...base, settled: false })).toBe(false);
  });
  it('renders for live sources (audio-reactive, playing video)', () => {
    expect(shouldSkipFrame({ ...base, liveSource: true })).toBe(false);
  });
  it('never skips exports/captures (trackFps=false) in any state', () => {
    expect(shouldSkipFrame({ ...base, trackFps: false })).toBe(false);
    expect(shouldSkipFrame({ ...base, trackFps: false, playing: false, dirty: false, settled: true })).toBe(false);
  });
});

describe('isSettled', () => {
  it('detects converged and unconverged pairs', () => {
    expect(isSettled([[1, 1.00001], [0, 0]])).toBe(true);
    expect(isSettled([[1, 1.01], [0, 0]])).toBe(false);
    expect(isSettled([])).toBe(true);
  });
});

describe('PauseSources', () => {
  const cases: Array<[boolean, boolean, boolean]> = [
    [false, false, false],
    [true, false, true],
    [false, true, true],
    [true, true, true],
  ];
  it.each(cases)('document=%s ui=%s -> effective=%s', (doc, ui, eff) => {
    const p = new PauseSources(false);
    p.setDocumentHidden(doc);
    p.setUiCovered(ui);
    expect(p.effective).toBe(eff);
  });

  it('visibility toggle while UI-paused stays paused', () => {
    const p = new PauseSources(false);
    expect(p.setUiCovered(true)).toBe(true);
    expect(p.setDocumentHidden(true)).toBe(false);
    expect(p.setDocumentHidden(false)).toBe(false);
    expect(p.effective).toBe(true);
  });

  it('UI clearing does not clear a hidden document pause', () => {
    const p = new PauseSources(true);
    p.setUiCovered(true);
    expect(p.setUiCovered(false)).toBe(false);
    expect(p.effective).toBe(true);
    expect(p.setDocumentHidden(false)).toBe(true);
    expect(p.effective).toBe(false);
  });

  it('reports a change only when the effective state flips', () => {
    const p = new PauseSources(false);
    expect(p.setUiCovered(true)).toBe(true);
    expect(p.setUiCovered(true)).toBe(false);
    expect(p.setUiCovered(false)).toBe(true);
  });
});
