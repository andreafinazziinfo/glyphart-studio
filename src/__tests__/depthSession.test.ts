import { describe, expect, it, vi } from 'vitest';
import { DepthSession } from '../depth/depthSession';
import { createDepthExportDriver, hasDepthParallax, presentDepthFrame, restoreOriginalMedia } from '../depth/presenter';
import { createDepthActions, initialDepthState } from '../state/depthStore';
import { createStore } from '../state/createStore';
import { createFakeRasterizer, gradientImage, type FakeSurface } from './helpers/fakeDepthRasterizer';

const IMG = { name: 'photo' };
const MAP = { name: 'depth' };
const BADMAP = { name: 'portrait-depth' };

async function setup(available = true) {
  const sources = new Map<object, ReturnType<typeof gradientImage>>([
    [IMG, gradientImage(160, 90)],
    [MAP, gradientImage(80, 45)],
    [BADMAP, gradientImage(90, 160)],
  ]);
  const fake = createFakeRasterizer(sources, available);
  const session = new DepthSession(fake.rasterizer);
  await session.ensureCompute();
  return { ...fake, session };
}

describe('DepthSession', () => {
  it('is lazy: nothing is rasterized until a frame is requested', async () => {
    const { session, reads } = await setup();
    session.setSource(IMG, 160, 90);
    expect(reads).toHaveLength(0);
    expect(session.kind()).toBe('heuristic');
    session.render({ x: 0.5, y: 0 }, 1, false);
    expect(reads).toEqual([{ w: 160, h: 90 }]);
  });

  it('the pixel math is loaded once, on demand: before that there is nothing to render with', async () => {
    const fake = createFakeRasterizer(new Map([[IMG, gradientImage(160, 90)]]));
    const session = new DepthSession(fake.rasterizer);
    session.setSource(IMG, 160, 90);
    expect(session.hasCompute()).toBe(false);
    expect(session.render({ x: 0, y: 0 }, 1, false)).toBeNull();
    expect(fake.reads).toHaveLength(0);
    await Promise.all([session.ensureCompute(), session.ensureCompute()]);
    expect(session.hasCompute()).toBe(true);
    expect(session.render({ x: 0, y: 0 }, 1, false)).not.toBeNull();
  });

  it('renders at the working size and reuses one surface', async () => {
    const { session, surfaces } = await setup();
    session.setSource(IMG, 1600, 900); // natural size is larger than the working copy
    const a = session.render({ x: 1, y: 0 }, 1, false);
    const b = session.render({ x: -1, y: 0 }, 1, false);
    expect(a && { w: a.width, h: a.height }).toEqual({ w: 768, h: 432 });
    expect(b?.surface).toBe(a?.surface);
    expect(surfaces).toHaveLength(1);
    expect((a?.surface as FakeSurface).commits).toBe(2);
  });

  it('accepts a depth map of the same aspect at another resolution and refuses another shape', async () => {
    const { session } = await setup();
    expect(session.setDepthMap(MAP, 80, 45)).toBe('no-source');
    session.setSource(IMG, 160, 90);
    expect(session.setDepthMap(BADMAP, 90, 160)).toBe('aspect');
    expect(session.kind()).toBe('heuristic'); // a refused map changes nothing
    expect(session.setDepthMap(MAP, 80, 45)).toBe('ok');
    expect(session.kind()).toBe('map');
    session.render({ x: 1, y: 0 }, 1, false);
    expect(session.depth()?.width).toBe(160);
    session.clearDepthMap();
    expect(session.kind()).toBe('heuristic');
  });

  it('a map changes the output compared with the heuristic', async () => {
    const a = await setup();
    a.session.setSource(IMG, 160, 90);
    const heur = a.session.render({ x: 1, y: 0 }, 1, false);
    const heurPixels = (heur?.surface as FakeSurface).pixels.slice();
    a.session.setDepthMap(MAP, 80, 45);
    const withMap = a.session.render({ x: 1, y: 0 }, 1, false);
    expect(Array.from((withMap?.surface as FakeSurface).pixels)).not.toEqual(Array.from(heurPixels));
  });

  it('a new source drops the previous map and surface', async () => {
    const { session } = await setup();
    session.setSource(IMG, 160, 90);
    session.setDepthMap(MAP, 80, 45);
    session.setSource(IMG, 160, 90);
    expect(session.kind()).toBe('heuristic');
    session.clearSource();
    expect(session.kind()).toBe('none');
    expect(session.render({ x: 0, y: 0 }, 1, false)).toBeNull();
    expect(session.original()).toBeNull();
  });

  it('degrades to null (no throw) when 2D canvas is unavailable', async () => {
    const { session } = await setup(false);
    session.setSource(IMG, 160, 90);
    expect(session.render({ x: 1, y: 0 }, 1, false)).toBeNull();
    expect(session.prepare()).toBe(false);
  });

  it('N7 (ADR-030): a closable map is released once its plane is computed, and never read again', async () => {
    const { session, reads } = await setup();
    session.setSource(IMG, 160, 90);
    let closed = 0;
    const map = Object.assign(MAP, { close: () => (closed += 1) });
    try {
      session.setDepthMap(map, 80, 45);
      expect(closed).toBe(0);
      session.render({ x: 1, y: 0 }, 1, false);
      expect(closed).toBe(1);
      const after = reads.length;
      expect(session.render({ x: -1, y: 0 }, 1, false)).not.toBeNull();
      expect(reads).toHaveLength(after);
      expect(session.kind()).toBe('map');
    } finally {
      delete (MAP as { close?: unknown }).close;
    }
  });

  it('falls back to the heuristic when the map cannot be read back', async () => {
    const { session } = await setup();
    session.setSource(IMG, 160, 90);
    session.setDepthMap({ name: 'unknown-to-rasterizer' }, 160, 90);
    expect(session.render({ x: 1, y: 0 }, 1, false)).not.toBeNull();
    expect(session.kind()).toBe('heuristic');
  });

  it('export locks nest and bump the epoch on release', async () => {
    const { session } = await setup();
    const e0 = session.epoch();
    session.lockForExport();
    session.lockForExport();
    session.unlockForExport();
    expect(session.isLocked()).toBe(true);
    session.unlockForExport();
    session.unlockForExport(); // extra unlock never goes negative
    expect(session.isLocked()).toBe(false);
    expect(session.epoch()).toBeGreaterThan(e0);
  });
});

