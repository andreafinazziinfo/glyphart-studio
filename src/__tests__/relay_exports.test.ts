/**
 * Live relay + MCP server for the API 5.7.0 exports (Piano v9 N4): declared semantics, the longer
 * export timeout with a best-effort cancelExport, outcomeUnknown for a timed-out export with a
 * requestId, export-sized chunks through the WebSocket, and the `live_studio_export` MCP tool.
 */
import { afterEach, describe, expect, it } from 'vitest';

const dynamicImport = async <T>(specifier: string): Promise<T> =>
  (await import(/* @vite-ignore */ specifier)) as T;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Minimal Node typings (the project ships no @types/node). */
interface NodeBuf extends Uint8Array {
  toString(enc?: string): string;
  equals(other: Uint8Array): boolean;
}
const NodeBuffer = (globalThis as unknown as {
  Buffer: { from(v: Uint8Array | string, enc?: string): NodeBuf };
}).Buffer;
const nodeProcess = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process;

interface Relay {
  port: number;
  token: string;
  close: () => Promise<void>;
  getStatus: () => {
    methodSemantics: Record<string, string>;
    callTimeouts: { maxMs: number; exportMethods: string[]; exportMaxMs: number };
  };
}
interface RelayModule {
  startLiveRelay: (opts?: Record<string, unknown>) => Promise<Relay>;
  ALLOWED_LIVE_METHODS: readonly string[];
  LIVE_METHOD_SEMANTICS: Readonly<Record<string, string>>;
  LIVE_EXPORT_METHODS: readonly string[];
}
const loadRelay = () => dynamicImport<RelayModule>('../../packages/mcp-bridge/live-relay.mjs');

type Call = { id: string; method: string; args: unknown[] };
type Answer = { ok: boolean; result?: unknown; error?: string } | null;

/** Authenticated fake Studio tab; `answer` returns the reply (null = never answer). */
async function connectTab(relay: Relay, answer: (c: Call) => Answer) {
  const ws = new WebSocket(`ws://127.0.0.1:${relay.port}`, [`glyphart-token.${relay.token}`]);
  await new Promise<void>((res, rej) => {
    ws.addEventListener('open', () => res());
    ws.addEventListener('error', () => rej(new Error('ws error')));
  });
  const calls: Call[] = [];
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(String(ev.data)) as Call & { type: string };
    if (!m.type.endsWith(':call')) return;
    calls.push({ id: m.id, method: m.method, args: m.args });
    const a = answer(m);
    if (a) ws.send(JSON.stringify({ type: 'glyphart:result', id: m.id, ...a }));
  });
  ws.send(JSON.stringify({ type: 'glyphart:hello', clientInfo: { app: 'test' } }));
  await sleep(50);
  return { calls, close: () => ws.close() };
}

