/**
 * Live relay idempotency (Piano v9 M8): declared per-method semantics and POST /rpc `requestId`
 * de-duplication inside the idempotency window.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

const dynamicImport = async <T>(specifier: string): Promise<T> =>
  (await import(/* @vite-ignore */ specifier)) as T;

interface Relay {
  port: number;
  server: { getConnections: (cb: (err: Error | null, count: number) => void) => void };
  token: string;
  close: () => Promise<void>;
  getStatus: () => {
    methodSemantics: Record<string, string>;
    idempotency: { windowMs: number; maxEntries: number; entries: number };
  };
}
interface RelayModule {
  startLiveRelay: (opts?: Record<string, unknown>) => Promise<Relay>;
  ALLOWED_LIVE_METHODS: readonly string[];
  LIVE_METHOD_SEMANTICS: Readonly<Record<string, string>>;
}

const loadRelay = () => dynamicImport<RelayModule>('../../packages/mcp-bridge/live-relay.mjs');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface FakeTab {
  calls: Array<{ method: string; args: unknown[] }>;
  close: () => void;
}

interface TabOpts {
  delayMs?: number;
  silent?: boolean;
  /** Disconnects as soon as a call arrives (tab reload / crash mid-call). */
  closeOnCall?: boolean;
}

/** Authenticated fake Studio tab; `delayMs` delays each answer, `silent` never answers. */
async function connectTab(relay: Relay, opts: TabOpts = {}): Promise<FakeTab> {
  const ws = new WebSocket(`ws://127.0.0.1:${relay.port}`, [`glyphart-token.${relay.token}`]);
  await new Promise<void>((res, rej) => {
    ws.addEventListener('open', () => res());
    ws.addEventListener('error', () => rej(new Error('ws error')));
  });
  const calls: FakeTab['calls'] = [];
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(String(ev.data)) as { type: string; id: string; method: string; args: unknown[] };
    if (!m.type.endsWith(':call')) return;
    calls.push({ method: m.method, args: m.args });
    if (opts.closeOnCall) {
      ws.close();
      return;
    }
    if (opts.silent) return;
    const reply = () =>
      ws.send(JSON.stringify({ type: 'glyphart:result', id: m.id, ok: true, result: { n: calls.length } }));
    if (opts.delayMs) setTimeout(reply, opts.delayMs);
    else reply();
  });
  ws.send(JSON.stringify({ type: 'glyphart:hello', clientInfo: { app: 'test' } }));
  await sleep(50);
  return { calls, close: () => ws.close() };
}

