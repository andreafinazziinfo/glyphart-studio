# Automation API reference

Everything an external program can do with GlyphArt Studio goes through **one allowlist of 18 methods**, reachable by four routes:

| Route | Who calls it | Needs |
| :--- | :--- | :--- |
| `window.__GLYPHART__` | Scripts, Playwright, the in-app AI Copilot | The Studio open in a browser tab |
| `window.postMessage` RPC | A parent page or frame hosting the Studio | Same origin, or an origin you opted in |
| Live relay + MCP tools `live_studio_status` / `live_studio_call` | Claude Desktop, Cursor, Windsurf, Antigravity | `npm run mcp:relay`, the tab connected from **AI Copilot -> Live MCP** |
| `.glyph` files + the MCP catalog tools + the CLI renderer | CI, scripts, agents without a browser | Node.js `>= 20` |

The source of truth is [`src/utils/aiAutomationApi.ts`](../src/utils/aiAutomationApi.ts) (browser side, API version `5.6.0`) and [`packages/mcp-bridge/`](../packages/mcp-bridge) (Node side). For setup walkthroughs and a runnable Playwright script see the [AI Agent Guide](./AI_AGENT_GUIDE.md); for the threat analysis see the [threat model](./security/THREAT_MODEL.md).

> `npm run check:docs` fails when a method or tool defined in the code is missing from this page.

---

## 1. `window.__GLYPHART__`

Installed by the app on mount, removed on unmount. `window.__GLYPHFORGE__` is a **deprecated alias** (it logs a one-time warning and will be removed in the next major version, see ADR-006); do not use it in new code.

```js
await page.waitForFunction(() => Boolean(window.__GLYPHART__));
const caps = window.__GLYPHART__.listCapabilities();   // always call first: valid ids for everything below
```

### Methods

| Method | Arguments | Returns | Notes |
| :--- | :--- | :--- | :--- |
| `listCapabilities()` | none | `{ version, scenes, renderStyles, blendModes, palettes, sculptures, svgIcons, onlineModels, templates, templateCategories, methods }` | Catalog of every valid id. `methods` is the allowlist |
| `getState()` | none | `{ workspace, config, sceneObjects, keyframes, timelineDuration, gpuTelemetry }` | `config` is the full `StudioConfig` ([`src/types/studio.ts`](../src/types/studio.ts)) |
| `setConfig(patch)` | `Partial<StudioConfig>` | `true` | Validated like an imported file: enums checked, numbers clamped, strings limited. Throws if `patch` is not an object |
| `setWorkspace(mode)` | `'studio' \| 'nodes' \| 'paint' \| 'glsl'` | `true` | Throws on any other value |
| `applyTemplate(id)` | template id (60 available) | `boolean` | `false` if the id does not exist |
| `selectSculpture(id)` | one of the 16 sculpture ids | `boolean` | Switches to the `model_3d` scene. `false` for an unknown id |
| `add3DObject(obj)` | `Partial<SceneObject3D>` (kinds: `sphere`, `capsule`, `torus`, `box`, `octahedron`, `ring`, `text3d`, `svg3d`) | the created `SceneObject3D` | Missing fields get defaults |
| `clear3DObjects()` | none | `true` | Removes all custom 3D objects |
| `extrudeSvg(name, svgMarkup, color?)` | `string, string, string?` | `boolean` | `false` if the markup is not valid `<svg>` |
| `setGlslShader(code, enable?)` | `string, boolean?` | `{ ok, error, line }` | Compiles a Shadertoy-style `mainImage` (GLSL ES 1.00) on the GPU; `line` is the failing source line |
| `setLayers(layers)` | `CompositorLayer[]` | `true` | Capped at 5 layers |
| `setKeyframes(keyframes, duration?)` | `TimelineKeyframe[], number?` | `true` | `duration` is applied only when a number |
| `loadGlyphProject(rawJson)` | JSON string | `{ ok, error? }` | A `.glyph` project or a legacy `StudioConfig` JSON; untrusted-input validation applies |
| `exportGlyphProject()` | none | `GlyphProjectFile` | The live project |
| `capturePng(options?)` | `{ transparent?: boolean }` | `Promise<string \| null>` | `data:image/png;base64,...`; `{ transparent: true }` (API 5.6.0) gives a PNG whose background has alpha 0 |
| `captureSvg(options?)` | `{ transparent?: boolean }` | `Promise<string \| null>` | Multi-style vector SVG document; `{ transparent: true }` (API 5.6.0) omits the page background |
| `captureTxt()` | none | `Promise<string \| null>` | Plain-text frame |
| `captureAnsi(cols?, rows?, includeBg?)` | `number?, number?, boolean?` | `Promise<string \| null>` | 24-bit ANSI string |

