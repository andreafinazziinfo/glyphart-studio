#!/usr/bin/env node
/**
 * @glyphart/mcp-bridge — Live Two-Way MCP WebSocket Relay (v6.0.0)
 *
 * Zero-dependency local loopback RFC 6455 WebSocket server + HTTP JSON RPC bridge
 * connecting open GlyphArt Studio browser tabs (`window.__GLYPHART__` / `window.__GLYPHFORGE__`)
 * with any MCP server instance (Cursor, Claude Desktop, Claude Code, Antigravity).
 *
 * Default endpoint:
 *   - WebSocket (browser tab): ws://127.0.0.1:4179
 *   - HTTP Status:             GET  http://127.0.0.1:4179/status
 *   - HTTP RPC Bridge:         POST http://127.0.0.1:4179/rpc
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const DEFAULT_RELAY_HOST = '127.0.0.1';
export const DEFAULT_RELAY_PORT = 4179;
export const RELAY_VERSION = '6.0.0';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_PAYLOAD_BYTES = 16 * 1024 * 1024; // 16 MB once the tab has said hello (large PNG/SVG captures)
const PRE_HELLO_MAX_PAYLOAD_BYTES = 64 * 1024; // 64 KB until the first hello frame
const MAX_HTTP_BODY_BYTES = 1024 * 1024; // 1 MB for POST /rpc
const DEFAULT_MAX_CLIENTS = 4;
const DEFAULT_RATE_LIMIT_PER_SEC = 60; // inbound WS messages / second / connection
const DEFAULT_HEARTBEAT_MS = 15000;
const TOKEN_SUBPROTOCOL_PREFIX = 'glyphart-token.';

/**
 * Origins allowed to open the WebSocket / call the HTTP API from a browser.
 * `:*` matches any port. Non-browser clients (no Origin header, e.g. the MCP server) are
 * still required to present the token.
 */
export const DEFAULT_ALLOWED_ORIGINS = Object.freeze([
  'http://localhost:*',
  'http://127.0.0.1:*',
  'http://[::1]:*',
  'https://andreafinazziinfo.github.io',
]);

const LOOPBACK_HOSTNAMES = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

export function defaultTokenFilePath(port) {
  const override = process.env.GLYPHART_RELAY_TOKEN_FILE;
  if (override) return override;
  return path.join(os.homedir(), '.glyphart', `relay-${port}.token`);
}

/**
 * Token the MCP server (server.mjs) uses to talk to the relay:
 * env GLYPHART_RELAY_TOKEN, else the 0600 file written by the relay. Returns '' when unknown.
 */
export function readRelayTokenSync(port) {
  const fromEnv = process.env.GLYPHART_RELAY_TOKEN;
  if (fromEnv && fromEnv.trim()) return fromEnv.trim();
  try {
    return fs.readFileSync(defaultTokenFilePath(port), 'utf8').trim();
  } catch {
    return '';
  }
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) {
    crypto.timingSafeEqual(ba, ba);
    return false;
  }
  return crypto.timingSafeEqual(ba, bb);
}

/** @param {string} origin @param {readonly string[]} patterns */
export function isOriginAllowed(origin, patterns) {
  if (typeof origin !== 'string' || !origin || origin === 'null') return false;
  let parsed;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (parsed.origin !== origin.replace(/\/$/, '')) return false;
  for (const pattern of patterns) {
    if (pattern.endsWith(':*')) {
      const base = pattern.slice(0, -2);
      let b;
      try {
        b = new URL(base);
      } catch {
        continue;
      }
      if (b.protocol === parsed.protocol && b.hostname === parsed.hostname) return true;
    } else if (pattern === parsed.origin) {
      return true;
    }
  }
  return false;
}

function isHostHeaderAllowed(hostHeader, extraHostnames) {
  if (typeof hostHeader !== 'string' || !hostHeader) return false;
  let hostname;
  try {
    hostname = new URL(`http://${hostHeader}`).hostname;
  } catch {
    return false;
  }
  return LOOPBACK_HOSTNAMES.has(hostname) || extraHostnames.has(hostname);
}

export const ALLOWED_LIVE_METHODS = Object.freeze([
  'listCapabilities',
  'getState',
  'setConfig',
  'setWorkspace',
  'applyTemplate',
  'selectSculpture',
  'add3DObject',
  'clear3DObjects',
  'extrudeSvg',
  'setGlslShader',
  'setLayers',
  'setKeyframes',
  'loadGlyphProject',
  'exportGlyphProject',
  'capturePng',
  'captureSvg',
  'captureTxt',
  'captureAnsi',
  'exportMp4',
  'exportWebmAlpha',
  'exportPngSequence',
  'getExportStatus',
  'readExportChunk',
  'cancelExport',
  'releaseExport',
  'captureCellGridJson',
  'setDepthMap',
  'getDepthStatus',
]);

const ALLOWED_LIVE_METHOD_SET = new Set(ALLOWED_LIVE_METHODS);

/**
 * Declared retry semantics of every allowlisted method, as seen by the Studio state:
 * - `read`: no state change; safe to retry, never cached by the relay.
 * - `idempotent`: replaces or merges state with the given arguments; calling it twice with the
 *   same arguments leaves the same state as calling it once (an extra no-op undo step may appear).
 * - `non-idempotent`: appends (a new 3D object per call) or starts a new export (API 5.7.0: a new
 *   `exportId`, the previous result is freed, minutes of rendering); a blind retry repeats the effect.
 * Callers that may retry a mutating call should send a `requestId` (see POST /rpc).
 */
