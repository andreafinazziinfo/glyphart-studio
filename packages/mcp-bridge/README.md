# `@glyphart/mcp-bridge` (v6.0.0)

Zero-dependency local **Model Context Protocol (MCP)** stdio server (`JSON-RPC 2.0`), **Two-Way Live WebSocket Relay**, and **Headless CLI Batch Renderer** for **GlyphArt Studio**.  
Connects **Antigravity**, **Claude Code**, **Claude Desktop**, **Cursor**, CI pipelines, and browser automation agents directly to every GlyphArt Studio capability — including live real-time control of an open Studio tab.

Requires **Node.js `>= 20.0.0`** — **zero external npm dependencies**.

> **Not published yet.** `@glyphart/mcp-bridge` is not on npm: the first publish is pending an owner action (see [LOCAL_ACTIONS.md](../../LOCAL_ACTIONS.md)). Until then clone the repository (`git clone https://github.com/andreafinazziinfo/glyphart-studio.git && cd glyphart-studio && npm ci`) and run `node packages/mcp-bridge/server.mjs`, `npm run mcp:relay` and `npm run cli:render` from its root. After the first publish: `npm i -g @glyphart/mcp-bridge` installs the `glyphart-mcp`, `glyphart-relay` and `glyphart-render` commands. A full reference (arguments, return shapes, wire protocol) is in [docs/AUTOMATION_API.md](../../docs/AUTOMATION_API.md).

---

## Exposed MCP Tools (16 Tools)

| # | Tool | Description |
| --- | --- | --- |
| 1 | `list_scenes` | Lists all 12 GlyphArt Studio scenes, 12 render styles (`ascii`, `halftone`, `pixel`, `atkinson`, `braille_dots`, `native`, `crt_vhs`, `liquid_glass`, `contour_ink`, `risograph`, `stipple_dither`, `edge`), 5 blend modes, and 6 color palettes |
| 2 | `create_preset_url` | Builds a live `#preset=<base64>` hash + shareable URL + normalized `StudioConfig` JSON payload |
| 3 | `validate_glsl_shader` | Runs WebGL1 GLSL ES 1.00 static safety & Shadertoy `mainImage()` lint checks for Live GLSL Lab |
| 4 | `generate_embed_tag` | Produces a ready-to-paste `<glyph-player>` HTML snippet with `@glyphart/player` ESM loader for React, Webflow, Framer, or vanilla HTML |
| 5 | `list_sculptures_and_assets` | Lists all **16 offline procedural 3D sculptures**, **16 SVG-to-3D extrudable icons**, and **12 online Khronos sample `.glb`/`.gltf` models** (filterable by category; each entry carries its own license, most are CC0 but not all) |
| 6 | `list_templates` | Lists & filters GlyphArt Studio’s **60 curated templates** across 8 categories by `category`, `renderStyle`, `scene`, or `search` |
| 7 | `compose_glyph_project` | Composes a complete, validated `.glyph` v5.0/v5.5 project JSON (scene, sculpture, render style, colors, bloom/trails/glitch, seamless loop, up to 5 N-Layer compositor layers, 3D scene objects, timeline keyframes, optional validated GLSL shader) + `#preset=` URL |
| 8 | `generate_ansi_banner` | Generates a 24-bit TrueColor ANSI terminal string (`.ans`) from headline text (`5×7` bitmap font) and/or procedural patterns (`banner`, `waves`, `plasma`, `diamond`, `matrix`) with optional background color sequences |
| 9 | `inspect_glyph_project` | Validates and summarizes any `.glyph` v5.0/v5.5 or legacy `StudioConfig` JSON string (scenes, N-Layer stack, keyframes, 3D objects, paint frames, node graph, custom GLSL status) |
| 10 | `get_ai_automation_guide` | Returns a machine-readable cheat sheet of `window.__GLYPHART__` (plus `window.__GLYPHFORGE__` alias), `postMessage` RPC, Live Relay, `.glyph` schema, MCP tools, and workflow recipes |
| 11 | `live_studio_status` | Queries the local Live WebSocket Relay (`http://127.0.0.1:<port>/status`, default `4179`), returning connected browser tab count & setup instructions if offline |
| 12 | `live_studio_call` | Forwards any of the **28 allowlisted `window.__GLYPHART__` methods** through `POST http://127.0.0.1:<port>/rpc` to the open Studio browser tab and returns the live result (state, PNG data URL, SVG, ANSI, export metadata / base64 chunk, or confirmation). Optional `requestId` (idempotency key) and `timeoutMs` (up to 30000, export methods up to 180000) |
| 13 | `live_studio_export` | API 5.7.0: renders the live scene to `mp4`, `webm-alpha` or `png-sequence` (`durationSec` 0.5-20, `fps` 1-60, max 600 frames, `transparent` for PNG sequences) with the Export Center pipeline, reads the file back in 4 MiB base64 chunks and writes it (mode `0600`, server-chosen name) into `GLYPHART_EXPORT_DIR` (default `<os tmp>/glyphart-exports-<uid>`; the folder must be yours, not a symlink and not writable by others, or the tool refuses). Returns `{ path, bytes, sha256, mimeType, frames, ... }`, never the bytes |
| 14 | `live_studio_set_shader` | Validates custom WebGL1 GLSL ES 1.00 code locally with the static safety guard (32 KB cap, banned `#extension`/`#version`/`#pragma`, bounded `for` loops <= 256, anti-recursion) before forwarding `setGlslShader` to the live Studio tab via the relay, returning structured compile diagnostics `{ ok, compiled, enabled, stage, error, line, warnings, raw? }` |
| 15 | `live_studio_capture_cells` | API 5.8.0: writes the ASCII cell grid (`glyphart-cell-grid` v1 JSON: glyph, fg and bg per cell, at most 140x80) of the frame on screen, or of timeline `frame` (0-599) at `fps` (1-60, default 24; at most 20 s and about 25 s of rendering), into the same folder and with the same checks as `live_studio_export`. The tab's answer is validated before writing. Returns `{ path, bytes, sha256, format, version, cols, rows, renderStyle, configHash }`, never the cells |
| 16 | `live_studio_depth_map` | API 5.8.0: `action` `status`, `clear` or `set` with `pngBase64` (grayscale PNG, white = near, same aspect as the image loaded in the Studio, at most 700 KiB and 2048 px per side). No file path or URL is accepted. Returns the depth settings and limits; refusals carry a `[DEPTH_*]` code |

