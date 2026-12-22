/**
 * Relay + MCP server for the API 5.8.0 methods (ADR-030): allowlist parity between the three copies,
 * declared semantics, the 1 MB HTTP body against the depth map cap, and the two MCP tools
 * (`live_studio_capture_cells` writes a validated file, `live_studio_depth_map` takes base64 only).
 */
import { afterEach, describe, expect, it } from 'vitest';
import { ALLOWED_RPC_METHODS } from '../utils/aiAutomationApi';
import { bytesToBase64 } from '../utils/automationExport';
import { DEPTH_MAP_INPUT_LIMITS } from '../utils/automationGridDepth';
import { parseCellGridJson, serializeCellGridJson } from '../utils/cellGridJson';
import { DEFAULT_CONFIG } from '../data/presets';
import { pngBytes } from './helpers/pngBytes';

const nodeImport = async <T>(specifier: string): Promise<T> => (await import(/* @vite-ignore */ specifier)) as T;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const nodeProcess = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process;

interface Relay {
  port: number;
  token: string;
  close: () => Promise<void>;
}
interface RelayModule {
  startLiveRelay: (opts?: Record<string, unknown>) => Promise<Relay>;
  ALLOWED_LIVE_METHODS: readonly string[];
  LIVE_METHOD_SEMANTICS: Readonly<Record<string, string>>;
}
interface FsLike {
  mkdtempSync(prefix: string): string;
  readFileSync(p: string, enc?: string): string;
  statSync(p: string): { mode: number };
  readdirSync(p: string): string[];
  symlinkSync(target: string, p: string): void;
  rmSync(p: string, o: object): void;
}
interface Child {
  stdin: { write: (d: string) => boolean; end: () => void };
  stdout: { on: (e: string, cb: (d: { toString(): string }) => void) => void };
  kill: () => void;
}
type Call = { method: string; args: unknown[] };
type Answer = { ok: boolean; result?: unknown; error?: string };

const loadRelay = () => nodeImport<RelayModule>('../../packages/mcp-bridge/live-relay.mjs');
const cleanups: Array<() => Promise<void> | void> = [];
afterEach(async () => {
  while (cleanups.length) await cleanups.pop()!();
});

async function setup(answer: (c: Call) => Answer) {
  const relay = await (await loadRelay()).startLiveRelay({ port: 0 });
  cleanups.push(() => relay.close());
  const ws = new WebSocket(`ws://127.0.0.1:${relay.port}`, [`glyphart-token.${relay.token}`]);
  await new Promise<void>((res, rej) => {
    ws.addEventListener('open', () => res());
    ws.addEventListener('error', () => rej(new Error('ws error')));
  });
  cleanups.push(() => ws.close());
  const calls: Call[] = [];
  ws.addEventListener('message', (ev) => {
    const m = JSON.parse(String(ev.data)) as Call & { id: string; type: string };
    if (!m.type.endsWith(':call')) return;
    calls.push({ method: m.method, args: m.args });
    ws.send(JSON.stringify({ type: 'glyphart:result', id: m.id, ...answer(m) }));
  });
  ws.send(JSON.stringify({ type: 'glyphart:hello', clientInfo: { app: 'test' } }));
  await sleep(50);
  const fs = await nodeImport<FsLike>('node:fs');
  const os = await nodeImport<{ tmpdir(): string }>('node:os');
  const dir = fs.mkdtempSync(`${os.tmpdir()}/glyphart-cells-test-`);
  cleanups.push(() => fs.rmSync(dir, { recursive: true, force: true }));
  return { relay, calls, fs, dir };
}

