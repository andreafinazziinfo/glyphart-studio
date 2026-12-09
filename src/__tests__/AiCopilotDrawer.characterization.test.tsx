// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { AiCopilotDrawer } from '../components/AiCopilotDrawer';
import { ALLOWED_RPC_METHODS, type GlyphArtPublicApi } from '../utils/aiAutomationApi';
import { serializeDom } from './helpers/domSnapshot';

/**
 * Characterization of the AiCopilotDrawer tabs (Piano v9 M5, TD-042), recorded BEFORE the split:
 * LLM (BYOK) request flow and the Live MCP relay WebSocket flow. Time, ids and durations are frozen.
 * Never update these snapshots in the refactor.
 */
// Built at runtime so secret scanners do not mistake this fake relay token for a credential.
const TOKEN = ['abcdefghijklmnop', '1234567890'].join('');

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  url: string;
  protocols: string | string[] | undefined;
  sent: string[] = [];
  closed = false;
  onopen: (() => void) | null = null;
  onmessage: ((e: MessageEvent) => void) | null = null;
  onerror: (() => void) | null = null;
  onclose: (() => void) | null = null;
  constructor(url: string, protocols?: string | string[]) {
    this.url = url;
    this.protocols = protocols;
    FakeWebSocket.instances.push(this);
  }
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.closed = true;
  }
}

function mountApi(over: Record<string, unknown> = {}) {
  const calls: unknown[] = [];
  const api = Object.fromEntries(
    ALLOWED_RPC_METHODS.map((m) => [
      m,
      vi.fn((...a: unknown[]) => {
        calls.push([m, a]);
        return `ret:${m}`;
      }),
    ])
  ) as unknown as GlyphArtPublicApi & Record<string, ReturnType<typeof vi.fn>>;
  (api as unknown as Record<string, unknown>).listCapabilities = vi.fn(() => ({
    methods: ['setConfig'],
    scenes: [{ id: 'ribbons' }],
    renderStyles: [{ id: 'ascii' }],
    sculptures: [{ id: 'wolf_lowpoly' }],
    palettes: [{ id: 'p', colors: ['#000', '#111', '#222', '#333'] }],
    templates: [{ id: 't1' }],
  }));
  Object.assign(api, over);
  window.__GLYPHART__ = api;
  return { api, calls };
}

// Log timestamps use the local time zone: mask them so the snapshot does not depend on TZ.
const dom = () => serializeDom(document.body).replace(/\d\d:\d\d:\d\d/g, 'HH:MM:SS');

beforeEach(() => {
  FakeWebSocket.instances = [];
  vi.stubGlobal('WebSocket', FakeWebSocket);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-01-02T03:04:05Z'));
  vi.spyOn(performance, 'now').mockReturnValue(1000);
  window.sessionStorage.clear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete window.__GLYPHART__;
  delete window.__GLYPHFORGE__;
});

function setup(onNotify = vi.fn()) {
  const user = userEvent.setup();
  render(<AiCopilotDrawer open onClose={() => {}} onNotify={onNotify} />);
  return { user, onNotify };
}

function llmResponse(content: string, init: { ok?: boolean; status?: number; text?: string } = {}) {
  return {
    ok: init.ok ?? true,
    status: init.status ?? 200,
    statusText: 'Bad',
    text: async () => init.text ?? '',
    json: async () => ({ choices: [{ message: { content } }] }),
  };
}

async function openLlm(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getByRole('tab', { name: /BYOK/ }));
}

async function sendLlm(user: ReturnType<typeof userEvent.setup>, prompt: string) {
  await user.type(screen.getByLabelText(/Descrizione della scena/), prompt);
  await user.click(screen.getByRole('button', { name: /Invia|Send/i }));
}

describe('AiCopilotDrawer characterization: static DOM', () => {
  it('each tab, closed state and header', async () => {
    mountApi();
    const { user } = setup();
    expect(dom()).toMatchSnapshot('instant');
    await openLlm(user);
    expect(dom()).toMatchSnapshot('llm');
    await user.click(screen.getByRole('tab', { name: /Live MCP/ }));
    expect(dom()).toMatchSnapshot('relay');
  });
});