---

## Live Two-Way MCP WebSocket Relay (`live-relay.mjs`)

Drive a live open GlyphArt Studio browser tab directly from **Cursor**, **Claude**, or **Antigravity** using a pure Node.js (zero-dependency) loopback RFC 6455 WebSocket + HTTP JSON bridge.

### 1. Start the Local Relay

```bash
node packages/mcp-bridge/live-relay.mjs
# Or via npm script / global bin:
npm run mcp:relay
glyphart-relay --port 4179
```

Endpoints exposed on `127.0.0.1:4179` (loopback only):

- **WebSocket (Browser Studio tab):** `ws://127.0.0.1:4179`
- **HTTP Status:** `GET http://127.0.0.1:4179/status`
- **HTTP RPC Bridge:** `POST http://127.0.0.1:4179/rpc` (`Content-Type: application/json` only)

#### Security model (token + Origin allowlist)

The relay lets whoever reaches it drive the open Studio tab, so it is locked down:

- **Per-start token.** On every start the relay generates a random 192-bit token (`crypto.randomBytes`) and prints it. Every WebSocket upgrade and every HTTP call must present it: WebSocket via `Sec-WebSocket-Protocol: glyphart-token.<token>` (or `?token=<token>`), HTTP via `Authorization: Bearer <token>`. Missing/wrong token returns `401`.
- **Origin allowlist.** Browser requests must come from `http://localhost:*`, `http://127.0.0.1:*`, `http://[::1]:*` or `https://andreafinazziinfo.github.io`; any other `Origin` (including `null`) gets `403`. Add origins with `--allow-origin https://my.host` (repeatable) or `GLYPHART_RELAY_ORIGINS=https://a.example,https://b.example`. `:*` matches any port. Clients that send no `Origin` (the MCP server, curl) still need the token.
- **CORS:** no `Access-Control-Allow-Origin: *`; the header is only echoed for allowlisted origins.
- **DNS rebinding:** the `Host` header must be a loopback name (`localhost`, `127.0.0.1`, `[::1]`).
- **Limits:** max 4 simultaneous Studio tabs, 64 KB frame limit until the tab says hello (16 MB afterwards), 60 inbound messages/s per connection, 1 MB HTTP body, ping/pong heartbeat (silent tabs are dropped after 2 intervals), and a result is only accepted from the tab the call was sent to.

**How the MCP server gets the token** (`server.mjs`, tools `live_studio_status` / `live_studio_call`), in order:

1. env `GLYPHART_RELAY_TOKEN` (also makes the relay use that fixed token if set in *its* environment; 16-256 chars of `[A-Za-z0-9._~-]`);
2. the token file the relay writes at startup, mode `0600`, default `~/.glyphart/relay-<port>.token` (override with `GLYPHART_RELAY_TOKEN_FILE`); removed on clean shutdown.

So on one machine nothing needs configuring: start the relay, the MCP server picks the file up. If the MCP server runs elsewhere (container, different user), pin a token and pass it to both sides, e.g. in Claude Desktop / Cursor `mcp_config.json`:

```json
{
  "mcpServers": {
    "glyphart": {
      "command": "node",
      "args": ["/abs/path/packages/mcp-bridge/server.mjs"],
      "env": { "GLYPHART_RELAY_TOKEN": "<same token the relay uses>" }
    }
  }
}
```

### 2. Connect from GlyphArt Studio

Open **GlyphArt Studio** → click **AI Copilot** → open the **Live MCP** tab → paste the **Relay token** printed by the relay → click **Connect** (`ws://127.0.0.1:4179`). The token is kept in memory only. The same tab has an optional **postMessage origins** field: by default the Studio's `postMessage` RPC bridge answers only same-origin callers; cross-origin pages must be listed explicitly there (stored in `localStorage`).

### 3. Wire Protocol

The legacy `glyphforge:*` message types are still accepted as deprecated aliases (the reply uses the same prefix as the request):

- **Relay → Browser Tab:**
  ```json
  { "type": "glyphart:call", "id": "ga_123", "method": "selectSculpture", "args": ["wolf_lowpoly"] }
  ```
- **Browser Tab → Relay:**
  ```json
  { "type": "glyphart:result", "id": "ga_123", "ok": true, "result": true }
  ```

### 4. Retries and idempotency

`POST /rpc` accepts an optional `requestId` (or `Idempotency-Key` header, 8-128 chars of `[A-Za-z0-9._:-]`). Mutating calls with the same id are dispatched at most once within 10 minutes; repeats get the stored answer with `"replayed": true`. Read methods are always safe to retry; `add3DObject`, `extrudeSvg` and the three export methods (`exportMp4`, `exportWebmAlpha`, `exportPngSequence`: each call renders again) are non-idempotent. A timed-out non-idempotent call stays `outcomeUnknown` under its id: check `getState` (exports: `getExportStatus`) before retrying with a new id.

Export methods have their own timeout: default and maximum 180000 ms (other calls: 10000 default, 30000 max; `GET /status` -> `callTimeouts`). When an export times out at the relay, the relay sends the tab a best-effort `cancelExport({ relayCallId })`, which cancels only the export started by that call. Export results come back as metadata; the bytes are read with `readExportChunk(exportId, index)` (4 MiB raw per chunk, about 5.6 MB of base64, under the 16 MB frame limit), at most 32 MiB per export. `GET /status` lists the semantics of every method (`methodSemantics`). Details: [docs/AUTOMATION_API.md](../../docs/AUTOMATION_API.md).

### 5. Programmatic Usage

```js
import { startLiveRelay } from './packages/mcp-bridge/live-relay.mjs';

const relay = await startLiveRelay({ port: 4179, host: '127.0.0.1' }); // options: token, allowedOrigins, maxClients, rateLimitPerSec, heartbeatMs, tokenFile, idempotencyWindowMs
console.log(relay.token, relay.getStatus());
await relay.close();
```

---

## Headless CLI Batch Renderer (`cli-render.mjs`)

Render any `.glyph` (v5.0/v5.5, or a multi-scene v7: only the scene that was open when saved, with a warning on stderr; use the per-scene **Export scene … as .glyph** button in the Studio *Project* tab (it writes a v5 file) for another scene) or legacy `StudioConfig` JSON file headlessly in CI, scripts, or terminals with zero external dependencies:

```bash
node packages/mcp-bridge/cli-render.mjs <input.glyph> \
  [--format ansi|svg|html|url|json] \
  [--out <file>] \
  [--cols 80] \
  [--rows 28]
# Or via global bin:
glyphart-render <input.glyph> --format svg --out hero.svg
```

### Supported Formats

