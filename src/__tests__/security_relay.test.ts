/**
 * Security hardening regression tests for the Live MCP relay (live-relay.mjs) and the stdio MCP
 * server (server.mjs). Attack payloads mirror /tmp/sec-audit/relay-test.mjs and mcp-test.sh.
 */
import { describe, expect, it } from 'vitest';

/** Minimal Node typings (the project ships no @types/node). */
type Buf = Uint8Array & {
  toString(enc?: string): string;
  includes(v: Uint8Array | number | string): boolean;
};
const NodeBuffer = (globalThis as unknown as {
  Buffer: { from(v: string | number[]): Buf; concat(l: Buf[]): Buf };
}).Buffer;
const nodeProcess = (globalThis as unknown as {
  process: { platform: string; env: Record<string, string | undefined> };
}).process;

const dynamicImport = async <T>(specifier: string): Promise<T> =>
  (await import(/* @vite-ignore */ specifier)) as T;

interface Relay {
  port: number;
  token: string;
  close: () => Promise<void>;
  getStatus: () => { connectedClients: number };
}
interface RelayModule {
  startLiveRelay: (opts?: Record<string, unknown>) => Promise<Relay>;
  isOriginAllowed: (origin: string, patterns: readonly string[]) => boolean;
  DEFAULT_ALLOWED_ORIGINS: readonly string[];
  readRelayTokenSync: (port: number) => string;
}
interface Sock {
  write: (d: string) => void;
  destroy: () => void;
  on: (ev: string, cb: (d: Buf) => void) => void;
  once: (ev: string, cb: (d?: Buf) => void) => void;
}
interface NetModule {
  connect: (port: number, host: string) => Sock;
}

const loadRelay = () => dynamicImport<RelayModule>('../../packages/mcp-bridge/live-relay.mjs');
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Raw HTTP upgrade request; resolves with the HTTP status line. Keeps the socket open on 101. */
async function rawUpgrade(
  port: number,
  headers: Record<string, string>,
  path = '/'
): Promise<{ status: string; socket: Sock; chunks: Buf[] }> {
  const net = await dynamicImport<NetModule>('node:net');
  const socket = net.connect(port, '127.0.0.1');
  const chunks: Buf[] = [];
  const all: Record<string, string> = {
    Host: `127.0.0.1:${port}`,
    Upgrade: 'websocket',
    Connection: 'Upgrade',
    'Sec-WebSocket-Key': 'dGhlIHNhbXBsZSBub25jZQ==',
    'Sec-WebSocket-Version': '13',
    ...headers,
  };
  const req = `GET ${path} HTTP/1.1\r\n${Object.entries(all).map(([k, v]) => `${k}: ${v}`).join('\r\n')}\r\n\r\n`;
  return new Promise((resolve) => {
    socket.on('error', () => undefined);
    socket.on('data', (d) => {
      chunks.push(d);
      if (chunks.length === 1) resolve({ status: d.toString().split('\r\n')[0], socket, chunks });
    });
    socket.once('close', () => {
      if (chunks.length === 0) resolve({ status: 'CLOSED', socket, chunks });
    });
    socket.write(req);
  });
}

const tokenProto = (t: string) => ({ 'Sec-WebSocket-Protocol': `glyphart-token.${t}` });

function maskedFrame(text: string): string {
  // client->server text frame (masked with zero key keeps payload readable)
  const payload = NodeBuffer.from(text);
  const header = payload.length < 126 ? NodeBuffer.from([0x81, 0x80 | payload.length]) : NodeBuffer.from([0x81, 0x80 | 126, payload.length >> 8, payload.length & 255]);
  return NodeBuffer.concat([header, NodeBuffer.from([0, 0, 0, 0]), payload]).toString('latin1');
}

