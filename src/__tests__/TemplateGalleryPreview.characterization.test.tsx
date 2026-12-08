// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { TemplateGalleryModal } from '../components/TemplateGalleryModal';
import { TEMPLATES } from '../data/templates';

/**
 * Characterization of the live canvas preview inside TemplateGalleryModal (Piano v9 M5, TD-042), recorded BEFORE the
 * complexity split: every 2D-context call (method, rounded args, property writes) of every card canvas is hashed for
 * the initial frame, an idle animation tick and a hovered tick. Never update in the refactor.
 */
type Log = string[];

const round = (v: unknown): unknown => (typeof v === 'number' ? Math.round(v * 1e4) / 1e4 : v);

function makeRecordingCtx(log: Log) {
  const gradient = (kind: string, args: unknown[]) => {
    const id = `${kind}(${args.map(round).join(',')})`;
    return { addColorStop: (o: number, c: string) => log.push(`${id}.stop(${round(o)},${c})`), __id: id };
  };
  const target: Record<string, unknown> = {};
  return new Proxy(target, {
    get(t, prop: string) {
      if (prop in t) return t[prop];
      if (prop === 'createRadialGradient') return (...a: unknown[]) => gradient('radial', a);
      if (prop === 'createLinearGradient') return (...a: unknown[]) => gradient('linear', a);
      return (...a: unknown[]) => void log.push(`${prop}(${a.map(round).join(',')})`);
    },
    set(t, prop: string, value: unknown) {
      t[prop] = value;
      const v = value && typeof value === 'object' && '__id' in value ? (value as { __id: string }).__id : value;
      log.push(`${prop}=${String(round(v))}`);
      return true;
    },
  });
}

const hash = (s: string) => {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return `${s.length}:${(h >>> 0).toString(16)}`;
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('TemplateGalleryModal live preview (characterization)', () => {
  it('draws the same calls for every template: initial, idle tick, hovered tick', () => {
    const logs = new Map<HTMLCanvasElement, Log>();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(function (this: HTMLCanvasElement) {
      const log: Log = [];
      logs.set(this, log);
      return makeRecordingCtx(log) as never;
    } as never);
    const rafs: Array<FrameRequestCallback> = [];
    let now = 1000;
    vi.spyOn(performance, 'now').mockImplementation(() => now);
    vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => rafs.push(cb));
    vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});

    const observers: Array<{ cb: IntersectionObserverCallback; el: Element | null; disconnected: boolean }> = [];
    vi.stubGlobal(
      'IntersectionObserver',
      class {
        rec: (typeof observers)[number];
        constructor(cb: IntersectionObserverCallback) {
          this.rec = { cb, el: null, disconnected: false };
          observers.push(this.rec);
        }
        observe(el: Element) {
          this.rec.el = el;
        }
        disconnect() {
          this.rec.disconnected = true;
        }
      }
    );

    const { container } = render(<TemplateGalleryModal open onClose={() => {}} onApplyTemplate={() => {}} />);
    expect(observers.length).toBe(TEMPLATES.length);
    expect(rafs.length).toBe(0);
    // Everything scrolls into view: the loops start.
    act(() => observers.forEach((o) => o.cb([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver)));
    expect(rafs.length).toBe(TEMPLATES.length);
    const canvases = Array.from(container.ownerDocument.querySelectorAll('canvas'));
    expect(canvases.length).toBe(TEMPLATES.length);

    const snapshot = () => canvases.map((c) => hash((logs.get(c) ?? []).join('\n')));
    const initial = snapshot();

    // Idle tick: 100 ms after start (>= 42 ms idle interval).
    now = 1100;
    const pending = rafs.splice(0);
    act(() => pending.forEach((cb) => cb(now)));
    const idle = snapshot();

    // Hover the first card of every render style, then tick 20 ms later (>= 16 ms hover interval).
    const seen = new Set<string>();
    const articles = Array.from(container.ownerDocument.querySelectorAll('article'));
    const hovered: number[] = [];
    TEMPLATES.forEach((t, i) => {
      const style = t.config.renderStyle ?? 'ascii';
      if (!seen.has(style)) {
        seen.add(style);
        hovered.push(i);
        fireEvent.mouseEnter(articles[i]);
      }
    });
    now = 1200;
    const pending2 = rafs.splice(0);
    act(() => pending2.forEach((cb) => cb(now)));
    const afterHover = snapshot();

    const out = TEMPLATES.map((t, i) => ({
      id: t.id,
      style: t.config.renderStyle ?? 'ascii',
      initial: initial[i],
      idle: idle[i],
      hovered: hovered.includes(i) ? afterHover[i] : undefined,
      lastIdle: hovered.includes(i) ? undefined : afterHover[i],
    }));
    expect(out).toMatchSnapshot();

    // Scrolling out of view stops the loop (no new frame is requested), unmount disconnects the observers.
    act(() => observers.forEach((o) => o.cb([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver)));
    const before = rafs.length;
    now = 1300;
    act(() => rafs.splice(0).forEach((cb) => cb(now)));
    expect(rafs.length).toBe(0);
    expect(before).toBeGreaterThan(0);
    cleanup();
    expect(observers.every((o) => o.disconnected)).toBe(true);
  });

  it('without IntersectionObserver the loop starts at once and is cancelled on unmount', () => {
    vi.stubGlobal('IntersectionObserver', undefined);
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation((() => makeRecordingCtx([])) as never);
    const raf = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 7);
    const cancel = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
    const { unmount } = render(<TemplateGalleryModal open onClose={() => {}} onApplyTemplate={() => {}} />);
    expect(raf).toHaveBeenCalled();
    unmount();
    expect(cancel).toHaveBeenCalledWith(7);
  });
});