**Always `await` the four `capture*` methods.** They return a Promise whenever the frame has to wait for an on-demand asset (the 3D engine chunk, ADR-007) and a plain value otherwise; `await` handles both, and `null` means no frame could be produced. All other methods are synchronous.

**Transparent background (API 5.6.0, [ADR-011](./adr/ADR-011-export-con-sfondo-trasparente.md)).** `capturePng` and `captureSvg` take an optional `{ transparent: true }`. Omitted, or anything other than the boolean `true`, gives exactly the previous opaque output, so existing callers are unaffected. PNG alpha: the background is alpha 0, glyph pixels carry their anti-aliased coverage, bloom and glow keep a partial alpha equal to their brightness; composited over black the PNG matches the opaque capture. SVG: the root `<svg>` has no `background` style; per-cell ANSI background rectangles (`ansiBg`) are kept. Over `postMessage` and the relay pass it as the first argument: `args: [{ transparent: true }]`. `captureTxt` and `captureAnsi` have no background to remove. Video and sequence exports with transparency (PNG sequence ZIP, WebM with alpha, GIF with 1-bit transparency) are in the Export Center UI only, not in the API.

Extra, not part of the allowlist: `version` (`'5.6.0'`) and `getLogs()` (a read-only snapshot of the last ~200 log entries with secrets redacted, for diagnostics; it cannot be called over `postMessage` or the relay).

### Example

```js
const gf = window.__GLYPHART__;
gf.selectSculpture('wolf_lowpoly');
gf.setConfig({ renderStyle: 'braille_dots', bloom: 0.7, seamlessLoop: true, loopDuration: 6 });
const check = gf.setGlslShader('void mainImage(out vec4 c, in vec2 p){ c = vec4(p / iResolution.xy, 0.5, 1.0); }', true);
if (!check.ok) console.warn(`GLSL error on line ${check.line}: ${check.error}`);
const png = await gf.capturePng();
const pngAlpha = await gf.capturePng({ transparent: true }); // API 5.6.0: transparent background
const ansi = await gf.captureAnsi(100, 40, true);
```

---

## 2. `postMessage` RPC

Use it from a parent window that embeds the Studio in an `<iframe>`, or from a window that opened it.

```text
request   { type: 'glyphart:call',   id: string (non-empty), method: string, args?: unknown[] }
response  { type: 'glyphart:result', id, ok: true,  result }
          { type: 'glyphart:result', id, ok: false, error: string }
```

- The legacy envelope `glyphforge:call` / `glyphforge:result` is still answered (the reply uses the same prefix as the request). It is deprecated.
- A method outside the 18-method allowlist gets `ok: false, error: 'Method "<name>" is not allowed.'`; `args` must be an array if present.
- **Who may call**: messages from the Studio's **own origin** and from origins you opted in (**AI Copilot -> Live MCP -> postMessage origins**, stored in `localStorage`). Opaque origins (`null`: sandboxed iframes, `file://`, `data:`) are never accepted. Everything else is silently ignored (no reply).
- **Replies** are posted to the caller's origin, never to `*`. Do the same in your requests: pass the Studio's origin as `targetOrigin`.
- Async methods (`capture*`) reply when the frame is ready.