describe('live relay: Origin / token / Host enforcement', () => {
  it('rejects a cross-origin WebSocket upgrade with 403 even when the token is valid', async () => {
    const { startLiveRelay } = await loadRelay();
    const relay = await startLiveRelay({ port: 0 });
    try {
      const evil = await rawUpgrade(relay.port, { Origin: 'https://evil.example', ...tokenProto(relay.token) });
      expect(evil.status).toContain('403');
      const nullOrigin = await rawUpgrade(relay.port, { Origin: 'null', ...tokenProto(relay.token) });
      expect(nullOrigin.status).toContain('403');
      const lookalike = await rawUpgrade(relay.port, { Origin: 'http://localhost.evil.example:5173', ...tokenProto(relay.token) });
      expect(lookalike.status).toContain('403');
      expect(relay.getStatus().connectedClients).toBe(0);
      for (const r of [evil, nullOrigin, lookalike]) r.socket.destroy();
    } finally {
      await relay.close();
    }
  });

  it('rejects missing / wrong token with 401 and accepts the right one (subprotocol or ?token=)', async () => {
    const { startLiveRelay } = await loadRelay();
    const relay = await startLiveRelay({ port: 0 });
    const origin = { Origin: 'http://localhost:5173' };
    const opened: Sock[] = [];
    try {
      const none = await rawUpgrade(relay.port, origin);
      expect(none.status).toContain('401');
      const wrong = await rawUpgrade(relay.port, { ...origin, ...tokenProto('0'.repeat(48)) });
      expect(wrong.status).toContain('401');
      const wrongQuery = await rawUpgrade(relay.port, origin, '/?token=nope');
      expect(wrongQuery.status).toContain('401');

      const ok = await rawUpgrade(relay.port, { ...origin, ...tokenProto(relay.token) });
      expect(ok.status).toContain('101');
      expect(ok.chunks[0].toString()).toContain(`Sec-WebSocket-Protocol: glyphart-token.${relay.token}`);
      const okQuery = await rawUpgrade(relay.port, origin, `/?token=${relay.token}`);
      expect(okQuery.status).toContain('101');
      opened.push(none.socket, wrong.socket, wrongQuery.socket, ok.socket, okQuery.socket);
      await sleep(50);
      expect(relay.getStatus().connectedClients).toBe(2);
    } finally {
      opened.forEach((s) => s.destroy());
      await relay.close();
    }
  });

  it('rejects DNS-rebinding Host headers', async () => {
    const { startLiveRelay } = await loadRelay();
    const relay = await startLiveRelay({ port: 0 });
    try {
      const res = await fetch(`http://127.0.0.1:${relay.port}/status`, {
        headers: { Authorization: `Bearer ${relay.token}`, Host: 'attacker.example' },
      }).catch(() => null);
      // fetch may forbid overriding Host; fall back to raw socket
      const net = await dynamicImport<NetModule>('node:net');
      const sock = net.connect(relay.port, '127.0.0.1');
      const out = await new Promise<string>((resolve) => {
        sock.on('data', (d) => resolve(d.toString().split('\r\n')[0]));
        sock.write(`GET /status HTTP/1.1\r\nHost: attacker.example\r\nAuthorization: Bearer ${relay.token}\r\nConnection: close\r\n\r\n`);
      });
      sock.destroy();
      expect(out).toContain('403');
      void res;
      const ws = await rawUpgrade(relay.port, { Host: 'attacker.example:4179', ...tokenProto(relay.token) });
      expect(ws.status).toContain('403');
      ws.socket.destroy();
    } finally {
      await relay.close();
    }
  });

  it('origin matcher: default allowlist, port wildcard, exact GitHub Pages origin', async () => {
    const { isOriginAllowed, DEFAULT_ALLOWED_ORIGINS } = await loadRelay();
    const ok = (o: string) => isOriginAllowed(o, DEFAULT_ALLOWED_ORIGINS);
    expect(ok('http://localhost:5173')).toBe(true);
    expect(ok('http://127.0.0.1:4173')).toBe(true);
    expect(ok('https://andreafinazziinfo.github.io')).toBe(true);
    expect(ok('https://localhost:5173')).toBe(false);
    expect(ok('http://localhost.evil.example')).toBe(false);
    expect(ok('https://andreafinazziinfo.github.io.evil.example')).toBe(false);
    expect(ok('https://evil.example')).toBe(false);
    expect(ok('null')).toBe(false);
    expect(ok('')).toBe(false);
    expect(isOriginAllowed('https://custom.example', ['https://custom.example'])).toBe(true);
  });
});