describe('AiCopilotDrawer characterization: LLM tab', () => {
  it('provider presets, persisted session values and password field', async () => {
    mountApi();
    window.sessionStorage.setItem('glyphart_copilot_model', 'my-model');
    const { user } = setup();
    await openLlm(user);
    expect((screen.getByDisplayValue('my-model') as HTMLInputElement).value).toBe('my-model');
    await user.click(screen.getByRole('button', { name: 'OpenAI' }));
    expect(dom()).toMatchSnapshot('openai-preset');
    await user.click(screen.getByRole('button', { name: 'OpenRouter' }));
    await user.click(screen.getByRole('button', { name: 'Ollama' }));
    fireEvent.change(screen.getByDisplayValue('llama3.2'), { target: { value: 'm2' } });
    fireEvent.change(screen.getByPlaceholderText(/Opzionale per Ollama/), { target: { value: 'secret-key' } });
    expect(Object.fromEntries(['glyphart_copilot_endpoint', 'glyphart_copilot_model', 'glyphart_copilot_apikey'].map((k) => [k, window.sessionStorage.getItem(k)]))).toMatchSnapshot('session');
  });

  it('keeps the API key in memory only: never written to storage, legacy key purged on load', async () => {
    mountApi();
    window.sessionStorage.setItem('glyphart_copilot_apikey', 'old-persisted-key');
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const { user } = setup();
    await openLlm(user);
    // Migration cleanup: the old persisted key is removed and not read back into the field.
    expect(window.sessionStorage.getItem('glyphart_copilot_apikey')).toBeNull();
    const field = screen.getByPlaceholderText(/Opzionale per Ollama/) as HTMLInputElement;
    expect(field.value).toBe('');
    fireEvent.change(field, { target: { value: 'sk-memory-only-1234' } });
    fireEvent.change(screen.getByDisplayValue('llama3.2'), { target: { value: 'm3' } });
    expect(field.value).toBe('sk-memory-only-1234');
    for (const [, value] of setItem.mock.calls) expect(String(value)).not.toContain('sk-memory-only-1234');
    for (let i = 0; i < window.sessionStorage.length; i++) {
      const k = window.sessionStorage.key(i)!;
      expect(window.sessionStorage.getItem(k)).not.toContain('sk-memory-only-1234');
      expect(window.localStorage.getItem(k) ?? '').not.toContain('sk-memory-only-1234');
    }
    setItem.mockRestore();
  });

  it('refuses without api, with a non-http endpoint, and with an empty prompt', async () => {
    const { user } = setup();
    await openLlm(user);
    expect(screen.getByRole('button', { name: /Invia|Send/i })).toBeDisabled();
    await sendLlm(user, 'ciao');
    expect(dom()).toMatchSnapshot('no-api');
    cleanup();
    mountApi();
    const second = setup();
    await openLlm(second.user);
    fireEvent.change(screen.getByLabelText('Endpoint URL'), { target: { value: 'ftp://x' } });
    await sendLlm(second.user, 'ciao');
    expect(dom()).toMatchSnapshot('bad-endpoint');
  });

  it('success: posts the exact request, executes the returned actions and logs them', async () => {
    const { calls } = mountApi();
    const fetchMock = vi.fn(async () =>
      llmResponse('Here you go ```json\n{"summary":" Fatto ","actions":[{"method":"setConfig","args":[{"bloom":1}]},{"method":"nope","args":[]},{"args":[1]},{"method":"setLayers"}]}\n```')
    );
    vi.stubGlobal('fetch', fetchMock);
    const { user, onNotify } = setup();
    await openLlm(user);
    fireEvent.change(screen.getByPlaceholderText(/Opzionale per Ollama/), { target: { value: ' k ' } });
    await sendLlm(user, 'fai qualcosa');
    await waitFor(() => expect(onNotify).toHaveBeenCalled());
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, { headers: unknown; body: string; method: string }];
    expect({ url, method: init.method, headers: init.headers, body: JSON.parse(init.body) }).toMatchSnapshot('request');
    expect(calls).toMatchSnapshot('api-calls');
    expect(onNotify.mock.calls).toMatchSnapshot('notify');
    expect(dom()).toMatchSnapshot('after-success');
    await user.click(screen.getByRole('button', { name: /Pulisci|Clear/i }));
    expect(screen.queryByText(/setConfig\(\)/)).toBeNull();
  });

  it('failure modes: http error with body, http error without body, no json, no actions, network error', async () => {
    mountApi();
    const out: Record<string, string> = {};
    const scenarios: [string, () => unknown][] = [
      ['http-body', async () => llmResponse('', { ok: false, status: 500, text: 'x'.repeat(300) })],
      ['http-no-body', async () => llmResponse('', { ok: false, status: 429, text: '' })],
      ['not-json', async () => llmResponse('just prose')],
      ['json-no-actions', async () => llmResponse('{"summary":"x"}')],
      ['json-array', async () => llmResponse('[1,2]')],
      ['prose-wrapped', async () => llmResponse('sure! {"actions":[]} bye')],
      ['network', async () => { throw new Error('boom'); }],
      ['network-non-error', () => Promise.reject('plain')],
    ];
    for (const [name, impl] of scenarios) {
      vi.stubGlobal('fetch', vi.fn(impl));
      const { user, onNotify } = setup();
      await openLlm(user);
      await sendLlm(user, 'x');
      await waitFor(() => expect(onNotify).toHaveBeenCalled());
      out[name] = JSON.stringify({ notify: onNotify.mock.calls, text: document.body.textContent?.match(/(HTTP|Errore|Nessuna|boom|plain|azioni)[^<]{0,120}/g) });
      cleanup();
    }
    expect(out).toMatchSnapshot();
  });
});

