// @vitest-environment jsdom
// src/pwa/register.ts: guards, `?sw=off` escape hatch, registration and the "new version" toast (Piano v10 Q8).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { registerServiceWorker } from '../pwa/register';

type Listener = () => void;

function makeSw(opts: { controller?: unknown; waiting?: unknown; registerError?: Error } = {}) {
  const swListeners = new Map<string, Listener>();
  const regListeners = new Map<string, Listener>();
  const reg = {
    waiting: opts.waiting ?? null,
    installing: null as unknown,
    addEventListener: (n: string, cb: Listener) => regListeners.set(n, cb),
  };
  const sw = {
    controller: opts.controller ?? null,
    register: vi.fn(() => (opts.registerError ? Promise.reject(opts.registerError) : Promise.resolve(reg))),
    getRegistrations: vi.fn(async () => [{ unregister: vi.fn(async () => true) }]),
    addEventListener: (n: string, cb: Listener) => swListeners.set(n, cb),
  };
  Object.defineProperty(navigator, 'serviceWorker', { value: sw, configurable: true });
  return { sw, reg, swListeners, regListeners };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  vi.stubGlobal('__GLYPHART_PWA__', true);
  vi.stubEnv('PROD', true);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  vi.spyOn(console, 'info').mockImplementation(() => {});
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
  window.history.replaceState(null, '', '/');
  delete (navigator as unknown as Record<string, unknown>).serviceWorker;
});

describe('registerServiceWorker', () => {
  it('does nothing when the PWA flag is off (single-file build)', () => {
    vi.stubGlobal('__GLYPHART_PWA__', false);
    const { sw } = makeSw();
    const add = vi.spyOn(window, 'addEventListener');
    registerServiceWorker();
    expect(add).not.toHaveBeenCalledWith('load', expect.anything());
    expect(sw.register).not.toHaveBeenCalled();
  });

  it('does nothing outside production builds', () => {
    vi.stubEnv('PROD', false);
    const add = vi.spyOn(window, 'addEventListener');
    makeSw();
    registerServiceWorker();
    expect(add).not.toHaveBeenCalledWith('load', expect.anything());
  });

  it('does nothing without serviceWorker support', () => {
    const add = vi.spyOn(window, 'addEventListener');
    registerServiceWorker();
    expect(add).not.toHaveBeenCalledWith('load', expect.anything());
  });

  it('does nothing on an insecure, non-localhost origin', () => {
    makeSw();
    vi.stubGlobal('location', { protocol: 'http:', hostname: 'example.com', search: '' });
    const add = vi.spyOn(window, 'addEventListener');
    registerServiceWorker();
    expect(add).not.toHaveBeenCalledWith('load', expect.anything());
  });

  it('?sw=off unregisters workers and deletes only glyphart-* caches', async () => {
    const { sw } = makeSw();
    const del = vi.fn(async () => true);
    vi.stubGlobal('caches', { keys: vi.fn(async () => ['glyphart-precache-a', 'other']), delete: del });
    window.history.replaceState(null, '', '/?sw=off');
    registerServiceWorker();
    await flush();
    expect(sw.getRegistrations).toHaveBeenCalled();
    expect(del).toHaveBeenCalledTimes(1);
    expect(del).toHaveBeenCalledWith('glyphart-precache-a');
    expect(console.info).toHaveBeenCalled();
    expect(sw.register).not.toHaveBeenCalled();
  });

  it('?sw=off reports a failure instead of throwing', async () => {
    const { sw } = makeSw();
    sw.getRegistrations.mockRejectedValue(new Error('boom'));
    window.history.replaceState(null, '', '/?sw=off');
    registerServiceWorker();
    await flush();
    expect(console.warn).toHaveBeenCalled();
  });

  it('registers sw.js on load', async () => {
    const { sw } = makeSw();
    registerServiceWorker();
    window.dispatchEvent(new Event('load'));
    await flush();
    expect(sw.register).toHaveBeenCalledTimes(1);
    expect(String((sw.register.mock.calls[0] as unknown[])[0])).toMatch(/\/sw\.js$/);
  });

  it('warns (and does not throw) when registration fails', async () => {
    makeSw({ registerError: new Error('nope') });
    registerServiceWorker();
    window.dispatchEvent(new Event('load'));
    await flush();
    expect(console.warn).toHaveBeenCalled();
  });

  it('skips registration when the script URL is refused', async () => {
    const { sw } = makeSw();
    const policy = await import('../security/cspPolicy');
    vi.spyOn(policy, 'serviceWorkerScriptUrl').mockImplementation(() => {
      throw new TypeError('refused');
    });
    registerServiceWorker();
    window.dispatchEvent(new Event('load'));
    await flush();
    expect(sw.register).not.toHaveBeenCalled();
    expect(console.warn).toHaveBeenCalled();
  });

  it('shows the toast for an already waiting worker and posts SKIP_WAITING on click, then handles controllerchange', async () => {
    const waiting = { postMessage: vi.fn() };
    const { swListeners } = makeSw({ controller: {}, waiting });
    // jsdom's `location.reload` is unforgeable (cannot be mocked); it only logs "not implemented".
    registerServiceWorker();
    window.dispatchEvent(new Event('load'));
    await flush();

    expect(() => swListeners.get('controllerchange')!()).not.toThrow(); // not accepted yet: no reload

    const toast = document.getElementById('glyphart-update-toast');
    expect(toast).not.toBeNull();
    expect(toast!.getAttribute('role')).toBe('status');
    toast!.querySelector('button')!.click();
    expect(waiting.postMessage).toHaveBeenCalledWith({ type: 'SKIP_WAITING' });
    expect(() => swListeners.get('controllerchange')!()).not.toThrow(); // accepted: reload attempted
  });

  it('shows a single toast even when prompted twice', async () => {
    const { reg, regListeners } = makeSw({ controller: {}, waiting: { postMessage: vi.fn() } });
    registerServiceWorker();
    window.dispatchEvent(new Event('load'));
    await flush();
    const installing = { state: 'installing', postMessage: vi.fn(), addEventListener: vi.fn() };
    reg.installing = installing;
    regListeners.get('updatefound')!();
    const onState = installing.addEventListener.mock.calls[0][1] as Listener;
    installing.state = 'installed';
    onState();
    expect(document.querySelectorAll('#glyphart-update-toast')).toHaveLength(1);
  });

  it('prompts when an update is installed while a controller exists, but not on first install', async () => {
    const first = makeSw({ controller: null });
    registerServiceWorker();
    window.dispatchEvent(new Event('load'));
    await flush();
    const installing = { state: 'installed', postMessage: vi.fn(), addEventListener: vi.fn() };
    first.reg.installing = installing;
    first.regListeners.get('updatefound')!();
    (installing.addEventListener.mock.calls[0][1] as Listener)();
    expect(document.getElementById('glyphart-update-toast')).toBeNull();

    first.sw.controller = {} as never;
    (installing.addEventListener.mock.calls[0][1] as Listener)();
    expect(document.getElementById('glyphart-update-toast')).not.toBeNull();

    // updatefound without an installing worker is ignored
    first.reg.installing = null;
    expect(() => first.regListeners.get('updatefound')!()).not.toThrow();
  });
});