describe('live relay: HTTP surface (/status, /rpc)', () => {
  it('requires the bearer token and never emits a wildcard CORS header', async () => {
    const { startLiveRelay } = await loadRelay();
    const relay = await startLiveRelay({ port: 0 });
    const base = `http://127.0.0.1:${relay.port}`;
    try {
      const noToken = await fetch(`${base}/status`);
      expect(noToken.status).toBe(401);
      expect(noToken.headers.get('access-control-allow-origin')).toBeNull();

      // audit repro: evil origin reads /status
      const evil = await fetch(`${base}/status`, { headers: { Origin: 'https://evil.example', Authorization: `Bearer ${relay.token}` } });
      expect(evil.status).toBe(403);
      expect(evil.headers.get('access-control-allow-origin')).toBeNull();
      const evilBody = await evil.text();
      expect(evilBody).not.toContain('clients');

      const good = await fetch(`${base}/status`, { headers: { Authorization: `Bearer ${relay.token}` } });
      expect(good.status).toBe(200);
      expect(good.headers.get('access-control-allow-origin')).toBeNull(); // no Origin sent -> no CORS

      const allowed = await fetch(`${base}/status`, { headers: { Origin: 'http://localhost:5173', Authorization: `Bearer ${relay.token}` } });
      expect(allowed.status).toBe(200);
      expect(allowed.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
      expect(allowed.headers.get('access-control-allow-origin')).not.toBe('*');

      const pre = await fetch(`${base}/rpc`, { method: 'OPTIONS', headers: { Origin: 'https://evil.example' } });
      expect(pre.status).toBe(403);
      expect(pre.headers.get('access-control-allow-origin')).toBeNull();
      const preOk = await fetch(`${base}/rpc`, { method: 'OPTIONS', headers: { Origin: 'http://127.0.0.1:5173' } });
      expect(preOk.status).toBe(204);
      expect(preOk.headers.get('access-control-allow-origin')).toBe('http://127.0.0.1:5173');
      expect(preOk.headers.get('access-control-allow-headers')).toContain('Authorization');
    } finally {
      await relay.close();
    }
  });

  it('/rpc: text/plain (CORS-simple request) and wrong tokens are rejected; oversize body is refused', async () => {
    const { startLiveRelay } = await loadRelay();
    const relay = await startLiveRelay({ port: 0 });
    const url = `http://127.0.0.1:${relay.port}/rpc`;
    const body = JSON.stringify({ method: 'setGlslShader', args: ['x'] });
    try {
      // audit repro: text/plain cross-origin POST without preflight
      const evil = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain', Origin: 'https://evil.example' }, body });
      expect(evil.status).toBe(403);

      const plain = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'text/plain', Authorization: `Bearer ${relay.token}` }, body });
      expect(plain.status).toBe(415);

      const noAuth = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body });
      expect(noAuth.status).toBe(401);
      const badAuth = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer nope' }, body });
      expect(badAuth.status).toBe(401);

      const huge = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${relay.token}` },
        body: JSON.stringify({ method: 'getState', args: ['x'.repeat(2 * 1024 * 1024)] }),
      }).then((r) => r.status, () => 'reset');
      expect([400, 413, 'reset']).toContain(huge);

      // authenticated JSON with no tab connected -> 503 (not a crash)
      const none = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json; charset=utf-8', Authorization: `Bearer ${relay.token}` }, body: JSON.stringify({ method: 'getState' }) });
      expect(none.status).toBe(503);
    } finally {
      await relay.close();
    }
  });

  it('legit flow: token-authenticated tab + /rpc round-trip; results from another tab are ignored', async () => {
    const { startLiveRelay } = await loadRelay();
    const relay = await startLiveRelay({ port: 0 });
    const auth = { Authorization: `Bearer ${relay.token}`, 'Content-Type': 'application/json' };
    try {
      const ws = new WebSocket(`ws://127.0.0.1:${relay.port}`, [`glyphart-token.${relay.token}`]);
      await new Promise<void>((res, rej) => {
        ws.addEventListener('open', () => res());
        ws.addEventListener('error', () => rej(new Error('ws error')));
      });
      ws.addEventListener('message', (ev) => {
        const m = JSON.parse(String(ev.data)) as { type: string; id: string; method: string };
        if (m.type.endsWith(':call')) ws.send(JSON.stringify({ type: 'glyphforge:result', id: m.id, ok: true, result: { via: m.method } }));
      });
      ws.send(JSON.stringify({ type: 'glyphforge:hello', clientInfo: { app: 'test' } }));
      await sleep(50);
      const r = (await (await fetch(`http://127.0.0.1:${relay.port}/rpc`, { method: 'POST', headers: auth, body: JSON.stringify({ method: 'getState' }) })).json()) as { ok: boolean; result: { via: string } };
      expect(r.ok).toBe(true);
      expect(r.result.via).toBe('getState');
      ws.close();
    } finally {
      await relay.close();
    }

    // forged result from a second (authenticated but different) tab must not resolve the call
    const relay2 = await startLiveRelay({ port: 0 });
    try {
      const a = await rawUpgrade(relay2.port, tokenProto(relay2.token)); // victim tab: never answers
      const b = await rawUpgrade(relay2.port, tokenProto(relay2.token)); // attacker tab
      expect(a.status).toContain('101');
      expect(b.status).toContain('101');
      await sleep(30);
      const pending = fetch(`http://127.0.0.1:${relay2.port}/rpc`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${relay2.token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ method: 'getState', timeoutMs: 600, clientId: 'studio_1' }),
      });
      await sleep(100);
      const callMsg = NodeBuffer.concat(a.chunks).toString('latin1');
      const id = /"id":"(ga_[^"]+)"/.exec(callMsg)?.[1];
      expect(id).toBeTruthy();
      b.socket.write(maskedFrame(JSON.stringify({ type: 'glyphforge:result', id, ok: true, result: { forged: true } })));
      const res = await pending;
      const json = (await res.json()) as { ok: boolean; result?: unknown };
      expect(json.result).toBeUndefined();
      expect(res.status).toBe(504);
      a.socket.destroy();
      b.socket.destroy();
    } finally {
      await relay2.close();
    }
  });
});