export const LIVE_METHOD_SEMANTICS = Object.freeze({
  listCapabilities: 'read',
  getState: 'read',
  exportGlyphProject: 'read',
  capturePng: 'read',
  captureSvg: 'read',
  captureTxt: 'read',
  captureAnsi: 'read',
  setConfig: 'idempotent',
  setWorkspace: 'idempotent',
  applyTemplate: 'idempotent',
  selectSculpture: 'idempotent',
  clear3DObjects: 'idempotent',
  setGlslShader: 'idempotent',
  setLayers: 'idempotent',
  setKeyframes: 'idempotent',
  loadGlyphProject: 'idempotent',
  add3DObject: 'non-idempotent',
  extrudeSvg: 'non-idempotent',
  getExportStatus: 'read',
  readExportChunk: 'read',
  cancelExport: 'idempotent',
  releaseExport: 'idempotent',
  exportMp4: 'non-idempotent',
  exportWebmAlpha: 'non-idempotent',
  exportPngSequence: 'non-idempotent',
  // API 5.8.0 (ADR-XXX). A timeline frame is rendered and the previous state restored: still a read.
  captureCellGridJson: 'read',
  setDepthMap: 'idempotent',
  getDepthStatus: 'read',
});

/**
 * Export methods (API 5.7.0) render for up to ~170 s in the tab (its own hard limit), so they get a
 * longer relay timeout than the 30 s of every other call. On a relay timeout the tab is asked to
 * `cancelExport` (best effort), so an abandoned export does not keep the tab busy.
 */
export const LIVE_EXPORT_METHODS = Object.freeze(['exportMp4', 'exportWebmAlpha', 'exportPngSequence']);
const LIVE_EXPORT_METHOD_SET = new Set(LIVE_EXPORT_METHODS);
export const MAX_EXPORT_CALL_TIMEOUT_MS = 180000;

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;
const DEFAULT_IDEMPOTENCY_WINDOW_MS = 10 * 60 * 1000; // 10 minutes
const MAX_IDEMPOTENCY_ENTRIES = 256;
const MAX_CACHED_RESPONSE_BYTES = 256 * 1024; // mutating methods answer with small confirmations
const MAX_OPEN_CONNECTIONS = 64;
const MAX_CALL_TIMEOUT_MS = 30000; // callLiveStudio clamps timeoutMs to this

/** JSON with object keys sorted at every level: `{a,b}` and `{b,a}` give the same fingerprint. */
function canonicalJson(value) {
  return JSON.stringify(value, (_key, v) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]]))
      : v
  );
}

/**
 * Encodes a single unmasked server-to-client RFC 6455 WebSocket frame.
 * @param {string | Buffer} data
 * @param {number} [opcode=0x1] 0x1=text, 0x2=binary, 0x8=close, 0x9=ping, 0xA=pong
 * @returns {Buffer}
 */
export function encodeWsFrame(data, opcode = 0x1) {
  const payload = Buffer.isBuffer(data) ? data : Buffer.from(String(data ?? ''), 'utf8');
  const len = payload.length;
  let header;

  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }

  return Buffer.concat([header, payload]);
}

/**
 * Incremental RFC 6455 WebSocket frame decoder handling masking, fragmentation,
 * extended 16/64-bit lengths, and control frames.
 */
function createWsDecoder(handlers) {
  let maxPayload = handlers.maxPayload ?? MAX_PAYLOAD_BYTES;
  let buffer = Buffer.alloc(0);
  let fragOpcode = null;
  let fragChunks = [];
  let fragTotalBytes = 0;

  function push(chunk) {
    if (!chunk || chunk.length === 0) return;
    buffer = buffer.length === 0 ? Buffer.from(chunk) : Buffer.concat([buffer, chunk]);

    while (buffer.length >= 2) {
      const b0 = buffer[0];
      const b1 = buffer[1];
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (buffer.length < 4) return;
        payloadLen = buffer.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (buffer.length < 10) return;
        const bigLen = buffer.readBigUInt64BE(2);
        if (bigLen > BigInt(maxPayload)) {
          handlers.onError(new Error('WebSocket payload exceeds maximum allowed size.'));
          return;
        }
        payloadLen = Number(bigLen);
        offset = 10;
      }

      if (payloadLen > maxPayload) {
        handlers.onError(new Error('WebSocket payload exceeds maximum allowed size.'));
        return;
      }

      const maskBytes = masked ? 4 : 0;
      const frameLen = offset + maskBytes + payloadLen;
      if (buffer.length < frameLen) return;

      let payload;
      if (masked) {
        const maskKey = buffer.subarray(offset, offset + 4);
        const raw = buffer.subarray(offset + 4, frameLen);
        payload = Buffer.allocUnsafe(payloadLen);
        for (let i = 0; i < payloadLen; i++) {
          payload[i] = raw[i] ^ maskKey[i & 3];
        }
      } else {
        payload = Buffer.from(buffer.subarray(offset, frameLen));
      }

      buffer = buffer.subarray(frameLen);

      // Control frames (Close=0x8, Ping=0x9, Pong=0xA)
      if (opcode === 0x8) {
        handlers.onClose(payload);
        return;
      }
      if (opcode === 0x9) {
        handlers.onPing(payload);
        continue;
      }
      if (opcode === 0x0a) {
        handlers.onPong(payload);
        continue;
      }

      // Data frames (Text=0x1, Binary=0x2, Continuation=0x0)
      if (opcode === 0x1 || opcode === 0x2) {
        if (fin) {
          handlers.onMessage(opcode, payload);
        } else {
          fragOpcode = opcode;
          fragChunks = [payload];
          fragTotalBytes = payload.length;
        }
      } else if (opcode === 0x0) {
        if (fragOpcode === null) {
          handlers.onError(new Error('Unexpected WebSocket continuation frame.'));
          return;
        }
        fragTotalBytes += payload.length;
        if (fragTotalBytes > maxPayload) {
          handlers.onError(new Error('Fragmented WebSocket message exceeds maximum size.'));
          return;
        }
        fragChunks.push(payload);
        if (fin) {
          const full = Buffer.concat(fragChunks, fragTotalBytes);
          const completedOpcode = fragOpcode;
          fragOpcode = null;
          fragChunks = [];
          fragTotalBytes = 0;
          handlers.onMessage(completedOpcode, full);
        }
      }
    }
  }
  push.setMaxPayload = (n) => {
    maxPayload = n;
  };
  return push;
}