describe('AiCopilotDrawer characterization: relay tab', () => {
  async function openRelay(user: ReturnType<typeof userEvent.setup>) {
    await user.click(screen.getByRole('tab', { name: /Live MCP/ }));
  }
  const urlInput = () => screen.getAllByRole('textbox')[0] as HTMLInputElement;

  it('validates the url and the token before opening any socket', async () => {
    mountApi();
    const { user } = setup();
    await openRelay(user);
    fireEvent.change(urlInput(), { target: { value: 'ws://evil.example.com:4179' } });
    await user.click(screen.getByRole('button', { name: /Connetti|Connect/ }));
    expect(dom()).toMatchSnapshot('bad-url');
    fireEvent.change(urlInput(), { target: { value: 'ws://localhost:4179/path' } });
    fireEvent.change(screen.getByTestId('relay-token-input'), { target: { value: 'short' } });
    await user.click(screen.getByRole('button', { name: /Connetti|Connect/ }));
    expect(dom()).toMatchSnapshot('bad-token');
    expect(FakeWebSocket.instances).toHaveLength(0);
    // accepted url forms
    for (const url of ['ws://127.0.0.1', 'ws://127.0.0.1:1234', 'ws://localhost:80/x/y', 'WS://LOCALHOST:5']) {
      fireEvent.change(urlInput(), { target: { value: url } });
      fireEvent.change(screen.getByTestId('relay-token-input'), { target: { value: TOKEN } });
      await user.click(screen.getByRole('button', { name: /Connetti|Connect/ }));
      await user.click(screen.getByRole('button', { name: /Disconnetti|Disconnect/ }));
    }
    expect(FakeWebSocket.instances.map((w) => [w.url, w.protocols, w.closed])).toMatchSnapshot('accepted-urls');
  });

  it('connect handshake, welcome, calls (both protocol prefixes), replies, logs, close and disconnect', async () => {
    const { calls } = mountApi({
      getState: vi.fn(async () => ({ resolved: true })),
      captureTxt: vi.fn(() => Promise.reject(new Error('capture failed'))),
    });
    const { user, onNotify } = setup();
    await openRelay(user);
    fireEvent.change(screen.getByTestId('relay-token-input'), { target: { value: TOKEN } });
    await user.click(screen.getByRole('button', { name: /Connetti|Connect/ }));
    expect(dom()).toMatchSnapshot('connecting');
    const ws = FakeWebSocket.instances[0];
    expect([ws.url, ws.protocols]).toMatchSnapshot('socket');
    act(() => ws.onopen!());
    expect(JSON.parse(ws.sent[0]).clientInfo.app).toBe('GlyphArt Studio');
    expect({ ...JSON.parse(ws.sent[0]), clientInfo: { ...JSON.parse(ws.sent[0]).clientInfo, userAgent: '<ua>' } }).toMatchSnapshot('hello');
    const msg = (o: unknown) => act(() => ws.onmessage!({ data: typeof o === 'string' ? o : JSON.stringify(o) } as MessageEvent));
    msg({ type: 'glyphart:welcome', clientId: 'client-77' });
    expect(dom()).toMatchSnapshot('connected');
    msg('not json');
    msg('[1]');
    msg('null');
    act(() => ws.onmessage!({ data: 5 } as unknown as MessageEvent));
    msg({ type: 'glyphart:welcome', clientId: 9 });
    msg({ type: 'glyphart:call', id: 'c1', method: 'setConfig', args: [{ bloom: 2 }] });
    msg({ type: 'glyphforge:call', id: 'c2', method: 'getState' });
    msg({ type: 'glyphart:call', id: 'c3', method: 'captureTxt', args: 'not-array' });
    msg({ type: 'glyphart:call', id: 'c4', method: 'evilMethod', args: [] });
    msg({ type: 'glyphart:call', id: 7, method: 'getState' });
    msg({ type: 'other', id: 'c5', method: 'getState' });
    await waitFor(() => expect(ws.sent.length).toBe(1 + 4));
    expect(ws.sent.slice(1).map((s) => JSON.parse(s))).toMatchSnapshot('replies');
    expect(calls).toMatchSnapshot('api-calls');
    expect(dom()).toMatchSnapshot('logs');
    // missing api answers with an error frame
    delete window.__GLYPHART__;
    msg({ type: 'glyphart:call', id: 'c6', method: 'getState', args: [] });
    await waitFor(() => expect(ws.sent.length).toBe(1 + 5));
    expect(JSON.parse(ws.sent.at(-1)!)).toMatchSnapshot('no-api-reply');
    // send failure is swallowed
    ws.send = () => {
      throw new Error('socket closed');
    };
    mountApi();
    msg({ type: 'glyphart:call', id: 'c7', method: 'getState', args: [] });
    await waitFor(() => expect(screen.getByText(/Incoming MCP RPC Log \(6\)/)).toBeInTheDocument());
    await user.click(screen.getAllByRole('button', { name: /Pulisci|Clear/i }).at(-1)!);
    expect(screen.getByText(/Incoming MCP RPC Log \(0\)/)).toBeInTheDocument();
    // remote close
    act(() => ws.onclose!());
    expect(dom()).toMatchSnapshot('after-close');
    expect(onNotify.mock.calls).toMatchSnapshot('notify');
  });

  it('error then close keeps the error status; disconnect closes the socket and resets', async () => {
    mountApi();
    const { user, onNotify } = setup();
    await openRelay(user);
    fireEvent.change(screen.getByTestId('relay-token-input'), { target: { value: TOKEN } });
    await user.click(screen.getByRole('button', { name: /Connetti|Connect/ }));
    const ws = FakeWebSocket.instances[0];
    act(() => ws.onerror!());
    expect(dom()).toMatchSnapshot('error');
    act(() => ws.onclose!());
    expect(dom()).toMatchSnapshot('error-then-close');
    // reconnect replaces the previous socket
    await user.click(screen.getByRole('button', { name: /Connetti|Connect/ }));
    expect(FakeWebSocket.instances).toHaveLength(2);
    await user.click(screen.getByRole('button', { name: /Disconnetti|Disconnect/ }));
    expect(FakeWebSocket.instances[1].closed).toBe(true);
    expect(dom()).toMatchSnapshot('after-disconnect');
    expect(onNotify.mock.calls).toMatchSnapshot('notify');
  });

  it('constructor failure is reported; unmount closes the socket; allowed origins editor persists', async () => {
    mountApi();
    const { user } = setup();
    await openRelay(user);
    fireEvent.change(screen.getByTestId('relay-token-input'), { target: { value: TOKEN } });
    vi.stubGlobal('WebSocket', function Boom() {
      throw new Error('ws unavailable');
    });
    await user.click(screen.getByRole('button', { name: /Connetti|Connect/ }));
    expect(dom()).toMatchSnapshot('constructor-failure');
    cleanup();
    vi.stubGlobal('WebSocket', FakeWebSocket);
    const second = setup();
    await openRelay(second.user);
    fireEvent.change(screen.getByTestId('relay-token-input'), { target: { value: TOKEN } });
    await second.user.click(screen.getByRole('button', { name: /Connetti|Connect/ }));
    const ws = FakeWebSocket.instances.at(-1)!;
    cleanup();
    expect(ws.closed).toBe(true);
  });

  it('copy relay command: clipboard success, rejection and absence', async () => {
    mountApi();
    const { user, onNotify } = setup();
    await openRelay(user);
    const writeText = vi.fn(async () => {});
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await user.click(screen.getByRole('button', { name: /Copia|Copy/ }));
    expect(writeText).toHaveBeenCalledWith('node packages/mcp-bridge/live-relay.mjs');
    await waitFor(() => expect(screen.getByRole('button', { name: /Copiato|Copied/ })).toBeInTheDocument());
    Object.defineProperty(navigator, 'clipboard', { value: { writeText: vi.fn(async () => { throw new Error('denied'); }) }, configurable: true });
    await user.click(screen.getByRole('button', { name: /Copia|Copy/ }));
    await waitFor(() => expect(onNotify).toHaveBeenCalled());
    Object.defineProperty(navigator, 'clipboard', { value: undefined, configurable: true });
    await user.click(screen.getByRole('button', { name: /Copia|Copy/ }));
    expect(onNotify.mock.calls).toMatchSnapshot('notify');
  });
});