describe('live relay: resource limits', () => {
  it('caps simultaneous Studio tabs (503 beyond maxClients; default cap is 4)', async () => {
    const { startLiveRelay } = await loadRelay();
    const relay = await startLiveRelay({ port: 0 });
    const socks: Sock[] = [];
    try {
      // audit repro: 500 unauthenticated connections must not register
      for (let i = 0; i < 20; i++) socks.push((await rawUpgrade(relay.port, {})).socket);
      expect(relay.getStatus().connectedClients).toBe(0);

      const statuses: string[] = [];
      for (let i = 0; i < 6; i++) {
        const r = await rawUpgrade(relay.port, tokenProto(relay.token));
        statuses.push(r.status);
        socks.push(r.socket);
      }
      expect(statuses.filter((s) => s.includes('101'))).toHaveLength(4);
      expect(statuses.filter((s) => s.includes('503'))).toHaveLength(2);
      await sleep(30);
      expect(relay.getStatus().connectedClients).toBe(4);
    } finally {
      socks.forEach((s) => s.destroy());
      await relay.close();
    }
  });

  it('drops connections that exceed the pre-hello frame limit or the message rate limit', async () => {
    const { startLiveRelay } = await loadRelay();
    const relay = await startLiveRelay({ port: 0, rateLimitPerSec: 10 });
    try {
      // oversize frame before hello (header declares 1 MB)
      const big = await rawUpgrade(relay.port, tokenProto(relay.token));
      expect(big.status).toContain('101');
      const hdr = NodeBuffer.from([0x81, 0x80 | 127, 0, 0, 0, 0, 0, 0x10, 0, 0, 0, 0, 0, 0]);
      big.socket.write(hdr.toString('latin1'));
      await sleep(100);
      expect(relay.getStatus().connectedClients).toBe(0);
      big.socket.destroy();

      const flood = await rawUpgrade(relay.port, tokenProto(relay.token));
      expect(flood.status).toContain('101');
      for (let i = 0; i < 40; i++) flood.socket.write(maskedFrame('{"type":"x"}'));
      await sleep(150);
      expect(relay.getStatus().connectedClients).toBe(0);
      flood.socket.destroy();
    } finally {
      await relay.close();
    }
  });

  it('heartbeat: pings idle tabs and evicts ones that never answer', async () => {
    const { startLiveRelay } = await loadRelay();
    const relay = await startLiveRelay({ port: 0, heartbeatMs: 40 });
    try {
      const r = await rawUpgrade(relay.port, tokenProto(relay.token));
      expect(relay.getStatus().connectedClients).toBe(1);
      await sleep(250);
      // a ping frame (0x89 0x00) was sent, and the silent client was dropped
      expect(NodeBuffer.concat(r.chunks).includes(NodeBuffer.from([0x89, 0x00]))).toBe(true);
      expect(relay.getStatus().connectedClients).toBe(0);
      r.socket.destroy();
    } finally {
      await relay.close();
    }
  });
});