function readHttpJsonBody(req, maxBytes = MAX_HTTP_BODY_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > maxBytes) {
        reject(new Error('HTTP request body too large.'));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      const text = Buffer.concat(chunks).toString('utf8').trim();
      if (!text) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(text));
      } catch (err) {
        reject(new Error(`Invalid JSON body: ${err instanceof Error ? err.message : String(err)}`));
      }
    });
    req.on('error', reject);
  });
}

function sendJson(res, statusCode, payload, extraHeaders = {}) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body, 'utf8'),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...(res.corsHeaders || {}),
    ...extraHeaders,
  });
  res.end(body);
}

/**
 * Starts the GlyphArt Studio Live Two-Way MCP WebSocket Relay on local loopback.
 *
 * @param {object} [options]
 * @param {number} [options.port=4179] Port to bind (pass 0 for ephemeral test port).
 * @param {string} [options.host='127.0.0.1'] Loopback host.
 * @param {string} [options.token] Shared secret (default: env GLYPHART_RELAY_TOKEN, else random 192-bit hex).
 * @param {string[]} [options.allowedOrigins] Browser Origin allowlist (default: env GLYPHART_RELAY_ORIGINS or DEFAULT_ALLOWED_ORIGINS; `:*` = any port).
 * @param {number} [options.maxClients=4] Max simultaneous Studio tabs.
 * @param {number} [options.rateLimitPerSec=60] Max inbound WS messages per second per connection.
 * @param {number} [options.heartbeatMs=15000] Ping interval; a connection silent for 2 intervals is dropped.
 * @param {string} [options.tokenFile] If set, the token is written there with mode 0600 (removed on close).
 * @param {number} [options.idempotencyWindowMs=600000] How long a completed POST /rpc `requestId` is remembered (30 s - 1 h).
 * @returns {Promise<{
 *   server: import('node:http').Server,
 *   host: string,
 *   port: number,
 *   token: string,
 *   wsUrl: string,
 *   httpUrl: string,
 *   rpcUrl: string,
 *   getStatus: () => object,
 *   callLiveStudio: (method: string, args?: unknown[], opts?: { timeoutMs?: number, clientId?: string }) => Promise<object>,
 *   close: () => Promise<void>
 * }>}
 */
