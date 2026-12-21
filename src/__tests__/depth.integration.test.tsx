// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createTimelineBakedStep, type BakeableEngine } from '../app/useExportActions';
import { useDepthParallax } from '../app/useDepthParallax';
import { DEFAULT_CONFIG } from '../data/presets';
import { DepthSession } from '../depth/depthSession';
import type { AsciiWebGLEngine } from '../engine/AsciiWebGLEngine';
import { createDepthSlice } from '../state/depthStore';
import type { StudioConfig } from '../types/studio';
import { sanitizeStudioConfigPatch } from '../utils/configValidation';
import { createFakeRasterizer, gradientImage, type FakeSurface } from './helpers/fakeDepthRasterizer';

const IMG = { name: 'photo' };
const MAP = { name: 'depth' };

const cfg = (over: Partial<StudioConfig> = {}): StudioConfig => ({
  ...structuredClone(DEFAULT_CONFIG),
  scene: 'media_upload',
  ...over,
});

async function makeSlice(available = true, preload = true) {
  const sources = new Map<object, ReturnType<typeof gradientImage>>([
    [IMG, gradientImage(96, 54)],
    [MAP, gradientImage(48, 27)],
  ]);
  const fake = createFakeRasterizer(sources, available);
  const slice = createDepthSlice(new DepthSession(fake.rasterizer));
  if (preload) await slice.session.ensureCompute();
  return { ...fake, slice };
}

/** Records every media upload (the surface is copied: it is reused between frames). */
function mediaEngine() {
  const uploads: { pixels: string; w?: number; h?: number; original: boolean }[] = [];
  const setMediaElement = vi.fn((el: unknown, w?: number, h?: number) => {
    const s = el as Partial<FakeSurface>;
    uploads.push({ pixels: s.pixels ? Array.from(s.pixels).join(',') : '', w, h, original: el === IMG });
  });
  return { setMediaElement, uploads };
}

describe('config fields', () => {
  it('accepts valid values, clamps strength and drops invalid ones; absent stays absent', async () => {
    const ok = sanitizeStudioConfigPatch({ depthParallax: 0.4, depthMotion: 'pointer', depthInvert: true });
    expect(ok).toMatchObject({ depthParallax: 0.4, depthMotion: 'pointer', depthInvert: true });
    const bad = sanitizeStudioConfigPatch({ depthParallax: 9, depthMotion: 'spin', depthInvert: 'yes' }) as Record<string, unknown>;
    expect(bad.depthParallax).toBe(1);
    expect('depthMotion' in bad).toBe(false);
    expect('depthInvert' in bad).toBe(false);
    expect('depthParallax' in DEFAULT_CONFIG).toBe(false);
    expect('depthParallax' in (sanitizeStudioConfigPatch({ scene: 'ribbons' }) as object)).toBe(false);
  });
});

describe('offline export (createTimelineBakedStep)', () => {
  async function bake(config: StudioConfig, withSession: boolean, times = 4) {
    const { slice } = await makeSlice();
    slice.actions.sourceLoaded(IMG, 96, 54);
    const m = mediaEngine();
    const engine = {
      getOrbit: () => ({ yaw: 0, pitch: 0 }),
      setOrbit: vi.fn(),
      getSimTime: () => 0,
      setSimTime: vi.fn(),
      updateConfig: vi.fn(),
      setOfflineAudioOverride: vi.fn(),
      renderDeterministicFrame: vi.fn(),
      setMediaElement: m.setMediaElement,
    } as unknown as BakeableEngine;
    const { stepFrame, restore } = createTimelineBakedStep(
      engine,
      config,
      { keyframes: [], duration: 4 },
      null,
      undefined,
      undefined,
      withSession ? slice.session : undefined
    );
    const lockedDuring: boolean[] = [];
    for (let i = 0; i < times; i++) {
      stepFrame(0.5);
      lockedDuring.push(slice.session.isLocked());
    }
    restore();
    return { m, slice, lockedDuring };
  }

  it('does nothing extra without depthParallax (no media call at all)', async () => {
    const a = await bake(cfg(), true);
    expect(a.m.setMediaElement).not.toHaveBeenCalled();
    const b = await bake(cfg({ depthParallax: 0.8 }), false);
    expect(b.m.setMediaElement).not.toHaveBeenCalled();
  });

  it('drives one upload per frame from the export clock, identical between two runs, then restores the original', async () => {
    const config = cfg({ depthParallax: 0.8, depthMotion: 'sway' });
    const first = await bake(config, true);
    const second = await bake(config, true);
    expect(first.m.uploads).toHaveLength(5); // 4 frames + the restore of the original
    expect(first.m.uploads.slice(0, 4).map((u) => u.pixels)).toEqual(second.m.uploads.slice(0, 4).map((u) => u.pixels));
    expect(new Set(first.m.uploads.slice(0, 4).map((u) => u.pixels)).size).toBeGreaterThan(1); // it moves with the clock
    expect(first.m.uploads[0].w).toBe(96);
    expect(first.m.uploads.at(-1)).toMatchObject({ original: true, w: 96, h: 54 });
    expect(first.lockedDuring.every(Boolean)).toBe(true);
    expect(first.slice.session.isLocked()).toBe(false);
  });

  it('pointer motion exports the centred frame, the same on every frame, ignoring the machine', async () => {
    const r = await bake(cfg({ depthParallax: 0.8, depthMotion: 'pointer' }), true);
    expect(new Set(r.m.uploads.slice(0, 4).map((u) => u.pixels)).size).toBe(1);
  });
});