describe('token distribution to the MCP server', () => {
  it('writes the token file with mode 0600 and server-side reader picks it up; file removed on close', async () => {
    const fs = await dynamicImport<{
      mkdtempSync: (p: string) => string;
      statSync: (p: string) => { mode: number };
      existsSync: (p: string) => boolean;
      readFileSync: (p: string, e: string) => string;
      rmSync: (p: string, o: object) => void;
    }>('node:fs');
    const os = await dynamicImport<{ tmpdir: () => string }>('node:os');
    const dir = fs.mkdtempSync(`${os.tmpdir()}/glyphart-tok-`);
    const file = `${dir}/sub/relay.token`;
    const { startLiveRelay, readRelayTokenSync } = await loadRelay();
    const relay = await startLiveRelay({ port: 0, tokenFile: file });
    try {
      expect(fs.readFileSync(file, 'utf8').trim()).toBe(relay.token);
      expect(relay.token).toMatch(/^[0-9a-f]{48}$/);
      if (nodeProcess.platform !== 'win32') expect(fs.statSync(file).mode & 0o777).toBe(0o600);
      nodeProcess.env.GLYPHART_RELAY_TOKEN_FILE = file;
      expect(readRelayTokenSync(relay.port)).toBe(relay.token);
      nodeProcess.env.GLYPHART_RELAY_TOKEN = 'envtoken-envtoken-1234';
      expect(readRelayTokenSync(relay.port)).toBe('envtoken-envtoken-1234');
    } finally {
      delete nodeProcess.env.GLYPHART_RELAY_TOKEN;
      delete nodeProcess.env.GLYPHART_RELAY_TOKEN_FILE;
      await relay.close();
      expect(fs.existsSync(file)).toBe(false);
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });

  it('two relay starts never share a token; weak tokens are refused', async () => {
    const { startLiveRelay } = await loadRelay();
    const a = await startLiveRelay({ port: 0 });
    const b = await startLiveRelay({ port: 0 });
    try {
      expect(a.token).not.toBe(b.token);
    } finally {
      await a.close();
      await b.close();
    }
    await expect(startLiveRelay({ port: 0, token: 'short' })).rejects.toThrow(/token/i);
  });

  it('server.mjs live_studio_status / live_studio_call authenticate against the relay via GLYPHART_RELAY_TOKEN', async () => {
    const { startLiveRelay } = await loadRelay();
    const relay = await startLiveRelay({ port: 0 });
    try {
      const run = async (token: string) =>
        runMcpServer(
          [
            { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'live_studio_status', arguments: { port: relay.port } } },
          ],
          { GLYPHART_RELAY_TOKEN: token, GLYPHART_RELAY_TOKEN_FILE: '/nonexistent/none.token' },
          { waitFor: [1] }
        );
      const pick = (ls: Array<Record<string, unknown>>) => JSON.stringify(ls.find((l) => l.id === 1));
      const good = await run(relay.token);
      expect(pick(good)).toContain('\\"running\\": true');
      expect(pick(good)).not.toContain('rejected');
      const bad = await run('x'.repeat(40));
      expect(pick(bad)).toContain('rejected the request');
    } finally {
      await relay.close();
    }
  });
});

// ---------------------------------------------------------------------------------------------
// server.mjs robustness (audit mcp-test.sh)
// ---------------------------------------------------------------------------------------------
interface ChildLike {
  stdin: { write: (d: string | Buf) => boolean; end: () => void } | null;
  stdout: { on: (e: string, cb: (d: Buf) => void) => void } | null;
  on: (e: string, cb: (code: number | null) => void) => void;
  kill: () => void;
}
interface CpModule {
  spawn: (cmd: string, args: string[], o: object) => ChildLike;
}

