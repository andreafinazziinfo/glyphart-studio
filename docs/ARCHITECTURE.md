# Architecture overview

GlyphArt Studio is a static single-page app: **React 19 + TypeScript (strict) + Vite 8**, a hand-written **WebGL2 engine** (WebGL1 fallback, ADR-001), **three.js** for 3D models (ADR-002), and two zero-dependency Node.js tools. There is no backend. This page is the map; the Italian [ADRs](./adr/README.md) hold the reasoning and rejected alternatives for each decision.

```text
src/
  App.tsx            composition root (~100 lines): runtime + useStudioActions, renders the containers
  app/               App's domain hooks (Piano v9 M2): useStudioRuntime (stores + refs), EngineHost
                     (engine lifecycle), useStudioActions (wires the hooks below), useProjectIO, useShaderActions, useMediaActions,
                     useSceneAssetActions, useMidiActions, useExportActions, useTimelineActions,
                     useKeyboardShortcuts, useCommandPaletteActions, useStudioAutomation
  components/        UI: StudioShell, StudioWorkspace, StudioViewport, StudioModals (store-fed
                     containers of App), StudioHeader, LeftSidebar, RightInspector, MultiTrackTimeline,
                     NodeGraphEditor, AsciiPaintStudio, GlslLabEditor, ExportModal, AiCopilotDrawer...
    gallery/         GalleryModal (layout), useGalleryController (state + actions), panels, dialogs
    timeline/        easing math and curve editors of MultiTrackTimeline
    paint/           ASCII Paint internals (ADR-010): pure modules (shapes, flood fill, box drawing,
                     compositing, snapshot codec, exporters), hooks and presentational panels
  engine/            AsciiWebGLEngine (render loop, passes, public API) on top of EngineGLResources
                     (programs, FBOs, atlases, custom shader, lazy 3D), shaders, glyph atlas,
                     AudioReactiveEngine, MidiEngine, WebcamVisionEngine, ThreeModelRenderer (lazy,
                     helpers in three/), ProceduralSculptures (builders in sculptures/)
  state/             external store slices (createStore + one file per slice, see section 3)
  utils/             projectCodec, configValidation, exporters, aiAutomationApi, autosaveDb, logger
  depth/             image depth + parallax (ADR-026): pure modules, one DOM rasteriser, lazy `depthCompute`
  animation/         text reveal presets (ADR-023; the pure code lives in packages/player/textReveal, ADR-025)
  security/          cspPolicy (ADR-021)
  pwa/               service worker registration + template
  data/              scene/style/palette presets, 60 templates (data in templates/), asset catalogs
packages/
  player/            @glyphart/player: standalone WebGL1 runtime + <glyph-player>
  mcp-bridge/        server.mjs (MCP), live-relay.mjs, cli-render.mjs
scripts/             check-docs, check-bundle-budget, i18n-scan; glyphart-render.mjs (headless video render, ADR-028)
```

## 1. One configuration object

Every workspace edits the same `StudioConfig` (`src/types/studio.ts`) plus a few side documents (3D scene objects, timeline keyframes, Paint Pro frames, Node Graph). The engine renders `StudioConfig`; the Node Graph, Inspector, Timeline, MIDI, audio routing, AI Copilot and the automation API are different ways of changing it. That is why **`mergeStudioConfig`** (`src/utils/projectCodec.ts`) is a hot spot: all five entry points that bring configuration in (`.glyph` files, `#preset` links, MCP/relay and `postMessage`, the Copilot, autosave) go through it, together with `configValidation.ts`.

## 2. Render pipeline

`AsciiWebGLEngine` owns the canvas and runs the frame loop. Each frame (`renderStep`) performs, in order:

1. **Frame inputs**: simulation time (including seamless-loop mapping and timeline values), pointer/orbit damping, audio bands, MIDI and webcam signals.
2. **Sources**: the on-demand three.js canvas (3D scenes), live video/image media, and the fluid-simulation ping-pong step.
3. **Base layer** into `sceneFBO`: either the active procedural scene or the user's custom GLSL shader (Shadertoy-style `mainImage`, GLSL ES 1.00).
4. **N-layer compositor**: up to 5 extra layers blended with `normal`, `add`, `screen`, `difference` or `mask` through ping-pong framebuffers.
5. **Trails / temporal anti-flicker** pass (ping-pong).
6. **Bloom**: separable two-pass blur on the HDR (`RGBA16F` when available) target.
7. **Master pass**: the selected render style, one of 12 (`RENDER_STYLES`): ASCII HD 64 with Sobel edge glyphs, Halftone, Pixel, Atkinson, Braille 2x4, Native 4K (full-resolution FBO on demand), CRT/VHS, Liquid Glass, Contour Ink, Risograph, Stipple Dither (ADR-017) and Edge Lines (ADR-024), plus post FX (RGB split, glitch, scanlines, particles, Bayer dither, vignette), drawn to the canvas.

Frames are skipped entirely (no GPU work) when the tab is hidden, the viewport is covered by a modal, or playback is paused and the camera has settled (`renderScheduler.ts`). The WebGL context-loss event is handled by both the engine and the three.js renderer (TD-006): while the 3D context is lost the 3D layer pauses (live preview keeps the last good frame), the IBL map and textures are rebuilt on restore, and exports, bakes and captures wait up to 3 s for the restore, then fail with `3D context lost: cannot render the 3D scene.` instead of emitting black frames.

**Why `renderStep` is critical.** Every export goes through it: the Export Center steps the engine deterministically, one frame at a time (including timeline keyframes and the pre-baked audio FFT), for MP4, GIF, the PNG sequence and ANSI/`.sh`. `captureAsciiFrame` (CPU serialisers in `asciiFrameCapture.ts`) reads the composited scene back to build TXT and the five SVG serialisers (ASCII, Halftone, Pixel/Atkinson tiles, Braille; the styles without their own serialiser use the ASCII layout). A regression here corrupts output silently, so the engine is locked by characterization tests on a recording fake WebGL2 context and by golden frames generated in CI (see [CONTRIBUTING](../CONTRIBUTING.md)).

**Exports are isolated from the preview** (ADR-029): `beginExportSession()` sets aside the live simulation time, trail/fluid buffers, pointer and orbit, runs the export from a clean state and restores them, so two exports of the same project give the same frames. The whole multi-scene sequence reuses the same session per scene (ADR-031). The same pipeline serves the headless video render (`npm run render`, ADR-028), which drives the built Studio in a real browser through the automation API ([HEADLESS_RENDER](./HEADLESS_RENDER.md)).

Shaders must stay GLSL ES 1.00 (WebGL1-safe), never `pow` a non-positive base, and use power-of-two glyph atlases.

## 3. State: external store slices (ADR-008)

`App.tsx` was a ~2,500-line component with 52 `useState`. Its state now lives in small external stores built on `useSyncExternalStore` (`src/state/createStore.ts`, no dependency), one per slice:

| Slice | Holds |
| :--- | :--- |
| `ui` | workspace, panel and modal visibility, zen mode, HUD, gizmo mode |
| `toast` | notifications (a toast no longer re-renders `App`) |
| `exports` | live-recording state |
| `config` | `StudioConfig`, undo/redo history (350 ms merge window, 30 steps), pending shader from a link |
| `telemetry` | FPS and GPU telemetry (updated by the engine every frame) |
| `timeline` | keyframes, duration, playhead, playback flag, orbit readout; keyframe edit actions |
| `scene` | 3D builder objects (the gizmo target is the last one), loaded model label and animation clips |
| `audio` | input mode and label, level (pushed by the engine every 3rd frame), audio telemetry (polled every 85 ms) |
| `media` | webcam on/off, vision mode and sensitivity, media label, video position (polled every 200 ms) |
| `midi` | WebMIDI connection, inputs, mappings, MIDI Learn target |
| `presets` | saved presets; the slice loads, migrates and persists them in `localStorage` |
| `gallery` | gallery modal visibility and the remix attribution of the loaded project |
| `depth` | image depth and parallax state (ADR-026); the pixel data lives in a `DepthSession`, not in the slice |
| `projectScenes` | scenes and shared variables of a multi-scene project (`.glyph` v7, ADR-027); empty for a single-scene project |
| `sequence` | playback of the scene sequence on the preview (ADR-031); read by the Project tab only |