```js
function callGlyphArt(studioWindow, studioOrigin, method, args = []) {
  return new Promise((resolve, reject) => {
    const id = `req_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const onMessage = (e) => {
      if (e.origin !== studioOrigin || e.data?.type !== 'glyphart:result' || e.data.id !== id) return;
      window.removeEventListener('message', onMessage);
      e.data.ok ? resolve(e.data.result) : reject(new Error(e.data.error));
    };
    window.addEventListener('message', onMessage);
    studioWindow.postMessage({ type: 'glyphart:call', id, method, args }, studioOrigin);
  });
}
```

---

## 3. MCP server (`packages/mcp-bridge/server.mjs`)

A zero-dependency JSON-RPC 2.0 server over stdio (newline-delimited JSON or `Content-Length` framing), protocol version `2024-11-05`, server name `@glyphart/mcp-bridge`. Requires Node.js `>= 20`. Messages are capped at 8 MB. Client configuration snippets are in the [AI Agent Guide](./AI_AGENT_GUIDE.md#client-setup-json).

```bash
node packages/mcp-bridge/server.mjs        # from a clone of this repository (the package is not on npm yet)
```

### Tools (12)

The first ten need no browser; the last two talk to a live tab through the relay.

| Tool | Arguments (`*` = required) | Returns |
| :--- | :--- | :--- |
| `list_scenes` | none | `{ scenes, renderStyles, blendModes, palettes }` |
| `list_sculptures_and_assets` | `sculptureCategory`, `svgCategory`, `onlineCategory` (string filters) | `{ counts, catalogTotals, sculptures, svgIcons, onlineModels }` |
| `list_templates` | `category`, `renderStyle`, `scene`, `search` | `{ total, matched, categories, templates }` |
| `compose_glyph_project` | `name`, `scene`, `builtInSculpture`, `renderStyle`, `colors`, `cellSize` (4-32), `speed` (0-5), `intensity` (0.1-3), `scale` (0.3-3), `kineticText`, `bloom`, `trails` (0-0.92), `glitch`, `rgbSplit`, `scanlines` (0-0.6), `seamlessLoop`, `loopDuration` (2-16), `layers` (max 5), `sceneObjects`, `keyframes`, `timelineDuration` (1-120), `customShaderCode`, `baseUrl` | `{ project, projectJson, hash, url, validation }` |
| `create_preset_url` | `scene`, `renderStyle`, `colors`, `bloom`, `glitch`, `kineticText`, `seamlessLoop`, `loopDuration`, `overlay`, `baseUrl` | `{ hash, url, config }` |
| `validate_glsl_shader` | `code`* | `{ valid, errors, warnings, lineCount, uniformsUsed, supportedUniforms }` (static WebGL1 / Shadertoy lint; it does not compile on a GPU) |
| `generate_embed_tag` | `scene`, `renderStyle`, `colors`, `cellSize`, `speed`, `intensity`, `bloom`, `trails`, `rgbSplit`, `glitch`, `seamlessLoop`, `loopDuration`, `autoPause`, `scrollReactive`, `hoverBoost`, `kineticText`, `width`, `height`, `cdnUrl` | `{ tag, htmlSnippet }` (a `<glyph-player>` snippet) |
| `generate_ansi_banner` | `text`, `pattern` (`banner`, `waves`, `plasma`, `diamond`, `matrix`), `colors`, `paletteId`, `width` (20-120), `height` (7-40), `includeBg`, `ramp` | `{ ansi, plainText, cols, rows, pattern, colors, includeBg, byteLength }` |
| `inspect_glyph_project` | `rawJson`* | `{ valid, format, version, name, errors, warnings, summary }` |
| `get_ai_automation_guide` | `topic` (`all`, `browser_api`, `postmessage`, `glyph_schema`, `mcp_tools`, `live_relay`, `recipes`) | Machine-readable guide |
| `live_studio_status` | `port` (1-65535, default `4179`) | `{ relayReachable, connectedClients, relayUrl, clients }` |
| `live_studio_call` | `method`* (one of the 18), `args`, `port`, `timeoutMs` (500-30000, default 10000) | `{ ok, method, result, error }` |

Enumerations accepted by the tools: scenes `humanoid_3d`, `model_3d`, `ribbons`, `sdf_torus`, `fluid_swirl`, `curl_aurora`, `topo_waves`, `kinetic_text`, `media_upload`; render styles `ascii`, `halftone`, `pixel`, `atkinson`, `braille_dots`; blend modes `normal`, `add`, `screen`, `difference`, `mask`. Call `list_scenes`, `list_sculptures_and_assets` or `list_templates` for ids.

### Resources (4)

`resources/list` and `resources/read` expose JSON documents: `glyphart://catalog/scenes`, `glyphart://catalog/assets`, `glyphart://catalog/templates`, `glyphart://docs/ai-automation-guide`. The legacy `glyphforge://` URIs are still resolved as aliases.

