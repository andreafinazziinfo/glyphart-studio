# Automation API reference

Everything an external program can do with GlyphArt Studio goes through **one allowlist of 28 methods**, reachable by four routes:

| Route | Who calls it | Needs |
| :--- | :--- | :--- |
| `window.__GLYPHART__` | Scripts, Playwright, the in-app AI Copilot | The Studio open in a browser tab |
| `window.postMessage` RPC | A parent page or frame hosting the Studio | Same origin, or an origin you opted in |
| Live relay + MCP tools `live_studio_status` / `live_studio_call` | Claude Desktop, Cursor, Windsurf, Antigravity | `npm run mcp:relay`, the tab connected from **AI Copilot -> Live MCP** |
| `.glyph` files + the MCP catalog tools + the CLI renderer | CI, scripts, agents without a browser | Node.js `>= 20` |

The source of truth is [`src/utils/aiAutomationApi.ts`](../src/utils/aiAutomationApi.ts) (browser side, API version `5.8.0`) and [`packages/mcp-bridge/`](../packages/mcp-bridge) (Node side). For setup walkthroughs and a runnable Playwright script see the [AI Agent Guide](./AI_AGENT_GUIDE.md); for the threat analysis see the [threat model](./security/THREAT_MODEL.md).

> `npm run check:docs` fails when a method or tool defined in the code is missing from this page.

---

## 1. `window.__GLYPHART__`

Installed by the app a few ms after mount (when its on-demand chunk has loaded), removed on unmount. `window.__GLYPHFORGE__` is a **deprecated alias** (it logs a one-time warning and will be removed in the next major version, see ADR-006); do not use it in new code.

