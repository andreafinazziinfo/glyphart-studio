// Global test setup. Runs in every test file; DOM-specific bits only when a DOM exists.
import '@testing-library/jest-dom/vitest';
import { afterEach, vi } from 'vitest';
import { registerCatalogue, setLoadedLocale } from '../../i18n/i18n';
import { en } from '../../i18n/messages/en';
import { enData } from '../../i18n/messages/data.en';
import { it as itMessages } from '../../i18n/messages/it';

// i18n (ADR-014): both catalogues are available synchronously and every test starts in Italian, the language
// the existing assertions and characterization snapshots were written in. Tests that need English switch
// explicitly with `setLoadedLocale('en')`; the locale is reset after each test.
registerCatalogue('it', itMessages);
registerCatalogue('en', en, enData);
setLoadedLocale('it');
afterEach(() => {
  setLoadedLocale('it');
});

if (typeof window !== 'undefined') {
  const { cleanup } = await import('@testing-library/react');
  afterEach(() => {
    cleanup();
  });

  // jsdom gaps used by the studio components.
  if (!window.matchMedia) {
    window.matchMedia = ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
  }
  if (!('ResizeObserver' in window)) {
    class RO {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    (window as unknown as { ResizeObserver: unknown }).ResizeObserver = RO;
    (globalThis as unknown as { ResizeObserver: unknown }).ResizeObserver = RO;
  }
  if (!('IntersectionObserver' in window)) {
    class IO {
      observe() {}
      unobserve() {}
      disconnect() {}
      takeRecords() {
        return [];
      }
    }
    (globalThis as unknown as { IntersectionObserver: unknown }).IntersectionObserver = IO;
  }
  if (!Element.prototype.scrollIntoView) Element.prototype.scrollIntoView = vi.fn();
  if (!URL.createObjectURL) URL.createObjectURL = vi.fn(() => 'blob:mock');
  if (!URL.revokeObjectURL) URL.revokeObjectURL = vi.fn();

  // Minimal canvas stub (jsdom prints "not implemented" otherwise). Enough for components that only
  // need a 2D context for sizing/drawing; WebGL is intentionally absent (engine is covered by Playwright).
  const ctx2d = new Proxy(
    {
      canvas: null,
      measureText: () => ({ width: 8 }),
      getImageData: (_x: number, _y: number, w: number, h: number) => ({
        data: new Uint8ClampedArray(Math.max(1, w * h * 4)),
        width: w,
        height: h,
      }),
      createLinearGradient: () => ({ addColorStop: () => {} }),
      createRadialGradient: () => ({ addColorStop: () => {} }),
    } as Record<string, unknown>,
    {
      get(target, prop: string) {
        if (prop in target) return target[prop];
        return () => {};
      },
      set(target, prop: string, value) {
        target[prop] = value;
        return true;
      },
    }
  );
  HTMLCanvasElement.prototype.getContext = function (type: string) {
    return type === '2d' ? (ctx2d as unknown as CanvasRenderingContext2D) : null;
  } as unknown as typeof HTMLCanvasElement.prototype.getContext;
  HTMLCanvasElement.prototype.toDataURL = () => 'data:image/png;base64,AAAA';
}
