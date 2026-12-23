# AI Agent Automation & Integration Guide — GlyphArt Studio (v6.0)

This guide is the technical reference for AI agents (**Antigravity, Claude Desktop, Cursor, Windsurf**, Playwright browser agents, and automated creative pipelines) controlling **GlyphArt Studio**.

GlyphArt Studio exposes **five complementary control planes**, so an agent can operate headless (via MCP / CLI / `.glyph` JSON files) or interactively inside a live browser viewport (via Two-Way WebSocket Relay / `window.__GLYPHART__` / `postMessage` RPC / Optional In-App AI Copilot):

| Integration Path | Best For | Requirements |
| :--- | :--- | :--- |
| **Path 1 — Local MCP Server (16 Tools)** (`@glyphart/mcp-bridge`) | Exploring catalogs, composing `.glyph` projects, linting GLSL, generating `#preset=` URLs, `<glyph-player>` embeds (`@glyphart/player`), ANSI banners, **and driving live open browser tabs via `live_studio_status`, `live_studio_call`, `live_studio_export` & `live_studio_set_shader`** | Node.js `>= 20` (zero npm dependencies) |
| **Path 2 — Two-Way Live WebSocket Relay** (`npm run mcp:relay`) | Controlling the user's open browser tab live from Cursor, Claude Code, or Antigravity over `ws://127.0.0.1:4179` (connected with 1 click in the `AI Copilot` drawer) | `node packages/mcp-bridge/live-relay.mjs` |
| **Path 3 — Direct Browser Control** (`window.__GLYPHART__` & `postMessage`) | Live WebGL rendering, compiling custom shaders in GPU, loading sculptures / extruding SVGs, setting N-Layers & Timeline, capturing PNG / SVG / TXT / ANSI (`window.__GLYPHFORGE__` alias retained) | Any browser or Playwright session |
| **Path 4 — Headless CLI Batch Renderer** (`npm run cli:render`) | Rendering `.glyph` files in CI/scripts directly to `ansi`, `svg`, `html`, `url`, or `json` | `node packages/mcp-bridge/cli-render.mjs` |
| **Path 5 — Direct `.glyph` JSON & In-App AI Copilot** | Zero-runtime project creation, Git-tracked motion templates, offline NL prompt-to-animation, or BYOK/Ollama local LLM control inside the Studio | Valid `GlyphProjectFile` JSON |

> **Video from the command line:** Path 4 has no browser, so it cannot render video. For MP4 / WebM alpha / PNG frames of a `.glyph` in scripts or CI use `npm run render -- scene.glyph -o out.webm` (a real headless browser driving the API 5.7.0 exports of the built Studio, loopback only, reproducible frame hashes): [HEADLESS_RENDER.md](./HEADLESS_RENDER.md).

> **Machine-Readable Discovery Index:** Static deployments also expose [`/llms.txt`](../public/llms.txt) for instant LLM context ingestion.

---

## Path 1: Local MCP Server (`packages/mcp-bridge/server.mjs`)

`@glyphart/mcp-bridge` is a **zero-dependency JSON-RPC 2.0 stdio MCP server** (supports both newline-delimited JSON-RPC and `Content-Length` framing).

### Client Setup JSON

#### Claude Desktop (`claude_desktop_config.json`)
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

#### Cursor (`.cursor/mcp.json` or `~/.cursor/mcp.json`)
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

#### Antigravity (`mcp_config.json`)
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

#### Windsurf (`~/.codeium/windsurf/mcp_config.json`)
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

> **Quick Stdio Smoke Test:**
> ```bash
> printf '%s\n%s\n' \
>   '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2024-11-05","capabilities":{},"clientInfo":{"name":"agent","version":"1.0.0"}}}' \
>   '{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}' \
>   | node packages/mcp-bridge/server.mjs
> ```

---

### Complete Reference of All 16 MCP tools