async function rpc(
  relay: Relay,
  body: Record<string, unknown>,
  headers: Record<string, string> = {}
): Promise<{ status: number; replayedHeader: string | null; json: Record<string, unknown> }> {
  const res = await fetch(`http://127.0.0.1:${relay.port}/rpc`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${relay.token}`, 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  return {
    status: res.status,
    replayedHeader: res.headers.get('idempotent-replayed'),
    json: (await res.json()) as Record<string, unknown>,
  };
}

const cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

async function setup(relayOpts: Record<string, unknown> = {}, tabOpts: TabOpts = {}) {
  const { startLiveRelay } = await loadRelay();
  const relay = await startLiveRelay({ port: 0, ...relayOpts });
  cleanups.push(() => relay.close());
  const tab = await connectTab(relay, tabOpts);
  cleanups.push(() => tab.close());
  return { relay, tab };
}

describe('live relay: declared method semantics', () => {
  it('declares read / idempotent / non-idempotent for every allowlisted method and exposes it on /status', async () => {
    const { ALLOWED_LIVE_METHODS, LIVE_METHOD_SEMANTICS } = await loadRelay();
    expect(Object.keys(LIVE_METHOD_SEMANTICS).sort()).toEqual([...ALLOWED_LIVE_METHODS].sort());
    for (const m of ALLOWED_LIVE_METHODS) {
      expect(['read', 'idempotent', 'non-idempotent']).toContain(LIVE_METHOD_SEMANTICS[m]);
    }
    expect(LIVE_METHOD_SEMANTICS.add3DObject).toBe('non-idempotent');
    expect(LIVE_METHOD_SEMANTICS.extrudeSvg).toBe('non-idempotent');
    expect(LIVE_METHOD_SEMANTICS.getState).toBe('read');
    expect(LIVE_METHOD_SEMANTICS.setConfig).toBe('idempotent');

    const { relay } = await setup();
    const status = relay.getStatus();
    expect(status.methodSemantics).toEqual(LIVE_METHOD_SEMANTICS);
    expect(status.idempotency.windowMs).toBe(600000);
  });
});

describe('live relay: requestId de-duplication', () => {
  it('a retried mutating call with the same requestId is dispatched once and replayed', async () => {
    const { relay, tab } = await setup();
    const body = { method: 'add3DObject', args: [{ kind: 'torus' }], requestId: 'req-0001-abc' };
    const first = await rpc(relay, body);
    const second = await rpc(relay, body);
    expect(first.status).toBe(200);
    expect(first.json.replayed).toBeUndefined();
    expect(first.json.semantics).toBe('non-idempotent');
    expect(second.status).toBe(200);
    expect(second.json.replayed).toBe(true);
    expect(second.replayedHeader).toBe('true');
    expect(second.json.result).toEqual(first.json.result);
    expect(tab.calls).toHaveLength(1);
  });

  it('accepts the key from the Idempotency-Key header too', async () => {
    const { relay, tab } = await setup();
    const body = { method: 'extrudeSvg', args: ['logo', '<svg/>'] };
    await rpc(relay, body, { 'Idempotency-Key': 'hdr-key-0001' });
    const again = await rpc(relay, body, { 'Idempotency-Key': 'hdr-key-0001' });
    expect(again.json.replayed).toBe(true);
    expect(tab.calls).toHaveLength(1);
  });

  it('concurrent duplicates share the in-flight call', async () => {
    const { relay, tab } = await setup({}, { delayMs: 150 });
    const body = { method: 'add3DObject', args: [{}], requestId: 'concurrent-01' };
    const [a, b] = await Promise.all([rpc(relay, body), rpc(relay, body)]);
    expect(a.status).toBe(200);
    expect(b.status).toBe(200);
    expect(tab.calls).toHaveLength(1);
    expect([a.json.replayed, b.json.replayed].filter(Boolean)).toHaveLength(1);
  });

  it('without requestId every call is dispatched (backward compatible)', async () => {
    const { relay, tab } = await setup();
    await rpc(relay, { method: 'add3DObject', args: [{}] });
    await rpc(relay, { method: 'add3DObject', args: [{}] });
    expect(tab.calls).toHaveLength(2);
  });

  it('read methods are never cached, even with a requestId', async () => {
    const { relay, tab } = await setup();
    await rpc(relay, { method: 'getState', requestId: 'read-req-01' });
    const again = await rpc(relay, { method: 'getState', requestId: 'read-req-01' });
    expect(again.json.replayed).toBeUndefined();
    expect(tab.calls).toHaveLength(2);
  });

  it('reusing a requestId with different arguments is a 409 and is not dispatched', async () => {
    const { relay, tab } = await setup();
    await rpc(relay, { method: 'setConfig', args: [{ cellSize: 8 }], requestId: 'conflict-01' });
    const clash = await rpc(relay, { method: 'setConfig', args: [{ cellSize: 9 }], requestId: 'conflict-01' });
    expect(clash.status).toBe(409);
    expect(clash.json.ok).toBe(false);
    expect(tab.calls).toHaveLength(1);
  });

  it('rejects malformed requestIds with 400 before dispatching', async () => {
    const { relay, tab } = await setup();
    for (const requestId of ['short', 'x'.repeat(129), 'has space 123', 42, '<script>1234']) {
      const r = await rpc(relay, { method: 'setConfig', args: [{}], requestId });
      expect(r.status).toBe(400);
    }
    expect(tab.calls).toHaveLength(0);
  });

  it('entries expire after the window, counted from completion, never while in flight', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    cleanups.push(() => {
      vi.useRealTimers();
    });
    const { relay, tab } = await setup({ idempotencyWindowMs: 30000 }, { delayMs: 300 });
    const body = { method: 'add3DObject', args: [{}], requestId: 'expiring-01' };
    const first = rpc(relay, body);
    await sleep(100);
    vi.setSystemTime(Date.now() + 60 * 60 * 1000); // an hour passes while the call is in flight
    const concurrent = await rpc(relay, body);
    await first;
    expect(concurrent.json.replayed).toBe(true);
    expect(tab.calls).toHaveLength(1);
    vi.setSystemTime(Date.now() + 29000); // still inside the window counted from completion
    expect((await rpc(relay, body)).json.replayed).toBe(true);
    vi.setSystemTime(Date.now() + 2000);
    const later = await rpc(relay, body);
    expect(later.json.replayed).toBeUndefined();
    expect(tab.calls).toHaveLength(2);
  });

  it('refuses windows shorter than the longest call timeout (falls back to the default)', async () => {
    const { relay } = await setup({ idempotencyWindowMs: 1000 });
    expect(relay.getStatus().idempotency.windowMs).toBe(600000);
  });

  it('a tab that disconnects mid-call (502) leaves a non-idempotent id as outcomeUnknown: never re-sent', async () => {
    const { relay, tab } = await setup({}, { closeOnCall: true });
    const body = { method: 'add3DObject', args: [{}], requestId: 'disconnect-01' };
    const first = await rpc(relay, body);
    expect(first.status).toBe(502);
    expect(first.json.retrySafe).toBe(false);
    expect(tab.calls).toHaveLength(1);
    const reloaded = await connectTab(relay);
    cleanups.push(() => reloaded.close());
    const retry = await rpc(relay, body);
    expect(retry.status).toBe(502);
    expect(retry.json.outcomeUnknown).toBe(true);
    expect(retry.json.replayed).toBe(true);
    expect(reloaded.calls).toHaveLength(0);
  });

  it('a tab that disconnects mid-call during an idempotent method is retried for real', async () => {
    const { relay } = await setup({}, { closeOnCall: true });
    const body = { method: 'setConfig', args: [{ cellSize: 8 }], requestId: 'disconnect-02' };
    expect((await rpc(relay, body)).json.retrySafe).toBe(true);
    const reloaded = await connectTab(relay);
    cleanups.push(() => reloaded.close());
    expect((await rpc(relay, body)).status).toBe(200);
    expect(reloaded.calls).toHaveLength(1);
  });

  it('an applied id is replayed even while no tab is connected (tab reloading)', async () => {
    const { relay, tab } = await setup();
    const body = { method: 'add3DObject', args: [{}], requestId: 'reloading-01' };
    expect((await rpc(relay, body)).status).toBe(200);
    tab.close();
    await sleep(100);
    const retry = await rpc(relay, body);
    expect(retry.status).toBe(200);
    expect(retry.json.replayed).toBe(true);
    const fresh = await rpc(relay, { ...body, requestId: 'reloading-02' });
    expect(fresh.status).toBe(503);
    expect(fresh.json).toMatchObject({ semantics: 'non-idempotent', retrySafe: true });
  });

  it('the fingerprint ignores object key order', async () => {
    const { relay, tab } = await setup();
    await rpc(relay, { method: 'setConfig', args: [{ cellSize: 8, overlay: { a: 1, b: 2 } }], requestId: 'order-0001' });
    const again = await rpc(relay, { method: 'setConfig', args: [{ overlay: { b: 2, a: 1 }, cellSize: 8 }], requestId: 'order-0001' });
    expect(again.status).toBe(200);
    expect(again.json.replayed).toBe(true);
    expect(tab.calls).toHaveLength(1);
  });

  it('a timed-out non-idempotent call keeps its id (outcome unknown): the retry is not re-sent', async () => {
    const { relay, tab } = await setup({}, { silent: true });
    const body = { method: 'add3DObject', args: [{}], requestId: 'timeout-01', timeoutMs: 500 };
    const first = await rpc(relay, body);
    expect(first.status).toBe(504);
    expect(first.json.retrySafe).toBe(false);
    const retry = await rpc(relay, body);
    expect(retry.status).toBe(504);
    expect(retry.json.outcomeUnknown).toBe(true);
    expect(retry.json.replayed).toBe(true);
    expect(tab.calls).toHaveLength(1);
  });

  it('a timed-out idempotent call is retried for real (safe to repeat)', async () => {
    const { relay, tab } = await setup({}, { silent: true });
    const body = { method: 'setConfig', args: [{ cellSize: 8 }], requestId: 'timeout-02', timeoutMs: 500 };
    const first = await rpc(relay, body);
    expect(first.status).toBe(504);
    expect(first.json.retrySafe).toBe(true);
    await rpc(relay, body);
    expect(tab.calls).toHaveLength(2);
  });

  it('no tab connected: 503 and nothing remembered', async () => {
    const { startLiveRelay } = await loadRelay();
    const relay = await startLiveRelay({ port: 0 });
    cleanups.push(() => relay.close());
    const body = { method: 'add3DObject', args: [{}], requestId: 'no-tab-0001' };
    expect((await rpc(relay, body)).status).toBe(503);
    const tab = await connectTab(relay);
    cleanups.push(() => tab.close());
    const r = await rpc(relay, body);
    expect(r.status).toBe(200);
    expect(r.json.replayed).toBeUndefined();
    expect(tab.calls).toHaveLength(1);
  });

  it('CORS preflight allows the Idempotency-Key header for allowlisted origins', async () => {
    const { relay } = await setup();
    const res = await fetch(`http://127.0.0.1:${relay.port}/rpc`, {
      method: 'OPTIONS',
      headers: { Origin: 'http://localhost:5173', 'Access-Control-Request-Method': 'POST' },
    });
    expect(res.headers.get('access-control-allow-headers')).toContain('Idempotency-Key');
  });
});