export async function startLiveRelay(options = {}) {
  const host = typeof options.host === 'string' && options.host.trim() ? options.host.trim() : DEFAULT_RELAY_HOST;
  const requestedPort =
    options.port !== undefined && Number.isInteger(Number(options.port)) && Number(options.port) >= 0 && Number(options.port) <= 65535
      ? Number(options.port)
      : DEFAULT_RELAY_PORT;

  const envToken = (process.env.GLYPHART_RELAY_TOKEN || '').trim();
  const token =
    typeof options.token === 'string' && options.token.trim()
      ? options.token.trim()
      : envToken || crypto.randomBytes(24).toString('hex');
  if (!/^[A-Za-z0-9._~-]{16,256}$/.test(token)) {
    throw new Error('Relay token must be 16-256 chars of [A-Za-z0-9._~-].');
  }
  const envOrigins = (process.env.GLYPHART_RELAY_ORIGINS || '')
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  const allowedOrigins = Array.isArray(options.allowedOrigins)
    ? options.allowedOrigins
    : envOrigins.length > 0
      ? envOrigins
      : [...DEFAULT_ALLOWED_ORIGINS];
  const extraHostnames = new Set(
    host && !LOOPBACK_HOSTNAMES.has(host) && host !== '0.0.0.0' ? [host] : []
  );
  const maxClients = Number.isInteger(options.maxClients) && options.maxClients > 0 ? options.maxClients : DEFAULT_MAX_CLIENTS;
  const rateLimitPerSec =
    Number.isInteger(options.rateLimitPerSec) && options.rateLimitPerSec > 0
      ? options.rateLimitPerSec
      : DEFAULT_RATE_LIMIT_PER_SEC;
  const heartbeatMs =
    Number.isInteger(options.heartbeatMs) && options.heartbeatMs >= 20 ? options.heartbeatMs : DEFAULT_HEARTBEAT_MS;
  const tokenFile = typeof options.tokenFile === 'string' && options.tokenFile ? options.tokenFile : null;
  const idempotencyWindowMs =
    Number.isInteger(options.idempotencyWindowMs) &&
    options.idempotencyWindowMs >= MAX_CALL_TIMEOUT_MS &&
    options.idempotencyWindowMs <= 3600000
      ? options.idempotencyWindowMs
      : DEFAULT_IDEMPOTENCY_WINDOW_MS;

  /** Returns null when the request may proceed, or { status, error } to reject it. */
  function checkRequestAccess(req, { requireToken, queryToken }) {
    if (!isHostHeaderAllowed(req.headers.host, extraHostnames)) {
      return { status: 403, error: 'Forbidden: unexpected Host header.' };
    }
    const origin = req.headers.origin;
    if (origin !== undefined && !isOriginAllowed(String(origin), allowedOrigins)) {
      return { status: 403, error: 'Forbidden: Origin is not in the relay allowlist.' };
    }
    if (requireToken) {
      let supplied = '';
      const auth = String(req.headers.authorization || '');
      const m = /^Bearer\s+(\S+)$/i.exec(auth);
      if (m) supplied = m[1];
      else if (queryToken) supplied = queryToken;
      if (!supplied || !safeEqual(supplied, token)) {
        return { status: 401, error: 'Unauthorized: missing or invalid relay token.' };
      }
    }
    return null;
  }

  function corsHeadersFor(req) {
    const origin = req.headers.origin;
    if (typeof origin === 'string' && isOriginAllowed(origin, allowedOrigins)) {
      return {
        'Access-Control-Allow-Origin': origin,
        Vary: 'Origin',
      };
    }
    return {};
  }

  const startedAt = Date.now();
  let clientCounter = 0;
  let callCounter = 0;

  /** @type {Map<string, { id: string, socket: import('node:net').Socket, connectedAt: number, lastSeen: number, userAgent: string, clientInfo: object | null, protocolPrefix: 'glyphart' | 'glyphforge' }>} */
  const clients = new Map();

  /** @type {Map<string, { clientId: string, method: string, resolve: (val: any) => void, reject: (err: Error) => void, timer: NodeJS.Timeout }>} */
  const pendingCalls = new Map();

  /**
   * POST /rpc idempotency cache, keyed by the caller's `requestId`. Only mutating methods are
   * remembered. An entry is never evicted or expired while its call is in flight, and its window
   * starts when the call completes.
   * - Studio answered (HTTP 200, `ok` true or false): the answer is stored and replayed.
   * - Never dispatched (503, no tab): nothing is remembered, a retry is really sent.
   * - Any other failure (timeout 504, tab disconnected 502, socket error 500): for `idempotent`
   *   methods nothing is remembered (repeating is safe); for `non-idempotent` methods the tab may
   *   already have applied the call, so the entry stays as `outcomeUnknown` and is never re-sent.
   * @type {Map<string, { fingerprint: string, expiresAt: number, promise: Promise<object> | null, cached: { status: number, body: object } | null }>}
   */
  const idempotencyCache = new Map();

  function pruneExpiredIdempotencyEntries(now) {
    for (const [key, entry] of idempotencyCache) {
      if (!entry.promise && entry.expiresAt <= now) idempotencyCache.delete(key);
    }
  }

  /** Before inserting a new id: evict the oldest completed entries (insertion order), never in-flight ones. */
  function makeRoomForIdempotencyEntry() {
    for (const [key, entry] of idempotencyCache) {
      if (idempotencyCache.size < MAX_IDEMPOTENCY_ENTRIES) break;
      if (!entry.promise) idempotencyCache.delete(key);
    }
  }

  function noTabResult(rpcMethod, semantics) {
    return {
      status: 503,
      body: {
        ok: false,
        method: rpcMethod,
        semantics,
        retrySafe: true,
        error:
          'No GlyphArt Studio browser tab connected to live relay. Open GlyphArt Studio -> AI Copilot -> Live MCP and click Connect.',
        connectedClients: 0,
        wsUrl: `ws://${host}:${actualPort}`,
      },
    };
  }

  /**
   * Runs a live call with at-most-once dispatch per `requestId` inside the idempotency window.
   * Resolves `{ status, body, replayed }`; `status` 409 = same id reused with different arguments.
   * The cache is consulted before the "no tab" check, so a retry of an applied id gets its stored
   * answer even while the tab is reloading.
   */
  async function dispatchRpc(rpcMethod, rpcArgs, { timeoutMs, clientId, requestId }) {
    const semantics = LIVE_METHOD_SEMANTICS[rpcMethod];
    const run = async () => {
      if (clients.size === 0) return noTabResult(rpcMethod, semantics);
      try {
        const outcome = await callLiveStudio(rpcMethod, rpcArgs, { timeoutMs, clientId });
        return { status: 200, body: { ...outcome, semantics } };
      } catch (err) {
        const statusCode =
          err && typeof err === 'object' && 'statusCode' in err && typeof err.statusCode === 'number'
            ? err.statusCode
            : 500;
        return {
          status: statusCode,
          body: {
            ok: false,
            method: rpcMethod,
            semantics,
            // 503 = never dispatched; otherwise (timeout, disconnect, socket error) the outcome is
            // unknown and only read/idempotent calls are safe to repeat
            retrySafe: semantics !== 'non-idempotent' || statusCode === 503,
            error: err instanceof Error ? err.message : String(err),
            connectedClients: clients.size,
          },
        };
      }
    };

    if (requestId === undefined || semantics === 'read') {
      return { ...(await run()), replayed: false };
    }

    pruneExpiredIdempotencyEntries(Date.now());
    const fingerprint = crypto
      .createHash('sha256')
      .update(canonicalJson([rpcMethod, rpcArgs, clientId ?? null]))
      .digest('hex');
    const existing = idempotencyCache.get(requestId);
    if (existing) {
      if (existing.fingerprint !== fingerprint) {
        return {
          status: 409,
          replayed: false,
          body: {
            ok: false,
            method: rpcMethod,
            semantics,
            error: 'requestId was already used with a different method, arguments or clientId.',
          },
        };
      }
      if (existing.cached) return { ...existing.cached, replayed: true };
      if (existing.promise) {
        const shared = await existing.promise;
        return { ...shared, replayed: true };
      }
    }

    makeRoomForIdempotencyEntry();
    const entry = { fingerprint, expiresAt: Infinity, promise: null, cached: null };
    entry.promise = run();
    idempotencyCache.set(requestId, entry);
    const result = await entry.promise;
    entry.promise = null;
    entry.expiresAt = Date.now() + idempotencyWindowMs;
    if (result.status === 200) {
      const size = Buffer.byteLength(JSON.stringify(result.body));
      entry.cached = {
        status: 200,
        body:
          size <= MAX_CACHED_RESPONSE_BYTES
            ? result.body
            : { ok: result.body.ok, method: rpcMethod, semantics, resultOmitted: true },
      };
    } else if (result.status !== 503 && semantics === 'non-idempotent') {
      entry.cached = {
        status: result.status,
        body: {
          ...result.body,
          outcomeUnknown: true,
          error: `${result.body.error} The call may still have been applied: check ${
            LIVE_EXPORT_METHOD_SET.has(rpcMethod) ? 'getExportStatus' : 'getState'
          } before sending it again with a new requestId.`,
        },
      };
    } else if (idempotencyCache.get(requestId) === entry) {
      idempotencyCache.delete(requestId);
    }
    return { ...result, replayed: false };
  }

  let actualPort = requestedPort;

  function getStatus() {
    const clientList = Array.from(clients.values()).map((c) => ({
      id: c.id,
      connectedAt: c.connectedAt,
      lastSeen: c.lastSeen,
      userAgent: c.userAgent,
      clientInfo: c.clientInfo,
    }));
    return {
      ok: true,
      running: true,
      relay: '@glyphart/mcp-bridge',
      version: RELAY_VERSION,
      host,
      port: actualPort,
      wsUrl: `ws://${host}:${actualPort}`,
      httpUrl: `http://${host}:${actualPort}`,
      rpcUrl: `http://${host}:${actualPort}/rpc`,
      connectedClients: clients.size,
      clients: clientList,
      allowedMethods: ALLOWED_LIVE_METHODS,
      methodSemantics: LIVE_METHOD_SEMANTICS,
      callTimeouts: {
        defaultMs: 10000,
        maxMs: MAX_CALL_TIMEOUT_MS,
        exportMethods: LIVE_EXPORT_METHODS,
        exportDefaultMs: MAX_EXPORT_CALL_TIMEOUT_MS,
        exportMaxMs: MAX_EXPORT_CALL_TIMEOUT_MS,
      },
      idempotency: {
        requestIdPattern: REQUEST_ID_PATTERN.source,
        windowMs: idempotencyWindowMs,
        maxEntries: MAX_IDEMPOTENCY_ENTRIES,
        entries: idempotencyCache.size,
      },
      uptimeMs: Date.now() - startedAt,
    };
  }

  function pickClient(preferredClientId) {
    if (preferredClientId && clients.has(preferredClientId)) {
      return clients.get(preferredClientId);
    }
    // Prefer the most recently connected active browser tab
    let latest = null;
    for (const client of clients.values()) {
      latest = client;
    }
    return latest;
  }

  function callLiveStudio(method, args = [], opts = {}) {
    return new Promise((resolve, reject) => {
      if (typeof method !== 'string' || !ALLOWED_LIVE_METHOD_SET.has(method)) {
        reject(
          new Error(`Method "${String(method)}" is not in the ${ALLOWED_LIVE_METHODS.length}-method __GLYPHART__ allowlist.`)
        );
        return;
      }
      if (!Array.isArray(args)) {
        reject(new Error('RPC "args" must be an array.'));
        return;
      }

      const client = pickClient(opts.clientId);
      if (!client) {
        const err = new Error(
          'No GlyphArt Studio browser tab connected to live relay. Open AI Copilot -> Live MCP and click Connect.'
        );
        err.statusCode = 503;
        reject(err);
        return;
      }

      const isExport = LIVE_EXPORT_METHOD_SET.has(method);
      const maxTimeout = isExport ? MAX_EXPORT_CALL_TIMEOUT_MS : MAX_CALL_TIMEOUT_MS;
      const defaultTimeout = isExport ? MAX_EXPORT_CALL_TIMEOUT_MS : 10000;
      const timeoutMs = Math.min(maxTimeout, Math.max(500, Number(opts.timeoutMs) || defaultTimeout));
      const id = `ga_${Date.now()}_${++callCounter}_${crypto.randomBytes(3).toString('hex')}`;

      const timer = setTimeout(() => {
        pendingCalls.delete(id);
        if (isExport) sendCancelExport(client, id);
        const err = new Error(`Timed out after ${timeoutMs}ms waiting for Studio response to ${method}().`);
        err.statusCode = 504;
        reject(err);
      }, timeoutMs);

      pendingCalls.set(id, {
        clientId: client.id,
        method,
        resolve,
        reject,
        timer,
      });

      const wireMessage = JSON.stringify({
        type: `${client.protocolPrefix}:call`,
        id,
        method,
        args,
      });

      try {
        client.socket.write(encodeWsFrame(wireMessage, 0x1));
      } catch (writeErr) {
        clearTimeout(timer);
        pendingCalls.delete(id);
        reject(writeErr instanceof Error ? writeErr : new Error(String(writeErr)));
      }
    });
  }

  /**
   * Fire-and-forget `cancelExport` after an export timed out at the relay (no pending entry: the
   * answer is ignored). Targeted: `{ relayCallId }` names the timed-out call, and the tab cancels
   * only the export that call started, never one started later by another caller.
   */
  function sendCancelExport(client, relayCallId) {
    if (!clients.has(client.id)) return;
    const cancelId = `ga_${Date.now()}_${++callCounter}_cancel`;
    try {
      client.socket.write(
        encodeWsFrame(
          JSON.stringify({
            type: `${client.protocolPrefix}:call`,
            id: cancelId,
            method: 'cancelExport',
            args: [{ relayCallId }],
          }),
          0x1
        )
      );
    } catch {}
  }

  const server = http.createServer(async (req, res) => {
    const method = (req.method || 'GET').toUpperCase();
    const urlPath = (req.url || '/').split('?')[0];
    const cors = corsHeadersFor(req);
    res.corsHeaders = cors;
    // No HTTP keep-alive: `server.maxConnections` counts idle keep-alive sockets too, so a client
    // that pools connections (undici `fetch`) would fill the 64 slots with idle sockets during a
    // burst and the relay would reset new connections, a reconnecting Studio tab included. On
    // loopback a new connection per request costs nothing; open sockets = requests in flight.
    res.setHeader('Connection', 'close');

    const hostOrOriginDenied = checkRequestAccess(req, { requireToken: false });
    if (hostOrOriginDenied) {
      sendJson(res, hostOrOriginDenied.status, { ok: false, error: hostOrOriginDenied.error });
      return;
    }

    if (method === 'OPTIONS') {
      res.writeHead(204, {
        ...cors,
        ...(cors['Access-Control-Allow-Origin']
          ? {
              'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
              'Access-Control-Allow-Headers': 'Content-Type, Authorization, Idempotency-Key',
              'Access-Control-Max-Age': '600',
            }
          : {}),
      });
      res.end();
      return;
    }

    const denied = checkRequestAccess(req, { requireToken: true });
    if (denied) {
      sendJson(res, denied.status, { ok: false, error: denied.error }, cors);
      return;
    }

    if (method === 'GET' && (urlPath === '/status' || urlPath === '/')) {
      sendJson(res, 200, getStatus(), cors);
      return;
    }

    if (method === 'POST' && urlPath === '/rpc') {
      const ctype = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (ctype !== 'application/json') {
        sendJson(res, 415, { ok: false, error: 'POST /rpc requires Content-Type: application/json.' }, cors);
        req.resume();
        return;
      }
      let body;
      try {
        body = await readHttpJsonBody(req);
      } catch (err) {
        sendJson(res, 400, {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        }, cors);
        return;
      }

      const rpcMethod = body?.method;
      const rpcArgs = body?.args === undefined ? [] : body.args;
      const timeoutMs = body?.timeoutMs;
      const clientId = typeof body?.clientId === 'string' ? body.clientId : undefined;
      const headerKey = req.headers['idempotency-key'];
      const rawRequestId = body?.requestId !== undefined ? body.requestId : headerKey;

      if (typeof rpcMethod !== 'string' || !ALLOWED_LIVE_METHOD_SET.has(rpcMethod)) {
        sendJson(res, 400, {
          ok: false,
          error: `Method "${String(rpcMethod)}" is not allowed.`,
          allowedMethods: ALLOWED_LIVE_METHODS,
        }, cors);
        return;
      }

      if (!Array.isArray(rpcArgs)) {
        sendJson(res, 400, {
          ok: false,
          error: 'RPC "args" must be an array.',
        }, cors);
        return;
      }

      if (rawRequestId !== undefined && (typeof rawRequestId !== 'string' || !REQUEST_ID_PATTERN.test(rawRequestId))) {
        sendJson(res, 400, {
          ok: false,
          error: 'requestId / Idempotency-Key must be 8-128 chars of [A-Za-z0-9._:-].',
        }, cors);
        return;
      }


      const outcome = await dispatchRpc(rpcMethod, rpcArgs, { timeoutMs, clientId, requestId: rawRequestId });
      sendJson(
        res,
        outcome.status,
        outcome.replayed ? { ...outcome.body, replayed: true } : outcome.body,
        outcome.replayed ? { ...cors, 'Idempotent-Replayed': 'true' } : cors
      );
      return;
    }

    sendJson(res, 404, {
      ok: false,
      error: `Not found: ${method} ${urlPath}. Supported endpoints: GET /status, POST /rpc, WS /`,
    }, cors);
  });

  // Hard cap on open sockets (HTTP requests in flight + Studio WebSockets); beyond it Node resets
  // new connections. HTTP sockets are closed after each response (see above), so idle keep-alive
  // sockets never hold a slot.
  server.maxConnections = MAX_OPEN_CONNECTIONS;

  function rejectUpgrade(socket, status, reason) {
    const text = { 400: 'Bad Request', 401: 'Unauthorized', 403: 'Forbidden', 503: 'Service Unavailable' }[status] || 'Error';
    try {
      socket.write(
        `HTTP/1.1 ${status} ${text}\r\nConnection: close\r\nContent-Type: text/plain\r\nContent-Length: ${Buffer.byteLength(reason)}\r\n\r\n${reason}`
      );
    } catch {}
    socket.destroy();
  }

  server.on('upgrade', (req, socket, head) => {
    socket.on('error', () => {});
    const upgradeHeader = String(req.headers.upgrade || '').toLowerCase();
    const wsKey = req.headers['sec-websocket-key'];

    if (upgradeHeader !== 'websocket' || typeof wsKey !== 'string' || !wsKey.trim()) {
      rejectUpgrade(socket, 400, 'Bad Request');
      return;
    }

    // Token: Sec-WebSocket-Protocol "glyphart-token.<token>" (browser) or ?token= / Bearer (other clients)
    let queryToken = '';
    let tokenProtocol = '';
    try {
      queryToken = new URL(req.url || '/', 'http://relay.local').searchParams.get('token') || '';
    } catch {}
    const offered = String(req.headers['sec-websocket-protocol'] || '')
      .split(',')
      .map((p) => p.trim())
      .filter(Boolean);
    for (const proto of offered) {
      if (proto.startsWith(TOKEN_SUBPROTOCOL_PREFIX)) {
        tokenProtocol = proto;
        queryToken = queryToken || proto.slice(TOKEN_SUBPROTOCOL_PREFIX.length);
        break;
      }
    }

    const denied = checkRequestAccess(req, { requireToken: true, queryToken });
    if (denied) {
      rejectUpgrade(socket, denied.status, denied.error);
      return;
    }
    if (clients.size >= maxClients) {
      rejectUpgrade(socket, 503, `Too many Studio connections (max ${maxClients}).`);
      return;
    }

    const acceptKey = crypto
      .createHash('sha1')
      .update(`${wsKey.trim()}${WS_GUID}`)
      .digest('base64');

    const responseHeaders = [
      'HTTP/1.1 101 Switching Protocols',
      'Upgrade: websocket',
      'Connection: Upgrade',
      `Sec-WebSocket-Accept: ${acceptKey}`,
      ...(tokenProtocol ? [`Sec-WebSocket-Protocol: ${tokenProtocol}`] : []),
      '',
      '',
    ].join('\r\n');

    socket.write(responseHeaders);

    const clientId = `studio_${++clientCounter}`;
    const clientRecord = {
      id: clientId,
      socket,
      connectedAt: Date.now(),
      lastSeen: Date.now(),
      userAgent: String(req.headers['user-agent'] || 'unknown'),
      clientInfo: null,
      protocolPrefix: /** @type {'glyphart' | 'glyphforge'} */ ('glyphforge'),
    };
    clients.set(clientId, clientRecord);

    let windowStart = Date.now();
    let windowCount = 0;
    let hbTimer = null;

    const cleanupClient = () => {
      if (hbTimer) clearInterval(hbTimer);
      hbTimer = null;
      if (!clients.has(clientId)) return;
      clients.delete(clientId);
      for (const [callId, pending] of pendingCalls.entries()) {
        if (pending.clientId === clientId) {
          clearTimeout(pending.timer);
          pendingCalls.delete(callId);
          const err = new Error('GlyphArt Studio browser tab disconnected before replying.');
          err.statusCode = 502;
          pending.reject(err);
        }
      }
    };

    hbTimer = setInterval(() => {
      if (Date.now() - clientRecord.lastSeen > heartbeatMs * 2) {
        socket.destroy();
        cleanupClient();
        return;
      }
      try {
        socket.write(encodeWsFrame(Buffer.alloc(0), 0x9));
      } catch {}
    }, heartbeatMs);
    hbTimer.unref?.();

    function rateLimited() {
      const now = Date.now();
      if (now - windowStart >= 1000) {
        windowStart = now;
        windowCount = 0;
      }
      windowCount++;
      if (windowCount > rateLimitPerSec) {
        try {
          socket.write(encodeWsFrame(Buffer.concat([Buffer.from([0x03, 0xf0]), Buffer.from('rate limit')]), 0x8));
        } catch {}
        socket.destroy();
        cleanupClient();
        return true;
      }
      return false;
    }

    const pushChunk = createWsDecoder({
      maxPayload: PRE_HELLO_MAX_PAYLOAD_BYTES,
      onMessage(opcode, payload) {
        clientRecord.lastSeen = Date.now();
        if (rateLimited()) return;
        if (opcode !== 0x1) return;
        let msg;
        try {
          msg = JSON.parse(payload.toString('utf8'));
        } catch {
          return;
        }
        if (!msg || typeof msg !== 'object') return;

        if (msg.type === 'glyphart:hello' || msg.type === 'glyphforge:hello') {
          const prefix = msg.type === 'glyphart:hello' ? 'glyphart' : 'glyphforge';
          clientRecord.protocolPrefix = prefix;
          pushChunk.setMaxPayload(MAX_PAYLOAD_BYTES);
          clientRecord.clientInfo =
            msg.clientInfo && typeof msg.clientInfo === 'object' ? msg.clientInfo : null;
          try {
            socket.write(
              encodeWsFrame(
                JSON.stringify({
                  type: `${prefix}:welcome`,
                  clientId,
                  relayVersion: RELAY_VERSION,
                }),
                0x1
              )
            );
          } catch {}
          return;
        }

        if ((msg.type === 'glyphart:result' || msg.type === 'glyphforge:result') && typeof msg.id === 'string') {
          const pending = pendingCalls.get(msg.id);
          if (!pending || pending.clientId !== clientId) return;
          clearTimeout(pending.timer);
          pendingCalls.delete(msg.id);
          pending.resolve({
            ok: Boolean(msg.ok),
            id: msg.id,
            method: pending.method,
            clientId,
            ...(msg.ok ? { result: msg.result } : { error: String(msg.error || 'Unknown Studio error') }),
          });
        }
      },
      onPing(payload) {
        clientRecord.lastSeen = Date.now();
        if (rateLimited()) return;
        try {
          socket.write(encodeWsFrame(payload, 0x0a));
        } catch {}
      },
      onPong() {
        clientRecord.lastSeen = Date.now();
      },
      onClose() {
        try {
          socket.write(encodeWsFrame(Buffer.alloc(0), 0x8));
        } catch {}
        socket.end();
        cleanupClient();
      },
      onError() {
        socket.destroy();
        cleanupClient();
      },
    });

    if (head && head.length > 0) {
      pushChunk(head);
    }

    socket.on('data', pushChunk);
    socket.on('close', cleanupClient);
    socket.on('end', cleanupClient);
    socket.on('error', cleanupClient);
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(requestedPort, host, () => {
      server.off('error', reject);
      const addr = server.address();
      if (addr && typeof addr === 'object') {
        actualPort = addr.port;
      }
      resolve();
    });
  });

  if (tokenFile) {
    fs.mkdirSync(path.dirname(tokenFile), { recursive: true, mode: 0o700 });
    fs.writeFileSync(tokenFile, `${token}\n`, { mode: 0o600 });
    try {
      fs.chmodSync(tokenFile, 0o600);
    } catch {}
  }

  async function close() {
    if (tokenFile) {
      try {
        fs.rmSync(tokenFile, { force: true });
      } catch {}
    }
    for (const [, pending] of pendingCalls.entries()) {
      clearTimeout(pending.timer);
      pending.reject(new Error('Live relay shutting down.'));
    }
    pendingCalls.clear();
    idempotencyCache.clear();

    for (const client of clients.values()) {
      try {
        client.socket.write(encodeWsFrame(Buffer.alloc(0), 0x8));
        client.socket.destroy();
      } catch {}
    }
    clients.clear();

    await new Promise((resolve) => {
      server.close(() => resolve());
    });
  }

  return {
    server,
    host,
    port: actualPort,
    token,
    allowedOrigins,
    wsUrl: `ws://${host}:${actualPort}`,
    httpUrl: `http://${host}:${actualPort}`,
    rpcUrl: `http://${host}:${actualPort}/rpc`,
    getStatus,
    callLiveStudio,
    close,
  };
}