describe('useDepthParallax (live)', () => {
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
    vi.stubGlobal('matchMedia', () => ({ matches: reduced, addEventListener: () => {}, removeEventListener: () => {} }));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });
  const advance = (ms: number) => {
    now += ms;
    const q = rafQueue;
    rafQueue = [];
    act(() => q.forEach((cb) => cb(now)));
  };
  const ref = (m: ReturnType<typeof mediaEngine>) => ({ current: m as unknown as AsciiWebGLEngine });

  it('is silent without depthParallax or without a loaded image', async () => {
    const { slice } = await makeSlice();
    const m = mediaEngine();
    renderHook(() => useDepthParallax(ref(m), cfg(), slice));
    renderHook(() => useDepthParallax(ref(m), cfg({ depthParallax: 0.5 }), slice)); // no source yet
    advance(100);
    expect(m.setMediaElement).not.toHaveBeenCalled();
  });

  it('warps over time, never uploads an identical frame twice, and restores the original on unmount', async () => {
    const { slice } = await makeSlice();
    slice.actions.sourceLoaded(IMG, 96, 54);
    const m = mediaEngine();
    const { unmount } = renderHook(() => useDepthParallax(ref(m), cfg({ depthParallax: 1 }), slice));
    expect(m.uploads).toHaveLength(1); // first frame at once
    advance(1500);
    advance(1500);
    expect(m.uploads.length).toBeGreaterThan(2);
    const keys = m.uploads.map((u) => u.pixels);
    keys.slice(1).forEach((k, i) => expect(k).not.toBe(keys[i])); // consecutive frames differ
    unmount();
    expect(m.uploads.at(-1)?.original).toBe(true);
    const n = m.uploads.length;
    advance(500);
    expect(m.uploads).toHaveLength(n); // loop stopped
  });

  it('first use: the image stays flat until the pixel-math chunk is in, then the warp starts', async () => {
    const { slice } = await makeSlice(true, false);
    slice.actions.sourceLoaded(IMG, 96, 54);
    const m = mediaEngine();
    renderHook(() => useDepthParallax(ref(m), cfg({ depthParallax: 1 }), slice));
    expect(m.setMediaElement).not.toHaveBeenCalled(); // chunk still loading
    await act(async () => {
      await slice.session.ensureCompute();
    });
    expect(m.uploads).toHaveLength(1);
    expect(m.uploads[0].original).toBe(false);
  });

  it('a chunk that cannot be fetched leaves the plain image and says so', async () => {
    const { slice } = await makeSlice(true, false);
    slice.actions.sourceLoaded(IMG, 96, 54);
    vi.spyOn(slice.session, 'ensureCompute').mockRejectedValue(new Error('stale chunk'));
    const m = mediaEngine();
    renderHook(() => useDepthParallax(ref(m), cfg({ depthParallax: 1 }), slice));
    await act(async () => {});
    expect(m.setMediaElement).not.toHaveBeenCalled();
    expect(slice.store.getState().notice).toBe('unsupported');
  });

  it('prefers-reduced-motion keeps the image flat: no parallax frame at all', async () => {
    reduced = true;
    const { slice } = await makeSlice();
    slice.actions.sourceLoaded(IMG, 96, 54);
    const m = mediaEngine();
    renderHook(() => useDepthParallax(ref(m), cfg({ depthParallax: 1 }), slice));
    advance(1000);
    expect(m.setMediaElement).not.toHaveBeenCalled();
  });

  it('turning the strength off restores the original image', async () => {
    const { slice } = await makeSlice();
    slice.actions.sourceLoaded(IMG, 96, 54);
    const m = mediaEngine();
    const { rerender } = renderHook(({ c }) => useDepthParallax(ref(m), c, slice), {
      initialProps: { c: cfg({ depthParallax: 0.6 }) },
    });
    rerender({ c: cfg() });
    expect(m.uploads.at(-1)?.original).toBe(true);
    const n = m.uploads.length;
    advance(300);
    expect(m.uploads).toHaveLength(n);
  });

  it('leaves the loop alone while an export holds the engine, and presents again afterwards', async () => {
    const { slice } = await makeSlice();
    slice.actions.sourceLoaded(IMG, 96, 54);
    const m = mediaEngine();
    renderHook(() => useDepthParallax(ref(m), cfg({ depthParallax: 1 }), slice));
    const before = m.uploads.length;
    slice.session.lockForExport();
    advance(3000);
    advance(3000);
    expect(m.uploads).toHaveLength(before);
    slice.session.unlockForExport();
    advance(100);
    expect(m.uploads.length).toBeGreaterThan(before);
  });

  it('stops quietly and reports it when the browser cannot read pixels', async () => {
    const { slice } = await makeSlice(false);
    slice.actions.sourceLoaded(IMG, 96, 54);
    const m = mediaEngine();
    renderHook(() => useDepthParallax(ref(m), cfg({ depthParallax: 1 }), slice));
    advance(500);
    expect(m.setMediaElement).not.toHaveBeenCalled(); // the plain image is left as it is
    expect(slice.store.getState().notice).toBe('unsupported');
    expect(rafQueue).toHaveLength(0);
  });
});