async function runMcpServer(
  messages: unknown[] | string,
  env: Record<string, string> = {},
  opts: { timeoutMs?: number; waitFor?: Array<string | number> } = {}
): Promise<Array<Record<string, unknown>>> {
  const cp = await dynamicImport<CpModule>('node:child_process');
  const serverPath = decodeURIComponent(new URL('../../packages/mcp-bridge/server.mjs', import.meta.url).pathname);
  const child = cp.spawn('node', [serverPath], { stdio: ['pipe', 'pipe', 'ignore'], env: { ...nodeProcess.env, ...env } });
  let out = '';
  child.stdout?.on('data', (d) => (out += d.toString()));
  const exited = new Promise<number | null>((resolve) => child.on('exit', resolve));
  const input = typeof messages === 'string' ? messages : messages.map((m) => JSON.stringify(m)).join('\n') + '\n';
  child.stdin?.write(input);
  // follow with a canary request: the server must still answer after the hostile input
  child.stdin?.write(JSON.stringify({ jsonrpc: '2.0', id: 'canary', method: 'tools/list' }) + '\n');
  const deadline = Date.now() + (opts.timeoutMs ?? 8000);
  const wanted = ['canary', ...(opts.waitFor ?? [])];
  const answered = () =>
    wanted.every((id) => out.split('\n').some((l) => l.includes(`"id":${JSON.stringify(id)}`)));
  while (!answered() && Date.now() < deadline) await sleep(25);
  const stillAlive = await Promise.race([exited.then(() => false), sleep(50).then(() => true)]);
  child.stdin?.end();
  child.kill();
  const lines = out.split('\n').filter(Boolean).map((l) => JSON.parse(l) as Record<string, unknown>);
  (lines as unknown as { alive: boolean }).alive = stillAlive;
  return lines;
}

describe('server.mjs robustness against hostile stdio input', () => {
  it('survives 42, null, [], strings, params=null, __proto__ tool name — and keeps answering', async () => {
    const lines = await runMcpServer(
      '42\nnull\n[]\n"str"\ntrue\n{bad\n{"jsonrpc":"2.0","id":1,"method":"tools/call","params":null}\n{"jsonrpc":"2.0","id":2,"method":"tools/call","params":42}\n{"jsonrpc":"2.0","id":3,"method":"tools/call","params":{"name":"__proto__","arguments":"x"}}\n'
    );
    expect((lines as unknown as { alive: boolean }).alive).toBe(true);
    const canary = lines.find((l) => l.id === 'canary');
    expect(canary).toBeTruthy();
    expect((canary?.result as { tools: unknown[] }).tools.length).toBeGreaterThan(5);
    // every hostile line got a JSON-RPC error with a legal id (never an exception / crash)
    const errors = lines.filter((l) => l.error);
    expect(errors.length).toBeGreaterThanOrEqual(6);
    for (const e of lines) expect(['string', 'number', 'object']).toContain(typeof e.id);
    expect(errors.some((e) => (e.error as { code: number }).code === -32600)).toBe(true);
    expect(errors.some((e) => (e.error as { code: number }).code === -32700)).toBe(true);
  });

  it('rejects an oversized Content-Length frame and an endless line without dying (cap 8 MB)', async () => {
    const huge = 'x'.repeat(9 * 1024 * 1024);
    const lines = await runMcpServer(`Content-Length: 999999999999\r\n\r\n` + '{"jsonrpc":"2.0"}\n' + huge + '\n', {}, { timeoutMs: 15000 });
    expect((lines as unknown as { alive: boolean }).alive).toBe(true);
    expect(lines.some((l) => (l.error as { message?: string } | undefined)?.message?.includes('exceeds'))).toBe(true);
    expect(lines.find((l) => l.id === 'canary')).toBeTruthy();
  }, 30000);

  it('a normal request still works (regression)', async () => {
    const lines = await runMcpServer([{ jsonrpc: '2.0', id: 7, method: 'tools/list' }]);
    expect((lines.find((l) => l.id === 7)?.result as { tools: unknown[] }).tools.length).toBeGreaterThan(5);
  });
});
