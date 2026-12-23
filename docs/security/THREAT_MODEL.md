# GlyphArt Studio - Threat Model (relay, postMessage bridge, exporters)

Scope: the Live MCP relay (`packages/mcp-bridge/live-relay.mjs`), the MCP stdio server
(`server.mjs`), the in-page automation API (`src/utils/aiAutomationApi.ts`: `window.__GLYPHART__` +
`postMessage` RPC), project/preset import, and the HTML/JSX/Web Component exporters. Last review:
audit "Fase 0" hardening; updated for Piano v9 M8 (CSP origins, Trusted Types report-only, relay
idempotency) and Piano v10 Q9 (`style-src 'self'`, Trusted Types status). An independent human review of the relay is still pending: checklist in
[RELAY_REVIEW.md](./RELAY_REVIEW.md).
Reviewed for Piano v9 M2 (2026-12-08): the automation hooks and import handlers moved from `App.tsx`
to `src/app/useStudioAutomation.ts` and `src/app/useProjectIO.ts` unchanged (same sanitizers, same
allowlist, same `getState()`-at-call-time reads); no new entry point or trust boundary.
Updated for Piano v9 N4 (2026-12-13): 7 export methods in the allowlist (API 5.7.0), the
`live_studio_export` MCP tool that writes files, and the TD-051 ready signal / early-call buffer
(section 3.5.1).
Reviewed for TD-071 (2026-12-22, ADR-029): exports start from a fixed engine state and restore the
preview. No new input, entry point, network access or trust boundary; same limits and export lock. An
export holds one extra pair of trail and fluid buffers while it runs, bounded by the canvas size.
Updated for ADR-030 (2026-12-22): `captureCellGridJson`, `setDepthMap`, `getDepthStatus` in the allowlist
(API 5.8.0) and the MCP tools `live_studio_capture_cells` / `live_studio_depth_map` (section 3.5.3).
Reviewed for TD-068 (2026-12-22, ADR-031): playing or exporting the scene sequence of an untrusted
`.glyph` v7. No new input, network access or API method. See the sequence row in the import table.

## 1. Assets

| Asset | Why it matters |
|---|---|
| The open Studio tab (`window.__GLYPHART__`, 28 methods) | Whoever can call it can change scenes, compile GLSL on the user's GPU, read the project, capture frames |
| User's project data (`.glyph`, autosave, captures, local gallery) | Read via `exportGlyphProject` / `capturePng`; gallery works persist in IndexedDB `glyphart_gallery_v1` |
| User's machine (CPU/GPU, terminal) | GPU hangs from hostile shaders; terminal escape injection via CLI output |
| Exported artifacts (HTML / JSX / `<glyph-embed>`) | Published on third-party sites: an XSS in an export is an XSS on the user's site |
| Relay token | Gatekeeper of the relay |

## 2. Trust boundaries

1. **Any web page in the user's browser -> loopback relay** (`ws/http://127.0.0.1:4179`). Browsers let
   any origin open sockets to loopback; this is the main boundary.
2. **MCP client (Claude Desktop, Cursor...) -> `server.mjs` (stdio) -> relay (HTTP).** Trusted local
   process chain, but the stdin stream can carry malformed data.
3. **Other windows/frames/extensions -> Studio `postMessage` listener.**
4. **Untrusted documents -> Studio**: `#preset=` links, `.glyph`/JSON files, autosave, drag and drop.
5. **Studio config -> exported code** (strings end up in HTML, comments, JSX, inline `<script>`).
6. **`.glyph` -> terminal** (`cli-render.mjs` ANSI output).
7. **Community gallery repository -> Studio** (Piano v9 N2): `index.json`, `works/*.glyph` and `thumbs/*` fetched from `raw.githubusercontent.com/andreafinazziinfo/glyphart-gallery/main/`; contents come from third-party pull requests (section 3.4.3).

## 3. Threats (STRIDE) and mitigations

### 3.1 Live relay