**Ready signal (TD-051).** Wait for the API in any of three ways: `await window.__GLYPHART_READY__` (a Promise created before the first render and resolved with the API once installed; replaced by a new pending one if the bridge is uninstalled), the `glyphart:ready` DOM event on `window` (`detail: { version, methods }`), or, from an embedding page or an opener, the message `{ type: 'glyphart:ready', version, methods }`. That message is posted to `window.parent` / `window.opener` once per allowed origin (the Studio's own origin plus the opted-in postMessage origins) as `targetOrigin`, so other origins never receive it. `glyphart:call` messages that arrive before the bridge is installed are buffered and answered right after installation. Only callers the bridge would answer take a slot (own origin or an opted-in origin; empty and `null` origins are dropped at once), at most 32; a call over the cap is answered immediately with `ok: false` and an error starting with `[RPC_NOT_READY]` (send it again after `glyphart:ready`).

```js
await page.evaluate(() => window.__GLYPHART_READY__); // or: page.waitForFunction(() => Boolean(window.__GLYPHART__))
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
| `setGlslShader(code, enable?)` | `string, boolean?` | `{ ok, compiled?, error, line, warnings? }` | Runs the static GLSL guard and compiles a Shadertoy-style `mainImage` (GLSL ES 1.00) on the GPU; `line` is the failing 1-based user source line |
| `setLayers(layers)` | `CompositorLayer[]` | `true` | Capped at 5 layers |
| `setKeyframes(keyframes, duration?)` | `TimelineKeyframe[], number?` | `true` | `duration` is applied only when a number |
| `loadGlyphProject(rawJson)` | JSON string | `{ ok, error? }` | A `.glyph` project or a legacy `StudioConfig` JSON; untrusted-input validation applies |
| `exportGlyphProject()` | none | `GlyphProjectFile` | The live project |
| `capturePng(options?)` | `{ transparent?: boolean }` | `Promise<string \| null>` | `data:image/png;base64,...`; `{ transparent: true }` (API 5.6.0) gives a PNG whose background has alpha 0 |
| `captureSvg(options?)` | `{ transparent?: boolean }` | `Promise<string \| null>` | Multi-style vector SVG document; `{ transparent: true }` (API 5.6.0) omits the page background |
| `captureTxt()` | none | `Promise<string \| null>` | Plain-text frame |
| `captureAnsi(cols?, rows?, includeBg?)` | `number?, number?, boolean?` | `Promise<string \| null>` | 24-bit ANSI string |
| `exportMp4(options?)` | `{ durationSec?, fps? }` | `Promise<ExportResult>` | API 5.7.0. H.264 MP4 with the timeline and the loaded audio baked in (needs an H.264 encoder in the browser). `{ transparent: true }` is refused |
| `exportWebmAlpha(options?)` | `{ durationSec?, fps? }` | `Promise<ExportResult>` | API 5.7.0. WebM VP9/VP8 with alpha (ADR-011), video only |
| `exportPngSequence(options?)` | `{ durationSec?, fps?, transparent? }` | `Promise<ExportResult>` | API 5.7.0. Stored ZIP of `frame_0001.png`...; `transparent: true` = alpha-0 background |
| `getExportStatus()` | none | `{ busy, running, ready, limits }` | `running`: `{ exportId, format, progress (0-100), startedAt }`; `ready`: the held `ExportResult` |
| `readExportChunk(exportId, index)` | `string, integer` | `Promise<{ exportId, index, chunkCount, bytes, base64 }>` | Chunk `index` (0-based) of the held result, `chunkBytes` (4 MiB) raw bytes each |
| `cancelExport(exportId?)` | `string?` | `boolean` | Aborts the running export (only that one if an id is given); its caller gets `[EXPORT_CANCELLED]` |
| `releaseExport(exportId?)` | `string?` | `boolean` | Frees the held result and revokes its `blobUrl` |
| `captureCellGridJson(options?)` | `{ frame?, fps? }` | `Promise<string \| null>` | API 5.8.0. `glyphart-cell-grid` v1 JSON of the frame on screen, or of timeline frame `frame` |
| `setDepthMap(image)` | PNG data URL / base64, or `null` | `Promise<DepthStatus>` | API 5.8.0. Depth map of the image loaded in the Studio; `null` = built-in estimate |
| `getDepthStatus()` | none | `{ hasSource, source, kind, active, depthParallax, depthMotion, depthInvert, limits }` | API 5.8.0. Never contains file names |

**Always `await` the `capture*` methods.** They return a Promise whenever the frame has to wait for an on-demand asset (the 3D engine chunk, ADR-007) and a plain value otherwise; `await` handles both, and `null` means no frame could be produced. `setDepthMap`, `readExportChunk` and the `export*` methods always return a Promise; all other methods are synchronous.

**Transparent background (API 5.6.0, [ADR-011](./adr/ADR-011-export-con-sfondo-trasparente.md)).** `capturePng` and `captureSvg` take an optional `{ transparent: true }`. Omitted, or anything other than the boolean `true`, gives exactly the previous opaque output, so existing callers are unaffected. PNG alpha: the background is alpha 0, glyph pixels carry their anti-aliased coverage, bloom and glow keep a partial alpha equal to their brightness; composited over black the PNG matches the opaque capture. SVG: the root `<svg>` has no `background` style; per-cell ANSI background rectangles (`ansiBg`) are kept. Over `postMessage` and the relay pass it as the first argument: `args: [{ transparent: true }]`. `captureTxt` and `captureAnsi` have no background to remove. Since API 5.7.0 the API also has transparent video and sequence exports (`exportWebmAlpha`, `exportPngSequence({ transparent: true })`, below); GIF with 1-bit transparency is in the Export Center UI only.

**Video and sequence exports (API 5.7.0, Piano v9 N4).** The three `export*` methods call the code of the Export Center buttons (`src/app/useExportActions.ts`: on-demand assets, render loop stopped, timeline and offline audio bands baked, `renderDeterministicFrame` -> `renderStep`, state restored), but return the file instead of downloading it. A small runner in the API (`src/utils/automationExport.ts`) bounds what a remote caller can ask for:

| Limit | Value | Error |
| :--- | :--- | :--- |
| `durationSec` | 0.5-20, default 2 | `[EXPORT_INVALID_OPTIONS]` |
| `fps` | integer 1-60, default 24 | `[EXPORT_INVALID_OPTIONS]` |
| frames (`durationSec x fps`) | at most 600 | `[EXPORT_INVALID_OPTIONS]` |
| file size | at most 32 MiB (result discarded) | `[EXPORT_TOO_LARGE]` |
| wall time | about 170 s, then aborted | `[EXPORT_TIMEOUT]` |
| concurrency | one export at a time, shared with the Export Center | `[EXPORT_BUSY]` |
| held results | one; freed by the next export, `releaseExport` or after 10 minutes | `[EXPORT_NOT_FOUND]` |

Other codes: `[EXPORT_CANCELLED]` (`cancelExport`, or the bridge was uninstalled), `[EXPORT_UNAVAILABLE]` (no engine or canvas mounted).

**Synchronous errors.** Invalid options and the busy case are **thrown synchronously** by `exportMp4` / `exportWebmAlpha` / `exportPngSequence` (and invalid arguments by `readExportChunk`): no Promise is returned then. Use `try { await api.exportWebmAlpha(o) } catch (e) { ... }`, which catches both; a bare `api.exportWebmAlpha(o).catch(...)` does not see the synchronous throw. Over postMessage and the relay this makes no difference: the error reply comes at once. The render itself settles the returned Promise.

**Busy, cancel and unwinding.** `getExportStatus().busy` is true while an API export runs, while the Export Center is exporting (both share one engine lock) and while a timed-out or cancelled export is still unwinding (`running.aborting: true`: the caller already got its error, the pipeline has not let go yet); every new export in those states gets `[EXPORT_BUSY]`. `cancelExport()` cancels the running export; `cancelExport(exportId)` cancels it only if it is that export (the relay uses this form, through its own call id, when an export times out, so it never cancels an export started later by someone else). `ExportResult` is `{ exportId, format ('mp4' | 'webm-alpha' | 'png-sequence'), mimeType, fileName, bytes, chunkBytes, chunkCount, frames, durationSec, fps, transparent, blobUrl, expiresAt }`. Same-origin scripts can `fetch(result.blobUrl)`; postMessage and relay callers read `readExportChunk(exportId, i)` for `i = 0 .. chunkCount - 1` and concatenate the decoded base64 (a 4 MiB chunk is about 5.6 MB of base64, under the relay's 16 MB frame limit). The live view is frozen while an export renders.

```js
const meta = await gf.exportWebmAlpha({ durationSec: 2, fps: 24 });
const parts = [];
for (let i = 0; i < meta.chunkCount; i++) parts.push((await gf.readExportChunk(meta.exportId, i)).base64);
gf.releaseExport(meta.exportId);
```

**Cell grid (API 5.8.0, [ADR-030](./adr/ADR-030-metodi-api-griglia-di-celle-e-mappa-di-profondita.md)).** `captureCellGridJson()` returns the same file as the Export Center card "Cell grid (.json)": `{ format: 'glyphart-cell-grid', version: 1, cols, rows, renderStyle, configHash, chars, fg, bg }`, at most 140x80 cells (about 250 kB); `chars.join('\n')` equals `captureTxt()` of the same frame. With `{ frame, fps }` it renders frame `frame` (0-based) as an offline export at `fps` does (timeline, audio bands, text reveal and depth parallax baked; frame N = `frame_<N+1>.png` of `exportPngSequence`), then puts the live state back. Like every export it starts from a fixed state (time 0, empty trails, pointer at the centre: [ADR-029](./adr/ADR-029-sessione-di-export-isolata-dall-anteprima.md)), so the same request gives the same JSON whatever the preview was showing. Exceptions (TD-072): microphone, webcam and uploaded video advance in real time, and a capture or an engine change during the render can alter it. While it renders it holds the export lock.

| Limit | Value | Error |
| :--- | :--- | :--- |
| `frame` | integer 0-599, and `(frame + 1) / fps` at most 20 s | `[EXPORT_INVALID_OPTIONS]` |
| `fps` | integer 1-60, default 24, only with `frame` | `[EXPORT_INVALID_OPTIONS]` |
| unknown options | refused | `[EXPORT_INVALID_OPTIONS]` |
| rendering time | about 25 s, checked between frames; a relay call that times out earlier leaves the tab busy until then (pass `timeoutMs: 30000` to the relay: its default is 10 s) | `[EXPORT_TIMEOUT]` |
| concurrency | a timeline frame needs the export lock; the frame on screen does not | `[EXPORT_BUSY]` |

**Depth map (API 5.8.0, ADR-026).** The parallax works on a still image the user loaded in the Studio (the API cannot load one). `setDepthMap(image)` takes `data:image/png;base64,...` or the bare base64; `null` removes the map (a missing argument is an error, not a clear). Strength, motion and inversion are the config fields `depthParallax` (0-1), `depthMotion` (`sway` or `pointer`) and `depthInvert`, set with `setConfig`.

| Limit | Value | Error |
| :--- | :--- | :--- |
| format | PNG only, checked before decoding: one IHDR, and only the chunks IHDR, PLTE, tRNS, IDAT, IEND, `gAMA`, `cHRM`, `sRGB`, `sBIT`, `bKGD`, `pHYs`, `tIME`, `tEXt` (4 KiB of metadata in total). Colour profiles (`iCCP`), EXIF, compressed text, animation, appended data and URLs are refused: save the map again without metadata | `[DEPTH_INVALID_IMAGE]` |
| size | at most 700 KiB decoded and 2048 px per side | `[DEPTH_TOO_LARGE]` |
| image | a still image must be loaded, with the same aspect ratio within 3 % | `[DEPTH_NO_SOURCE]`, `[DEPTH_ASPECT_MISMATCH]` |
| decoding | one at a time, 8 s | `[DEPTH_BUSY]`, `[DEPTH_DECODE_FAILED]` |
| state | refused during an export, or if the image or map changed during the decode | `[EXPORT_BUSY]`, `[DEPTH_SOURCE_CHANGED]` |

As with the exports, invalid arguments and busy states are thrown synchronously: use `try { await ... }`.

```js
await gf.setDepthMap(pngBase64);
gf.setConfig({ scene: 'media_upload', depthParallax: 0.6, depthMotion: 'sway' });
const grid = JSON.parse(await gf.captureCellGridJson({ frame: 12, fps: 24 }));
```

Extra, not part of the allowlist: `version` (`'5.8.0'`), `window.__GLYPHART_READY__` (see *Ready signal* below) and `getLogs()` (a read-only snapshot of the last ~200 log entries with secrets redacted, for diagnostics; it cannot be called over `postMessage` or the relay).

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
- A method outside the 28-method allowlist gets `ok: false, error: 'Method "<name>" is not allowed.'`; `args` must be an array if present.
- **Who may call**: messages from the Studio's **own origin** and from origins you opted in (**AI Copilot -> Live MCP -> postMessage origins**, stored in `localStorage`). Opaque origins (`null`: sandboxed iframes, `file://`, `data:`) are never accepted. Everything else is silently ignored (no reply).
- **Replies** are posted to the caller's origin, never to `*`. Do the same in your requests: pass the Studio's origin as `targetOrigin`.
- Async methods (`capture*`, `export*`, `readExportChunk`) reply when they settle. Calls sent before the bridge is installed are buffered (up to 32) and answered afterwards; the `glyphart:ready` message tells an embedding page when the bridge is there (see section 1).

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

### Tools (16)

The first ten need no browser; the last four talk to a live tab through the relay.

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
| `live_studio_call` | `method`* (one of the 28), `args`, `port`, `timeoutMs` (500-30000, default 10000; export methods 500-180000, default 180000), `requestId` (idempotency key, see section 4) | `{ ok, method, result, error, semantics }` |
| `live_studio_export` | `format`* (`mp4`, `webm-alpha`, `png-sequence`), `durationSec`, `fps`, `transparent`, `port`, `timeoutMs` (5000-180000) | `{ ok, path, bytes, sha256, mimeType, frames, fps, durationSec, transparent, exportId }`. API 5.7.0: starts the export with a random `requestId`, reads every chunk, checks the byte count (at most 32 MiB, 64 chunks), writes the file with mode `0600` into `GLYPHART_EXPORT_DIR` (default `<os tmp>/glyphart-exports-<uid>`, per user; refused if it is a symlink, not a directory or, on POSIX, owned by another user, a default folder with any group/other permission, or a `GLYPHART_EXPORT_DIR` writable by group/others) under a server-chosen name (`<timestamp>_<sanitized name>.<ext>`, never a caller path), then `releaseExport`. The bytes never enter the model context |
| `live_studio_set_shader` | `code`*, `enable` (boolean, default `true`), `port` (1-65535, default `4179`), `timeoutMs` (500-30000, default `10000`) | `{ ok, compiled, enabled, stage ('guard' \| 'compile' \| 'ready'), error, line, warnings, raw? }` ([ADR-018](./adr/ADR-018-guard-glsl-e-tool-mcp-live-shader.md)). Runs the static GLSL guard locally before contacting the relay (32 KB cap, banned `#extension`/`#version`/`#pragma`, bounded `for` loops <= 256, anti-recursion) and short-circuits with `stage: 'guard'` on violations; otherwise forwards `setGlslShader` to the connected Studio tab and returns mapped 1-based compile line diagnostics and non-fatal warnings |
| `live_studio_capture_cells` | `frame` (0-599), `fps` (1-60, only with `frame`), `port` | `{ ok, path, bytes, sha256, format, version, cols, rows, renderStyle, configHash }`. API 5.8.0: validates the tab's grid (size, dimensions, row lengths, colours; unknown keys dropped) and writes it with mode `0600` into the folder of `live_studio_export`, with the same folder checks |
| `live_studio_depth_map` | `action`* (`set`, `clear`, `status`), `pngBase64` (with `set`), `port` | `{ ok, result: DepthStatus }` or `{ ok: false, error }`. API 5.8.0: base64 only, never a path or a URL |

Enumerations accepted by the tools: scenes `humanoid_3d`, `model_3d`, `ribbons`, `sdf_torus`, `fluid_swirl`, `curl_aurora`, `topo_waves`, `kinetic_text`, `media_upload`, `fire_embers`, `water_caustics`, `wind_flow`; render styles `ascii`, `halftone`, `pixel`, `atkinson`, `braille_dots`; blend modes `normal`, `add`, `screen`, `difference`, `mask`. Call `list_scenes`, `list_sculptures_and_assets` or `list_templates` for ids.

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

Status codes: `401` missing/wrong token, `403` origin or host not allowed, `400` bad method, `args` or `requestId`, `409` `requestId` reused with different arguments, `415` wrong content type, `503` no tab connected (or too many tabs), and a call that gets no answer in time fails with a "Timed out" error. Limits: 4 tabs, 64 KB per frame until the tab says hello then 16 MB, 60 messages/s per connection, 1 MB HTTP bodies, ping/pong heartbeat. Call timeout: `timeoutMs` 500-30000 (default 10000); the export methods (`exportMp4`, `exportWebmAlpha`, `exportPngSequence`) accept up to 180000 (default 180000, `GET /status` -> `callTimeouts`), and when one of them times out at the relay the relay sends the tab a best-effort `cancelExport`. A result is accepted only from the tab the call was sent to.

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
| `read` | `listCapabilities`, `getState`, `exportGlyphProject`, `capturePng`, `captureSvg`, `captureTxt`, `captureAnsi`, `getExportStatus`, `readExportChunk`, `captureCellGridJson`, `getDepthStatus` | Always safe; never cached |
| `idempotent` | `setConfig`, `setWorkspace`, `applyTemplate`, `selectSculpture`, `clear3DObjects`, `setGlslShader`, `setLayers`, `setKeyframes`, `loadGlyphProject`, `cancelExport`, `releaseExport`, `setDepthMap` | Safe: same arguments, same final state (an extra no-op undo step may appear) |
| `non-idempotent` | `add3DObject`, `extrudeSvg`, `exportMp4`, `exportWebmAlpha`, `exportPngSequence` | Each call appends an object or renders a new export (new `exportId`, the previous result freed): send a `requestId` |

With a `requestId` (8-128 chars of `[A-Za-z0-9._:-]`) a mutating call is dispatched **at most once** per id:

- A repeat gets the stored answer with `"replayed": true` and the header `Idempotent-Replayed: true`, even while no tab is connected (the stored answer is checked before the "no tab" `503`). A concurrent repeat waits for the first call.
- The same id with a different method, arguments or `clientId` is a `409`. Arguments are compared canonically: object key order does not matter.
- An answer from the Studio is stored as is, including `ok: false` (for example a failed GLSL compile): to try again after such an error, use a new id.
- `503` (no tab, never dispatched) is not remembered: a retry is really sent.
- Any other failure (timeout `504`, tab disconnected mid-call `502`, socket error `500`): for `idempotent` methods nothing is remembered and a retry is sent again (repeating is safe); for `non-idempotent` methods the tab may already have applied the call, so the id stays remembered with `"outcomeUnknown": true` and is never re-sent. Check `getState` (for an export: `getExportStatus`, whose `running` / `ready` show whether it is still rendering or finished) before sending it again under a new id. The replayed answer of a finished export is its metadata: the chunks are still read with `readExportChunk` while the result is held. Every error answer carries `retrySafe`.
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
- **`.glyph` v7 (multi-scene)**: `format: "glyphart-multiscene"`, `version: "7.0"`, with `scenes[]`, `activeScene` and shared `variables[]` ([ADR-027](./adr/ADR-027-progetti-multi-scena-glyph-v7.md)). Who accepts what: the Studio (`loadGlyphProject`, file drop) loads every scene; `exportGlyphProject` always returns the open scene as v5; the player and the CLI renderer (`glyphart render`) read only the scene that was open when the file was saved; `compose_glyph_project` writes v5 and `inspect_glyph_project` rejects v7.
- **`#preset=<base64>`**: the configuration in the URL fragment (up to 64 KB of base64); custom GLSL carried by a link is never compiled until the user confirms.
- Both go through the same validation as `setConfig` / `loadGlyphProject` (`src/utils/configValidation.ts`, `src/utils/projectCodec.ts`).