describe('presenter', () => {
  const media = () => {
    const calls: unknown[][] = [];
    return { calls, target: { setMediaElement: (...a: unknown[]) => void calls.push(a) } };
  };

  it('hasDepthParallax needs the media scene and a positive strength', async () => {
    expect(hasDepthParallax({ scene: 'media_upload', depthParallax: 0.5 })).toBe(true);
    expect(hasDepthParallax({ scene: 'media_upload', depthParallax: 0 })).toBe(false);
    expect(hasDepthParallax({ scene: 'media_upload' })).toBe(false);
    expect(hasDepthParallax({ scene: 'ribbons', depthParallax: 1 })).toBe(false);
  });

  it('present uploads the surface at the working size, restore puts the original back', async () => {
    const { session } = await setup();
    const m = media();
    session.setSource(IMG, 160, 90);
    expect(presentDepthFrame(session, m.target, { depthParallax: 1 }, { x: 0.5, y: 0 })).toBe(true);
    expect(m.calls[0].slice(1)).toEqual([160, 90]);
    restoreOriginalMedia(session, m.target);
    expect(m.calls[1]).toEqual([IMG, 160, 90]);
  });

  it('present reports false and touches nothing when there is no source or no canvas', async () => {
    const m = media();
    expect(presentDepthFrame((await setup()).session, m.target, { depthParallax: 1 }, { x: 0, y: 0 })).toBe(false);
    const broken = await setup(false);
    broken.session.setSource(IMG, 160, 90);
    expect(presentDepthFrame(broken.session, m.target, { depthParallax: 1 }, { x: 0, y: 0 })).toBe(false);
    expect(m.calls).toHaveLength(0);
  });

  it('export driver: null when off, otherwise locks the live loop and releases it on restore (once)', async () => {
    const { session } = await setup();
    const m = media();
    session.setSource(IMG, 160, 90);
    expect(createDepthExportDriver(session, m.target, { scene: 'media_upload' })).toBeNull();
    expect(createDepthExportDriver(undefined, m.target, { scene: 'media_upload', depthParallax: 1 })).toBeNull();
    const driver = createDepthExportDriver(session, m.target, { scene: 'media_upload', depthParallax: 1, depthMotion: 'sway' });
    expect(driver).not.toBeNull();
    expect(session.isLocked()).toBe(true);
    driver?.frame(1);
    driver?.restore();
    driver?.restore();
    expect(session.isLocked()).toBe(false);
    expect(m.calls.at(-1)).toEqual([IMG, 160, 90]);
    expect(m.calls).toHaveLength(2);
  });
});