Stores are created **per `App` mount** (`createAppStores`, exposed through `AppStoresContext`), not as module singletons. `updateConfig` keeps its signature as a facade over the config slice.

Rules that keep `App` from re-rendering on high-frequency updates:

- Fields that change continuously (playhead, audio level and telemetry, video position, engine telemetry) are subscribed **only by the components that show them**: `StudioTimelineDock` (timeline, presets, spectrum), `StudioLeftSidebar` (scene, audio, media, MIDI), the audio level bar and the Node Graph (which follows the level through a ref, no render), the header/HUD for telemetry. During audio-reactive playback `App` re-renders 0 times per second (`app_render_rate.test.tsx`).
- **`App` reads no config** (Piano v9 M2). The containers subscribe to what they show: `StudioShell` (header fields by selector, banners, autosave change key), `StudioWorkspace` / `StudioViewport` (panels and canvas), `StudioModals` (palette, export, asset library). Through its domain hooks `App` subscribes only to slow fields that start or stop effects (keyframes, duration and playback flag for the timeline loop, webcam flags for the vision loop, audio mode for the telemetry poll). A config edit re-renders 0 times `App` (`app_render_rate.test.tsx`).
- Handlers and the automation hooks (`window.__GLYPHART__`, postMessage RPC, relay, Copilot) read the stores with `getState()` **at call time**, never render state, so several calls in one tick see each other (TD-032, TD-034).
- The engine receives the config through an effect after commit in `EngineHost` (`src/app/EngineHost.tsx`, a leaf component rendered as `App`'s first child, so its effects keep the former order). A direct store subscription is still not used: it would change the order and count of engine calls (one per store write instead of one per commit; 14 characterization snapshots differ, see ADR-008).

Handlers live in one hook per domain in `src/app/`, sharing a `StudioRuntime` object (stores, engine/media refs, `latestConfig`, `updateConfig`, `showToast`). The few remaining local states (template highlight, GLSL compile error, Paint/Node Graph restore snapshots and autosave revisions) live in `useProjectIO` / `useShaderActions`, next to the handlers that set them. ESLint caps the complexity of `App.tsx`, `src/app/` and the containers at 20.

## 4. Lazy chunks (ADR-007, ADR-009)

The first page load ships only what the default scene needs (668.7 kB of JS raw, 198.5 kB gzip, measured with `npm run check:bundle` on 2026-12-23; budgets 725 / 201 kB, see [SLO](./SLO.md)). Heavy pieces load on demand and are cached by the service worker:

| Chunk | Loaded when | Size (gzip) |
| :--- | :--- | :--- |
| `vendor-3d` + `ThreeModelRenderer` (three.js, three-vrm) | a 3D scene, sculpture or model is first used | about 223 kB + 20 kB |
| Draco decoder (one wasm + wrapper, served locally) | a Draco-compressed GLB is loaded | local, no CDN (CSP) |
| `vendor-media` (mediabunny, MP4 muxing with WebCodecs) | first MP4 export | about 70 kB |
| `vendor-gif` (gifenc) | first GIF export or Paint Pro GIF | about 4 kB |
| Node Graph, Paint Pro, GLSL Lab, Templates gallery, Asset Library, AI Copilot, command palette (since M2) | first opened | split chunks |
| Broadcast, wallpaper, sequence and ANSI/ZIP exporters; depth maths (`depthCompute`); API grid/depth methods | first use | split chunks |

Consequences you will notice: a "loading 3D engine" badge on first 3D use, the encoder-loading text in the Export Center, and the fact that `capturePng` / `captureSvg` / `captureTxt` / `captureAnsi` can return a Promise (they wait for `AsciiWebGLEngine.whenAssetsReady()`). A load failure is not cached, so the next attempt retries. `scripts/check-bundle-budget.mjs` (part of `npm run check`) fails the build if the 3D or encoder chunks leak into the initial load, if the Draco decoder is duplicated, or if budgets are exceeded.

## 5. Persistence and offline

- **Autosave**: debounced snapshots (config, objects, timeline, Paint, Node Graph) in IndexedDB, with a recovery banner (`useAutosave`, `autosaveDb`). Old `glyphforge_*` keys are migrated.
- **Project files**: `.glyph` JSON. A single scene is format `glyphart-project`, version 5.0 (ADR-005); several scenes are format `glyphart-multiscene`, version 7.0 (ADR-027: scenes with their own config, timeline and transitions, plus shared variables; the Studio reads both, the player and the CLI read the open scene of a v7 file, `compose_glyph_project` writes v5). Share links `#preset=` carry the configuration in the URL fragment.
- **PWA**: web manifest plus a generated service worker (`src/pwa/sw.template.js`, emitted by the Vite plugin with a precache list). Network-first for the page, cache-first for hashed assets, same-origin only. The single-file build never registers it; `?sw=off` unregisters it.

## 6. Control plane

One allowlist of 28 methods (`ALLOWED_RPC_METHODS`) is exposed as `window.__GLYPHART__`, as a `postMessage` RPC, and over a loopback relay for MCP clients. The Node packages have **no runtime dependencies** (ADR-004). Details and wire formats: [Automation API reference](./AUTOMATION_API.md).

```text
MCP client --stdio--> server.mjs --HTTP /rpc + token--> live-relay.mjs <--WebSocket (tab connects out)-- Studio tab
                                                                                                      |
                                                              window.__GLYPHART__ (same 28 methods) --+--> engine / stores
```

## 7. Security model (summary)

Full analysis: [THREAT_MODEL.md](./security/THREAT_MODEL.md); reporting policy: [SECURITY.md](../SECURITY.md).

- **No server, no telemetry.** Projects, media, microphone and webcam are processed locally. Network use is user-initiated (online model catalog or URL, optional BYOK LLM endpoint). A Content-Security-Policy in `index.html` restricts scripts to `'self'` (plus `wasm-unsafe-eval` for the decoders).
- **Untrusted input is validated once, centrally**: `.glyph` files, `#preset` links, autosave, `postMessage`, relay and Copilot payloads pass through `configValidation.ts` / `projectCodec.ts` (enums checked, numbers clamped, strings limited, hex colours, size caps, prototype keys dropped). A link never auto-compiles custom GLSL.
- **Relay**: loopback only; per-start 192-bit token required on every call; `Origin` allowlist; loopback `Host` check against DNS rebinding; no wildcard CORS; connection, frame and rate limits; results accepted only from the tab that was called.
- **`postMessage` bridge**: same origin or explicitly opted-in origins only, opaque origins refused, replies never sent to `*`.
- **Exporters**: every config string is escaped or restricted before it is placed in HTML, JSX or inline JSON (`safeScriptJson`, `escapeHtml`, `safeLabel`).
- **Supply chain**: GitHub Actions pinned to full SHAs, CodeQL, Dependabot, npm publishing through trusted publishing with provenance.

## 8. Quality gates

`npm run check` = typecheck, ESLint (`--max-warnings=0`), Vitest (with coverage ratchets), production build and the bundle-budget guard. CI additionally runs the Playwright WebGL suite (golden frames, accessibility baseline, lazy-3D checks) on Chromium with SwiftShader, and builds `@glyphart/player` against its `< 30 kB` gzip budget. See [CONTRIBUTING](../CONTRIBUTING.md).