async function rpc(relay: Relay, body: Record<string, unknown>) {
  const res = await fetch(`http://127.0.0.1:${relay.port}/rpc`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${relay.token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return { status: res.status, json: (await res.json()) as Record<string, unknown> };
}

const cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

async function setup(answer: (c: Call) => Answer) {
  const { startLiveRelay } = await loadRelay();
  const relay = await startLiveRelay({ port: 0 });
  cleanups.push(() => relay.close());
  const tab = await connectTab(relay, answer);
  cleanups.push(() => tab.close());
  return { relay, tab };
}

describe('live relay: export methods (API 5.7.0)', () => {
  it('allowlists the 7 new methods with declared semantics and advertises the export timeout on /status', async () => {
    const { ALLOWED_LIVE_METHODS, LIVE_METHOD_SEMANTICS, LIVE_EXPORT_METHODS } = await loadRelay();
    expect(ALLOWED_LIVE_METHODS).toHaveLength(25);
    expect(LIVE_EXPORT_METHODS).toEqual(['exportMp4', 'exportWebmAlpha', 'exportPngSequence']);
    for (const m of LIVE_EXPORT_METHODS) expect(LIVE_METHOD_SEMANTICS[m]).toBe('non-idempotent');
    expect(LIVE_METHOD_SEMANTICS.readExportChunk).toBe('read');
    expect(LIVE_METHOD_SEMANTICS.getExportStatus).toBe('read');
    expect(LIVE_METHOD_SEMANTICS.cancelExport).toBe('idempotent');
    expect(LIVE_METHOD_SEMANTICS.releaseExport).toBe('idempotent');
    const { relay } = await setup(() => ({ ok: true, result: true }));
    expect(relay.getStatus().callTimeouts).toMatchObject({ maxMs: 30000, exportMaxMs: 180000 });
  });

  it('a timed-out export asks the tab to cancelExport; a timed-out plain call does not', async () => {
    const { relay, tab } = await setup((c) => (c.method === 'cancelExport' ? { ok: true, result: true } : null));
    const plain = await rpc(relay, { method: 'capturePng', args: [], timeoutMs: 500 });
    expect(plain.status).toBe(504);
    await sleep(50);
    expect(tab.calls.map((c) => c.method)).toEqual(['capturePng']);

    const exp = await rpc(relay, { method: 'exportWebmAlpha', args: [{ durationSec: 1 }], timeoutMs: 500 });
    expect(exp.status).toBe(504);
    expect(exp.json.retrySafe).toBe(false);
    await sleep(50);
    expect(tab.calls.map((c) => c.method)).toEqual(['capturePng', 'exportWebmAlpha', 'cancelExport']);
    // Targeted (review #53 point 3): the cancel names the timed-out relay call, never "whatever runs".
    expect(tab.calls[2].args).toEqual([{ relayCallId: tab.calls[1].id }]);
  });

  it('a timed-out export with a requestId is outcomeUnknown (pointing to getExportStatus) and never re-sent', async () => {
    const { relay, tab } = await setup((c) => (c.method === 'cancelExport' ? { ok: true, result: true } : null));
    const body = { method: 'exportMp4', args: [{}], timeoutMs: 500, requestId: 'export-req-0001' };
    const first = await rpc(relay, body);
    expect(first.status).toBe(504);
    expect(first.json.retrySafe).toBe(false);
    const retry = await rpc(relay, body);
    expect(retry.json).toMatchObject({ replayed: true, outcomeUnknown: true });
    expect(String(retry.json.error)).toMatch(/check getExportStatus/);
    expect(tab.calls.filter((c) => c.method === 'exportMp4')).toHaveLength(1);
  });

  it('a finished export with a requestId is replayed (one render), its chunks are read freely', async () => {
    const meta = { exportId: 'exp_1', bytes: 3, chunkCount: 1 };
    const { relay, tab } = await setup((c) =>
      c.method === 'exportPngSequence'
        ? { ok: true, result: meta }
        : c.method === 'readExportChunk'
          ? { ok: true, result: { exportId: 'exp_1', index: 0, chunkCount: 1, bytes: 3, base64: 'AQID' } }
          : { ok: false, error: 'unexpected' }
    );
    const body = { method: 'exportPngSequence', args: [{ transparent: true }], requestId: 'export-req-0002' };
    expect((await rpc(relay, body)).json.result).toEqual(meta);
    expect((await rpc(relay, body)).json).toMatchObject({ replayed: true, result: meta });
    await rpc(relay, { method: 'readExportChunk', args: ['exp_1', 0], requestId: 'chunk-req-0001' });
    await rpc(relay, { method: 'readExportChunk', args: ['exp_1', 0], requestId: 'chunk-req-0001' });
    expect(tab.calls.map((c) => c.method)).toEqual(['exportPngSequence', 'readExportChunk', 'readExportChunk']);
  });

  it('carries a full-size export chunk (4 MiB raw = ~5.6 MB base64) through the WebSocket', async () => {
    const base64 = 'A'.repeat(Math.ceil((4 * 1024 * 1024) / 3) * 4);
    const { relay } = await setup(() => ({ ok: true, result: { exportId: 'exp_big', index: 0, chunkCount: 1, bytes: 4 * 1024 * 1024, base64 } }));
    const res = await rpc(relay, { method: 'readExportChunk', args: ['exp_big', 0] });
    expect(res.status).toBe(200);
    expect((res.json.result as { base64: string }).base64).toHaveLength(base64.length);
  });
});

// ---------------------------------------------------------------------------------------------
// server.mjs live_studio_export
// ---------------------------------------------------------------------------------------------
interface ChildLike {
  stdin: { write: (d: string) => boolean; end: () => void } | null;
  stdout: { on: (e: string, cb: (d: { toString(): string }) => void) => void } | null;
  kill: () => void;
}
interface FsLike {
  mkdtempSync(prefix: string): string;
  mkdirSync(p: string, o?: object): void;
  chmodSync(p: string, mode: number): void;
  symlinkSync(target: string, p: string): void;
  readFileSync(p: string): NodeBuf;
  statSync(p: string): { mode: number };
  readdirSync(p: string): string[];
  rmSync(p: string, o: object): void;
}

async function callMcpTool(name: string, args: Record<string, unknown>, env: Record<string, string>) {
  const cp = await dynamicImport<{ spawn: (c: string, a: string[], o: object) => ChildLike }>('node:child_process');
  const serverPath = decodeURIComponent(new URL('../../packages/mcp-bridge/server.mjs', import.meta.url).pathname);
  const child = cp.spawn('node', [serverPath], { stdio: ['pipe', 'pipe', 'ignore'], env: { ...nodeProcess.env, ...env } });
  let out = '';
  child.stdout?.on('data', (d) => (out += d.toString()));
  child.stdin?.write(JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'tools/call', params: { name, arguments: args } }) + '\n');
  const deadline = Date.now() + 15000;
  while (!out.includes('"id":7') && Date.now() < deadline) await sleep(25);
  child.stdin?.end();
  child.kill();
  const line = out.split('\n').find((l) => l.includes('"id":7'));
  const res = JSON.parse(line ?? '{}') as { result?: { content?: Array<{ text: string }> } };
  return JSON.parse(res.result?.content?.[0]?.text ?? '{}') as Record<string, unknown>;
}