describe('depth store actions', () => {
  async function make() {
    const s = await setup();
    const store = createStore(initialDepthState());
    return { ...s, store, actions: createDepthActions(store, s.session) };
  }

  it('sourceCleared on a fresh store is silent (no revision bump, no re-render)', async () => {
    const { store, actions } = await make();
    const before = store.getState();
    actions.sourceCleared();
    expect(store.getState()).toBe(before);
  });

  it('tracks source, map and notices', async () => {
    const { store, actions } = await make();
    actions.sourceLoaded(IMG, 160, 90);
    expect(store.getState()).toMatchObject({ hasSource: true, kind: 'heuristic', mapLabel: null, revision: 1 });
    expect(actions.mapLoaded(BADMAP, 90, 160, 'p.png')).toBe('aspect');
    expect(store.getState()).toMatchObject({ notice: 'aspect', kind: 'heuristic' });
    expect(actions.mapLoaded(MAP, 80, 45, 'd.png')).toBe('ok');
    expect(store.getState()).toMatchObject({ notice: null, kind: 'map', mapLabel: 'd.png' });
    actions.clearMap();
    expect(store.getState()).toMatchObject({ kind: 'heuristic', mapLabel: null });
    actions.sourceCleared();
    expect(store.getState()).toMatchObject({ hasSource: false, kind: 'none' });
  });

  it('loadMapFile turns a non-image into a "decode" notice instead of throwing', async () => {
    const { store, actions } = await make();
    actions.sourceLoaded(IMG, 160, 90);
    const res = await actions.loadMapFile(new File(['not an image'], 'x.txt', { type: 'text/plain' }));
    expect(res).toBe('decode');
    expect(store.getState().notice).toBe('decode');
  });

  it('TD-073 (6): loadMapFile reports a too-large image, and closes a bitmap the session refused', async () => {
    const { store, actions } = await make();
    actions.sourceLoaded(IMG, 160, 90);
    const close = vi.fn();
    vi.stubGlobal('createImageBitmap', vi.fn(async () => ({ width: 4096, height: 4096, close })));
    expect(await actions.loadMapFile(new File(['x'], 'big.png', { type: 'image/png' }))).toBe('too-large');
    expect(store.getState().notice).toBe('too-large');
    expect(close).toHaveBeenCalledTimes(1);
    const wrongAspect = { width: 90, height: 160, close: vi.fn() };
    vi.stubGlobal('createImageBitmap', vi.fn(async () => wrongAspect));
    expect(await actions.loadMapFile(new File(['x'], 'p.png', { type: 'image/png' }))).toBe('aspect');
    expect(wrongAspect.close).toHaveBeenCalledTimes(1);
    vi.unstubAllGlobals();
  });
});