async function tool(relay: Relay, name: string, args: Record<string, unknown>, dir: string) {
  const cp = await nodeImport<{ spawn: (c: string, a: string[], o: object) => Child }>('node:child_process');
  const serverPath = decodeURIComponent(new URL('../../packages/mcp-bridge/server.mjs', import.meta.url).pathname);
  const child = cp.spawn('node', [serverPath], {
    stdio: ['pipe', 'pipe', 'ignore'],
    env: { ...nodeProcess.env, GLYPHART_RELAY_TOKEN: relay.token, GLYPHART_EXPORT_DIR: dir },
  });
  let out = '';
  child.stdout.on('data', (d) => (out += d.toString()));
  const params = { name, arguments: { port: relay.port, ...args } };
  child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id: 7, method: 'tools/call', params }) + '\n');
  const deadline = Date.now() + 15000;
  while (!/"id":7[\s\S]*\n/.test(out) && Date.now() < deadline) await sleep(25);
  child.stdin.end();
  child.kill();
  const line = out.split('\n').find((l) => l.includes('"id":7')) ?? '{}';
  const res = JSON.parse(line) as { result?: { content?: Array<{ text: string }> } };
  return JSON.parse(res.result?.content?.[0]?.text ?? '{}') as Record<string, unknown>;
}

const CELLS = { cols: 2, rows: 2, chars: ['@ ', '#.'], fg: Array(4).fill('#38bdf8'), bg: Array(4).fill('#000000') };
const GRID = serializeCellGridJson(CELLS, DEFAULT_CONFIG);

describe('allowlist parity (API 5.8.0)', () => {
  it('Studio, relay and MCP server allow exactly the same methods, each with declared semantics', async () => {
    const { ALLOWED_LIVE_METHODS, LIVE_METHOD_SEMANTICS } = await loadRelay();
    expect([...ALLOWED_LIVE_METHODS]).toEqual([...ALLOWED_RPC_METHODS]);
    expect(Object.keys(LIVE_METHOD_SEMANTICS).sort()).toEqual([...ALLOWED_RPC_METHODS].sort());
    expect(LIVE_METHOD_SEMANTICS).toMatchObject({ captureCellGridJson: 'read', setDepthMap: 'idempotent', getDepthStatus: 'read' });
    const fs = await nodeImport<FsLike>('node:fs');
    const src = fs.readFileSync(decodeURIComponent(new URL('../../packages/mcp-bridge/server.mjs', import.meta.url).pathname), 'utf8');
    const list = /const ALLOWED_LIVE_METHODS = \[([\s\S]*?)\];/.exec(src)![1];
    expect([...list.matchAll(/'(\w+)'/g)].map((m) => m[1])).toEqual([...ALLOWED_RPC_METHODS]);
  });
});