describe('MCP tool live_studio_export', () => {
  it('starts the export with a requestId, reassembles the chunks into a 0600 file in GLYPHART_EXPORT_DIR and releases it', async () => {
    const fs = await dynamicImport<FsLike>('node:fs');
    const os = await dynamicImport<{ tmpdir(): string }>('node:os');
    const dir = fs.mkdtempSync(`${os.tmpdir()}/glyphart-export-test-`);
    cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true }));
    const data = NodeBuffer.from(Uint8Array.from({ length: 10 }, (_, i) => i * 11));
    const parts = [data.subarray(0, 6), data.subarray(6)].map((p) => NodeBuffer.from(p).toString('base64'));
    const { relay, tab } = await setup((c) => {
      if (c.method === 'exportWebmAlpha') {
        return {
          ok: true,
          result: { exportId: 'exp_9', bytes: 10, chunkCount: 2, mimeType: 'video/webm', fileName: '../../evil name.webm', frames: 24, fps: 24, durationSec: 1, transparent: true },
        };
      }
      if (c.method === 'readExportChunk') {
        const i = c.args[1] as number;
        return { ok: true, result: { exportId: 'exp_9', index: i, chunkCount: 2, bytes: i === 0 ? 6 : 4, base64: parts[i] } };
      }
      if (c.method === 'releaseExport') return { ok: true, result: true };
      return { ok: false, error: 'unexpected' };
    });
    const out = await callMcpTool(
      'live_studio_export',
      { format: 'webm-alpha', durationSec: 1, port: relay.port },
      { GLYPHART_RELAY_TOKEN: relay.token, GLYPHART_EXPORT_DIR: dir }
    );
    expect(out).toMatchObject({ ok: true, format: 'webm-alpha', bytes: 10, mimeType: 'video/webm', frames: 24, transparent: true });
    const file = String(out.path);
    expect(file.startsWith(`${dir}/`)).toBe(true);
    expect(file).toMatch(/\/\d+_evil_name\.webm$/);
    expect(fs.readFileSync(file).equals(data)).toBe(true);
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    expect(tab.calls.map((c) => c.method)).toEqual(['exportWebmAlpha', 'readExportChunk', 'readExportChunk', 'releaseExport']);
    expect(tab.calls[0].args).toEqual([{ durationSec: 1 }]);
  });

  it('refuses oversized metadata from the tab and writes nothing; bad formats never reach the relay', async () => {
    const fs = await dynamicImport<FsLike>('node:fs');
    const os = await dynamicImport<{ tmpdir(): string }>('node:os');
    const dir = fs.mkdtempSync(`${os.tmpdir()}/glyphart-export-test-`);
    cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true }));
    const { relay, tab } = await setup((c) =>
      c.method === 'exportMp4'
        ? { ok: true, result: { exportId: 'exp_x', bytes: 64 * 1024 * 1024, chunkCount: 16 } }
        : { ok: true, result: true }
    );
    const env = { GLYPHART_RELAY_TOKEN: relay.token, GLYPHART_EXPORT_DIR: dir };
    const big = await callMcpTool('live_studio_export', { format: 'mp4', port: relay.port }, env);
    expect(big).toMatchObject({ ok: false, error: expect.stringMatching(/oversized/) });
    expect(fs.readdirSync(dir)).toEqual([]);
    const bad = await callMcpTool('live_studio_export', { format: 'avi', port: relay.port }, env);
    expect(bad).toMatchObject({ ok: false, error: expect.stringMatching(/format/) });
    expect(tab.calls.map((c) => c.method)).toEqual(['exportMp4']);
  });
});