### Smoke test

```bash
printf '%s\n%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"smoke","version":"1"}}}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}' \
  | node packages/mcp-bridge/server.mjs
```

---

## 4. Live relay (`packages/mcp-bridge/live-relay.mjs`)

The Studio is a static page and cannot listen for connections, so the tab connects **out** to a small local relay, and MCP clients (through `server.mjs`) or scripts call the relay.

```bash
npm run mcp:relay                 # or: node packages/mcp-bridge/live-relay.mjs [--port 4179] [--host 127.0.0.1] [--allow-origin https://my.host]
```

1. The relay prints a random 192-bit **token** (also written to `~/.glyphart/relay-<port>.token`, mode `0600`). Pin one with `GLYPHART_RELAY_TOKEN` (16-256 chars of `[A-Za-z0-9._~-]`).
2. In the Studio: **AI Copilot -> Live MCP**, paste the token, **Connect** (`ws://127.0.0.1:4179`). The token stays in memory.
3. `server.mjs` picks the token up from the environment or the token file, so on one machine `live_studio_status` / `live_studio_call` work without configuration.

### Endpoints (loopback only)

Every request needs the token (`Authorization: Bearer <token>`; for WebSocket the subprotocol `glyphart-token.<token>` or `?token=`). Browser callers also need an allowlisted `Origin` (default `http://localhost:*`, `http://127.0.0.1:*`, `http://[::1]:*`, `https://andreafinazziinfo.github.io`; extend with `--allow-origin` or `GLYPHART_RELAY_ORIGINS`). The `Host` header must be a loopback name.

| Endpoint | Purpose |
| :--- | :--- |
| `GET /status` | Relay metadata and number of connected tabs |
| `POST /rpc` | Body `{ "method": "...", "args": [...], "timeoutMs"?: number, "clientId"?: string, "requestId"?: string }` (`Content-Type: application/json` only; `requestId` may also come as the `Idempotency-Key` header). Returns `{ ok, method, semantics, result }` or `{ ok: false, error, semantics, retrySafe }` |
| `WS /` | The Studio tab. It sends `{ type: 'glyphart:hello', clientInfo }`, receives `{ type: 'glyphart:welcome', clientId }`, then answers `{ type: 'glyphart:call', id, method, args }` frames with `{ type: 'glyphart:result', id, ok, result \| error }` |

Status codes: `401` missing/wrong token, `403` origin or host not allowed, `400` bad method, `args` or `requestId`, `409` `requestId` reused with different arguments, `415` wrong content type, `503` no tab connected (or too many tabs), and a call that gets no answer in time fails with a "Timed out" error. Limits: 4 tabs, 64 KB per frame until the tab says hello then 16 MB, 60 messages/s per connection, 1 MB HTTP bodies, ping/pong heartbeat. A result is accepted only from the tab the call was sent to.

```bash
TOKEN=$(cat ~/.glyphart/relay-4179.token)
curl -s -X POST http://127.0.0.1:4179/rpc \
  -H "Authorization: Bearer $TOKEN" -H 'Content-Type: application/json' \
  -d '{"method":"getState"}'
```

#### Idempotency (relay 6.0.0, Piano v9 M8)

Every method has declared retry semantics, also listed in `GET /status` (`methodSemantics`):