| # | Tool Name | Key Arguments | Returns |
| :-: | :--- | :--- | :--- |
| 1 | **`list_scenes`** | *(none)* — Lists all GPU scenes, the 12 render styles, 5 blend modes, and 6 built-in 4-stop palettes. | `{ scenes, renderStyles, blendModes, palettes }` |
| 2 | **`list_sculptures_and_assets`** | Optional: `sculptureCategory`, `svgCategory`, `onlineCategory` — Lists the 16 offline 3D sculptures, 16 `SVG → 3D` emblems, and 12 Khronos sample `.glb`/`.gltf` models (each with its own license, not all CC0). | `{ counts, catalogTotals, sculptures, svgIcons, onlineModels }` |
| 3 | **`list_templates`** | Optional: `category`, `renderStyle`, `scene`, `search` — Searches and filters all 60 curated live-preview templates across 8 categories. | `{ total, matched, categories, templates }` |
| 4 | **`compose_glyph_project`** | Optional: `name`, `scene`, `builtInSculpture`, `renderStyle`, `colors`, `cellSize`, `speed`, `intensity`, `scale`, `kineticText`, `bloom`, `trails`, `glitch`, `rgbSplit`, `scanlines`, `seamlessLoop`, `loopDuration`, `layers` (up to 5), `sceneObjects`, `keyframes`, `timelineDuration`, `customShaderCode`, `baseUrl` — Composes a validated `.glyph` v5.0 project + live share URL. | `{ project, projectJson, hash, url, validation }` |
| 5 | **`create_preset_url`** | Optional: `scene`, `renderStyle`, `colors`, `bloom`, `glitch`, `kineticText`, `seamlessLoop`, `loopDuration`, `overlay`, `baseUrl` — Encodes a `#preset=<base64>` shareable URL hash and normalized `StudioConfig`. | `{ hash, url, config }` |
| 6 | **`validate_glsl_shader`** | **Required:** `code` — Runs static WebGL1 GLSL ES 1.00 & Shadertoy `mainImage()` lint checks (forbidden ES 3.00 calls, `void main()` collisions, balanced delimiters, uniform detection). | `{ valid, errors, warnings, lineCount, uniformsUsed, supportedUniforms }` |
| 7 | **`generate_embed_tag`** | Optional: `scene`, `renderStyle`, `colors`, `cellSize`, `speed`, `intensity`, `bloom`, `trails`, `rgbSplit`, `glitch`, `seamlessLoop`, `loopDuration`, `autoPause`, `scrollReactive`, `hoverBoost`, `kineticText`, `width`, `height`, `cdnUrl` — Generates a `<glyph-player>` HTML snippet + `@glyphart/player` ESM loader. | `{ tag, htmlSnippet }` |
| 8 | **`generate_ansi_banner`** | Optional: `text`, `pattern`, `colors`, `paletteId`, `width`, `height`, `includeBg`, `ramp` — Renders a 24-bit TrueColor ANSI terminal banner + plain-text fallback. | `{ ansi, plainText, cols, rows, pattern, colors, includeBg, byteLength }` |
| 9 | **`inspect_glyph_project`** | **Required:** `rawJson` — Parses and validates an existing `.glyph` (or legacy `StudioConfig`) JSON string with detailed structural summary. | `{ valid, format, version, name, errors, warnings, summary }` |
| 10 | **`get_ai_automation_guide`** | Optional: `topic` — Returns a live machine-readable automation guide covering `window.__GLYPHART__` (`window.__GLYPHFORGE__` alias), `postMessage` RPC, `.glyph` schema, 16 MCP tools, resources, and recipes. | `{ version, browserApi, postMessageRpc, glyphSchema, mcpTools, resources, recipes }` |
| 11 | **`live_studio_status`** | Optional: `port` (default `4179`) — Checks whether the local Two-Way Live WebSocket Relay is running and how many live GlyphArt Studio browser tabs are connected. | `{ relayReachable, connectedClients, relayUrl, clients }` |
| 12 | **`live_studio_call`** | **Required:** `method` (one of the 28 allowlisted API methods); Optional: `args`, `port` (default `4179`), `timeoutMs` (500-30000; export methods up to 180000), `requestId` (idempotency key: a mutating call with the same id is dispatched at most once) — Executes a live command inside the user's open GlyphArt Studio tab via the relay and returns live results (state, GLSL compile status, PNG/SVG/ANSI captures, export metadata and base64 chunks). | `{ ok, method, result, error, semantics, outcomeUnknown? }` |
| 13 | **`live_studio_export`** | **Required:** `format` (mp4, webm-alpha or png-sequence); Optional: `durationSec` (0.5-20, default 2), `fps` (1-60, default 24, at most 600 frames), `transparent` (PNG sequence only), `port`, `timeoutMs` (5000-180000) — API 5.7.0: renders the live scene with the Export Center pipeline, reads the file back in chunks and writes it to `GLYPHART_EXPORT_DIR` (default `<tmp>/glyphart-exports-<uid>`, mode 0600). Returns the path, never the bytes. | `{ ok, path, bytes, sha256, mimeType, frames, fps, durationSec, transparent }` |
| 14 | **`live_studio_set_shader`** | **Required:** `code`; Optional: `enable` (default true), `port` (default 4179), `timeoutMs` (500-30000) — Runs the static GLSL safety guard locally (32 KB cap, banned `#extension`/`#version`/`#pragma`, bounded `for` loops <= 256, anti-recursion) and compiles/applies the shader in the connected Studio tab via the relay with structured 1-based line diagnostics and warnings (ADR-018). | `{ ok, compiled, enabled, stage, error, line, warnings, raw? }` |
| 15 | **`live_studio_capture_cells`** | Optional: `frame` (0-599; default: the frame on screen), `fps` (1-60, default 24, only with a frame), `port` (default 4179) — API 5.8.0: captures the ASCII cell grid as `glyphart-cell-grid` v1 JSON, validates it and writes it to the folder of `live_studio_export`. | `{ ok, path, bytes, sha256, format, version, cols, rows, renderStyle, configHash }` |
| 16 | **`live_studio_depth_map`** | **Required:** `action` (set, clear or status); Optional: `pngBase64` (with set), `port` (default 4179) — API 5.8.0: depth map of the still image loaded in the Studio (PNG, at most 700 KiB and 2048 px per side, base64 only: no path, no URL). | `{ ok, result }` (depth status) or `{ ok: false, error }` |

---

## Path 2: Two-Way Live WebSocket Relay (`npm run mcp:relay`)

To let external MCP clients (**Claude Desktop, Cursor, Windsurf, Antigravity**) drive a live open **GlyphArt Studio** browser viewport in real time:

```bash
# 1. Start the zero-dependency RFC 6455 WebSocket + HTTP relay on 127.0.0.1:4179
#    It prints a random per-start "Relay token" and saves it to ~/.glyphart/relay-4179.token (mode 0600).
npm run mcp:relay

# 2. In GlyphArt Studio, click "AI Copilot" -> "Live MCP", paste the Relay token and click "Connect".
# 3. Your MCP client can now call `live_studio_status`, `live_studio_call`, `live_studio_export` and `live_studio_set_shader` directly!
#    server.mjs reads the token from env GLYPHART_RELAY_TOKEN or from the token file above.
```

The relay (`packages/mcp-bridge/live-relay.mjs`) also exposes local HTTP endpoints on `http://127.0.0.1:4179`. **All of them require `Authorization: Bearer <token>`** and, when called from a browser, an allowlisted `Origin` (default: `http://localhost:*`, `http://127.0.0.1:*`, `https://andreafinazziinfo.github.io`; extend with `--allow-origin <origin>` or `GLYPHART_RELAY_ORIGINS`):
- `GET /status` — Returns active browser connection count and relay metadata.
- `POST /rpc` — Accepts `{ "method": "...", "args": [...] }` (`Content-Type: application/json` only) and forwards the call to the connected browser tab over `ws://127.0.0.1:4179`.

If you configure the MCP server in a client where the relay token file is not readable (other user/container), pin the token on both sides with `GLYPHART_RELAY_TOKEN` in the server `env` block. Without a valid token `live_studio_status` reports `Relay rejected the request (HTTP 401)`. See `docs/security/THREAT_MODEL.md` and `packages/mcp-bridge/README.md` for limits and details.

---

## Path 3: Direct Browser Control (`window.__GLYPHART__` & `postMessage` RPC)