| Format | Description | Example |
| --- | --- | --- |
| `ansi` | 24-bit TrueColor ANSI terminal preview matching scene, sculpture, text, and palette | `node packages/mcp-bridge/cli-render.mjs hero.glyph --format ansi --cols 80 --rows 28` |
| `svg` | Crisp vector SVG preview card matching the `.glyph` palette & metadata | `node packages/mcp-bridge/cli-render.mjs hero.glyph --format svg --out hero.svg` |
| `html` | Standalone `<glyph-player>` (`@glyphart/player`) embeddable HTML5 page preconfigured from `.glyph` | `node packages/mcp-bridge/cli-render.mjs hero.glyph --format html --out embed.html` |
| `url` | Shareable `https://andreafinazziinfo.github.io/glyphart-studio/#preset=<base64>` URL | `node packages/mcp-bridge/cli-render.mjs hero.glyph --format url` |
| `json` | Validated normalized project summary JSON | `node packages/mcp-bridge/cli-render.mjs hero.glyph --format json` |

**Render styles.** The CLI accepts all 12 `renderStyle` values but only draws the 5 CPU-exact ones (`ascii`, `halftone`, `pixel`, `atkinson`, `braille_dots`) with their own glyph ramp. The 7 GPU-only looks (`native`, `crt_vhs`, `liquid_glass`, `contour_ink`, `risograph`, `stipple_dither`, `edge`) are drawn with the `ascii` ramp in ANSI / SVG / HTML output and the CLI prints a warning; the style name is kept in the project and in the `url` / `json` formats.

Video (MP4, WebM alpha, PNG frames) needs a real browser and is **not** part of this package: in the repository, `npm run render -- scene.glyph -o out.webm` drives the built Studio with Playwright, see [docs/HEADLESS_RENDER.md](../../docs/HEADLESS_RENDER.md).

### Programmatic API

```js
import { renderGlyphCli } from './packages/mcp-bridge/cli-render.mjs';

const res = renderGlyphCli(['./my-scene.glyph', '--format', 'svg', '--cols', '64', '--rows', '22']);
console.log(res.output);
```

---

## Exposed MCP Resources (`resources/list` & `resources/read`)

| URI | MIME Type | Contents |
| --- | --- | --- |
| `glyphart://catalog/scenes` | `application/json` | All 12 scenes, 12 render styles, 5 blend modes, and 6 palettes |
| `glyphart://catalog/assets` | `application/json` | 16 offline 3D sculptures, 16 SVG-to-3D icons, and 12 online sample models (per-model license) |
| `glyphart://catalog/templates` | `application/json` | Full 60-template catalog spanning 8 categories |
| `glyphart://docs/ai-automation-guide` | `application/json` | Complete AI control, Live Relay & automation cheat sheet |

> Legacy `glyphforge://...` resource URIs remain supported as aliases in `resources/read`.

---

## Browser Automation API (`window.__GLYPHART__`)

When GlyphArt Studio is running in a browser tab (or embedded iframe), AI browser agents and scripts can control every capability programmatically via `window.__GLYPHART__` (`window.__GLYPHFORGE__` is a deprecated alias that logs a warning on first use and will be removed in the next major version, ADR-006):

```js
// Inspect all capabilities (12 scenes, 12 styles, 16 sculptures, 16 SVG icons, 60 templates)
const caps = window.__GLYPHART__.listCapabilities();

// Apply a curated template or switch offline 3D sculpture
window.__GLYPHART__.applyTemplate('nat_wolf_alpha');
window.__GLYPHART__.selectSculpture('cyber_skull');

// Patch StudioConfig, extrude custom SVG into 3D, or set up to 5 compositor layers
window.__GLYPHART__.setConfig({ renderStyle: 'braille_dots', bloom: 0.75, seamlessLoop: true });
window.__GLYPHART__.extrudeSvg('Logo', '<svg viewBox="0 0 100 100"><path d="M50 8 L90 90 L10 90 Z"/></svg>', '#38bdf8');

// Import/export full .glyph projects & capture outputs
window.__GLYPHART__.loadGlyphProject(projectJson);
// capture*() may return a Promise (they wait for the on-demand 3D engine chunk): always await them
const pngDataUrl = await window.__GLYPHART__.capturePng();
const svgMarkup  = await window.__GLYPHART__.captureSvg();
const plainAscii = await window.__GLYPHART__.captureTxt();
const ansi24Bit  = await window.__GLYPHART__.captureAnsi(80, 28, true);
```

### Allowlisted 28-Method Reference (`window.__GLYPHART__`)

