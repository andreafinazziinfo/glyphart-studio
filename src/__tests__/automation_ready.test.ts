// @vitest-environment jsdom
/**
 * TD-051: ready signal of the lazily installed automation API (window.__GLYPHART_READY__, the
 * `glyphart:ready` DOM event, the postMessage to the embedding page) and the early-call buffer.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_BUFFERED_RPC_MESSAGES,
  READY_MESSAGE_TYPE,
  __resetAutomationReadyForTests,
  prepareAutomationReady,
  resetAutomationReady,
  signalAutomationReady,
  takeBufferedRpcMessages,
  waitForAutomationApi,
} from '../app/automationReady';
import { answerRelayCall } from '../components/copilot/relayProtocol';
import type { GlyphArtPublicApi } from '../utils/aiAutomationApi';

const fakeApi = (): GlyphArtPublicApi =>
  ({
    version: '5.7.0',
    listCapabilities: () => ({ methods: ['getState', 'exportWebmAlpha'] }),
    getState: () => ({ workspace: 'studio' }),
  }) as unknown as GlyphArtPublicApi;

const post = (data: unknown) => window.dispatchEvent(new MessageEvent('message', { data, origin: window.location.origin }));

beforeEach(() => {
  __resetAutomationReadyForTests();
  delete window.__GLYPHART_READY__;
  delete window.__GLYPHART__;
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  __resetAutomationReadyForTests();
  delete window.__GLYPHART__;
});

describe('automation ready signal (TD-051)', () => {
  it('creates a pending window.__GLYPHART_READY__ that resolves with the API, once, and fires the DOM event', async () => {
    prepareAutomationReady();
    const ready = window.__GLYPHART_READY__;
    expect(ready).toBeInstanceOf(Promise);
    prepareAutomationReady(); // idempotent: same Promise
    expect(window.__GLYPHART_READY__).toBe(ready);

    const events: CustomEvent[] = [];
    window.addEventListener(READY_MESSAGE_TYPE, (e) => events.push(e as CustomEvent));
    const api = fakeApi();
    signalAutomationReady(api, [window.location.origin]);
    await expect(ready).resolves.toBe(api);
    expect(events).toHaveLength(1);
    expect(events[0].detail).toEqual({ version: '5.7.0', methods: ['getState', 'exportWebmAlpha'] });
  });

  it('posts the ready message to the parent only with the allowed origins as targetOrigin', () => {
    const parent = { postMessage: vi.fn() };
    vi.spyOn(window, 'parent', 'get').mockReturnValue(parent as unknown as Window);
    prepareAutomationReady();
    signalAutomationReady(fakeApi(), ['https://a.test', 'https://a.test', 'null', 'https://b.test']);
    expect(parent.postMessage.mock.calls).toEqual([
      [{ type: 'glyphart:ready', version: '5.7.0', methods: ['getState', 'exportWebmAlpha'] }, 'https://a.test'],
      [{ type: 'glyphart:ready', version: '5.7.0', methods: ['getState', 'exportWebmAlpha'] }, 'https://b.test'],
    ]);
  });

  it('buffers early glyphart:call messages (bounded), ignores other messages, and stops when handed over', () => {
    prepareAutomationReady();
    post({ type: 'other' });
    for (let i = 0; i < MAX_BUFFERED_RPC_MESSAGES + 5; i++) post({ type: 'glyphart:call', id: `c${i}`, method: 'getState' });
    const taken = takeBufferedRpcMessages();
    expect(taken).toHaveLength(MAX_BUFFERED_RPC_MESSAGES);
    expect((taken[0].data as { id: string }).id).toBe('c0');
    post({ type: 'glyphart:call', id: 'late', method: 'getState' });
    expect(takeBufferedRpcMessages()).toHaveLength(0);
  });

  it('after uninstall a fresh pending Promise is created; a never-resolved one is kept', async () => {
    prepareAutomationReady();
    const first = window.__GLYPHART_READY__;
    resetAutomationReady(); // still pending: same Promise
    expect(window.__GLYPHART_READY__).toBe(first);
    signalAutomationReady(fakeApi(), []);
    resetAutomationReady();
    expect(window.__GLYPHART_READY__).not.toBe(first);
  });

  it('waitForAutomationApi resolves when the API arrives, or null after the timeout', async () => {
    vi.useFakeTimers();
    prepareAutomationReady();
    const late = waitForAutomationApi(1000);
    const api = fakeApi();
    signalAutomationReady(api, []);
    await expect(late).resolves.toBe(api);

    __resetAutomationReadyForTests();
    prepareAutomationReady();
    const never = waitForAutomationApi(1000);
    await vi.advanceTimersByTimeAsync(1001);
    await expect(never).resolves.toBeNull();
  });

  it('a relay call that arrives before the API is installed waits for it instead of failing', async () => {
    prepareAutomationReady();
    const sent: string[] = [];
    const ws = { send: (m: string) => void sent.push(m) } as unknown as WebSocket;
    const pending = answerRelayCall({ type: 'glyphart:call', id: 'r1', method: 'getState', args: [] }, ws);
    const api = fakeApi();
    window.__GLYPHART__ = api;
    signalAutomationReady(api, []);
    const log = await pending;
    expect(log.ok).toBe(true);
    expect(JSON.parse(sent[0])).toEqual({ type: 'glyphart:result', id: 'r1', ok: true, result: { workspace: 'studio' } });
  });
});