| STRIDE | Threat | Mitigation |
|---|---|---|
| Spoofing | Malicious site opens `ws://127.0.0.1:4179`, registers as the Studio tab (last connection wins) and forges results / intercepts MCP calls | Origin allowlist (403) **and** per-start 192-bit token required on upgrade (401); results are accepted only from the tab the call was sent to |
| Spoofing | Page POSTs `/rpc` with `text/plain` (no CORS preflight) | `/rpc` accepts only `application/json` (415); token + Origin checked first |
| Tampering | Cross-origin page drives the tab (`setGlslShader`, `loadGlyphProject`) | Same controls as above; method allowlist (28 since API 5.8.0) |
| Information disclosure | `/status` and `/rpc` answered with `Access-Control-Allow-Origin: *` | No wildcard CORS; header echoed only for allowlisted origins; token required on every endpoint |
| Information disclosure | DNS rebinding (attacker hostname -> 127.0.0.1) | `Host` must be a loopback name (403) |
| Information disclosure | Token leaks via process list / logs | Token not passed on the command line; printed once to the relay's own terminal; file `0600` in a `0700` dir; sent in a header / WS subprotocol, not logged |
| Denial of service | Unlimited sockets, 32 MB frames, message floods, dead peers | HTTP responses close their socket (`Connection: close`), so pooled idle keep-alive sockets never occupy the 64-socket cap (`server.maxConnections`) and a burst cannot lock out a reconnecting tab (found via a Node 24 CI failure on PR #38); max 4 tabs (503), 64 KB frame cap before hello / 16 MB after, 60 msg/s per connection, 1 MB HTTP body, ping/pong heartbeat with eviction, `server.maxConnections` |
| Tampering / Repudiation | A retried mutating call (MCP client or script retrying after a network error or a timeout) applies twice, e.g. two `add3DObject` objects | Per-method semantics declared (`LIVE_METHOD_SEMANTICS`, exposed on `/status`): 11 read, 12 idempotent, 5 non-idempotent. Optional `requestId` / `Idempotency-Key` on `POST /rpc`: at-most-once dispatch per id in a 10-minute window counted from completion (256 completed ids, 256 KB per stored answer, in-flight ids never evicted or expired), canonical argument fingerprint, `409` on reuse with other arguments; a non-idempotent call that failed after dispatch (timeout 504, tab disconnect 502, socket error 500) stays remembered as `outcomeUnknown`; the cache is checked before the "no tab" `503`, so a retry during a tab reload gets the stored answer (fixes from the independent review of PR #38) |
| Denial of service | Idempotency cache used to exhaust memory | Bounded: 256 completed ids (oldest evicted; in-flight ids are not evicted, so the map can briefly hold more while many calls are pending), answers above 256 KB stored as `resultOmitted`, read methods never cached, ids validated (`[A-Za-z0-9._:-]{8,128}`) before use, cache cleared on `close()`; only token holders can fill it |
| Elevation | Token + Origin bypass via reflected headers | `Origin` parsed with `URL` and compared by scheme+host(+port); `null`/lookalike hosts rejected |

### 3.2 MCP stdio server

| Threat | Mitigation |
|---|---|
| Non-object JSON-RPC (`42`, `null`, `[]`) crashed the process (`'id' in msg`) | `safeRpcId` type guard; Invalid Request errors; `params` type-checked |
| Unbounded stdin buffering | 8 MB per-message cap (Content-Length and line mode), oversize -> JSON-RPC error and buffer reset |
| Stray exception kills the transport | `uncaughtException` / `unhandledRejection` -> JSON-RPC `-32603`, process stays up |

#### 3.2.1 Custom GLSL static guard & MCP `live_studio_set_shader` (Piano v10 F2, ADR-018)

New surface: the 14th MCP tool `live_studio_set_shader` (`packages/mcp-bridge/server.mjs`) and the static GLSL safety guard enforced both in the MCP server (`packages/mcp-bridge/glsl-guard.mjs`) and directly inside `AsciiWebGLEngine.compileCustomShader` (`src/engine/glslGuard.ts`, parity-tested in `src/__tests__/glslGuard.test.ts`). The RPC allowlist stayed at 25 methods (`setGlslShader` is reused; no new browser RPC entry point).

| STRIDE | Threat | Mitigation |
|---|---|---|
| Denial of service | Oversized GLSL source triggers slow shader compiler / memory exhaustion | Hard UTF-8 byte cap `<= 32768` bytes (`32 KB`) enforced before relay dispatch and before `gl.shaderSource` / `gl.compileShader` |
| Tampering / Elevation | Shader enables non-standard driver extensions or overrides compiler version/pragmas (`#extension`, `#version`, `#pragma`) | Comment-stripped line-preserving scan rejects `#extension`, `#version`, and `#pragma` directives with exact 1-based line diagnostics |
| Denial of service | Hostile shader hangs the GPU / triggers TDR via `while`, `do ... while`, unbounded or non-converging `for` loops, or excessive iteration counts | Rejects `while` and `do ... while`; every `for (init; cond; step)` must have constant numeric init/bound/step, converge toward its bound, and run `<= 256` estimated iterations (loops `> 64` emit non-fatal warnings); hostile shaders fail locally in `live_studio_set_shader` (`stage: 'guard'`) with zero relay round-trip and are also blocked in `AsciiWebGLEngine.compileCustomShader` before touching WebGL |
| Denial of service | Direct or mutual function recursion crashes or hangs WebGL1 shader compilers | Static call-graph DFS across all user-defined GLSL functions rejects both direct (`f -> f`) and mutual (`a -> b -> a`) recursion with cycle diagnostics and 1-based line number |

Residual: nested `for` loops that each stay `<= 256` iterations (e.g., `256 x 256`) can still produce a heavy frame cost; `#preset=` and Community Gallery shaders still require an explicit user click before enabling.

### 3.3 postMessage bridge

| Threat | Mitigation |
|---|---|
| Any frame/window can call the 28 methods and read replies | Only same-origin events (and an explicit opt-in allowlist stored in `localStorage` / passed as an option) are processed; opaque origins (`null`) never; replies use `postMessage(..., event.origin)` instead of `'*'` |
| Hostile `setConfig` / `setLayers` payloads | Same schema validation as imports (section 3.4) |
| Batches of calls in one tick (relay, Copilot, LLM) composing state the app did not expect (TD-032) | Since TD-032 each call merges into the latest config from the store, so a batch is the plain composition of its individually validated calls: no new input reaches the config, every patch still goes through `sanitizeStudioConfigPatch` / the import validation, and custom GLSL still compiles only through `setGlslShader` (engine compile check). The change removes an integrity bug (silently dropped fields), it does not widen the API |

### 3.4 Untrusted documents (`#preset=`, `.glyph`, autosave)

| Threat | Mitigation |
|---|---|
| Enum/string fields reflected into exports -> XSS (`scene: "</title><script>..."`) | `src/utils/configValidation.ts`: every enum checked against its allowed list, numbers clamped, strings length-limited and stripped of control chars, colors must be hex, unknown/prototype keys dropped; applied inside `mergeStudioConfig` (all import paths) |
| Oversize payloads | `#preset` capped at 64 KB, `.glyph` at 16 MB (checked before reading the file), arrays capped (layers 8, keyframes 2000, scene objects 500, paint frames 1000, graph nodes 1000 / edges 2000) |
| Structurally valid but incomplete nested data (keyframes without `values.colors`, scene objects without `rotation`) crashes a React panel or the Three renderer -> whole app unmounted (TD-031) | `normalizeTimeline` / `normalizeSceneObjects` in `src/utils/projectCodec.ts` rebuild every keyframe / object from known fields only (defaults filled, numbers clamped, hex colors, enums checked, ids unique, input keys never copied so `__proto__` / `constructor` are inert) and drop what cannot be repaired; the same normalizer guards the `setKeyframes` automation hook (relay, postMessage, Copilot). Paint (1000 frames, 120 fps) and Node Graph (1000 nodes, 2000 edges) snapshots are size-capped before the components sanitize them (Paint: `sanitizePaintSnapshot` in `src/components/paint/snapshot.ts`, which rebuilds frames, layers and cells from known fields only and clamps grid size, opacity, fps and the active frame; unit-tested in `paint_pure_modules.test.ts`). `MultiTrackTimeline` repairs incomplete keyframes locally and `PanelErrorBoundary` contains any remaining render error to one panel (logged, recoverable) |
| Multi-scene `.glyph` v7 (ADR-027): more nested data per file, variable references that could loop, bindings that could target arbitrary config keys | `parseGlyphDocument` (`src/utils/multiSceneCodec.ts`) hands any non-v7 text to `parseGlyphProject` unchanged; each v7 scene goes through `mergeStudioConfig` / `normalizeTimeline` / `normalizeSceneObjects` (same caps per scene). Caps: 32 scenes (1000 raw entries inspected), 64 variables, 64 bindings per scene, 16 MB file. Variable names are identifiers (<= 32 chars), values typed (numbers +-1e6, hex colors, cleaned text <= 200); references are followed with a visited set and a depth limit of 16, so unknown, cyclic, self and too-long chains are left unresolved and reported, never thrown. Bindings only target a whitelist of 22 fields (`BINDABLE_FIELDS`, own-property lookup, `__proto__` inert) and the bound values pass through `sanitizeStudioConfigPatch`. A newer major version is refused before anything is applied; pre-v7 readers never open part of the file: Studio, `mcp-bridge`, `cli-render` and the player CLI report an error, the player runtime (`parsePreset`, never throws) falls back to its defaults without a message. Tests: `multi_scene_codec.test.ts`, `multi_scene_app.test.tsx` |
| Scene sequence of an untrusted v7 file (ADR-031): 32 scenes of up to an hour each exhaust memory, or a scene the user never opened runs its custom GLSL | Playback and export start only from a user click. An export is refused before the first frame over 10 minutes or 18,000 (MP4) / 9,000 (WebM) / 1,800 (GIF, ZIP) frames, with the heavy-export confirmation below that; memory does not grow with the number of scenes. Shaders of the other scenes go through the same `validateGlslSource` guard as the scene compiled when the file is opened, and one that is refused never leaves the previous scene's shader running. Tests: `sequence_timing.test.ts`, `sequence_stage.test.tsx`, `sequence_engine.test.ts` |
| Link auto-enables custom GLSL (GPU hang) | `#preset` shaders are never compiled or enabled; a banner asks for an explicit click. (Files the user opens explicitly keep the existing behaviour.) |

#### 3.4.1 Local gallery storage (IndexedDB `glyphart_gallery_v1`, `src/gallery/`)

New storage surface: saved works (serialized `.glyph` + PNG thumbnail + metadata) persist on the device, same origin as the Studio. The local gallery itself involves no network (the community tab of the same modal does, see 3.4.3, and fetches nothing until it is opened); the surface is whatever can write to the origin's IndexedDB (devtools, an XSS in the Studio origin, a browser extension) and the user's own imports saved into it.

| Threat | Mitigation |
|---|---|
| A stored/edited project reaches the studio without validation | The payload is never used raw: `load` runs `parseGlyphProject` (so `mergeStudioConfig`, `normalizeTimeline`, `normalizeSceneObjects`, Paint/Node size caps) and the loader then re-parses through `loadGlyphRaw` (`src/app/useProjectIO.ts`) like any imported file. Corrupt data surfaces as a "dati danneggiati" error |
| HTML/markup injection through names (`name`, `remixOf.name`) | Names are plain text: `sanitizeDisplayName` strips control chars and `<`/`>`, collapses whitespace and caps length (80); React renders them as text nodes, never as HTML. Records read back from IndexedDB are re-sanitized (`sanitizeMeta`), ids must match `[A-Za-z0-9_-]{1,64}` |
| Thumbnail used as an attack vector (`javascript:`, SVG, remote URL) | Only `data:image/(png\|jpeg\|webp);base64,...` up to 200,000 chars is accepted for `<img src>` (`isSafeThumbnail`), checked on save and on read; anything else is dropped (card shows "Nessuna anteprima"). Thumbnails are produced locally by downscaling the app's own canvas capture |
| Storage exhaustion / DoS | Max 60 works, 8 MB per serialized project, 200 kB per thumbnail; list reads only metadata (the payload lives in a separate object store); `QuotaExceededError` is mapped to a clear Italian error shown in the dialog and as a toast; IndexedDB unavailable (private mode, blocked) is reported, never silently ignored |
| `remixOf` attribution forged in a hostile `.glyph` | Optional field validated by `normalizeRemixOf` (source enum `template\|gallery\|file`, id restricted to `[A-Za-z0-9._:-]` and 64 chars, name sanitized). It is informational only: never used to fetch, navigate or select code |
| Share link leaks more than intended | The link is the existing `#preset=` mechanism: configuration only (no timeline/3D/Paint/nodes, no thumbnail, no name), capped at 64 KB like every `#preset`; oversize is refused with a message. The clipboard write needs the user's click |
| Other tabs / origins reading the gallery | Same-origin policy; no `postMessage`/relay/automation API exposes the gallery (no `listGallery`/`saveToGallery` methods were added) |

Residual: IndexedDB is not encrypted and is readable by anything running in the Studio origin; the browser may evict it under storage pressure (no `navigator.storage.persist()` request yet, see TD-038).

#### 3.4.3 Community gallery (remote, read-only; `src/gallery/communityGallery.ts`, Piano v9 N2, ADR-015)

New remote input: a public GitHub repository owned by the project owner, filled by third-party pull requests. The Studio only reads static files from one prefix of `https://raw.githubusercontent.com` (already in `connect-src` / `img-src` for the model catalogue; declared as `GALLERY_ORIGINS` in `src/security/cspPolicy.ts`, tested in `csp_policy.test.ts`). Publishing opens GitHub's own "new file" page in a new tab; the app holds no token and calls no GitHub API.

| STRIDE | Threat | Mitigation |
|---|---|---|
| Tampering | Hostile `index.json` (wrong types, extra keys, `__proto__` / `constructor`, huge arrays, markup in names) | Strict envelope (`format`, `version: 1`, `items` array, max 200 entries, else the whole index is refused); each entry rebuilt into a fresh object from **own** properties only (`hasOwnProperty`), unknown keys never copied; `id` / `path` / `author` / `tags` / `scene` regex-checked, names through `sanitizeDisplayName` after stripping bidi controls and zero-width characters (U+200B-200F, U+202A-202E, U+2066-2069, U+FEFF: no "gnp.exe" spoofing in card titles; also applied to the downloaded project name and its `remixOf.name`, gallery path only); malformed entries and duplicate ids dropped. Rendered only as React text nodes |
| Tampering / Elevation | A path or URL in the index points elsewhere (`https://evil`, `../`, `%2e`, `javascript:`) | Only `works/<slug>.glyph` and `thumbs/<slug>.(png\|jpe?g\|webp)` are accepted and resolved against the fixed repository prefix; nothing from the index is ever used as a navigation target or `href` (the "Source" link is built from the validated path) |
| Tampering | Hostile thumbnail (`data:text/html`, SVG, remote host) | Only raster `data:image/(png\|jpeg\|webp);base64` up to 32 KB (`isSafeThumbnail`) or a `thumbs/` raster file of the same prefix; `<img referrerPolicy="no-referrer">` only, never HTML. CSP `img-src` would block any other host anyway |
| Tampering | Hostile `.glyph` (bad values, XSS strings, oversized arrays) | Imported only through `parseGlyphProject` and then the regular loader (`loadGlyphRaw` -> `mergeStudioConfig`, `normalizeTimeline`, `normalizeSceneObjects`, Paint/Node caps): same pipeline and caps as a dropped file. Legacy plain-config JSON is refused |
| Denial of service | GPU hang through a custom GLSL shader in a remote work | The shader is disabled before import (`DEFAULT_CONFIG.customShader`) and its code goes to the existing opt-in banner, as for `#preset=` links (`stripShaderActivation`) |
| Denial of service | Oversized or slow responses, decompression of a huge body | Byte cap enforced while streaming (index 512 KB, work 2 MB; declared `Content-Length` checked first but not trusted), 10 s timeout with abort, strict UTF-8 decoding, content type limited to `text/plain` / `application/json` / `application/octet-stream`. Both the index request and a work download are aborted when the gallery closes (unmount) and a work download also when another one starts; an aborted or late work answer is never handed to the loader, so closing the gallery during a slow Open/Remix cannot replace the current project |
| Information disclosure | Requests leak cookies, referrer or follow redirects to another host | `credentials: 'omit'`, `referrerPolicy: 'no-referrer'`, `redirect: 'error'`; the response URL must stay under the gallery prefix. Nothing is fetched until the user opens the Community tab |
| Elevation | Contributor HTML running in the Studio origin | GitHub Pages of the gallery repo would be `andreafinazziinfo.github.io`, the Studio's own origin: rejected (ADR-015). raw.githubusercontent.com is a different origin and serves `text/plain` + `nosniff` + sandbox CSP. docs/GALLERY.md tells the owner not to enable Pages there |
| Spoofing / Repudiation | Publishing on behalf of the user, token theft | No token in the app: the user commits on github.com with their own session, in a new tab opened with `noopener,noreferrer`; only `https://github.com/andreafinazziinfo/glyphart-gallery/...` URLs are opened (`openGalleryRepoPage`). Moderation by PR review (docs/GALLERY.md checklist) |
| Information disclosure | A user publishes more than intended | The dialog says the whole project becomes public (scene, timeline, 3D, Paint, nodes, shader); nothing leaves the browser until the user confirms the commit on GitHub |

Residual: the moderation is human (a malicious shader can still be enabled by a user who trusts it; the banner is the only guard); raw.githubusercontent.com caches for ~5 minutes, so a withdrawn work stays reachable that long; a compromise of the owner's GitHub account compromises the gallery content (not the Studio code, still validated as above).

#### 3.4.2 UI language (i18n, ADR-014)

New inputs: the `glyphart_locale` key in `localStorage`, `navigator.languages`, and the interpolation parameters of translated messages (file names, project and work names, template names, error details).

| Threat | Mitigation |
|---|---|
| Tampered `glyphart_locale` value selects an unexpected module or path | The stored value is accepted only if it is one of the supported locales (`isUiLocale`); catalogues are loaded from a fixed `{ it, en }` map of static `import()`s bundled at build time, never from a computed URL. An invalid value is ignored (browser detection applies) |
| Markup injection through interpolated parameters (`{name}` = file or project name) | `t()` returns plain strings that React renders as text nodes; no message is inserted with `dangerouslySetInnerHTML` or `innerHTML` (the PWA update toast uses `textContent`). Placeholders are replaced only by `\{(\w+)\}` lookups in a parameter object, not evaluated |
| A missing translation hides an error or a warning | Keys are type-checked (a key missing in either catalogue fails `tsc`); at runtime a missing catalogue falls back to the other loaded one, then to the key, so a message is never empty |
| Catalogue download fails (offline, blocked chunk) | `initI18n` tries the other language, then renders anyway; the PWA precaches both chunks. CSP is unchanged (`script-src 'self'`) |

Residual: none specific; `localStorage` is readable by anything in the Studio origin (it holds only the language code).

### 3.5 Exporters

| Threat | Mitigation |
|---|---|
| Config strings interpolated raw into `<title>`, HTML comments, JSX header comment, attributes | `safeLabel` (allow-list charset) for comment/title text, `escapeHtml` for element content, numeric coercion for attributes |
| Inline JSON breaking out of `<script>` | `safeScriptJson` escapes `<`, `>`, `&`, U+2028, U+2029 (`\uXXXX`), so `</script>` and `<!--` cannot appear; runtime value is unchanged |
| `capturePng` / `captureSvg` options from untrusted callers (postMessage, relay, Copilot; API 5.6.0, ADR-011) | `parseExportFrameOptions` accepts only a plain object with `transparent === true` and copies nothing else (no prototype keys, no other fields); any other value falls back to the previous opaque call. Allowlist unchanged (18 methods at the time), relay payload limits unchanged |
| Resource exhaustion through transparent captures (extra RGBA8 target + readback per call) | Same cost class as the existing captures: one target sized like the canvas, created once and reused, released on `dispose` and context restore; no size argument is accepted from callers |

#### 3.5.1 Video and sequence exports through the API (API 5.7.0, Piano v9 N4) and ready signal (TD-051)

New surface: `exportMp4`, `exportWebmAlpha`, `exportPngSequence`, `getExportStatus`, `readExportChunk`, `cancelExport`, `releaseExport` on every route (window, postMessage, relay, Copilot), the MCP tool `live_studio_export`, the `glyphart:ready` signal and the buffer of early `glyphart:call` messages. The callers are the same as before (same origin checks, same relay token / loopback / Origin / Host / rate-limit checks, all unchanged); what is new is that one call can now cost minutes of CPU/GPU and tens of MB of memory, and that the MCP server writes files.

| Threat | Mitigation |
|---|---|
| Denial of service: a caller asks for a huge or endless render, or many renders in parallel (tab frozen, memory exhausted) | Validated options (`src/utils/automationExport.ts`): 0.5-20 s, integer 1-60 fps, at most 600 frames; about 170 s wall clock, then `AbortController` + a deadline that releases the busy flag even if the encoder ignores the signal; one export at a time (`[EXPORT_BUSY]`), and a lock in `useExportActions.runBaked` that also blocks an Export Center export from interleaving with an API one; results over 32 MiB are discarded; only one result is held, freed by the next export, `releaseExport` or after 10 minutes (blob URL revoked). The relay caps export calls at 180 s and sends `cancelExport` when one times out, so an abandoned render does not keep the tab busy |
| Oversized frames on the relay socket | The binary is never sent in one message: `readExportChunk` returns 4 MiB raw (about 5.6 MB base64) per call, under the unchanged 16 MB post-hello frame cap; the rate limit (60 messages/s) is unchanged |
| Blind retries render twice or lose track of an export | Export methods are declared `non-idempotent` on the relay: with a `requestId` a finished export is replayed (metadata only, no second render) and a timed-out one is kept as `outcomeUnknown` (the hint points to `getExportStatus`). `live_studio_export` always sends a random `requestId` |
| `live_studio_export` writes attacker-chosen paths or content outside its folder (path traversal through `fileName`, symlink, overwrite) | The output folder comes only from the MCP server's environment (`GLYPHART_EXPORT_DIR`, default `<os tmp>/glyphart-exports-<uid>`, per user; see the next row for the folder checks); the file name is server-made (`<timestamp>_` + the tab's suggestion reduced to `[A-Za-z0-9._-]` via `basename`, forced extension per format); written with `flag: 'wx'` (never overwrites, fails on an existing path) and mode `0600`. The tab is not trusted: declared size and chunk count are checked (at most 32 MiB / 64 chunks) and the decoded bytes must add up exactly, or nothing is written |
| Another local user pre-creates the export folder in a shared `/tmp` (owned by them, `0777`, or a symlink to their folder) and swaps the file after it is written | `mkdirSync` does not change an existing folder, so after it the server `lstat`s what is really there and refuses (no file written, error returned) a symlink or non-directory and, on POSIX, a folder owned by another uid, a default folder with any group/other permission (`mode & 077`) or a `GLYPHART_EXPORT_DIR` writable by group/others (`mode & 022`). The default name carries the uid, so users never share it. On Windows `%TEMP%` is per user and the uid/mode checks are skipped (symlink check kept). Tests: `relay_exports.test.ts` (symlink, pre-existing `0777` folder, a valid private folder) |
| Leaking that the Studio is open, or the API surface, to an arbitrary embedder / opener (ready signal) | `glyphart:ready` carries only the API version and the method names, and is posted to `parent` / `opener` with each **allowed** origin (own origin + opted-in origins) as `targetOrigin`: the browser drops it for any other origin. Never `'*'` |
| Early-call buffer used to bypass the origin check, exhaust memory or crowd out legitimate callers | Only callers the bridge would answer take a slot: the origin is checked at enqueue time (own origin or the opted-in list in `localStorage`; empty and `null` origins dropped), and again at replay by the same handler. At most 32 are kept; a call over the cap gets an explicit `ok: false` reply (`[RPC_NOT_READY]`, sent to its own origin) instead of silence; only `glyphart:call` / `glyphforge:call` shapes are kept |
| A hostile caller cancels or releases someone else's export | Same trust level as every other method (any allowed caller can already change the scene); `releaseExport` needs the `exportId`, `cancelExport(exportId)` cancels only that export. Accepted, not mitigated further |
| The relay's timeout cancel kills an export started later by another caller (the tab's 170 s deadline fires before the relay's 180 s) | The relay sends `cancelExport({ relayCallId })`; the tab's relay client maps each relay export call to the `exportId` it started and cancels only that one (an unknown id or an untargeted non-string argument cancels nothing). Test: `automation_ready.test.ts` (relay cancel), `relay_exports.test.ts` (wire format) |
| After a timeout or cancel the caller is answered but the pipeline is still unwinding (asset wait, audio extraction): a new export would race it | `getExportStatus().busy` stays true (`running.aborting: true`) until the render really returns, and the Export Center lock is reported too (`isPipelineBusy`); both give `[EXPORT_BUSY]`, also when the Export Center holds the engine. A render that never returns keeps the API busy (truthful): `cancelExport`/uninstall signal the abort, but if the browser pipeline itself hangs (encoder or chunk that never settles) only a tab reload frees the API and the Export Center (the engine is stopped anyway) |

Residual: an allowed caller can keep the tab busy with back-to-back 170 s renders (as it could already loop `setGlslShader` or `capturePng`); the MCP output folder is not cleaned automatically (files are `0600`, in a per-user folder, TD-057); mutating calls during an export change the frames being rendered and `restore()` puts back the pre-export config in the engine while the store keeps the new one (TD-058).

### 3.5.2 Wallpaper bundles & high-resolution exports

New surface (F10, ADR-019): client-side PKZIP generation for Wallpaper Engine (`index.html`, `project.json`, `preview.png`) and Lively Wallpaper (`index.html`, `LivelyInfo.json`, `LivelyProperties.json`, `thumbnail.png`) via lazy `src/utils/wallpaperExporter.ts`, runtime property/audio listeners inside exported standalone HTML, and on-demand 4K/Ultrawide PNG & 9:16 mobile loop MP4 captures via `engine.withExportSize`.

| Threat | Mitigation |
|---|---|
| HTML/script injection, bidi spoofing, or JSON breakage through user-supplied wallpaper titles (`</script><img onerror=1>`, `\u202E`, control chars) | `sanitizeWallpaperTitle` iteratively strips HTML tags and `<`/`>`, removes C0/C1 control characters and Unicode bidi/zero-width overrides (`U+200B..U+200F`, `U+202A..U+202E`, `U+2066..U+2069`, `U+FEFF`), collapses whitespace, caps length at 80 chars, and falls back to `'GlyphArt Wallpaper'`. `<title>` is passed through `escapeHtml`, JSON manifests use `JSON.stringify`, and inline config JSON still uses `safeScriptJson` |
| Zip-slip path traversal (`../`, absolute paths) inside generated `.zip` bundles | Every ZIP entry name is a compile-time hardcoded literal (`index.html`, `project.json`, `preview.png` or `index.html`, `LivelyInfo.json`, `LivelyProperties.json`, `thumbnail.png`); user input never reaches archive filenames |
| Hostile or malformed Wallpaper Engine / Lively runtime properties (`NaN`, `Infinity`, huge numbers, non-hex color strings, prototype keys) crashing or corrupting the WebGL wallpaper | `buildWallpaperRuntimeBridgeScript` inspects only an explicit property allowlist (`speed`, `bloom`, `scale`, `intensity`, `color_accent`) via `hasOwnProperty`, rejects non-finite values/booleans/objects, clamps numeric ranges (`speed` `[0, 4]`, `bloom` `[0, 2]`, `scale` `[0.25, 4]`, `intensity` `[0, 2]`), validates `#rrggbb` hex or normalized `[0, 1]` RGB triplets, and clamps every 128-bin FFT sample to finite `[0, 1]` |
| GPU OOM or WebGL context loss from oversized 4K/5K export targets (`5120x1440`, invalid numbers) | All high-res PNG and mobile MP4 exports execute inside `engine.withExportSize(w, h, fn)` under the single `useExportActions` export lock: dimensions are clamped to `[64, maxTextureSize]` (hardware `GL_MAX_TEXTURE_SIZE`, capped at `4096`), and canvas dimensions, `dpr`, and FBOs are always restored in `finally` |
| Lockscreen safe-area composition guide leaking into exported media or `.glyph` files | `showLockscreenGuide` lives exclusively in `uiStore` (never in `StudioConfig` / `.glyph`), and `LockscreenSafeAreaOverlay` renders as a `pointer-events-none` / `aria-hidden="true"` DOM sibling outside the WebGL canvas |

### 3.5.3 Cell grid and depth map through the API (API 5.8.0, ADR-030)

New surface: `captureCellGridJson`, `setDepthMap`, `getDepthStatus` on every route (window, postMessage, relay, Copilot) and the MCP tools `live_studio_capture_cells` (writes a file) and `live_studio_depth_map`. Callers, origin checks, token, relay frame / body / rate limits are unchanged. New: an untrusted caller can hand an image to the browser's decoder, and can ask for one rendered timeline frame.

| STRIDE | Threat | Mitigation |
|---|---|---|
| Denial of service | Decompression bomb or oversized image as depth map | String length checked before scanning or decoding (700 KiB raw); width and height read from the only IHDR (a second one is refused) and capped at 2048 px **before** the decoder runs, then compared with the decoded size and capped again; one decode at a time (`[DEPTH_BUSY]`), 8 s deadline after which a late decode cannot apply. The working copy stays at 768 px (ADR-026); the decoded bitmap is closed once read, replaced or cleared |
| Denial of service | Bomb hidden outside the pixels (`iCCP`, `zTXt`, `iTXt` inflate without any declared size) | Chunk allowlist before the decoder: IHDR, PLTE, tRNS, IDAT, IEND, plus fixed-size numbers (`gAMA`, `cHRM`, `sRGB`, `sBIT`, `bKGD`, `pHYs`, `tIME`) and uncompressed `tEXt`, each with a maximum length, at most 4 KiB of metadata in total (the 12 bytes of header and CRC of every chunk included) and at most 1024 chunks. Structure the decoder would otherwise judge is checked too: one `tRNS`, before the data; `PLTE` of a multiple of 3 bytes; indexed colour only with a `PLTE`. Everything else is refused, `eXIf` and animation chunks included |
| Tampering / SSRF | The image argument makes the tab fetch a URL or run markup (http, blob, file, SVG) | Only the exact prefix `data:image/png;base64,` or bare base64; signature, IHDR fields, chunk order and the chunk allowlist are checked (no bytes after IEND). The bytes go to `createImageBitmap` as an in-memory `Blob` typed `image/png` (no URL at all); it also rejects corrupt image data, which an `<img>` load accepts as a blank picture. CSP unchanged |
| Tampering | A map lands on another picture, or changes the frames of a running export | Aspect checked before decoding; after it, the store revision must be unchanged (`[DEPTH_SOURCE_CHANGED]`) and the export lock is checked again (`[EXPORT_BUSY]`) |
| Tampering | A missing or wrong argument silently removes the user's map | Only an explicit `null` clears; `undefined` is refused |
| Spoofing | The user does not notice a map set from outside | The depth panel shows it as "API"; it can be removed there |
| Denial of service | Timeline frame N used for an endless render | Integer frame 0-599, fps 1-60, at most 20 s; unknown options refused; 25 s wall clock with restore, checked **between frames only** (see Residual); the shared export lock (one at a time, mutations refused meanwhile). The loop yields, so the tab stays responsive between frames |
| Information disclosure | `getDepthStatus` reveals local file names | The map's file name is never returned; only sizes, settings and limits |
| Tampering | A hostile or fake tab makes the MCP server write arbitrary content or paths | `parseTabCellGrid` caps the answer at 1 Mi characters and 400x400, checks row lengths and colours and rebuilds the document from known fields; nothing is written otherwise. File name made by the server; same private-folder checks, `0600`, `wx` as 3.5.1 |
| Information disclosure | A prompt-injected MCP client sends local files as "depth map" | The tool takes base64 only: no path or URL argument, the server reads no file |

Tests: `api_grid_depth.test.tsx`, `relay_grid_depth.test.ts` (parity of the three allowlists included), `e2e/api-grid-depth.spec.ts`.

Residual: the pixels are parsed by the browser's own PNG decoder (as for any uploaded image); an allowed caller can loop 25 s frame renders, as it can already loop exports; the 25 s budget is checked only inside the frame loop, so asset loading (`whenAssetsReady`), audio decoding and a single slow frame are not covered, and one that never settles keeps the export lock until the tab is reloaded (as for the exports); a relay call that times out first (10 s by default) leaves the tab busy for the rest of the budget and `cancelExport` does not stop it (TD-073); after the 8 s decode deadline the slot is free but the native decode may still finish in the background; the UI shows no indicator during a frame render; grid files are not cleaned automatically (TD-057).

### 3.6 CLI renderer and app shell

| Threat | Mitigation |
|---|---|
| ESC/C0/C1 sequences in the project name reach the terminal (title rewrite, screen clear) | `stripControlChars` on name, kinetic text, layer fields; enum-like fields restricted |
| `cdnUrl` breaking out of the inline module script | Backslash, quote, `<` and control chars escaped |
| Injected inline script / eval / inline CSS in the app | CSP `<meta>` in `index.html`: `default-src 'self'`; `script-src 'self' 'wasm-unsafe-eval'` (no `unsafe-inline`/`unsafe-eval`); `style-src 'self'` (no `unsafe-inline` since Piano v10 Q9: CSS injection such as attribute-selector exfiltration or UI redressing via an injected `<style>` is blocked); `object-src 'none'`; `base-uri 'self'`; `frame-src 'none'`. The single-file build adds the sha256 of its inline bundle and of its inlined CSS (build-time hashes, `build/singleFileCsp.ts`). |
| Exfiltration / remote content from arbitrary hosts (an XSS or a hostile `.glyph` making the app talk to an attacker host) | Since M8 no directive contains a generic `https:`: `connect-src` = self, data/blob, `https://raw.githubusercontent.com` (online model catalogue and pasted GLB URLs), the AI providers allowed by the owner (OpenAI, OpenRouter, Anthropic, Google Gemini, Groq, Mistral, Together, DeepSeek: see SECURITY.md for the OpenAI-compatible endpoints), loopback http/ws (relay, Ollama); `img-src` = self, data/blob, `https://raw.githubusercontent.com` (glTF textures); `media-src` and `font-src` local only. The list lives in `src/security/cspPolicy.ts` and `csp_policy.test.ts` fails if `index.html` drifts. Origins found by grep and by running the whole E2E suite with the report-only probe (`GLYPHART_CSP_REPORT_FILE`, `vite.config.ts`): zero origin violations. The Asset Library refuses a non-listed model host with an explanation before fetching |
| DOM XSS sinks (`innerHTML`, `new Worker(string)`, script URLs) | Trusted Types **enforced** by the `<meta>` since Piano v10 Q9: `require-trusted-types-for 'script'; trusted-types default glyphart-sw` (no other policy name can be created). Policies: `glyphart-sw` (`serviceWorker.register`, same-origin `sw.js` only) and `default` (script URLs: `blob:` of the page's own origin or same-origin http(s) under the app base path, for three's DRACOLoader and mediabunny workers; HTML: only the inert `DOMParser parseFromString` sink of three's SVGLoader; no script conversion). Evidence: the whole E2E suite under the report-only probe (`GLYPHART_CSP_REPORT_FILE`) reports zero app violations; a static inventory of the sinks in `dist/` found one uncovered sink (SVGLoader `parseFromString`, SVG extrude), now handled and covered by `csp-trusted-types.spec.ts`, which also checks that `innerHTML` throws and a rogue policy name is refused. The single-file build drops the Trusted Types directives (`file://` origin `null`, `blob:null` worker URLs) |

### 3.6.1 Headless video render (`scripts/glyphart-render.mjs`, Piano v10 F6, ADR-028)

Runs a real browser on the machine (developer or CI runner) against an untrusted `.glyph`.

| Threat | Mitigation |
|---|---|
| A hostile `.glyph` bypasses the Studio's validation | The file goes only through `loadGlyphProject` (`parseGlyphProject` + `mergeStudioConfig`, the same path as a dropped file); size capped at `LIMITS.MAX_GLYPH_BYTES` before the browser starts; a refusal exits 2 and renders nothing (E2E) |
| The page (or a project referencing a remote model) talks to the network | The browser has a dead proxy for everything except the Studio's host:port, other local ports included (`studioOnlyProxy`): HTTP(S) and WebSocket from the page and from Workers, and redirects to another origin, do not arrive (E2E with a listening server). Page-level filters (`route`, `routeWebSocket`) only count and stop attempts early (`blockedRequests` is not a complete count). **Not covered**: WebRTC (UDP). Low residual risk: `dist/` is trusted code, the built-in server never redirects, a `.glyph` runs no JavaScript |
| `-o` or `--frame-hashes` overwrites the project or the other output | Paths compared after resolving symlinks and hard links, refused with exit 1 before the browser starts |
| The Studio is loaded from an attacker-controlled site | Default: the script serves `dist/` itself on `127.0.0.1` (random port, GET/HEAD only, no listing, traversal and symlinks leaving `dist/` refused, unit-tested). `--studio-url` accepts only `localhost`, `127.0.0.1`, `[::1]` without credentials; anything else exits 1 before a browser starts |
| The local static server is reachable from the LAN | Bound to `127.0.0.1` only, closed when the render ends |
| The relay or its token is involved | Not used: no WebSocket, no token, `live-relay.mjs` untouched |
| Workflow input injection in `.github/workflows/headless-render.yml` | `workflow_dispatch` only (write access needed), `permissions: contents: read`, `persist-credentials: false`, inputs only via `env`, validated (format whitelist, numeric regex, `.glyph` resolved with `realpath` inside the checkout, control characters refused so a path cannot add lines to `GITHUB_ENV`); Actions pinned to SHA |
| A supply-chain change through a new dependency | None added: Playwright is already a locked devDependency, loaded with `import()` only when the command runs; `packages/*` keep zero dependencies (`check-package-deps.mjs`) |

### 3.7 Supply chain (dependencies, CI, release)

| Threat | Mitigation |
|---|---|
| Vulnerable or malicious production dependency | `npm ci` from the lockfile; `npm audit --omit=dev --audit-level=high` blocks CI; Dependabot weekly (root, `packages/*`, Actions); new dependencies need licence + CVE check + ADR |
| Unaudited workspace packages (no lockfile) | They ship with zero dependencies; `scripts/check-package-deps.mjs` fails CI if that changes without a lockfile |
| Secret committed to git | gitleaks over the full history on every push and PR (`.gitleaks.toml` allowlist, narrow entries only); the relay token lives outside the repo |
| Compromised third-party action or tool download | Actions pinned to full SHA; gitleaks binary verified by SHA-256; SBOM tool pinned to an exact version and not added to `package.json` |
| Unknown composition of a released artifact | CycloneDX SBOM per release (`sbom-<tag>` artifact) and on `main` |
| Tampered npm publish | OIDC trusted publishing with provenance (`release-npm.yml`), `npm` environment |

Limits: `npm audit` only knows published advisories; the full-tree audit is informational (non-blocking) and the Lighthouse job is blocking since Piano v9 M6; making the new jobs required checks is a repository setting (LOCAL_ACTIONS H, I).

## 4. Residual risks

- **Token on a shared machine.** Any local process of the same user can read `~/.glyphart/relay-<port>.token`
  (same trust as the user's shell). Multi-user hosts should set `GLYPHART_RELAY_TOKEN_FILE` to a private path.
- **Token typed in the Studio** lives in page memory; an XSS in the Studio origin could read it. Mitigated by CSP, not eliminated.
- **User-opened `.glyph` files can still enable custom GLSL** (explicit user action). A malicious shader can hang the GPU until the tab is closed.
- **Free text is preserved** (`kineticText`, names): safe in all exporters, but third-party consumers of `.glyph` must escape it themselves.
- **CSP via `<meta>`** (GitHub Pages cannot send headers): no `frame-ancestors` (clickjacking protection needs a header), no `report-uri`/`report-to` and no report-only mode in production, no `sandbox`; the policy only applies after the parser reaches the `<meta>`. Trusted Types are enforced from the `<meta>`, but a sink introduced by a future dependency would fail for users without any report: re-run the report-only probe on dependency updates (TD-044). A real header needs a proxy in front of Pages or another host (owner, LOCAL_ACTIONS L).
- **Inline styles** (closed in Piano v10 Q9, TD-045): `style-src 'self'`, no `'unsafe-inline'`. The only blocker was the Node Graph `<style>` element, now `src/components/nodegraph/nodeGraph.css` (a lazy CSS chunk). What remains allowed and why: React `style` props and `element.style.*` / `style.cssText` writes (e.g. the PWA update toast in `src/pwa/register.ts`) go through the CSSOM, which CSP does not govern; `style-src-attr` needs no separate directive (it falls back to `style-src 'self'`, so parsed `style="..."` attributes and `setAttribute('style', ...)` are blocked, and the app uses neither). Inline styles in exported files (`asciiFrameCapture.ts` SVG, `codeExporter.ts` HTML/Web Component) live in the downloaded file, not in the Studio document. The single-file build allows its inlined CSS by sha256 (`build/singleFileCsp.ts`). Guards: `csp_policy.test.ts` fails if `'unsafe-inline'`/`'unsafe-hashes'` returns to any script/style directive; E2E `security.spec.ts` checks that an injected `<style>` and a `style` attribute are blocked and that the Node Graph theme still applies.
- **Fixed host list**: a user cannot load a GLB from another host by URL (download it and use the file import) nor use an LLM endpoint outside the listed providers and loopback (a LAN Ollama host included). Both the Asset Library and the Copilot refuse a non-listed host before fetching, with an explanation (TD-046). Adding a host means editing `index.html` + `cspPolicy.ts` (test enforced).
- **Community gallery** (3.4.3): content moderated by hand through PR review; the Studio treats it as untrusted regardless.
- **Allowed origins include `http://localhost:*`**: any local web app on any port can attempt a connection, but still needs the token.
- **No TLS on loopback**; traffic is visible to local root/admin only.
- **`<glyph-player>`** (`packages/player`) and the in-app Draco/GLB/SVG loaders parse untrusted remote assets; they were not part of this hardening pass.
