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
    version: '5.8.0',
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
    expect(events[0].detail).toEqual({ version: '5.8.0', methods: ['getState', 'exportWebmAlpha'] });
  });

  it('posts the ready message to the parent only with the allowed origins as targetOrigin', () => {
    const parent = { postMessage: vi.fn() };
    vi.spyOn(window, 'parent', 'get').mockReturnValue(parent as unknown as Window);
    prepareAutomationReady();
    signalAutomationReady(fakeApi(), ['https://a.test', 'https://a.test', 'null', 'https://b.test']);
    expect(parent.postMessage.mock.calls).toEqual([
      [{ type: 'glyphart:ready', version: '5.8.0', methods: ['getState', 'exportWebmAlpha'] }, 'https://a.test'],
      [{ type: 'glyphart:ready', version: '5.8.0', methods: ['getState', 'exportWebmAlpha'] }, 'https://b.test'],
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

  it('review #53: only allowed origins take a buffer slot; a call over the cap gets an explicit error', () => {
    prepareAutomationReady();
    const from = (origin: string, id: string, source?: MessageEventSource) =>
      window.dispatchEvent(
        new MessageEvent('message', { data: { type: 'glyphart:call', id, method: 'getState' }, origin, source: source ?? null })
      );
    from('https://evil.test', 'foreign');
    from('null', 'opaque');
    from('', 'empty');
    localStorage.setItem('glyphart.rpcAllowedOrigins', JSON.stringify(['https://partner.test/path', 42]));
    from('https://partner.test', 'opted-in');
    expect(takeBufferedRpcMessages().map((e) => (e.data as { id: string }).id)).toEqual(['opted-in']);
    localStorage.removeItem('glyphart.rpcAllowedOrigins');

    __resetAutomationReadyForTests();
    prepareAutomationReady();
    const replies: Array<[unknown, string]> = [];
    const source = { postMessage: (m: unknown, o: string) => void replies.push([m, o]) } as unknown as MessageEventSource;
    for (let i = 0; i < MAX_BUFFERED_RPC_MESSAGES; i++) from(window.location.origin, `ok${i}`, source);
    expect(replies).toHaveLength(0);
    from(window.location.origin, 'overflow', source);
    expect(replies).toHaveLength(1);
    expect(replies[0][1]).toBe(window.location.origin);
    expect(replies[0][0]).toMatchObject({ type: 'glyphart:result', id: 'overflow', ok: false, error: expect.stringMatching(/^\[RPC_NOT_READY\]/) });
    expect(takeBufferedRpcMessages()).toHaveLength(MAX_BUFFERED_RPC_MESSAGES);
  });

  it('review #53: the relay timeout cancel targets only the export started by that relay call', async () => {
    let running: string | null = null;
    const cancelled: Array<string | undefined> = [];
    const api = {
      ...fakeApi(),
      exportWebmAlpha: () => {
        running = 'exp_first';
        return new Promise(() => {});
      },
      getExportStatus: () => ({ busy: running !== null, running: running ? { exportId: running } : null }),
      cancelExport: (id?: string) => {
        cancelled.push(id);
        return id === running;
      },
    } as unknown as GlyphArtPublicApi;
    window.__GLYPHART__ = api;
    const sent: string[] = [];
    const ws = { send: (m: string) => void sent.push(m) } as unknown as WebSocket;
    void answerRelayCall({ type: 'glyphart:call', id: 'ga_export_1', method: 'exportWebmAlpha', args: [{}] }, ws);
    await Promise.resolve();
    running = 'exp_second'; // the first export ended, someone else started a new one
    await answerRelayCall({ type: 'glyphart:call', id: 'c1', method: 'cancelExport', args: [{ relayCallId: 'ga_export_1' }] }, ws);
    await answerRelayCall({ type: 'glyphart:call', id: 'c2', method: 'cancelExport', args: [{ relayCallId: 'ga_unknown' }] }, ws);
    expect(cancelled).toEqual(['exp_first', 'exp_unknown_relay_call']);
    expect(sent.map((m) => JSON.parse(m) as { id: string; result: unknown }).map((m) => [m.id, m.result])).toEqual([
      ['c1', false],
      ['c2', false],
    ]);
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
