// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clearLogEntries, getLogEntries } from '../utils/logger';

/**
 * TD-006: ThreeModelRenderer pauses while its WebGL context is lost, rebuilds GPU-only resources on
 * restore and reports a clear `failed` state when the rebuild throws. three.js' WebGLRenderer and
 * PMREMGenerator are replaced by recording fakes: real GL behaviour is covered by the E2E spec.
 */
const fake = vi.hoisted(() => ({
  glLost: false,
  renders: 0,
  pmremBuilds: 0,
  failPmrem: false,
  shadowNeedsUpdate: false,
}));

vi.mock('three', async (importOriginal) => {
  const actual = await importOriginal<typeof import('three')>();
  class FakeRenderer {
    domElement: HTMLCanvasElement;
    shadowMap = { enabled: false, type: 0, set needsUpdate(v: boolean) { fake.shadowNeedsUpdate = v; } };
    toneMapping = 0;
    toneMappingExposure = 1;
    constructor(opts: { canvas: HTMLCanvasElement }) {
      this.domElement = opts.canvas;
    }
    setSize() {}
    setClearColor() {}
    render() {
      fake.renders++;
    }
    getContext() {
      return { isContextLost: () => fake.glLost };
    }
    dispose() {}
  }
  class FakePMREM {
    fromScene() {
      if (fake.failPmrem) throw new Error('pmrem failed');
      fake.pmremBuilds++;
      return { texture: new actual.Texture(), dispose() {} };
    }
    dispose() {}
  }
  return { ...actual, WebGLRenderer: FakeRenderer, PMREMGenerator: FakePMREM };
});

import { ThreeModelRenderer } from '../engine/ThreeModelRenderer';

const renderOnce = (r: ThreeModelRenderer) => r.render(0, 0.016, 0, 0, 1, 1, [0, 0, 0]);

beforeEach(() => {
  Object.assign(fake, { glLost: false, renders: 0, pmremBuilds: 0, failPmrem: false, shadowNeedsUpdate: false });
  clearLogEntries();
  HTMLCanvasElement.prototype.getContext = (() => null) as unknown as typeof HTMLCanvasElement.prototype.getContext;
});

describe('ThreeModelRenderer context loss (TD-006)', () => {
  it('starts ok and renders', () => {
    const r = new ThreeModelRenderer(64, 64);
    expect(r.getContextState()).toBe('ok');
    renderOnce(r);
    expect(fake.renders).toBe(1);
  });

  it('prevents default on loss, pauses rendering and logs a warning', () => {
    const r = new ThreeModelRenderer(64, 64);
    const ev = new Event('webglcontextlost', { cancelable: true });
    r.canvas.dispatchEvent(ev);
    expect(ev.defaultPrevented).toBe(true);
    expect(r.isContextLost()).toBe(true);
    renderOnce(r);
    expect(fake.renders).toBe(0);
    expect(getLogEntries().some((e) => e.scope === 'three' && e.level === 'warn' && /lost/.test(e.message))).toBe(true);
  });

  it('rebuilds the IBL map and shadow maps on restore, notifies listeners and resumes', () => {
    const r = new ThreeModelRenderer(64, 64);
    const states: string[] = [];
    r.onContextStateChange = (s) => states.push(s);
    const builds = fake.pmremBuilds;
    r.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    r.canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(r.getContextState()).toBe('ok');
    expect(fake.pmremBuilds).toBe(builds + 1);
    expect(fake.shadowNeedsUpdate).toBe(true);
    expect(states).toEqual(['lost', 'ok']);
    renderOnce(r);
    expect(fake.renders).toBe(1);
  });

  it('enters a clear failed state (and logs an error) when the rebuild throws', () => {
    const r = new ThreeModelRenderer(64, 64);
    r.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    fake.failPmrem = true;
    r.canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(r.getContextState()).toBe('failed');
    expect(r.getContextError()).toBe('pmrem failed');
    renderOnce(r);
    expect(fake.renders).toBe(0);
    expect(getLogEntries().some((e) => e.scope === 'three' && e.level === 'error')).toBe(true);
  });

  it('fails when the context is lost again during restore', () => {
    const r = new ThreeModelRenderer(64, 64);
    r.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    fake.glLost = true;
    r.canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(r.getContextState()).toBe('failed');
  });

  it('whenContextReady resolves true on restore, false on failure or timeout, true when ok', async () => {
    const r = new ThreeModelRenderer(64, 64);
    await expect(r.whenContextReady()).resolves.toBe(true);
    r.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    const restored = r.whenContextReady(1000);
    r.canvas.dispatchEvent(new Event('webglcontextrestored'));
    await expect(restored).resolves.toBe(true);

    r.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    const failing = r.whenContextReady(1000);
    fake.failPmrem = true;
    r.canvas.dispatchEvent(new Event('webglcontextrestored'));
    await expect(failing).resolves.toBe(false);

    fake.failPmrem = false;
    const r2 = new ThreeModelRenderer(64, 64);
    r2.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    await expect(r2.whenContextReady(10)).resolves.toBe(false);
  });

  it('dispose detaches the listeners', () => {
    const r = new ThreeModelRenderer(64, 64);
    r.dispose();
    r.canvas.dispatchEvent(new Event('webglcontextlost', { cancelable: true }));
    expect(r.getContextState()).toBe('ok');
  });
});
