import { describe, expect, it } from 'vitest';
import { AsciiWebGLEngine } from '../engine/AsciiWebGLEngine';
import { createLazyModule } from '../utils/lazyModule';

/**
 * whenAssetsReady() is what exports, bakes and automation captures await so the first frames of a
 * model_3d scene are never rendered before the on-demand 3D chunk (ADR-007). The engine needs a real
 * WebGL context, so the method is exercised on the prototype with a minimal stand-in `this`.
 */
type Fake = {
  config: { scene: string };
  threeRenderer: object | null;
  disposed: boolean;
  threeLoadFailed: boolean;
  getActiveOverlayLayers: () => { scene: string }[];
  requestThreeRenderer: () => Promise<object | null>;
};

function setup(scene: string, layers: { scene: string }[] = []) {
  let resolveChunk!: (v: object) => void;
  let rejectChunk!: (e: Error) => void;
  const chunk = createLazyModule<object>(
    () =>
      new Promise<object>((res, rej) => {
        resolveChunk = res;
        rejectChunk = rej;
      })
  );
  const fake: Fake = {
    config: { scene },
    threeRenderer: null,
    disposed: false,
    threeLoadFailed: false,
    getActiveOverlayLayers: () => layers,
    requestThreeRenderer: () =>
      chunk.load().then(
        (m) => (fake.threeRenderer = m),
        () => null
      ),
  };
  const run = () => AsciiWebGLEngine.prototype.whenAssetsReady.call(fake as unknown as AsciiWebGLEngine);
  return { fake, run, resolveChunk: (v: object = {}) => resolveChunk(v), rejectChunk: (e: Error) => rejectChunk(e) };
}

describe('AsciiWebGLEngine.whenAssetsReady', () => {
  it('resolves immediately when no 3D scene is needed', async () => {
    const { run, fake } = setup('humanoid_3d');
    await run();
    expect(fake.threeRenderer).toBeNull();
  });

  it('waits for the 3D chunk before an export of a model_3d scene may start', async () => {
    const t = setup('model_3d');
    let done = false;
    const p = t.run().then(() => (done = true));
    await Promise.resolve();
    await Promise.resolve();
    expect(done).toBe(false); // the chunk has not resolved yet: the export must not start rendering
    t.resolveChunk({ renderer: true });
    await p;
    expect(done).toBe(true);
    expect(t.fake.threeRenderer).toEqual({ renderer: true }); // the 3D layer exists before frame 0
  });

  it('also waits when model_3d is only an active overlay layer', async () => {
    const t = setup('ribbons', [{ scene: 'model_3d' }]);
    let done = false;
    const p = t.run().then(() => (done = true));
    await Promise.resolve();
    expect(done).toBe(false);
    t.resolveChunk();
    await p;
    expect(t.fake.threeRenderer).not.toBeNull();
  });

  it('surfaces a load failure instead of silently exporting without 3D', async () => {
    const t = setup('model_3d');
    const p = t.run();
    t.rejectChunk(new Error('network'));
    await expect(p).rejects.toThrow(/3D engine is not available/);
  });

  it('resolves at once when the renderer already exists', async () => {
    const t = setup('model_3d');
    t.fake.threeRenderer = {};
    await t.run();
  });
});
