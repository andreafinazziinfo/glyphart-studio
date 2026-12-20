// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { isRelayRateLimitClose } from '../components/copilot/relayProtocol';
import { useRelayConnection } from '../components/copilot/useRelayConnection';
import { initI18n, t } from '../i18n/i18n';

describe('isRelayRateLimitClose (TD-049 e)', () => {
  it('matches the relay close frame (1008, "rate limit") only', () => {
    expect(isRelayRateLimitClose({ code: 1008, reason: 'rate limit' })).toBe(true);
    expect(isRelayRateLimitClose({ code: 1008, reason: 'Rate Limit exceeded' })).toBe(true);
    expect(isRelayRateLimitClose({ code: 1000, reason: 'rate limit' })).toBe(false);
    expect(isRelayRateLimitClose({ code: 1008, reason: 'origin not allowed' })).toBe(false);
    expect(isRelayRateLimitClose({})).toBe(false);
    expect(isRelayRateLimitClose(undefined)).toBe(false);
  });
});

class FakeSocket {
  static last: FakeSocket | null = null;
  onopen: (() => void) | null = null;
  onclose: ((e: { code: number; reason: string }) => void) | null = null;
  onerror: (() => void) | null = null;
  onmessage: ((e: unknown) => void) | null = null;
  constructor(public url: string) {
    FakeSocket.last = this;
  }
  send() {}
  close() {}
}

describe('useRelayConnection rate-limit close', () => {
  beforeEach(async () => {
    await initI18n();
    vi.stubGlobal('WebSocket', FakeSocket);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows an explicit message instead of a silent disconnect', () => {
    const notify = { current: undefined };
    const { result } = renderHook(() => useRelayConnection(notify));
    act(() => {
      result.current.setRelayToken('a'.repeat(48));
    });
    act(() => {
      result.current.connectRelay();
    });
    const ws = FakeSocket.last!;
    act(() => ws.onopen?.());
    expect(result.current.relayStatus).toBe('connected');
    act(() => ws.onclose?.({ code: 1008, reason: 'rate limit' }));
    expect(result.current.relayStatus).toBe('error');
    expect(result.current.relayError).toBe(t('copilot.relayRateLimited'));
  });

  it('an ordinary close stays a plain disconnect', () => {
    const notify = { current: undefined };
    const { result } = renderHook(() => useRelayConnection(notify));
    act(() => result.current.setRelayToken('a'.repeat(48)));
    act(() => result.current.connectRelay());
    const ws = FakeSocket.last!;
    act(() => ws.onopen?.());
    act(() => ws.onclose?.({ code: 1000, reason: '' }));
    expect(result.current.relayStatus).toBe('disconnected');
    expect(result.current.relayError).toBeNull();
  });
});