When **GlyphArt Studio** runs in a browser, `src/utils/aiAutomationApi.ts` installs:
1. **`window.__GLYPHART__`** (with backward-compatible alias **`window.__GLYPHFORGE__`**) for direct JS / Playwright evaluation.
2. **`window.postMessage` Structured RPC** (same-origin only by default; other origins must be opted in from AI Copilot -> Live MCP; replies are sent to the caller's origin, never `*`) supporting both **`glyphart:call` / `glyphart:result`** and backward-compatible **`glyphforge:call` / `glyphforge:result`** envelopes with a strict 28-method allowlist.

### 3.1 Complete `window.__GLYPHART__` API Reference

```ts
type MaybePromise<T> = T | Promise<T>;

/** API 5.6.0 (ADR-011). Anything other than the boolean `true` is ignored: the frame stays opaque. */
export interface ExportFrameOptions {
  transparent?: boolean;
}

/** API 5.7.0. durationSec 0.5-20 (default 2), integer fps 1-60 (default 24), at most 600 frames. */
export interface AutomationExportOptions {
  durationSec?: number;
  fps?: number;
  transparent?: boolean; // exportPngSequence only
}

export interface AutomationExportResult {
  exportId: string;
  format: 'mp4' | 'webm-alpha' | 'png-sequence';
  mimeType: string; // video/mp4 | video/webm | application/zip
  fileName: string;
  bytes: number; // at most 32 MiB
  chunkBytes: number; // 4 MiB
  chunkCount: number;
  frames: number;
  durationSec: number;
  fps: number;
  transparent: boolean;
  blobUrl: string | null; // same-origin callers only; revoked on release / expiry
  expiresAt: number; // the result is held 10 minutes, or until the next export / releaseExport
}

/** API 5.8.0. */
export interface DepthStatus {
  hasSource: boolean; // a still image is loaded in the Studio
  source: { width: number; height: number } | null; // a depth map needs this aspect ratio (3 % tolerance)
  kind: 'none' | 'heuristic' | 'map';
  active: boolean;
  depthParallax: number; // 0-1, change it with setConfig
  depthMotion: 'sway' | 'pointer';
  depthInvert: boolean;
  limits: { maxBytes: number; maxSide: number; mimeType: string; aspectTolerance: number };
}

export interface GlyphArtPublicApi {
  readonly version: '5.8.0';

  // Discovery & State
  listCapabilities(): GlyphArtCapabilities;
  getState(): GlyphArtAutomationState;

  // Configuration & Workspace
  setConfig(patch: Partial<StudioConfig>): void;
  setWorkspace(mode: 'studio' | 'nodes' | 'paint' | 'glsl'): void;
  applyTemplate(templateId: string): boolean;

  // 3D Sculptures, Objects & SVG Extrusion
  selectSculpture(sculptureId: BuiltInSculptureId): boolean;
  add3DObject(obj: Partial<SceneObject3D>): SceneObject3D;
  clear3DObjects(): void;
  extrudeSvg(name: string, svgMarkup: string, color?: string): boolean;

  // Live GLSL Lab, N-Layer Stack & Timeline
  setGlslShader(code: string, enable?: boolean): {
    ok: boolean;
    compiled?: boolean;
    error: string | null;
    line: number | null;
    warnings?: string[];
  };
  setLayers(layers: CompositorLayer[]): void; // max 5 layers
  setKeyframes(keyframes: TimelineKeyframe[], duration?: number): void;

  // .glyph Project Import / Export
  loadGlyphProject(rawJson: string): { ok: boolean; error?: string };
  exportGlyphProject(): GlyphProjectFile;

  // Frame & Text Capture
  // All capture* methods return MaybePromise<string | null> (string | null | Promise<string | null>):
  // ALWAYS `await` them. They wait for the on-demand 3D engine and reject if the 3D WebGL context is lost.
  capturePng(options?: ExportFrameOptions): MaybePromise<string | null>; // Data URL "data:image/png;base64,..."; { transparent: true } = alpha-0 background (API 5.6.0)
  captureSvg(options?: ExportFrameOptions): MaybePromise<string | null>; // Multi-style vector SVG string; { transparent: true } = no page background (API 5.6.0)
  captureTxt(): MaybePromise<string | null>; // Plain-text ASCII frame
  captureAnsi(cols?: number, rows?: number, includeBg?: boolean): MaybePromise<string | null>; // 24-bit ANSI string

  // Video & sequence exports (API 5.7.0): the Export Center pipeline, one export at a time
  exportMp4(options?: AutomationExportOptions): Promise<AutomationExportResult>;
  exportWebmAlpha(options?: AutomationExportOptions): Promise<AutomationExportResult>;
  exportPngSequence(options?: AutomationExportOptions): Promise<AutomationExportResult>;
  getExportStatus(): { busy: boolean; running: { exportId: string; format: string; progress: number; startedAt: number } | null; ready: AutomationExportResult | null; limits: object };
  readExportChunk(exportId: string, index: number): Promise<{ exportId: string; index: number; chunkCount: number; bytes: number; base64: string }>;
  cancelExport(exportId?: string): boolean;
  releaseExport(exportId?: string): boolean;

  // Cell grid and image depth (API 5.8.0)
  captureCellGridJson(options?: { frame?: number; fps?: number }): MaybePromise<string | null>; // glyphart-cell-grid v1 JSON
  setDepthMap(image: string | null): Promise<DepthStatus>; // PNG data URL / base64, or null = built-in estimate
  getDepthStatus(): DepthStatus;

  // Diagnostics only (not an RPC method): last ~200 log entries, secrets redacted.
  getLogs?(): readonly LogEntry[];
}
```

#### Method Details & Validation Behavior

| Method | Arguments | Return Value & Notes |
| :--- | :--- | :--- |
| `listCapabilities()` | — | Returns `{ version, scenes, renderStyles, blendModes, palettes, sculptures, svgIcons, onlineModels, templates, templateCategories, methods }`. Always call first to discover valid IDs. |
| `getState()` | — | Returns `{ workspace, config, sceneObjects, keyframes, timelineDuration, gpuTelemetry }`. |
| `setConfig(patch)` | `Partial<StudioConfig>` | Shallow/deep merges valid fields into active studio config (e.g. `{ renderStyle: 'braille_dots', bloom: 0.7, seamlessLoop: true }`). |
| `setWorkspace(mode)` | `'studio' \| 'nodes' \| 'paint' \| 'glsl'` | Switches active UI workspace; throws on invalid mode. |
| `applyTemplate(id)` | `string` (one of 60 template IDs) | Applies template config; returns `false` if ID does not exist. |
| `selectSculpture(id)` | `BuiltInSculptureId` (one of 16 IDs) | Activates `model_3d` scene with the chosen offline procedural sculpture; returns `false` if ID is invalid. |
| `add3DObject(obj)` | `Partial<SceneObject3D>` | Spawns a primitive (`sphere`, `capsule`, `torus`, `box`, `octahedron`, `ring`, `text3d`, `svg3d`) and returns the created `SceneObject3D`. |
| `clear3DObjects()` | — | Removes all custom 3D scene objects. |
| `extrudeSvg(name, svgMarkup, color?)` | `string, string, string?` | Validates `<svg...>` markup and extrudes it into a 3D mesh; returns `false` if markup is invalid. |
| `setGlslShader(code, enable?)` | `string, boolean?` | Runs the static GLSL guard, compiles Shadertoy `mainImage` GLSL ES 1.00 code on the GPU, and returns `{ ok, compiled?, error, line, warnings? }`. |
| `setLayers(layers)` | `CompositorLayer[]` | Sets the N-Layer stack (automatically capped at 5 layers). |
| `setKeyframes(kfs, duration?)` | `TimelineKeyframe[], number?` | Replaces timeline keyframes and optionally updates timeline duration (`> 0`). |
| `loadGlyphProject(rawJson)` | `string` | Parses and restores a full `.glyph` JSON: single-scene v5.0, or multi-scene v7.0 (`format: "glyphart-multiscene"`, ADR-027: all scenes are loaded and replace the open project), or legacy `StudioConfig` JSON. |
| `exportGlyphProject()` | — | Returns the open scene as a single-scene v5.0 `GlyphProjectFile` object (never v7, even when the project has several scenes). |
| `capturePng(options?)` | `{ transparent?: boolean }` | **Async: `await` it.** Captures the current GPU canvas as a Base64 PNG Data URL (`data:image/png;base64,...`). With `{ transparent: true }` (API 5.6.0) the background has alpha 0; glyph pixels keep their anti-aliased coverage and bloom/glow a partial alpha. |
| `captureSvg(options?)` | `{ transparent?: boolean }` | **Async: `await` it.** Captures the current frame as a multi-style vector `<svg>` document string. With `{ transparent: true }` (API 5.6.0) the root `<svg>` has no page background (per-cell ANSI background rectangles are kept). |
| `captureTxt()` | — | **Async: `await` it.** Captures the current frame as plain-text ASCII art. |
| `captureAnsi(cols?, rows?, includeBg?)` | `number?, number?, boolean?` | **Async: `await` it.** Captures a 24-bit TrueColor ANSI frame (`\x1b[38;2;R;G;Bm...`). |
| `exportMp4(options?)` | `{ durationSec?, fps? }` | **Async (API 5.7.0).** Offline H.264 MP4 of the live scene with the timeline and the loaded audio baked in, exactly like the Export Center button. Needs a browser with an H.264 encoder; `{ transparent: true }` is refused (MP4 has no alpha). |
| `exportWebmAlpha(options?)` | `{ durationSec?, fps? }` | **Async (API 5.7.0).** WebM VP9/VP8 with alpha (ADR-011), video only. |
| `exportPngSequence(options?)` | `{ durationSec?, fps?, transparent? }` | **Async (API 5.7.0).** Stored ZIP of PNG frames (`frame_0001.png`...); `{ transparent: true }` gives alpha-0 backgrounds. |
| `getExportStatus()` | — | `{ busy, running, ready, limits }`: progress of the running export (0-100), the finished one held in memory, and the hard limits. |
| `readExportChunk(exportId, index)` | `string, integer` | **Async.** `{ exportId, index, chunkCount, bytes, base64 }`, 4 MiB raw per chunk: read `0 .. chunkCount-1` and concatenate. |
| `cancelExport(exportId?)` | `string?` | Aborts the running export (only that one when an id is given; `true` if it was cancelled); the awaiting call rejects with `[EXPORT_CANCELLED]`. |
| `releaseExport(exportId?)` | `string?` | Frees the held result and revokes its `blobUrl` (`true` if it existed). |
| `captureCellGridJson(options?)` | `{ frame?, fps? }` | **Async (API 5.8.0).** `glyphart-cell-grid` v1 JSON (glyph, fg, bg per cell, at most 140x80; `chars` = `captureTxt()`). `{ frame: 0-599, fps: 1-60 }` renders that timeline frame like an offline export (at most 20 s of timeline, about 25 s of rendering). |
| `setDepthMap(image)` | `string \| null` | **Async (API 5.8.0).** Grayscale PNG (white = near, same aspect as the loaded image, at most 700 KiB and 2048 px per side) as data URL or base64; `null` goes back to the built-in estimate. Refusals start with a `[DEPTH_*]` code. The image itself is loaded by the user in the Studio. |
| `getDepthStatus()` | — | **API 5.8.0.** Depth settings, size of the loaded image, `kind` (`none`, `heuristic`, `map`) and the map limits. |

**Transparent captures (API 5.6.0, ADR-011).** `capturePng` and `captureSvg` take an optional `{ transparent: true }`; omitted, or any value other than the boolean `true`, returns exactly the previous opaque output. Over `postMessage` and the relay (`live_studio_call`) pass it as the first argument: `args: [{ "transparent": true }]`. `captureTxt` / `captureAnsi` have no background to remove. Transparent video and sequence exports are in the API since 5.7.0 (`exportWebmAlpha`, `exportPngSequence({ transparent: true })`, see below); GIF with 1-bit transparency is in the Export Center UI only. Full details: [AUTOMATION_API.md](./AUTOMATION_API.md).

---

**Video and sequence exports (API 5.7.0, Piano v9 N4).** The three `export*` methods run the same code as the Export Center (timeline baked, offline audio bands, the deterministic `renderStep`), then hand the file back instead of downloading it. Limits, all enforced in the tab: `durationSec` 0.5-20 (default 2), integer `fps` 1-60 (default 24), at most **600 frames**, at most **32 MiB** (`[EXPORT_TOO_LARGE]` otherwise), about **170 s** of rendering (`[EXPORT_TIMEOUT]`), **one export at a time** (a second call, or an Export Center export, gets `[EXPORT_BUSY]`). Errors start with a code in brackets: `EXPORT_INVALID_OPTIONS`, `EXPORT_BUSY`, `EXPORT_UNAVAILABLE`, `EXPORT_TOO_LARGE`, `EXPORT_TIMEOUT`, `EXPORT_CANCELLED`, `EXPORT_NOT_FOUND`. Only one result is held (a new export, `releaseExport` or 10 minutes free it). Same-origin scripts can `fetch(result.blobUrl)`; postMessage and relay callers read `readExportChunk(exportId, i)` for `i < chunkCount` and decode the base64. Over the relay the export methods are `non-idempotent` (each call renders again): send a `requestId`, and after a timeout check `getExportStatus` instead of retrying blindly. From an MCP client, `live_studio_export` does all of this and writes the file to disk. Full details: [AUTOMATION_API.md](./AUTOMATION_API.md).

**Ready signal (TD-051).** The API is installed a few ms after the page loads, when its on-demand chunk arrives. Wait for it with `await window.__GLYPHART_READY__` (a Promise resolved with the API), the `glyphart:ready` DOM event on `window`, or, from an embedding page, the `{ type: 'glyphart:ready', version, methods }` message (sent to `window.parent` / `window.opener`, only to origins allowed to call the bridge). `glyphart:call` messages sent before that are buffered (up to 32, allowed origins only) and answered once the bridge is installed; a call over the cap gets an immediate `[RPC_NOT_READY]` error. Option and busy errors of the `export*` methods are thrown synchronously: wrap the call in `try { await ... }`.

### 3.2 Structured `window.postMessage` RPC Protocol

When embedding GlyphArt inside an `<iframe>` or driving it from a parent orchestrator window, send structured messages matching this exact envelope:

**Request (`parent → glyphartWindow`):**
```json
{
  "type": "glyphart:call",
  "id": "req-001",
  "method": "selectSculpture",
  "args": ["wolf_lowpoly"]
}
```

**Response (`glyphartWindow → event.source`):**
```json
{
  "type": "glyphart:result",
  "id": "req-001",
  "ok": true,
  "result": true
}
```

**Error Response (e.g., non-allowlisted method or invalid arguments):**
```json
{
  "type": "glyphart:result",
  "id": "req-002",
  "ok": false,
  "error": "Method \"eval\" is not allowed."
}
```

Only the **28 allowlisted methods** in `ALLOWED_RPC_METHODS` (`listCapabilities`, `getState`, `setConfig`, `setWorkspace`, `applyTemplate`, `selectSculpture`, `add3DObject`, `clear3DObjects`, `extrudeSvg`, `setGlslShader`, `setLayers`, `setKeyframes`, `loadGlyphProject`, `exportGlyphProject`, `capturePng`, `captureSvg`, `captureTxt`, `captureAnsi`, `exportMp4`, `exportWebmAlpha`, `exportPngSequence`, `getExportStatus`, `readExportChunk`, `cancelExport`, `releaseExport`, `captureCellGridJson`, `setDepthMap`, `getDepthStatus`) can be invoked over `postMessage`.

#### Minimal Parent-Frame RPC Helper
```ts
// `studioOrigin` is the exact origin of the Studio, e.g. 'https://andreafinazziinfo.github.io' or
// 'http://localhost:5173'. Never use '*': the call and the reply must stay between the two origins.
// Cross-origin callers must also be opted in from AI Copilot -> Live MCP -> "Allowed postMessage origins".
function callGlyphArt(
  targetWin: Window,
  studioOrigin: string,
  method: string,
  args: unknown[] = [],
): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const id = `gf_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const onMessage = (e: MessageEvent) => {
      if (e.origin !== studioOrigin || e.source !== targetWin) return; // ignore anyone else
      if (e.data?.type === 'glyphart:result' && e.data?.id === id) {
        window.removeEventListener('message', onMessage);
        if (e.data.ok) resolve(e.data.result);
        else reject(new Error(e.data.error || 'RPC call failed'));
      }
    };
    window.addEventListener('message', onMessage);
    targetWin.postMessage({ type: 'glyphart:call', id, method, args }, studioOrigin);
  });
}