| Semantics | Methods | Retry |
| :--- | :--- | :--- |
| `read` | `listCapabilities`, `getState`, `exportGlyphProject`, `capturePng`, `captureSvg`, `captureTxt`, `captureAnsi` | Always safe; never cached |
| `idempotent` | `setConfig`, `setWorkspace`, `applyTemplate`, `selectSculpture`, `clear3DObjects`, `setGlslShader`, `setLayers`, `setKeyframes`, `loadGlyphProject` | Safe: same arguments, same final state (an extra no-op undo step may appear) |
| `non-idempotent` | `add3DObject`, `extrudeSvg` | Each call appends an object: send a `requestId` |

With a `requestId` (8-128 chars of `[A-Za-z0-9._:-]`) a mutating call is dispatched **at most once** per id:

- A repeat gets the stored answer with `"replayed": true` and the header `Idempotent-Replayed: true`, even while no tab is connected (the stored answer is checked before the "no tab" `503`). A concurrent repeat waits for the first call.
- The same id with a different method, arguments or `clientId` is a `409`. Arguments are compared canonically: object key order does not matter.
- An answer from the Studio is stored as is, including `ok: false` (for example a failed GLSL compile): to try again after such an error, use a new id.
- `503` (no tab, never dispatched) is not remembered: a retry is really sent.
- Any other failure (timeout `504`, tab disconnected mid-call `502`, socket error `500`): for `idempotent` methods nothing is remembered and a retry is sent again (repeating is safe); for `non-idempotent` methods the tab may already have applied the call, so the id stays remembered with `"outcomeUnknown": true` and is never re-sent. Check `getState` before sending it again under a new id. Every error answer carries `retrySafe`.
- The window (default 10 minutes, `idempotencyWindowMs` option, 30 s to 1 h) starts when the call completes; an id whose call is still in flight is never expired or evicted. At most 256 completed ids are kept (oldest evicted first); `GET /status` shows `idempotency.entries`. The cache is in memory: restarting the relay clears it.

Without `requestId` nothing changes (every call is dispatched).

If you suspect the token or the relay was exposed, follow [runbooks/relay-mcp-compromesso.md](../runbooks/relay-mcp-compromesso.md) (Italian).

---

## 5. CLI renderer (`packages/mcp-bridge/cli-render.mjs`)

Renders a `.glyph` file (or a legacy `StudioConfig` JSON) without a browser.

```bash
npm run cli:render -- my-scene.glyph --format ansi --cols 80 --rows 28
node packages/mcp-bridge/cli-render.mjs <input.glyph> [--format ansi|svg|html|url|json] [--out <file>] [--cols N] [--rows N]
```

| Format | Output |
| :--- | :--- |
| `ansi` | 24-bit terminal preview (project name and text are stripped of control characters) |
| `svg` | Vector preview card with the project palette and metadata |
| `html` | Standalone page using `<glyph-player>` |
| `url` | Shareable `https://andreafinazziinfo.github.io/glyphart-studio/#preset=...` link |
| `json` | Validated, normalised project summary |

This is a **preview renderer** written in plain Node.js, not the WebGL engine. For pixel-accurate output use the Export Center, or `capturePng()` over `window.__GLYPHART__` or the relay. Programmatic use: `import { renderGlyphCli } from './packages/mcp-bridge/cli-render.mjs'`.

---

## 6. Project formats

- **`.glyph`**: JSON, `format: "glyphart-project"`, `version: "5.0"`, with `name`, `savedAt`, `config` (`StudioConfig`), `timeline { duration, keyframes }`, `sceneObjects`, `paint` and `nodeGraph` (both nullable). Files saved by earlier releases carry `format: "glyphforge-project"` and are still read. Limits when importing: 16 MB per file; at most 8 layers, 2000 keyframes, 500 scene objects, 1000 paint frames, 1000 graph nodes and 2000 edges.
- **`#preset=<base64>`**: the configuration in the URL fragment (up to 64 KB of base64); custom GLSL carried by a link is never compiled until the user confirms.
- Both go through the same validation as `setConfig` / `loadGlyphProject` (`src/utils/configValidation.ts`, `src/utils/projectCodec.ts`).