function parseCliArgs(argv) {
  const envPort = process.env.GLYPHART_RELAY_PORT || process.env.GLYPHFORGE_RELAY_PORT;
  let port = envPort ? Number.parseInt(envPort, 10) : DEFAULT_RELAY_PORT;
  let host = DEFAULT_RELAY_HOST;
  const origins = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if ((arg === '--port' || arg === '-p') && argv[i + 1]) {
      port = Number.parseInt(argv[++i], 10);
    } else if (arg.startsWith('--port=')) {
      port = Number.parseInt(arg.slice('--port='.length), 10);
    } else if ((arg === '--host' || arg === '-h') && argv[i + 1]) {
      host = argv[++i];
    } else if (arg.startsWith('--host=')) {
      host = arg.slice('--host='.length);
    } else if (arg === '--allow-origin' && argv[i + 1]) {
      origins.push(argv[++i]);
    } else if (arg.startsWith('--allow-origin=')) {
      origins.push(arg.slice('--allow-origin='.length));
    }
  }

  return {
    port: Number.isInteger(port) && port >= 0 && port <= 65535 ? port : DEFAULT_RELAY_PORT,
    host,
    origins,
  };
}

const isDirectExecution =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectExecution) {
  const { port, host, origins } = parseCliArgs(process.argv.slice(2));
  const tokenFile = defaultTokenFilePath(port === 0 ? 'ephemeral' : port);
  startLiveRelay({
    port,
    host,
    tokenFile,
    ...(origins.length > 0 ? { allowedOrigins: [...DEFAULT_ALLOWED_ORIGINS, ...origins] } : {}),
  })
    .then((relay) => {
      console.log(`GlyphArt Studio Live MCP Relay v${RELAY_VERSION} listening`);
      console.log(`  WebSocket (Studio tab): ${relay.wsUrl}`);
      console.log(`  HTTP Status:            ${relay.httpUrl}/status`);
      console.log(`  HTTP RPC Bridge:        ${relay.rpcUrl}`);
      console.log(`  Allowed browser origins: ${relay.allowedOrigins.join(', ')}`);
      console.log('');
      console.log(`  Relay token: ${relay.token}`);
      console.log(`  (also saved to ${tokenFile}, mode 0600; the MCP server reads it automatically,`);
      console.log('   or set GLYPHART_RELAY_TOKEN to pin a fixed token)');
      console.log('Open GlyphArt Studio -> AI Copilot -> Live MCP, paste the token and click Connect.');

      const shutdown = async () => {
        await relay.close().catch(() => {});
        process.exit(0);
      };
      process.on('SIGINT', shutdown);
      process.on('SIGTERM', shutdown);
    })
    .catch((err) => {
      console.error(
        `Failed to start GlyphArt Studio Live Relay: ${err instanceof Error ? err.message : String(err)}`
      );
      process.exit(1);
    });
}