// Ready signal (TD-051): the Studio posts { type: 'glyphart:ready', version, methods } to its parent
// once the bridge is installed. Calls sent earlier are buffered (up to 32), so this wait is optional.
function whenGlyphArtReady(targetWin: Window, studioOrigin: string): Promise<{ version: string }> {
  return new Promise((resolve) => {
    const onReady = (e: MessageEvent) => {
      if (e.origin !== studioOrigin || e.source !== targetWin || e.data?.type !== 'glyphart:ready') return;
      window.removeEventListener('message', onReady);
      resolve(e.data);
    };
    window.addEventListener('message', onReady);
  });
}
```

---

### 3.3 Runnable Playwright / Browser-Agent Automation Script

This complete script opens GlyphArt, loads the `wolf_lowpoly` sculpture, extrudes a custom SVG emblem, adds an N-Layer aurora backdrop + 2 timeline keyframes, tests a custom WebGL1 GLSL shader, and saves **PNG**, **SVG**, **24-bit ANSI `.ans`**, and **`.glyph`** artifacts to disk:

```mjs
// save as automate-glyphart.mjs — run with: node automate-glyphart.mjs
import fs from 'node:fs/promises';
import { chromium } from 'playwright';

const HUB_URL = process.env.GLYPHART_URL || 'http://localhost:5173/';

