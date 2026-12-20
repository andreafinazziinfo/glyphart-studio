// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG } from '../data/presets';
import { useKineticReveal } from '../app/useKineticReveal';
import { finalGlyphFrames } from '../animation/textReveal';
import type { AsciiWebGLEngine } from '../engine/AsciiWebGLEngine';
import type { StudioConfig } from '../types/studio';

const cfg = (over: Partial<StudioConfig> = {}): StudioConfig => ({
  ...structuredClone(DEFAULT_CONFIG),
  scene: 'kinetic_text',
  kineticText: 'LIVE',
  ...over,
});

function fakeEngine() {
  return { setKineticRevealFrame: vi.fn() };
}
const asRef = (e: ReturnType<typeof fakeEngine>) => ({ current: e as unknown as AsciiWebGLEngine });

let reduced = false;
let now = 0;
let rafQueue: FrameRequestCallback[] = [];

beforeEach(() => {
  reduced = false;
  now = 0;
  rafQueue = [];
  vi.spyOn(performance, 'now').mockImplementation(() => now);
  vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => rafQueue.push(cb));
  vi.stubGlobal('cancelAnimationFrame', () => {
    rafQueue = [];
  });
  vi.stubGlobal('matchMedia', () => ({
    matches: reduced,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function advance(ms: number) {
  now += ms;
  const q = rafQueue;
  rafQueue = [];
  act(() => q.forEach((cb) => cb(now)));
}

describe('useKineticReveal', () => {
  it('does nothing without a reveal (no engine call at all)', () => {
    const e = fakeEngine();
    renderHook(() => useKineticReveal(asRef(e), cfg()));
    advance(100);
    expect(e.setKineticRevealFrame).not.toHaveBeenCalled();
  });

  it('does nothing when the text is not on screen', () => {
    const e = fakeEngine();
    renderHook(() => useKineticReveal(asRef(e), cfg({ scene: 'ribbons', kineticReveal: 'wave' })));
    expect(e.setKineticRevealFrame).not.toHaveBeenCalled();
  });

  it('feeds frames over time, then returns to the static text when finished', () => {
    const e = fakeEngine();
    renderHook(() => useKineticReveal(asRef(e), cfg({ kineticReveal: 'typewriter', kineticRevealDuration: 1 })));
    expect(e.setKineticRevealFrame).toHaveBeenCalledTimes(1);
    const first = e.setKineticRevealFrame.mock.calls[0][0] as { alpha: number }[];
    expect(first.every((g) => g.alpha === 0)).toBe(true);
    advance(500);
    const mid = e.setKineticRevealFrame.mock.calls.at(-1)?.[0] as { alpha: number }[];
    expect(mid.some((g) => g.alpha > 0)).toBe(true);
    advance(600); // t = 1.1 s > duration
    expect(e.setKineticRevealFrame).toHaveBeenLastCalledWith(null);
    const callsAtEnd = e.setKineticRevealFrame.mock.calls.length;
    advance(100);
    expect(e.setKineticRevealFrame.mock.calls.length).toBe(callsAtEnd); // loop stopped
  });

  it('loop keeps going past the duration', () => {
    const e = fakeEngine();
    renderHook(() =>
      useKineticReveal(asRef(e), cfg({ kineticReveal: 'wave', kineticRevealDuration: 1, kineticRevealLoop: true }))
    );
    advance(1500);
    advance(1500);
    expect(e.setKineticRevealFrame).not.toHaveBeenCalledWith(null);
    expect(e.setKineticRevealFrame.mock.calls.length).toBeGreaterThan(2);
  });

  it('prefers-reduced-motion: static text at once, no animation', () => {
    reduced = true;
    const e = fakeEngine();
    renderHook(() => useKineticReveal(asRef(e), cfg({ kineticReveal: 'glitch' })));
    expect(e.setKineticRevealFrame).toHaveBeenCalledTimes(1);
    expect(e.setKineticRevealFrame).toHaveBeenCalledWith(null);
    advance(500);
    expect(e.setKineticRevealFrame).toHaveBeenCalledTimes(1);
    expect(finalGlyphFrames('LIVE')).toHaveLength(4);
  });

  it('removing the preset restores the static text and stops the loop', () => {
    const e = fakeEngine();
    const { rerender } = renderHook(({ c }) => useKineticReveal(asRef(e), c), {
      initialProps: { c: cfg({ kineticReveal: 'wave', kineticRevealLoop: true }) },
    });
    rerender({ c: cfg() });
    expect(e.setKineticRevealFrame).toHaveBeenLastCalledWith(null);
    const n = e.setKineticRevealFrame.mock.calls.length;
    advance(200);
    expect(e.setKineticRevealFrame.mock.calls.length).toBe(n);
  });
});