describe('MCP tool live_studio_export: export folder checks (review #53 point 1)', () => {
  const isPosix = typeof (nodeProcess as unknown as { getuid?: () => number }).getuid === 'function';

  async function exportWith(env: Record<string, string>) {
    const { relay, tab } = await setup((c) =>
      c.method === 'exportPngSequence'
        ? { ok: true, result: { exportId: 'exp_d', bytes: 3, chunkCount: 1, fileName: 'f.zip' } }
        : c.method === 'readExportChunk'
          ? { ok: true, result: { exportId: 'exp_d', index: 0, chunkCount: 1, bytes: 3, base64: 'AQID' } }
          : { ok: true, result: true }
    );
    const out = await callMcpTool(
      'live_studio_export',
      { format: 'png-sequence', port: relay.port },
      { GLYPHART_RELAY_TOKEN: relay.token, ...env }
    );
    return { out, tab };
  }

  async function tmp() {
    const fs = await dynamicImport<FsLike>('node:fs');
    const os = await dynamicImport<{ tmpdir(): string }>('node:os');
    const dir = fs.mkdtempSync(`${os.tmpdir()}/glyphart-dir-test-`);
    cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true }));
    return { fs, dir };
  }

  it('default folder is per user under TMPDIR and created 0700', async () => {
    const { fs, dir } = await tmp();
    const { out } = await exportWith({ TMPDIR: dir, TMP: dir, TEMP: dir });
    expect(out).toMatchObject({ ok: true });
    const uid = isPosix ? String((nodeProcess as unknown as { getuid: () => number }).getuid()) : '';
    expect(String(out.path)).toContain(`${dir}/glyphart-exports-${uid}`);
    if (isPosix) expect(fs.statSync(`${dir}/glyphart-exports-${uid}`).mode & 0o777).toBe(0o700);
  });

  it('refuses a symlinked export folder and writes nothing there', async () => {
    const { fs, dir } = await tmp();
    fs.mkdirSync(`${dir}/target`, { mode: 0o700 });
    fs.symlinkSync(`${dir}/target`, `${dir}/link`);
    const { out, tab } = await exportWith({ GLYPHART_EXPORT_DIR: `${dir}/link` });
    expect(out).toMatchObject({ ok: false, error: expect.stringMatching(/symbolic link/) });
    expect(fs.readdirSync(`${dir}/target`)).toEqual([]);
    expect(tab.calls.map((c) => c.method)).toContain('releaseExport');
  });

  it.skipIf(!isPosix)('refuses a pre-existing 0777 default folder (another user could swap the file)', async () => {
    const { fs, dir } = await tmp();
    const uid = String((nodeProcess as unknown as { getuid: () => number }).getuid());
    fs.mkdirSync(`${dir}/glyphart-exports-${uid}`);
    fs.chmodSync(`${dir}/glyphart-exports-${uid}`, 0o777);
    const { out } = await exportWith({ TMPDIR: dir });
    expect(out).toMatchObject({ ok: false, error: expect.stringMatching(/permissions 777/) });
    expect(fs.readdirSync(`${dir}/glyphart-exports-${uid}`)).toEqual([]);
  });

  it.skipIf(!isPosix)('GLYPHART_EXPORT_DIR may be readable (0755) but not group/other-writable (0775)', async () => {
    const { fs, dir } = await tmp();
    fs.mkdirSync(`${dir}/videos`);
    fs.chmodSync(`${dir}/videos`, 0o755);
    expect((await exportWith({ GLYPHART_EXPORT_DIR: `${dir}/videos` })).out).toMatchObject({ ok: true });
    fs.chmodSync(`${dir}/videos`, 0o775);
    expect((await exportWith({ GLYPHART_EXPORT_DIR: `${dir}/videos` })).out).toMatchObject({
      ok: false,
      error: expect.stringMatching(/writable by group or others/),
    });
  });
});