const browser = await chromium.launch({
  headless: true,
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  await page.goto(HUB_URL, { waitUntil: 'networkidle' });
  await page.evaluate(() => window.__GLYPHART_READY__); // resolves once the lazily loaded API is installed

  // 1. Inspect available capabilities
  const caps = await page.evaluate(() => window.__GLYPHART__.listCapabilities());
  console.log(`Connected to GlyphArt API v${caps.version} (${caps.sculptures.length} sculptures, ${caps.templates.length} templates)`);

  // 2. Load 3D Cyber Wolf + N-Layer Aurora + Seamless Loop + Timeline Keyframes
  await page.evaluate(() => {
    const gf = window.__GLYPHART__;
    gf.selectSculpture('wolf_lowpoly');
    gf.setConfig({
      renderStyle: 'ascii',
      cellSize: 8,
      colors: ['#1638b8', '#38bdf8', '#a855f7', '#ffffff'],
      bloom: 0.65,
      trails: 0.3,
      edgeDetection: true,
      seamlessLoop: true,
      loopDuration: 6,
    });
    gf.setLayers([
      {
        id: 'layer-aurora',
        name: 'Aurora Backdrop',
        enabled: true,
        scene: 'curl_aurora',
        opacity: 0.45,
        blendMode: 'screen',
        scale: 1.15,
        speed: 0.8,
      },
    ]);
    gf.setKeyframes(
      [
        {
          id: 'kf-start',
          time: 0,
          easing: 'easeInOut',
          label: 'Intro',
          values: {
            speed: 1.0, intensity: 1.0, scale: 1.0, cellSize: 8,
            bloom: 0.55, trails: 0.25, glitch: 0.0, rgbSplit: 0.1,
            kaleidoscope: 0, waveWarp: 0.0, orbitYaw: -0.4, orbitPitch: 0.05,
            colors: ['#1638b8', '#38bdf8', '#a855f7', '#ffffff'],
          },
        },
        {
          id: 'kf-peak',
          time: 3,
          easing: 'elastic',
          label: 'Pulse',
          values: {
            speed: 1.25, intensity: 1.35, scale: 1.12, cellSize: 7,
            bloom: 0.8, trails: 0.38, glitch: 0.12, rgbSplit: 0.22,
            kaleidoscope: 0, waveWarp: 0.08, orbitYaw: 0.5, orbitPitch: -0.05,
            colors: ['#2e1065', '#7c3aed', '#38bdf8', '#f5f3ff'],
          },
        },
      ],
      6
    );
  });

  // Let a few WebGL frames render
  await page.waitForTimeout(350);

  // 3. Capture PNG, SVG, 24-bit ANSI, and full .glyph project
  const outputs = await page.evaluate(async () => {
    const gf = window.__GLYPHART__;
    return {
      png: await gf.capturePng(), // capture* may return a Promise: always await
      pngAlpha: await gf.capturePng({ transparent: true }), // API 5.6.0: alpha-0 background
      svg: await gf.captureSvg(),
      ansi: await gf.captureAnsi(90, 34, true),
      project: gf.exportGlyphProject(),
    };
  });

  if (outputs.png?.startsWith('data:image/png;base64,')) {
    const pngBuf = Buffer.from(outputs.png.split(',')[1], 'base64');
    await fs.writeFile('wolf-ascii.png', pngBuf);
  }
  if (outputs.pngAlpha?.startsWith('data:image/png;base64,')) {
    await fs.writeFile('wolf-ascii-alpha.png', Buffer.from(outputs.pngAlpha.split(',')[1], 'base64'));
  }
  if (outputs.svg) await fs.writeFile('wolf-ascii.svg', outputs.svg, 'utf8');
  if (outputs.ansi) await fs.writeFile('wolf-ascii.ans', outputs.ansi, 'utf8');
  await fs.writeFile('wolf-aurora.glyph', JSON.stringify(outputs.project, null, 2), 'utf8');

  // 3b. API 5.7.0: a 2 s transparent WebM, read back in base64 chunks (4 MiB each)
  const webm = await page.evaluate(async () => {
    const gf = window.__GLYPHART__;
    const meta = await gf.exportWebmAlpha({ durationSec: 2, fps: 24 });
    const chunks = [];
    for (let i = 0; i < meta.chunkCount; i++) chunks.push((await gf.readExportChunk(meta.exportId, i)).base64);
    gf.releaseExport(meta.exportId);
    return chunks;
  });
  await fs.writeFile('wolf-alpha.webm', Buffer.concat(webm.map((c) => Buffer.from(c, 'base64'))));

  // 4. Bonus: Extrude a custom SVG logo & test a custom WebGL1 GLSL shader
  const svgOk = await page.evaluate(() =>
    window.__GLYPHART__.extrudeSvg(
      'BrandStar',
      '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path fill="#38bdf8" d="M50 8 L61 36 L91 38 L68 57 L75 87 L50 71 L25 87 L32 57 L9 38 L39 36 Z"/></svg>',
      '#38bdf8'
    )
  );
  const glslRes = await page.evaluate(() =>
    window.__GLYPHART__.setGlslShader(
      `#define FREQ 14.0 // @slider 4.0 32.0
void mainImage(out vec4 fragColor, in vec2 fragCoord) {
  vec2 uv = (fragCoord - 0.5 * iResolution.xy) / max(min(iResolution.x, iResolution.y), 1.0);
  float r = length(uv);
  float w = 0.5 + 0.5 * sin(r * FREQ - iTime * 3.0 + u_audio.x * 4.0);
  vec3 col = mix(vec3(0.08, 0.22, 0.72), vec3(0.22, 0.75, 0.98), w);
  fragColor = vec4(col * exp(-r * 0.9), 1.0);
}`,
      true
    )
  );

  console.log({ svgOk, glslRes, saved: ['wolf-ascii.png', 'wolf-ascii.svg', 'wolf-ascii.ans', 'wolf-aurora.glyph'] });
} finally {
  await browser.close();
}
```

---

## Path 5: Generating `.glyph` Files Directly (Schema & Ready-to-Use Recipes)

A `.glyph` file is a UTF-8 JSON document parsed by `parseGlyphProject()` (`src/utils/projectCodec.ts`). Any omitted fields inside `config` are automatically merged with `DEFAULT_CONFIG`, making hand-crafted or AI-generated `.glyph` files resilient and concise.

### 5.1 `.glyph` JSON Schema Summary

```ts
interface GlyphProjectFile {
  format: 'glyphart-project'; // Required magic identifier
  version: '5.0';               // Schema version (supports v5.0 & v5.5 fields)
  name: string;                 // Human-readable project name
  savedAt: number;              // Unix epoch ms
  config: Partial<StudioConfig>;// Merged with DEFAULT_CONFIG on load
  timeline: {
    duration: number;           // Seconds (e.g. 4, 6, 8, 12, 16, 24, 30)
    keyframes: TimelineKeyframe[];
  };
  sceneObjects: SceneObject3D[];// Custom 3D primitives, text3d, svg3d
  paint: { frames: unknown[]; fps: number; activeFrameIdx: number } | null;
  nodeGraph: { nodes: unknown[]; edges: unknown[] } | null;
}
```

**Multi-scene projects (`.glyph` v7, ADR-027).** A file with `format: "glyphart-multiscene"` and `version: "7.0"` holds `scenes[]` (each with its own `config`, `timeline`, `sceneObjects`, optional `transition` and variable `bindings`), `activeScene` and shared `variables[]`. Who reads it: the **Studio** (file, drop, `loadGlyphProject`) loads every scene; the **player** (`parsePreset`, `npx @glyphart/player encode`) and the **CLI renderer** (`glyphart render`) use only the scene that was open when the file was saved (`activeScene`) and say so on stderr; **`compose_glyph_project` writes v5 only** and **`inspect_glyph_project` rejects v7** ("Unrecognized project format"): for a single scene of a v7 project use the per-scene *Export scene … as .glyph* button in the Studio *Project* tab (it writes a v5 file), then give that file to the tools. Hand-written files should stay v5 unless you need several scenes.

**Valid Enumeration Values (Verified Against `src/types/studio.ts`):**
- **`scene`:** `'humanoid_3d' | 'model_3d' | 'ribbons' | 'sdf_torus' | 'fluid_swirl' | 'curl_aurora' | 'topo_waves' | 'kinetic_text' | 'media_upload' | 'fire_embers' | 'water_caustics' | 'wind_flow'`
- **`renderStyle`:** `'ascii' | 'halftone' | 'pixel' | 'atkinson' | 'braille_dots' | 'native' | 'crt_vhs' | 'liquid_glass' | 'contour_ink' | 'risograph' | 'stipple_dither' | 'edge'` (browser API, `.glyph` import, MCP `list_scenes` / `compose_glyph_project` / `create_preset_url` / `generate_embed_tag` and `glyphart render` all accept the full set; the offline CLI draws the last 7 with the `ascii` glyph ramp and prints a warning, since they are GPU looks)
- **`rampId`:** `'full_ascii_64' | 'detailed' | 'letters_digits' | 'symbols_only' | 'binary_hex' | 'tech' | 'blocks' | 'braille' | 'custom'`
- **`fontId`:** `'mono' | 'condensed' | 'slab' | 'retro'`
- **`blendMode`:** `'normal' | 'add' | 'screen' | 'difference' | 'mask'`
- **`builtInSculpture`:** `'cyber_humanoid' | 'wolf_lowpoly' | 'butterfly_wings' | 'jellyfish_bio' | 'shark_mech' | 'cyber_skull' | 'saturn_planet' | 'dna_helix' | 'space_rocket' | 'floating_crystal' | 'cyber_eye' | 'pulsing_heart' | 'ancient_bust' | 'bonsai_tree' | 'dragon_coil' | 'mech_drone'`
- **`audioRouting` targets:** `'none' | 'intensity' | 'bloom' | 'glitch' | 'rgbSplit' | 'scale' | 'kaleidoscope'`
- **`easing`:** `'linear' | 'easeInOut' | 'elastic' | 'spring'`

---

### 5.2 Recipe 1 — Cyber Wolf 3D + N-Layer Aurora

Save as `cyber-wolf-aurora.glyph` and drop directly onto the GlyphArt window (or load via `window.__GLYPHART__.loadGlyphProject()`):

```json
{
  "format": "glyphart-project",
  "version": "5.0",
  "name": "Cyber Wolf 3D + N-Layer Aurora",
  "savedAt": 1765000000000,
  "config": {
    "scene": "model_3d",
    "builtInSculpture": "wolf_lowpoly",
    "playing": true,
    "speed": 1.0,
    "intensity": 1.15,
    "scale": 1.05,
    "renderStyle": "ascii",
    "cellSize": 8,
    "rampId": "full_ascii_64",
    "fontId": "mono",
    "edgeDetection": true,
    "edgeThreshold": 0.26,
    "colorMode": "palette",
    "paletteId": "glyphart_cosmic",
    "colors": ["#1638b8", "#38bdf8", "#a855f7", "#ffffff"],
    "contrast": 1.18,
    "bloom": 0.68,
    "trails": 0.28,
    "rgbSplit": 0.14,
    "particles": 0.4,
    "vignette": 0.24,
    "pbrEnvironment": true,
    "seamlessLoop": true,
    "loopDuration": 6,
    "layers": [
      {
        "id": "layer_aurora",
        "name": "Aurora Plasma",
        "enabled": true,
        "scene": "curl_aurora",
        "opacity": 0.42,
        "blendMode": "screen",
        "scale": 1.1,
        "speed": 0.75
      },
      {
        "id": "layer_ridges",
        "name": "Topo Horizon",
        "enabled": true,
        "scene": "topo_waves",
        "opacity": 0.25,
        "blendMode": "add",
        "scale": 1.35,
        "speed": 0.5
      }
    ]
  },
  "timeline": {
    "duration": 6,
    "keyframes": [
      {
        "id": "kf_0",
        "time": 0,
        "easing": "easeInOut",
        "label": "Alpha Start",
        "values": {
          "speed": 1.0, "intensity": 1.1, "scale": 1.0, "cellSize": 8,
          "bloom": 0.58, "trails": 0.25, "glitch": 0.0, "rgbSplit": 0.1,
          "kaleidoscope": 0, "waveWarp": 0.0, "orbitYaw": -0.35, "orbitPitch": 0.06,
          "colors": ["#1638b8", "#38bdf8", "#a855f7", "#ffffff"]
        }
      },
      {
        "id": "kf_1",
        "time": 3,
        "easing": "spring",
        "label": "Apex Glow",
        "values": {
          "speed": 1.15, "intensity": 1.35, "scale": 1.12, "cellSize": 7,
          "bloom": 0.82, "trails": 0.36, "glitch": 0.08, "rgbSplit": 0.22,
          "kaleidoscope": 0, "waveWarp": 0.06, "orbitYaw": 0.35, "orbitPitch": -0.04,
          "colors": ["#0f296b", "#0284c7", "#7dd3fc", "#ffffff"]
        }
      }
    ]
  },
  "sceneObjects": [],
  "paint": null,
  "nodeGraph": null
}
```

---

### 5.3 Recipe 2 — Custom Shadertoy GLSL + Audio Reactive

Save as `audio-plasma-glsl.glyph` — includes live `@slider` uniforms, `u_audio` bass/mid/treble reactivity, and WebGL1-safe math:

```json
{
  "format": "glyphart-project",
  "version": "5.0",
  "name": "Audio-Reactive Cyber Vortex GLSL",
  "savedAt": 1765000000000,
  "config": {
    "scene": "ribbons",
    "playing": true,
    "speed": 1.0,
    "intensity": 1.2,
    "renderStyle": "ascii",
    "cellSize": 7,
    "rampId": "tech",
    "edgeDetection": true,
    "ansiBg": true,
    "audioReactive": true,
    "audioGain": 1.5,
    "audioRouting": {
      "bass": "intensity",
      "mid": "bloom",
      "treble": "rgbSplit"
    },
    "colors": ["#064e3b", "#10b981", "#38bdf8", "#ffffff"],
    "bloom": 0.72,
    "trails": 0.35,
    "rgbSplit": 0.18,
    "scanlines": 0.18,
    "customShader": {
      "enabled": true,
      "code": "#define RING_DENSITY 16.0 // @slider 4.0 36.0\n#define TWIST_AMT 2.4 // @slider 0.0 6.0\n#define AUDIO_BOOST 1.6 // @slider 0.0 3.0\n\nvoid mainImage(out vec4 fragColor, in vec2 fragCoord) {\n  vec2 uv = (fragCoord - 0.5 * iResolution.xy) / max(min(iResolution.x, iResolution.y), 1.0);\n  float r = length(uv);\n  float ang = atan(uv.y, uv.x);\n  float bass = u_audio.x * AUDIO_BOOST;\n  float mid = u_audio.y * AUDIO_BOOST;\n  float treble = u_audio.z * AUDIO_BOOST;\n\n  float spiral = sin(r * RING_DENSITY - iTime * 3.2 + ang * TWIST_AMT + bass * 3.0) * 0.5 + 0.5;\n  float rings = cos(r * (RING_DENSITY * 0.65) + iTime * 2.1 - mid * 2.5) * 0.5 + 0.5;\n  float core = exp(-r * 1.45) * (0.7 + bass * 0.8);\n  float energy = clamp(spiral * 0.55 + rings * 0.45 + core, 0.0, 1.5);\n\n  vec3 cA = vec3(0.04, 0.30, 0.24);\n  vec3 cB = vec3(0.06, 0.76, 0.58);\n  vec3 cC = vec3(0.22, 0.75, 0.98);\n  vec3 col = mix(cA, cB, spiral);\n  col = mix(col, cC, rings * 0.65 + treble * 0.25);\n  col += vec3(1.0) * pow(max(energy - 0.55, 0.0), 2.5) * 0.85;\n  fragColor = vec4(col * (0.25 + energy), 1.0);\n}"
    }
  },
  "timeline": { "duration": 8, "keyframes": [] },
  "sceneObjects": [],
  "paint": null,
  "nodeGraph": null
}
```

---

### 5.4 Recipe 3 — Brand Logo `SVG → 3D` + Seamless Loop

Save as `brand-logo-svg3d-loop.glyph` — extrudes a geometric emblem into a PBR 3D mesh with continuous 6-second seamless looping ready for GIF/MP4/Web Embed export:

```json
{
  "format": "glyphart-project",
  "version": "5.0",
  "name": "Brand Logo SVG-to-3D Seamless Loop",
  "savedAt": 1765000000000,
  "config": {
    "scene": "model_3d",
    "builtInSculpture": "floating_crystal",
    "playing": true,
    "speed": 1.0,
    "intensity": 1.1,
    "scale": 1.0,
    "renderStyle": "ascii",
    "cellSize": 8,
    "rampId": "full_ascii_64",
    "edgeDetection": true,
    "edgeThreshold": 0.24,
    "colors": ["#0f296b", "#0284c7", "#7dd3fc", "#ffffff"],
    "bloom": 0.55,
    "trails": 0.2,
    "rgbSplit": 0.08,
    "pbrEnvironment": true,
    "seamlessLoop": true,
    "loopDuration": 6,
    "embedAutoPause": true,
    "embedScrollReactive": true,
    "embedHoverBoost": true,
    "layers": []
  },
  "timeline": { "duration": 6, "keyframes": [] },
  "sceneObjects": [
    {
      "id": "brand_emblem_svg3d",
      "name": "Brand Shield Emblem",
      "kind": "svg3d",
      "position": [0, 0, 0.25],
      "rotation": [0, 0, 0],
      "scale": [1.35, 1.35, 1.35],
      "color": "#38bdf8",
      "emissive": true,
      "svgMarkup": "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"0 0 100 100\"><path fill=\"#38bdf8\" d=\"M50 10 L84 22 L80 54 C76 74 64 84 50 92 C36 84 24 74 20 54 L16 22 Z\"/><path fill=\"#0a0a0f\" d=\"M50 26 L68 34 L65 54 C62 66 56 72 50 78 L50 26 Z\"/></svg>",
      "extrudeDepth": 0.28,
      "roughness": 0.22,
      "metalness": 0.78,
      "wireframe": false,
      "visible": true,
      "autoSpin": 1.0472
    }
  ],
  "paint": null,
  "nodeGraph": null
}
```

---

## WebGL1 GLSL ES 1.00 Safety Rules (Zero-Failure Shader Authoring)

GlyphArt's Live GLSL Lab wraps user shaders inside `buildCustomGlslFragmentShader()` (`src/engine/shaders.ts`), targeting **strict WebGL1 GLSL ES 1.00** so shaders run identically across WebGL1 and WebGL2 GPUs without driver rejections or NaN blackouts.

### Pre-Bound Wrapper Header (Do NOT Redeclare)
```glsl
precision highp float;
uniform float iTime;        // Continuous time in seconds
uniform vec2 iResolution;   // Canvas resolution in pixels
uniform vec4 iMouse;        // Cursor coordinates in pixels
uniform vec3 u_audio;       // Audio FFT bands: (bass, mid, treble) in 0..1+
uniform float iFrame;       // Frame counter
varying vec2 vUv;           // Normalized UV (0..1)
```

### Mandatory Checklist for AI-Generated Shaders
1. **Required Entry Point:** Always define `void mainImage(out vec4 fragColor, in vec2 fragCoord)` and write the final color to `fragColor` (never define `void main()` and avoid writing `gl_FragColor` directly).
2. **Never Use GLSL ES 3.00 Features:**
   - No `#version 300 es`, no `layout(...)`, no `in`/`out` globals (use `vUv` instead).
   - Use `texture2D(...)`, NEVER `texture(...)`, `texelFetch(...)`, `textureLod(...)`, or `textureGrad(...)`.
   - No `uint`, `uvec2/3/4`, `flat`, `noperspective`, or `switch`.
   - No ES 3.00 math built-ins: `round()`, `trunc()`, `sinh()`, `cosh()`, `tanh()`, `asinh()`, `acosh()`, `atanh()`, `inverse()`, `determinant()`, `transpose()`.
   - No `while` or `do { ... } while (...)` loops — always use **constant-bounded `for` loops** (e.g. `for (int i = 0; i < 32; i++)`).
3. **NaN / Undefined Behavior Prevention:**
   - **`pow(x, y)` is undefined in GLSL for `x <= 0.0`!** Always write `pow(max(x, 0.0001), y)` — and for integer squaring/cubing, **never write `pow(x, 2.0)`**; use `x * x` instead!
   - Guard all square roots and divisions: `sqrt(max(v, 0.0))` and `denom = max(val, 1e-4)`.
   - Use explicit float literals (`0.0`, `1.0`, `2.0`), never mix `int` and `float` arithmetic (`uv * 2` fails in WebGL1 — write `uv * 2.0`).
4. **Balanced Delimiters & Live Sliders:**
   - Ensure all `{}`, `()`, and `[]` are balanced.
   - Expose tunable constants with `#define MY_PARAM 1.5 // @slider 0.1 5.0` so humans and agents get instant UI sliders.
5. **Pre-Flight Validation:** Always pass generated GLSL through MCP `validate_glsl_shader` (or `window.__GLYPHART__.setGlslShader(code, true)`) and check `valid === true` / `ok === true` before delivering to the user.
