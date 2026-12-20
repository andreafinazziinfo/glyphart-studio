// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_REPEATS_PER_ERROR, installGlobalErrorHandlers, scrubErrorText } from '../utils/globalErrorHandlers';
import { clearLogEntries, getLogEntries } from '../utils/logger';

function fireError(message: string, error?: Error) {
  const ev = new Event('error') as Event & { message: string; error?: Error };
  ev.message = message;
  ev.error = error;
  window.dispatchEvent(ev);
}

function fireRejection(reason: unknown) {
  const ev = new Event('unhandledrejection') as Event & { reason: unknown };
  ev.reason = reason;
  window.dispatchEvent(ev);
}

describe('installGlobalErrorHandlers (TD-049 a)', () => {
  let off: () => void;
  beforeEach(() => {
    clearLogEntries();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    off = installGlobalErrorHandlers();
  });
  afterEach(() => {
    off();
    vi.restoreAllMocks();
  });

  it('puts window errors in the ring buffer under the `window` scope', () => {
    fireError('boom', new TypeError('boom'));
    const entry = getLogEntries().find((e) => e.scope === 'window');
    expect(entry?.level).toBe('error');
    expect(entry?.message).toContain('Uncaught error: TypeError: boom');
  });

  it('puts unhandled rejections in the ring buffer', () => {
    fireRejection(new Error('late failure'));
    const entry = getLogEntries().find((e) => e.scope === 'window');
    expect(entry?.message).toContain('Unhandled rejection: Error: late failure');
  });

  it('never serialises a non-Error rejection value (may hold user content)', () => {
    fireRejection({ secretLayerText: 'my private text' });
    const all = JSON.stringify(getLogEntries());
    expect(all).not.toContain('my private text');
    expect(all).toContain('Non-error value (object)');
  });

  it('strips query strings and fragments of URLs and redacts secrets', () => {
    // Built at runtime so the source has no literal key=value pair (gitleaks generic-api-key false positive).
    const fakeValue = 'abcdef123456';
    const credentialPair = ['token', fakeValue].join('=');
    fireError(`failed at https://glyphart.example/app.js?x=1#preset=ABCDEF with ${credentialPair}`);
    const text = JSON.stringify(getLogEntries());
    expect(text).not.toContain('preset=ABCDEF');
    expect(text).not.toContain(fakeValue);
    expect(text).toContain('https://glyphart.example/app.js');
  });

  it('suppresses an error that repeats in a loop so the buffer keeps other entries', () => {
    for (let i = 0; i < 100; i++) fireError('loop');
    expect(getLogEntries().filter((e) => e.scope === 'window')).toHaveLength(MAX_REPEATS_PER_ERROR);
  });

  it('ignores resource-style error events without a message', () => {
    window.dispatchEvent(new Event('error'));
    expect(getLogEntries()).toHaveLength(0);
  });

  it('removes its listeners', () => {
    off();
    fireError('after uninstall');
    expect(getLogEntries()).toHaveLength(0);
    off = installGlobalErrorHandlers();
  });

  it('opens no network connection', () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal('fetch', fetchSpy);
    const beacon = vi.fn();
    vi.stubGlobal('navigator', { ...navigator, sendBeacon: beacon });
    fireError('x', new Error('x'));
    fireRejection(new Error('y'));
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(beacon).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe('scrubErrorText', () => {
  it('caps the length', () => {
    expect(scrubErrorText('a'.repeat(1000), 50).length).toBe(51);
  });
});