describe('live relay: idempotency cache bounds', () => {
  it('keeps exactly 256 completed ids (oldest evicted first)', async () => {
    // the fake tab answers ~260 calls quickly: lift the per-connection rate limit for this test
    const { relay, tab } = await setup({ rateLimitPerSec: 100000 });
    for (let i = 0; i < 257; i++) {
      await rpc(relay, { method: 'setWorkspace', args: ['studio'], requestId: `bulk-${String(i).padStart(4, '0')}` });
    }
    expect(tab.calls).toHaveLength(257);
    expect(relay.getStatus().idempotency).toMatchObject({ maxEntries: 256, entries: 256 });
    // the 256 newest are remembered, the first one was evicted
    expect((await rpc(relay, { method: 'setWorkspace', args: ['studio'], requestId: 'bulk-0001' })).json.replayed).toBe(true);
    expect((await rpc(relay, { method: 'setWorkspace', args: ['studio'], requestId: 'bulk-0000' })).json.replayed).toBeUndefined();
    expect(tab.calls).toHaveLength(258);
  });

  it('never evicts an id whose call is still in flight', async () => {
    const { startLiveRelay } = await loadRelay();
    const relay = await startLiveRelay({ port: 0, rateLimitPerSec: 100000 });
    cleanups.push(() => relay.close());
    const stuck = await connectTab(relay, { silent: true }); // studio_1: never answers
    const fast = await connectTab(relay); // studio_2
    cleanups.push(() => stuck.close(), () => fast.close());
    const slow = { method: 'add3DObject', args: [{}], requestId: 'inflight-0001', clientId: 'studio_1', timeoutMs: 6000 };
    const first = rpc(relay, slow);
    await sleep(50);
    // bounded concurrency (32 requests in flight + 2 tabs + the stuck call, under the 64-socket cap)
    for (let batch = 0; batch < 8; batch++) {
      await Promise.all(
        Array.from({ length: 32 }, (_, i) =>
          rpc(relay, {
            method: 'setWorkspace',
            args: ['studio'],
            clientId: 'studio_2',
            requestId: `flood-${String(batch * 32 + i).padStart(4, '0')}`,
          })
        )
      );
    }
    expect(fast.calls).toHaveLength(256);
    expect(relay.getStatus().idempotency.entries).toBe(256); // 255 completed + the one in flight
    const retry = await rpc(relay, slow);
    expect((await first).status).toBe(504);
    expect(retry.json.replayed).toBe(true);
    expect(stuck.calls).toHaveLength(1);
  });
});

describe('live relay: connection slots under a burst', () => {
  const openConnections = (relay: Relay) =>
    new Promise<number>((resolve, reject) => relay.server.getConnections((err, n) => (err ? reject(err) : resolve(n))));

  it('closes HTTP sockets after each answer, so pooled keep-alive sockets never fill the 64-connection cap', async () => {
    // Root cause of a Node 24 CI failure: server.maxConnections counts idle keep-alive sockets, and
    // undici's pool kept opening new ones across bursts until the relay reset new connections.
    const { relay, tab } = await setup({ rateLimitPerSec: 100000 });
    for (let batch = 0; batch < 8; batch++) {
      const res = await Promise.all(
        Array.from({ length: 40 }, () => rpc(relay, { method: 'getState' }))
      );
      expect(res.every((r) => r.status === 200)).toBe(true);
    }
    expect(tab.calls).toHaveLength(320);
    // only the Studio WebSocket stays open (closing sockets may take a tick)
    await expect.poll(() => openConnections(relay), { timeout: 2000 }).toBeLessThanOrEqual(1);
  });
});
