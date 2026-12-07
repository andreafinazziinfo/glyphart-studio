import { describe, expect, it, vi } from 'vitest';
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

  describe('3D context loss (TD-006)', () => {
    it('whenAssetsReady waits for the 3D context restore and then resolves', async () => {
      const t = setup('model_3d');
      let ready!: (ok: boolean) => void;
      t.fake.threeRenderer = { isContextLost: () => true, whenContextReady: () => new Promise<boolean>((r) => (ready = r)) };
      let done = false;
      const p = t.run().then(() => (done = true));
      await Promise.resolve();
      expect(done).toBe(false);
      ready(true);
      await p;
      expect(done).toBe(true);
    });

    it('whenAssetsReady rejects when the 3D context does not come back (no black exports)', async () => {
      const t = setup('model_3d');
      t.fake.threeRenderer = { isContextLost: () => true, whenContextReady: () => Promise.resolve(false) };
      await expect(t.run()).rejects.toThrow(/3D context lost/);
    });

    it('whenAssetsReady ignores a lost 3D context when no 3D scene is needed', async () => {
      const t = setup('humanoid_3d');
      t.fake.threeRenderer = { isContextLost: () => true, whenContextReady: () => Promise.resolve(false) };
      await t.run();
    });

    function updateSource(lost: boolean, trackFps: boolean) {
      const render = vi.fn();
      const self = {
        gl: { bindTexture: vi.fn(), texImage2D: vi.fn(), TEXTURE_2D: 0, RGBA: 0, UNSIGNED_BYTE: 0 },
        threeTex: {},
        threeRenderer: { isContextLost: () => lost, render, canvas: { width: 8, height: 8 } },
        config: { playing: true, speed: 1, pose: {} },
        orbit: { syaw: 0, spitch: 0 },
        frameFx: { scale: 1, intensity: 1 },
        frameAudio: [0, 0, 0],
        frameAudioLevel: 0,
      };
      const call = () =>
        (AsciiWebGLEngine.prototype as unknown as Record<string, (...a: unknown[]) => void>).updateThreeSource.call(
          self,
          0,
          0.016,
          trackFps
        );
      return { call, render, gl: self.gl };
    }

    it('live frames skip the 3D layer while lost (keeping the last good frame)', () => {
      const t = updateSource(true, true);
      t.call();
      expect(t.render).not.toHaveBeenCalled();
      expect(t.gl.texImage2D).not.toHaveBeenCalled();
    });

    it('deterministic frames (export, bake, capture) fail loudly while lost', () => {
      const t = updateSource(true, false);
      expect(t.call).toThrow(/3D context lost/);
      expect(t.gl.texImage2D).not.toHaveBeenCalled();
    });

    it('renders and uploads normally once the context is ok', () => {
      const t = updateSource(false, false);
      t.call();
      expect(t.render).toHaveBeenCalledTimes(1);
      expect(t.gl.texImage2D).toHaveBeenCalledTimes(1);
    });
  });
});
