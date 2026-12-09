# Live MCP relay: external review checklist

For a **human reviewer who did not write the relay** (Piano v9, item M8). The relay
(`packages/mcp-bridge/live-relay.mjs`, about 1,100 lines, zero dependencies) is a loopback
WebSocket + HTTP server that lets a local MCP server drive an open GlyphArt Studio tab. Whoever
controls it can change the user's scene, compile GLSL on their GPU and read their project.

Context to read first (30 minutes): [THREAT_MODEL.md](./THREAT_MODEL.md) section 3.1, the relay part
of [../AUTOMATION_API.md](../AUTOMATION_API.md) (endpoints, idempotency), [../../SECURITY.md](../../SECURITY.md)
and the incident runbook [../../runbooks/relay-mcp-compromesso.md](../../runbooks/relay-mcp-compromesso.md) (Italian).

How to report: write the outcome of every line (OK / finding / not checked) in a GitHub private
security advisory if you find something exploitable, otherwise in the review PR or issue. Record
the commit SHA you reviewed. Estimated effort: half a day.

## 0. Setup

- [ ] `git clone https://github.com/andreafinazziinfo/glyphart-studio && cd glyphart-studio && npm ci`
- [ ] Reviewed commit SHA: `________`
- [ ] Tests green: `npx vitest run src/__tests__/security_relay.test.ts src/__tests__/relay_idempotency.test.ts`
- [ ] Relay running: `npm run mcp:relay` (prints the token; token file in `~/.glyphart/relay-4179.token`)
- [ ] Studio connected: `npm run build && npx vite preview --port 4173`, AI Copilot -> Live MCP -> paste token -> Connect

## 1. Network exposure

- [ ] Default bind is `127.0.0.1`. Check what happens with `--host 0.0.0.0` or a LAN address: is the risk documented, is the `Host` check still meaningful (`isHostHeaderAllowed`, `extraHostnames`)?
- [ ] `Host` header: only loopback names (DNS rebinding). Try `Host: attacker.example:4179`, `Host: 127.0.0.1.nip.io`, IPv6 forms, an empty Host, a Host with userinfo.
- [ ] `server.maxConnections = 64` (sockets, WebSockets included) and `maxClients = 4`: open 70 raw TCP sockets without completing the handshake. Does the relay stay responsive? HTTP answers close their socket (`Connection: close`, no keep-alive): check that a burst of pooled `fetch` calls cannot fill the cap with idle sockets.

## 2. Authentication (token)

- [ ] Token generation: 24 random bytes from `crypto.randomBytes` (192 bit), never logged after the start banner, never put in the process arguments.
- [ ] Comparison is constant-time (`safeEqual`). Check length handling does not leak timing in a useful way.
- [ ] Token file: mode `0600` in a `0700` directory, removed on clean shutdown. What happens after a crash (stale file, next start on the same port)?
- [ ] Token transport: `Authorization: Bearer` for HTTP, `Sec-WebSocket-Protocol: glyphart-token.<token>` or `?token=` for WS. Is `?token=` acceptable (it can end up in proxy or browser history)? Recommend removal if not needed.
- [ ] Every endpoint, including `GET /status` and `OPTIONS`, behaves as documented without a token (OPTIONS answers without token but with no data).
- [ ] `GLYPHART_RELAY_TOKEN` pinned tokens: format check `[A-Za-z0-9._~-]{16,256}`. Is 16 chars too weak for a pinned token?

## 3. Browser-origin attacks

