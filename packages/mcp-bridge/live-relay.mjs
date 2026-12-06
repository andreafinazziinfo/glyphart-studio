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
import http from 'node:http';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

export const DEFAULT_RELAY_HOST = '127.0.0.1';
export const DEFAULT_RELAY_PORT = 4179;
export const RELAY_VERSION = '6.0.0';

const WS_GUID = '258EAFA5-E914-47DA-95CA-C5AB0DC85B11';
const MAX_PAYLOAD_BYTES = 32 * 1024 * 1024; // 32 MB (supports large PNG/SVG captures)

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
]);

const ALLOWED_LIVE_METHOD_SET = new Set(ALLOWED_LIVE_METHODS);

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
  let buffer = Buffer.alloc(0);
  let fragOpcode = null;
  let fragChunks = [];
  let fragTotalBytes = 0;

  return function push(chunk) {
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
        if (bigLen > BigInt(MAX_PAYLOAD_BYTES)) {
          handlers.onError(new Error('WebSocket payload exceeds maximum allowed size.'));
          return;
        }
        payloadLen = Number(bigLen);
        offset = 10;
      }

      if (payloadLen > MAX_PAYLOAD_BYTES) {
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
        if (fragTotalBytes > MAX_PAYLOAD_BYTES) {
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
  };
}

function readHttpJsonBody(req, maxBytes = MAX_PAYLOAD_BYTES) {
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

function sendJson(res, statusCode, payload) {
  const body = JSON.stringify(payload, null, 2);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body, 'utf8'),
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type',
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

/**
 * Starts the GlyphArt Studio Live Two-Way MCP WebSocket Relay on local loopback.
 *
 * @param {object} [options]
 * @param {number} [options.port=4179] Port to bind (pass 0 for ephemeral test port).
 * @param {string} [options.host='127.0.0.1'] Loopback host.
 * @returns {Promise<{
 *   server: import('node:http').Server,
 *   host: string,
 *   port: number,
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

  const startedAt = Date.now();
  let clientCounter = 0;
  let callCounter = 0;

  /** @type {Map<string, { id: string, socket: import('node:net').Socket, connectedAt: number, lastSeen: number, userAgent: string, clientInfo: object | null, protocolPrefix: 'glyphart' | 'glyphforge' }>} */
  const clients = new Map();

  /** @type {Map<string, { clientId: string, method: string, resolve: (val: any) => void, reject: (err: Error) => void, timer: NodeJS.Timeout }>} */
  const pendingCalls = new Map();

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
        reject(new Error(`Method "${String(method)}" is not in the 18-method __GLYPHART__ allowlist.`));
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

      const timeoutMs = Math.min(30000, Math.max(500, Number(opts.timeoutMs) || 10000));
      const id = `ga_${Date.now()}_${++callCounter}_${crypto.randomBytes(3).toString('hex')}`;

      const timer = setTimeout(() => {
        pendingCalls.delete(id);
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

  const server = http.createServer(async (req, res) => {
    const method = (req.method || 'GET').toUpperCase();
    const urlPath = (req.url || '/').split('?')[0];

    if (method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type',
      });
      res.end();
      return;
    }

    if (method === 'GET' && (urlPath === '/status' || urlPath === '/')) {
      sendJson(res, 200, getStatus());
      return;
    }

    if (method === 'POST' && urlPath === '/rpc') {
      let body;
      try {
        body = await readHttpJsonBody(req);
      } catch (err) {
        sendJson(res, 400, {
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        });
        return;
      }

      const rpcMethod = body?.method;
      const rpcArgs = body?.args === undefined ? [] : body.args;
      const timeoutMs = body?.timeoutMs;
      const clientId = typeof body?.clientId === 'string' ? body.clientId : undefined;

      if (typeof rpcMethod !== 'string' || !ALLOWED_LIVE_METHOD_SET.has(rpcMethod)) {
        sendJson(res, 400, {
          ok: false,
          error: `Method "${String(rpcMethod)}" is not allowed.`,
          allowedMethods: ALLOWED_LIVE_METHODS,
        });
        return;
      }

      if (!Array.isArray(rpcArgs)) {
        sendJson(res, 400, {
          ok: false,
          error: 'RPC "args" must be an array.',
        });
        return;
      }

      if (clients.size === 0) {
        sendJson(res, 503, {
          ok: false,
          error:
            'No GlyphArt Studio browser tab connected to live relay. Open GlyphArt Studio -> AI Copilot -> Live MCP and click Connect.',
          connectedClients: 0,
          wsUrl: `ws://${host}:${actualPort}`,
        });
        return;
      }

      try {
        const outcome = await callLiveStudio(rpcMethod, rpcArgs, { timeoutMs, clientId });
        sendJson(res, 200, outcome);
      } catch (err) {
        const statusCode =
          err && typeof err === 'object' && 'statusCode' in err && typeof err.statusCode === 'number'
            ? err.statusCode
            : 500;
        sendJson(res, statusCode, {
          ok: false,
          method: rpcMethod,
          error: err instanceof Error ? err.message : String(err),
          connectedClients: clients.size,
        });
      }
      return;
    }

    sendJson(res, 404, {
      ok: false,
      error: `Not found: ${method} ${urlPath}. Supported endpoints: GET /status, POST /rpc, WS /`,
    });
  });

  server.on('upgrade', (req, socket, head) => {
    const upgradeHeader = String(req.headers.upgrade || '').toLowerCase();
    const wsKey = req.headers['sec-websocket-key'];

    if (upgradeHeader !== 'websocket' || typeof wsKey !== 'string' || !wsKey.trim()) {
      socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      socket.destroy();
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

    const cleanupClient = () => {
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

    const pushChunk = createWsDecoder({
      onMessage(opcode, payload) {
        clientRecord.lastSeen = Date.now();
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
          if (!pending) return;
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

  async function close() {
    for (const [, pending] of pendingCalls.entries()) {
      clearTimeout(pending.timer);
      pending.reject(new Error('Live relay shutting down.'));
    }
    pendingCalls.clear();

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
    }
  }

  return {
    port: Number.isInteger(port) && port >= 0 && port <= 65535 ? port : DEFAULT_RELAY_PORT,
    host,
  };
}

const isDirectExecution =
  process.argv[1] && pathToFileURL(path.resolve(process.argv[1])).href === import.meta.url;

if (isDirectExecution) {
  const { port, host } = parseCliArgs(process.argv.slice(2));
  startLiveRelay({ port, host })
    .then((relay) => {
      console.log(`GlyphArt Studio Live MCP Relay v${RELAY_VERSION} listening`);
      console.log(`  WebSocket (Studio tab): ${relay.wsUrl}`);
      console.log(`  HTTP Status:            ${relay.httpUrl}/status`);
      console.log(`  HTTP RPC Bridge:        ${relay.rpcUrl}`);
      console.log('Open GlyphArt Studio -> AI Copilot -> Live MCP -> Connect.');

      const shutdown = async () => {
        await relay.close();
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