- `listCapabilities()`
- `getState()`
- `setConfig(patch)`
- `setWorkspace(mode)` (`'studio' | 'nodes' | 'paint' | 'glsl'`)
- `applyTemplate(templateId)`
- `selectSculpture(sculptureId)`
- `add3DObject(obj)` / `clear3DObjects()`
- `extrudeSvg(name, svgMarkup, color?)`
- `setGlslShader(code, enable?)`
- `setLayers(layers)` (up to 5 layers)
- `setKeyframes(keyframes, duration?)`
- `loadGlyphProject(rawJson)` / `exportGlyphProject()`
- `capturePng(options?)` / `captureSvg(options?)` (`{ transparent: true }` for a transparent background, API 5.6.0) / `captureTxt()` / `captureAnsi(cols?, rows?, includeBg?)` (return a value or a `Promise`: always `await` them)
- `exportMp4(options?)` / `exportWebmAlpha(options?)` / `exportPngSequence(options?)` (API 5.7.0: `{ durationSec?, fps?, transparent? }`, one export at a time) with `getExportStatus()`, `readExportChunk(exportId, index)`, `cancelExport(exportId?)`, `releaseExport(exportId?)`
- `captureCellGridJson({ frame?, fps? }?)` (API 5.8.0: cell-grid JSON of the current or of a timeline frame), `setDepthMap(pngBase64 | null)` and `getDepthStatus()` (API 5.8.0: depth map of the loaded image)

Wait for the API with `await window.__GLYPHART_READY__` (or the `glyphart:ready` DOM event / postMessage): it is installed a few ms after the page loads.

---

## Structured `postMessage` RPC Bridge

External frames and automation harnesses can drive GlyphArt Studio safely over `window.postMessage` using the same 28-method allowlist (no `eval`, no prototype traversal). Use `glyphart:call` (`-> glyphart:result`); the legacy `glyphforge:call` (`-> glyphforge:result`) is still accepted as a deprecated alias:

```js
const STUDIO_ORIGIN = 'https://andreafinazziinfo.github.io'; // origin of the Studio you are driving

targetWindow.postMessage(
  {
    type: 'glyphart:call',
    id: 'job-42',
    method: 'applyTemplate',
    args: ['saas_quantum_stack'],
  },
  STUDIO_ORIGIN // avoid '*'
);

window.addEventListener('message', (event) => {
  if (event.origin !== STUDIO_ORIGIN) return;
  if (event.data?.type === 'glyphart:result' && event.data.id === 'job-42') {
    console.log(event.data); // { type: 'glyphart:result', id: 'job-42', ok: true, result: true }
  }
});
```

The Studio ignores messages whose sender origin is neither its own origin nor one opted in via AI Copilot -> Live MCP -> postMessage origins; opaque (`null`) origins are never accepted. Replies are posted to the caller's origin, never `*`.

---

## Client Configuration

### Claude Desktop

Add to `~/Library/Application Support/Claude/claude_desktop_config.json` (macOS) or `%APPDATA%\Claude\claude_desktop_config.json` (Windows):

```json
{
  "mcpServers": {
    "glyphart": {
      "command": "node",
      "args": ["/absolute/path/to/glyphart-studio/packages/mcp-bridge/server.mjs"]
    }
  }
}
```

### Cursor & Claude Code

Add to `.cursor/mcp.json` or `.mcp.json`:

```json
{
  "mcpServers": {
    "glyphart": {
      "command": "node",
      "args": ["./packages/mcp-bridge/server.mjs"]
    }
  }
}
```

### Antigravity

Add to your Antigravity MCP settings (`mcp_config.json`):

```json
{
  "mcpServers": {
    "glyphart": {
      "command": "node",
      "args": ["/absolute/path/to/glyphart-studio/packages/mcp-bridge/server.mjs"],
      "transport": "stdio"
    }
  }
}
```

> After the first npm publish (coming soon: the package is not on npm yet), if installed globally (`npm i -g @glyphart/mcp-bridge`), you can replace `"command": "node", "args": [...]` with `"command": "glyphart-mcp", "args": []` (plus `glyphart-relay` and `glyphart-render`).

---

## Quick Smoke Test

```bash
printf '%s\n%s\n%s\n%s\n' \
  '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"smoke-test","version":"1.0.0"}}}' \
  '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}' \
  '{"jsonrpc":"2.0","id":3,"method":"resources/list","params":{}}' \
  '{"jsonrpc":"2.0","id":4,"method":"tools/call","params":{"name":"live_studio_status","arguments":{}}}' \
  | node packages/mcp-bridge/server.mjs
```
