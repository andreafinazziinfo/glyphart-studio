// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, renderHook, screen } from '@testing-library/react';
import { handleRovingKeyDown } from '../components/ui/roving';
import { ToastViewport } from '../components/ToastViewport';
import { AppStoresContext, createAppStores } from '../state/appStores';
import { usePauseOnReducedMotion, usePrefersReducedMotion } from '../hooks/usePrefersReducedMotion';
import { applyDocumentLocale, getUiLocale, setUiLocale, UI_LOCALE } from '../i18n/locale';
import { DEFAULT_CONFIG } from '../data/presets';
import { describeScene } from '../utils/sceneDescription';

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  setUiLocale(UI_LOCALE);
});

describe('handleRovingKeyDown', () => {
  function Tabs({ activate = false }: { activate?: boolean }) {
    return (
      <div role="tablist" onKeyDown={(e) => handleRovingKeyDown(e, { selector: '[role="tab"]', activate })}>
        {['a', 'b', 'c'].map((id) => (
          <button key={id} role="tab" aria-selected={id === 'a'} tabIndex={id === 'a' ? 0 : -1} onClick={() => (document.body.dataset.clicked = id)}>
            {id}
          </button>
        ))}
      </div>
    );
  }

  it('moves focus with arrows, wraps around and jumps with Home / End', () => {
    render(<Tabs />);
    const [a, b, c] = screen.getAllByRole('tab');
    // jsdom has no layout: getClientRects() is empty, so give every item a rect.
    for (const el of [a, b, c]) el.getClientRects = () => [{}] as unknown as DOMRectList;
    a.focus();
    fireEvent.keyDown(a, { key: 'ArrowRight' });
    expect(b).toHaveFocus();
    fireEvent.keyDown(b, { key: 'End' });
    expect(c).toHaveFocus();
    fireEvent.keyDown(c, { key: 'ArrowRight' });
    expect(a).toHaveFocus();
    fireEvent.keyDown(a, { key: 'ArrowLeft' });
    expect(c).toHaveFocus();
    fireEvent.keyDown(c, { key: 'Home' });
    expect(a).toHaveFocus();
  });

  it('ignores vertical arrows by default and keys with modifiers; activates when asked', () => {
    delete document.body.dataset.clicked;
    render(<Tabs activate />);
    const [a, b] = screen.getAllByRole('tab');
    for (const el of screen.getAllByRole('tab')) el.getClientRects = () => [{}] as unknown as DOMRectList;
    a.focus();
    fireEvent.keyDown(a, { key: 'ArrowDown' });
    expect(a).toHaveFocus();
    fireEvent.keyDown(a, { key: 'ArrowRight', ctrlKey: true });
    expect(a).toHaveFocus();
    fireEvent.keyDown(a, { key: 'ArrowRight' });
    expect(b).toHaveFocus();
    expect(document.body.dataset.clicked).toBe('b');
  });
});

describe('toast kinds', () => {
  function setup() {
    const stores = createAppStores();
    render(
      <AppStoresContext.Provider value={stores}>
        <ToastViewport />
      </AppStoresContext.Provider>
    );
    return stores;
  }

  it('info toasts are polite status messages, error toasts are assertive alerts', () => {
    vi.useFakeTimers();
    const stores = setup();
    act(() => stores.toast.show('salvato'));
    expect(screen.getByRole('status')).toHaveAttribute('aria-live', 'polite');
    act(() => stores.toast.show('webcam non disponibile', 6000, 'error'));
    expect(screen.getByRole('alert')).toHaveAttribute('aria-live', 'assertive');
    expect(screen.getByRole('alert')).toHaveTextContent('webcam non disponibile');
    act(() => {
      vi.advanceTimersByTime(6000);
    });
    expect(screen.queryByRole('alert')).toBeNull();
    act(() => stores.toast.show('di nuovo info'));
    expect(screen.getByRole('status')).toBeInTheDocument();
  });
});

describe('reduced motion hooks', () => {
  function stubMatchMedia(matches: boolean) {
    const listeners = new Set<() => void>();
    const mql = {
      matches,
      addEventListener: (_: string, cb: () => void) => listeners.add(cb),
      removeEventListener: (_: string, cb: () => void) => listeners.delete(cb),
    };
    vi.stubGlobal('matchMedia', () => mql);
    return {
      set(next: boolean) {
        mql.matches = next;
        listeners.forEach((cb) => cb());
      },
    };
  }

  it('reports the preference and pauses on mount and on change', () => {
    const media = stubMatchMedia(true);
    const pause = vi.fn();
    const { result } = renderHook(() => {
      usePauseOnReducedMotion(pause);
      return usePrefersReducedMotion();
    });
    expect(result.current).toBe(true);
    expect(pause).toHaveBeenCalledTimes(1);
    act(() => media.set(false));
    expect(result.current).toBe(false);
    expect(pause).toHaveBeenCalledTimes(1);
    act(() => media.set(true));
    expect(pause).toHaveBeenCalledTimes(2);
  });

  it('does not pause without the preference', () => {
    stubMatchMedia(false);
    const pause = vi.fn();
    renderHook(() => usePauseOnReducedMotion(pause));
    expect(pause).not.toHaveBeenCalled();
  });
});

describe('document locale', () => {
  it('defaults to English (ADR-014), tests run in Italian, and writes lang / dir', () => {
    expect(UI_LOCALE).toBe('en');
    applyDocumentLocale();
    expect(document.documentElement.lang).toBe('it');
    expect(document.documentElement.dir).toBe('ltr');
    setUiLocale('en');
    expect(getUiLocale()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
  });
});

describe('describeScene', () => {
  it('summarises scene, style, palette, effects and playback state in Italian', () => {
    const text = describeScene({ ...DEFAULT_CONFIG, playing: false, bloom: 0.8, glitch: 0.4, kaleidoscope: 6 });
    expect(text).toMatch(/^Scena: /);
    expect(text).toContain('bagliore forte');
    expect(text).toContain('glitch media');
    expect(text).toContain('caleidoscopio a 6 segmenti');
    expect(text).toContain('animazione in pausa');
    expect(text.endsWith('.')).toBe(true);
  });

  it('mentions the kinetic text, source colours and layers when relevant', () => {
    const text = describeScene({
      ...DEFAULT_CONFIG,
      scene: 'kinetic_text',
      kineticText: 'CIAO',
      colorMode: 'source',
      playing: true,
      bloom: 0,
      glitch: 0,
      rgbSplit: 0,
      scanlines: 0,
      trails: 0,
      kaleidoscope: 0,
      invert: false,
    });
    expect(text).toContain('testo mostrato: CIAO');
    expect(text).toContain('colori originali della sorgente');
    expect(text).toContain('animazione in riproduzione');
    expect(text).not.toContain('effetti:');
  });
});