describe('MCP tool live_studio_capture_cells', () => {
  it('writes the grid, byte-identical to the Studio JSON, to a 0600 file and returns only metadata', async () => {
    const { relay, calls, fs, dir } = await setup(() => ({ ok: true, result: GRID }));
    const out = await tool(relay, 'live_studio_capture_cells', { frame: 12, fps: 30 }, dir);
    expect(out).toMatchObject({ ok: true, cols: 2, rows: 2, format: 'glyphart-cell-grid', version: 1, bytes: GRID.length });
    expect(out).not.toHaveProperty('chars');
    expect(calls).toEqual([{ method: 'captureCellGridJson', args: [{ frame: 12, fps: 30 }] }]);
    const file = String(out.path);
    expect(file.startsWith(`${dir}/`)).toBe(true);
    expect(fs.readFileSync(file, 'utf8')).toBe(GRID);
    expect(parseCellGridJson(fs.readFileSync(file, 'utf8')).ok).toBe(true);
    expect(fs.statSync(file).mode & 0o777).toBe(0o600);
    await tool(relay, 'live_studio_capture_cells', {}, dir);
    expect(calls[1].args).toEqual([]);
  });

  it('writes nothing when the tab answers with something that is not a bounded v1 grid', async () => {
    const doc = JSON.parse(GRID) as Record<string, unknown>;
    const hostile: unknown[] = [
      'not json', 'null', 42, { format: 'glyphart-cell-grid' }, null,
      JSON.stringify({ ...doc, version: 2 }),
      JSON.stringify({ ...doc, cols: 100000 }),
      JSON.stringify({ ...doc, chars: ['@ '] }),
      JSON.stringify({ ...doc, fg: ['red', 'red', 'red', 'red'] }),
      JSON.stringify({ ...doc, renderStyle: '../../etc/cron.d/x' }),
      JSON.stringify({ ...doc, configHash: '<script>' }),
      `"${'x'.repeat(1024 * 1024)}"`,
    ];
    let i = 0;
    const { relay, fs, dir } = await setup(() => ({ ok: true, result: hostile[i] }));
    for (i = 0; i < hostile.length; i++) {
      expect(await tool(relay, 'live_studio_capture_cells', {}, dir), `answer ${i}`).toMatchObject({ ok: false, error: expect.any(String) });
    }
    expect(fs.readdirSync(dir)).toEqual([]);
  }, 60_000);

  it('drops unknown keys, relays Studio errors and refuses a symlinked folder', async () => {
    let answer: Answer = { ok: true, result: JSON.stringify({ ...JSON.parse(GRID), extra: 'payload' }) };
    const { relay, fs, dir } = await setup(() => answer);
    const out = await tool(relay, 'live_studio_capture_cells', {}, dir);
    expect(fs.readFileSync(String(out.path), 'utf8')).toBe(GRID);
    fs.symlinkSync(dir, `${dir}/link`);
    expect(await tool(relay, 'live_studio_capture_cells', {}, `${dir}/link`)).toMatchObject({ ok: false, error: expect.stringMatching(/symbolic link/) });
    answer = { ok: false, error: '[EXPORT_INVALID_OPTIONS] frame must be an integer' };
    expect(await tool(relay, 'live_studio_capture_cells', { frame: -4 }, dir)).toMatchObject({ ok: false, error: expect.stringMatching(/EXPORT_INVALID_OPTIONS/) });
  }, 30_000);
});

describe('MCP tool live_studio_depth_map', () => {
  const status = { ok: true, result: { kind: 'map' } };

  it('forwards status, clear and set; the largest accepted map fits the relay body', async () => {
    const { relay, calls, dir } = await setup(() => status);
    expect(await tool(relay, 'live_studio_depth_map', { action: 'status' }, dir)).toMatchObject(status);
    expect(await tool(relay, 'live_studio_depth_map', { action: 'clear' }, dir)).toMatchObject(status);
    const overhead = pngBytes({ dataBytes: 0 }).length;
    const largest = bytesToBase64(pngBytes({ dataBytes: DEPTH_MAP_INPUT_LIMITS.maxBytes - overhead }));
    const set = await tool(relay, 'live_studio_depth_map', { action: 'set', pngBase64: `data:image/png;base64,${largest}` }, dir);
    expect(set).toMatchObject(status);
    expect(calls.map((c) => c.method)).toEqual(['getDepthStatus', 'setDepthMap', 'setDepthMap']);
    expect(calls[1].args).toEqual([null]);
    expect((calls[2].args[0] as string) === largest).toBe(true);
  }, 30_000);

  it('refuses paths, URLs, other formats, oversize and misuse before contacting the relay', async () => {
    const { relay, calls, dir } = await setup(() => status);
    const png = bytesToBase64(pngBytes());
    const bad: Record<string, unknown>[] = [
      {}, { action: 'load' }, { action: 'set' }, { action: 'set', pngBase64: 5 }, { action: 'clear', pngBase64: png },
      { action: 'set', pngBase64: '/home/user/depth.png' }, { action: 'set', pngBase64: 'https://evil.test/d.png' },
      { action: 'set', pngBase64: btoa('GIF89a') }, { action: 'set', pngBase64: `${png}!` },
      { action: 'set', pngBase64: `iVBORw0KGgo${'A'.repeat(1_000_000)}` },
    ];
    for (const args of bad) {
      expect(await tool(relay, 'live_studio_depth_map', args, dir), JSON.stringify(args).slice(0, 80)).toMatchObject({ ok: false, error: expect.any(String) });
    }
    expect(calls).toEqual([]);
  }, 60_000);
});