- [ ] Origin allowlist (`isOriginAllowed`): scheme + host + port compared after `URL` parsing; `:*` port wildcard only. Try `null`, `http://localhost.evil.com`, `http://127.0.0.1@evil.com`, upper case, trailing dots, `https://andreafinazziinfo.github.io.evil.com`.
- [ ] No `Access-Control-Allow-Origin: *` anywhere; the header is echoed only for allowlisted origins with `Vary: Origin`.
- [ ] `POST /rpc` refuses `text/plain` and form encodings (no CORS-simple request can reach it): `415`.
- [ ] A malicious page on an allowlisted origin (any `http://localhost:*` app) still needs the token. Is the default allowlist too wide? (Known residual risk, THREAT_MODEL section 4.)
- [ ] Private Network Access / CORS-RFC1918 preflights from public sites: confirm a public https page cannot reach the relay even if a browser does not enforce PNA.

## 4. WebSocket framing (hand-written RFC 6455 decoder)

- [ ] `createWsDecoder`: 64-bit length handling, masking required for client frames, fragmented frames, control frames > 125 bytes, reserved bits, unknown opcodes.
- [ ] Limits: 64 KB per frame before `hello`, 16 MB after; check the limit is applied to the declared length **before** buffering.
- [ ] Rate limit 60 messages/s per connection; heartbeat evicts silent peers (2 intervals).
- [ ] Fuzz: send random bytes after a valid upgrade for a minute (`node:net`); the process must not crash or grow memory without bound.

## 5. RPC semantics and tab isolation

- [ ] Method allowlist (18, `ALLOWED_LIVE_METHODS`) is enforced both for HTTP and for what reaches the tab; no prototype keys (`__proto__`, `constructor`) as method names.
- [ ] A result is accepted only from the tab the call was sent to (`pending.clientId === clientId`); a second authenticated tab cannot forge results.
- [ ] Call ids (`ga_<time>_<counter>_<random>`) are not guessable in a way that matters given the check above.
- [ ] Arguments are forwarded as JSON to the tab: validation happens in the Studio (`sanitizeStudioConfigPatch`, `normalizeTimeline`, `parseGlyphProject`). Spot-check two methods end to end with hostile payloads (`setConfig` with `__proto__`, `loadGlyphProject` with a 16 MB string).
- [ ] **Idempotency** (`LIVE_METHOD_SEMANTICS`, `dispatchRpc`): the classification read / idempotent / non-idempotent matches what `src/App.tsx` (`useAiBridge` hooks) really does; a repeated `requestId` is never dispatched twice; `409` on a reused id with other arguments; the cache is bounded (256 completed ids, 256 KB per stored answer, window 30 s - 1 h counted from completion, in-flight ids never evicted) and cleared on `close()`; the `requestId` format is validated before use; the fingerprint is canonical (key order). Think about a non-idempotent call that failed after dispatch (timeout, tab disconnect: `outcomeUnknown`). PR #38 already had one agent review (findings 1-4 fixed); a human review is still missing.
- [ ] Memory: pending calls are removed on timeout, on tab disconnect and on shutdown.

## 6. MCP stdio server (`server.mjs`) as relay client

- [ ] Reads the token from env or the token file only; never prints it.
- [ ] Oversized or malformed JSON-RPC on stdin (8 MB cap) does not crash it (tests in `security_relay.test.ts`).
- [ ] `live_studio_call` cannot reach anything but `127.0.0.1:<port>/rpc` (no URL or host argument).

## 7. Operations

- [ ] Incident runbook is actionable: rotate token, stop relay, check token file permissions.
- [ ] Logs: nothing sensitive (token, full payloads) is written to stdout or stderr after start.
- [ ] Zero dependencies confirmed (`packages/mcp-bridge/package.json`, `scripts/check-package-deps.mjs`).

## 8. Out of scope for this review

The Studio's own CSP and Trusted Types (see THREAT_MODEL section 3.6), the npm release pipeline,
and the `<glyph-player>` Web Component.

## Outcome

| Field | Value |
|---|---|
| Reviewer | |
| Date | |
| Commit | |
| Findings (count by severity) | |
| Verdict | PASS / PASS with findings / FAIL |

After the review: link it from [SECURITY.md](../../SECURITY.md) ("Reviews") and update the relay
verdict in the next audit.
