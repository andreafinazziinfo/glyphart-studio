import { describe, expect, it, vi } from 'vitest';
import { createLazyModule } from '../utils/lazyModule';
import { DEFAULT_MODEL_LABEL } from '../engine/AsciiWebGLEngine';
import { SCULPTURE_LABELS } from '../engine/ProceduralSculptures';

describe('createLazyModule', () => {
  it('shares one in-flight import and caches the value', async () => {
    const importer = vi.fn(async () => ({ ok: true }));
    const mod = createLazyModule(importer);
    expect(mod.get()).toBeNull();
    expect(mod.getStatus()).toBe('idle');
    const [a, b] = await Promise.all([mod.load(), mod.load()]);
    expect(a).toBe(b);
    await mod.load();
    expect(importer).toHaveBeenCalledTimes(1);
    expect(mod.get()).toBe(a);
    expect(mod.getStatus()).toBe('ready');
  });

  it('notifies subscribers on loading -> ready and stops after unsubscribe', async () => {
    const mod = createLazyModule(async () => 1);
    const seen: string[] = [];
    const off = mod.subscribe(() => seen.push(mod.getStatus()));
    await mod.load();
    off();
    expect(seen).toEqual(['loading', 'ready']);
  });

  it('does not cache a failure: the next load retries', async () => {
    let calls = 0;
    const mod = createLazyModule(async () => {
      calls += 1;
      if (calls === 1) throw new Error('network');
      return 'ok';
    });
    await expect(mod.load()).rejects.toThrow('network');
    expect(mod.getStatus()).toBe('error');
    expect(mod.get()).toBeNull();
    await expect(mod.load()).resolves.toBe('ok');
    expect(mod.getStatus()).toBe('ready');
  });
});

describe('default 3D model label', () => {
  it('matches the sculpture catalog (the engine cannot import it without pulling three.js)', () => {
    expect(DEFAULT_MODEL_LABEL).toBe(SCULPTURE_LABELS.cyber_humanoid);
  });
});
