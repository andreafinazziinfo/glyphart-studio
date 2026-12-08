# Changelog

All notable changes to this project are documented here.
Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versioning follows [Semantic Versioning](https://semver.org/).
The npm packages (`@glyphart/player`, `@glyphart/mcp-bridge`) are tagged separately (`player-vX.Y.Z`, `mcp-bridge-vX.Y.Z`) but track the same major line.

## [Unreleased]

### Accessibility (TD-024)
- Keyboard: ASCII Paint can be drawn with the keyboard (focusable canvas, arrow keys move a cursor, Space / Enter lower and lift the pen, Shift = 5 cells, Esc lifts); the Paint tools are a roving-focus toolbar; timeline keyframes can be nudged with Left / Right (Shift = 1 s) and deleted with Delete; the Inspector, Export Center and AI Copilot sections are real tabs (`tablist` / `tab` / `tabpanel`, Arrow / Home / End); the command palette is a `combobox` with `aria-activedescendant`. `Modal` no longer counts `tabindex="-1"` items as focus-trap boundaries.
- Screen readers: about 60 toggle buttons expose `aria-pressed`, 3D builder object rows are a group with a real select button (no nested interactive role), sliders carry `aria-valuetext` with units, the export has a `progressbar`, a polite live region (start, 25% steps, done, cancelled) and `role="alert"` errors, toasts take a `kind` (`error` is assertive `role="alert"`), GLSL compile errors use `role="alert"`; the canvas has an `aria-describedby` summary and a "Descrivi la scena" button that shows the summary and the current frame as ASCII text.
- Preferences: `prefers-reduced-motion` starts the canvas paused (still user-controlled); a `forced-colors: active` stylesheet keeps borders, focus ring, pressed / selected states, sliders and dialogs usable; `<html lang>` comes from `src/i18n/locale.ts` (build-time placeholder in `index.html` plus runtime `applyDocumentLocale`).
- Tests: `e2e/a11y/keyboard.spec.ts` (15), `semantics.spec.ts` (14), `preferences.spec.ts` (10); `e2e/a11y/axe.spec.ts` grows from 7 to 21 scenarios, baseline still empty.

### Fixed
- Tests (TD-022, part): golden-frame scenes are independent tests (no `serial` mode); `GOLDEN_LOCAL_TOLERANT=1` records diffs as annotations for local runs only. Docs (TD-036): MCP bridge texts no longer claim the 12 online models are all CC0. Comment fix in `src/types/project.ts` (legacy format written by versions before 6.0).
- Docs (TD-033): `docs/AI_AGENT_GUIDE.md` and `public/llms.txt` corrected against the code (tool argument `port`, `capture*` are awaitable, `postMessage` helper uses an explicit `targetOrigin` and checks `event.origin`, model licenses are not all CC0, project format `glyphart-project`, links to both manuals); user manuals and `ARCHITECTURE.md` describe the 3D WebGL context-loss recovery. `check:docs` now verifies MCP tool argument names against `server.mjs`.
- 3D: `ThreeModelRenderer` now survives a WebGL context loss (TD-006): rendering pauses, the IBL map and material textures are rebuilt on restore, a failed restore is logged and exposed as a `failed` state, and exports/bakes/captures fail with a clear error instead of emitting black frames.

### Added
- Export: transparent background ("Sfondo trasparente" in the Export Center, ADR-011). PNG snapshot, PNG Sequence ZIP and SVG with alpha; new offline **WebM with alpha** export (VP9, VP8 fallback; mediabunny encodes the alpha plane with a second encoder and stores it as WebM BlockAdditions, so it works where WebCodecs has no native `alpha: 'keep'`), shown only when the option is on and disabled with an explanation when the browser cannot encode VP9/VP8; GIF with 1-bit transparency (reserved palette index, alpha < 50% is transparent); MP4/H.264 disabled while the option is on (no alpha channel). The engine renders the master pass into an RGBA8 target with a derived shader (`ASCII_POST_ALPHA_FRAG`): alpha = max(glyph coverage, bloom/glow light), premultiplied, identical to the opaque frame when composited over black. Opt-in: with the option off the engine issues exactly the same GL calls (characterization snapshots unchanged).
- Automation API 5.6.0: `capturePng(options?)` and `captureSvg(options?)` accept `{ transparent: true }` (also over postMessage RPC and the live relay as the first argument); without it the output is unchanged. MCP `get_ai_automation_guide` lists the option.
- Tests: characterization suite for ASCII Paint (`AsciiPaintStudio.characterization.test.tsx`, 46 tests: snapshot contract, every tool, layers, frames, undo/redo, shortcuts, the bytes of every export, 2D-context call logs) and 34 unit tests for the extracted pure modules; Paint coverage 99.3% lines, global lines 55.4% -> 63.7%, thresholds raised (TD-002).
- CI: `npm audit` (blocking for production deps at high/critical, full-tree report non-blocking), gitleaks secret scan with `.gitleaks.toml` allowlist, CycloneDX SBOMs (CI artifact on `main`, `sbom-<tag>` artifact on npm releases) and a non-blocking Lighthouse budget (`.github/lighthouse/lighthouserc.json`); CI and CodeQL now run on pull requests to any base branch (stacked PRs) (TD-026, TD-021).
- Docs: English documentation set. New `docs/README.md` (index), `docs/GETTING_STARTED.md`, `docs/ARCHITECTURE.md`, `docs/AUTOMATION_API.md` (window.__GLYPHART__, postMessage RPC, 12 MCP tools, live relay, CLI) and `docs/USER_MANUAL.en.md` (English edition of the Italian manual, linked both ways); `scripts/check-docs.mjs` (`npm run check:docs`) checks relative links, anchors and that every RPC method / MCP tool is documented.
- UI: `PanelErrorBoundary` around the timeline, Node Graph and Paint panels: a render error in one panel is logged (`logger`) and shows a "Riprova" button instead of unmounting the app.
- Tests: untrusted-input suites for the project codec (`project_codec_untrusted.test.ts`), `MultiTrackTimeline`, `PanelErrorBoundary` and `e2e/untrusted-timeline.spec.ts`.
- Tests: characterization (golden master) suite for `AsciiWebGLEngine` on a recording fake WebGL2 context (77 tests, engine coverage 0.5% -> 91%, global lines 43.9% -> 55.4%, thresholds raised); CONTRIBUTING documents how baselines are regenerated in CI (TD-022, TD-023).
- Governance: `AGENTS.md`, `CLAUDE.md`, `SECURITY.md`, `CODEOWNERS`, pull request template with Definition of Done per tier, retroactive ADR-001..006, technical debt ledger, runbooks, `LOCAL_ACTIONS.md` and `NEXT_SESSION.md` (Operational Engineering Framework, brownfield adoption).
- CI: CodeQL analysis, Dependabot (npm and GitHub Actions, weekly, grouped minor/patch).
- Release: tag-driven npm publish workflow with OIDC trusted publishing and provenance (`release-npm.yml`).
- PWA: web manifest, icons and a hand-written service worker (`src/pwa/`): installable and offline-capable on GitHub Pages; network-first shell, cache-first hashed assets, same-origin only, update prompt, `?sw=off` to unregister. The single-file build never registers a worker. CSP gains `manifest-src 'self'`.
- CI: manual `npm-bootstrap.yml` workflow for the very first publish of the npm packages without a PC (environment `npm`, dry-run by default).
- npm metadata (`repository`, `homepage`, `bugs`, `publishConfig`) and `LICENSE` in both packages.

- CI/build: `scripts/check-bundle-budget.mjs` (`npm run check:bundle`, also part of `npm run check`) replaces the inline bundle step: budgets for the initial load (entry + modulepreload: raw and gzip), initial CSS and the entry chunk; fails if `vendor-3d` / `ThreeModelRenderer` / Draco files are in the initial load or if the Draco decoder is duplicated.
- E2E: `e2e/lazy-3d.spec.ts` (no 3D chunk on first load, chunk loaded on demand, Draco GLB decodes with the single decoder) and the `tiny-pyramid-draco.glb` fixture.
- UI: "Caricamento motore 3D" status badge while the on-demand 3D chunk downloads.

### Fixed
- Automation API (TD-034): `getState`, `exportGlyphProject`, `setKeyframes` (default duration) and the reported workspace now read the stores at call time, so `add3DObject` / `extrudeSvg` / `clear3DObjects` / `setKeyframes` / `setWorkspace` / `loadGlyphProject` followed by `getState` or `exportGlyphProject` in the same tick see the write (previously one render late). 7 tests (`api_same_tick_state.test.tsx`), all red on the previous code.
- Docs: corrected README and package READMEs against the code: sculpture names, 6 palettes (not 8+), MIDI targets, GLSL starter list, Paint Pro tools, `capture*` examples now `await`, player size (~10.3 kB gzip), player attributes/defaults/extra options and the fact that `model_3d`/`media_upload` fall back to other scenes in the player, online models are not all CC0, `npm ci` in the quick start, "npm publish pending" notes.
- Automation API (TD-032): several calls in one tick (offline Copilot and LLM plans, relay batches via `executeAllowlistedAction`, scripts on `window.__GLYPHART__`) no longer lose updates. App handlers now derive nested patches (`pose`, `overlay`, `audioRouting`, `customShader`) and toggles from the latest config in the store instead of the last rendered one: two `setConfig({ pose })` keep both fields, `selectSculpture` / `add3DObject` / `extrudeSvg` right after `setGlslShader` keep the new shader code, `getState` / `exportGlyphProject` see a `setConfig` made just before, and the offline Copilot "testo 3D" plan now really resets the custom shader to the default code. A batch is still one undo step (350 ms merge window unchanged). Also: GLSL Lab "compile now" keeps the shader `uniforms` instead of dropping them.
- Export (TD-029): a failed download of the on-demand encoder chunk (MP4/GIF, ADR-009) now also raises the global toast, not only the inline error in the Export Center.
- Security/robustness (TD-031): a `.glyph`, autosave, `#preset` or relay/postMessage `loadGlyphProject` / `setKeyframes` payload with timeline keyframes missing `values` fields (e.g. `colors`) no longer crashes `MultiTrackTimeline` and unmounts the whole app. `normalizeTimeline` always returns a fully valid timeline (defaults filled, numbers clamped, invalid keyframes dropped, times sorted, duplicate ids removed); `normalizeSceneObjects` fills `position`/`rotation`/`scale`/`color` and drops unknown kinds (same crash class in the 3D renderer); Paint and Node Graph snapshots are size-capped.
- Exports and captures of a `model_3d` scene wait for the on-demand 3D engine (`AsciiWebGLEngine.whenAssetsReady()`): MP4/GIF/PNG ZIP/ANSI exports, single-frame PNG/SVG/TXT/ANSI downloads and `capturePng/captureSvg/captureTxt/captureAnsi` (these now return a Promise: always `await` them; postMessage RPC and the live relay reply once the frame is ready).
- E2E: the Node Graph LFO spec no longer takes 35-42 s: the live render loop starved Playwright's rAF-based click checks, so specs that only touch the DOM now pause rendering (`pauseRendering`, TD-022).
- Autosave now also tracks Paint and Node Graph edits (TD-008).
- Microphone denied / unavailable / unsupported and undecodable audio files now show a toast (TD-009).
- 3D shadows no longer use the removed `PCFSoftShadowMap` (now `PCFShadowMap` with `shadow.radius`); no more console warning on every 3D load (TD-007).
- MCP `resources/read` now serves the advertised `glyphart://` URIs (legacy `glyphforge://` still accepted).

### Changed
- Refactor (TD-001, step 3, ADR-008): the remaining project and input state moved out of `App` into per-instance slices: `timeline` (keyframes, duration, playhead, playback, orbit readout), `scene` (3D objects, model label/clips), `audio` (mode, label, level, telemetry), `media` (webcam, vision mode, media label, video position), `midi` and `presets` (localStorage persistence inside the slice). New containers `StudioLeftSidebar` and `StudioTimelineDock` subscribe to the slices they show; the audio level meter (left panel) and the Node Graph (through a ref) follow the level store without re-rendering. `App`: 30 -> 7 `useState`, 103 -> 82 base hooks (+15 `useStore`), file 2,394 -> 2,284 lines; **App re-renders during audio-reactive playback 27/s -> 0/s** (`app_render_rate`). Characterization snapshots (engine, 5 config import paths) unchanged. The engine still receives the config through the `App` effect: a direct store subscription changes the order and number of `engine.updateConfig` calls (31 characterization/App tests fail), see ADR-008.
- Refactor (TD-002, ADR-010): `AsciiPaintStudio` split into pure modules, hooks and presentational panels under `src/components/paint/` (file 4,025 -> 149 lines, component complexity 74 -> 3, max 21 with an ESLint `complexity` ratchet). No behaviour change: same props, snapshot format, DOM and exports. The lazy Paint chunk grows from 63.9 to 73.1 kB (TD-035); the initial load is unchanged.
- Performance: `vendor-media` (mediabunny, 250 kB) is no longer preloaded; MP4 export fetches it on demand and GIF export only the 9 kB `vendor-gif` (gifenc) chunk (ADR-009). Initial JS 998.6 -> 749.7 kB raw, 275.6 -> 211.3 kB gzip; bundle budget lowered (790 / 222 kB) and the guard fails if either chunk is in the initial load. The export panel shows "Caricamento codificatore..." while it downloads and an error if it cannot (retry works).
- Refactor (TD-001, step 2, ADR-008): `config`, the undo/redo history and the pending `#preset` shader moved from `App` state into a per-instance config slice (`src/state/configStore.ts`); `updateConfig` keeps its signature as a facade (no caller changed). Engine fps/GPU telemetry moved into a telemetry slice consumed only by the header badge, the telemetry HUD and the open command palette: `App` no longer re-renders on engine reports (4 -> 0 renders/s during playback). No behaviour change: 45 new characterization tests pin the 5 import paths of `mergeStudioConfig` (`.glyph`, `#preset`, MCP/relay/postMessage, Copilot, autosave). `StudioHeader` `fps`/`frameMs` props are now optional overrides.
- Engine refactor, no behaviour change (TD-003): `AsciiWebGLEngine.renderStep` is split into one private method per pass (guard, inputs/audio, sources, fluid, base layer, layer compositor, trails, bloom, master, telemetry): cyclomatic complexity 86 -> 16. `captureAsciiFrame` keeps the GPU readback and delegates TXT/SVG serialisation to the new pure module `src/engine/asciiFrameCapture.ts` (one function per style): 85 -> 7. No function in either file is above 18, enforced by an ESLint `complexity` ratchet. Characterization snapshots unchanged; local golden frames byte-identical to `main`. The frame loop allocates less (no per-frame `routed` closure or `.some` callbacks).
- Refactor (TD-001, step 1, ADR-008): UI/panel/modal state, toasts and live WebM recording moved out of `App.tsx` into per-instance external stores (`src/state/`, built on React `useSyncExternalStore`, no new dependency); the top toolbar, viewport overlays and toast banner are now `StudioHeader`, `ViewportOverlays` and `ToastViewport`. `App.tsx` 2,727 -> 2,322 lines, `useState` 52 -> 36. `updateConfig` and config state are unchanged. No user-visible change.
- Performance (TD-012, ADR-007): three.js / VRM (`vendor-3d`, 897 kB) are no longer modulepreloaded; `ThreeModelRenderer` is imported dynamically when a `model_3d` scene or model is used. Initial JS 1,945 kB -> 992 kB raw; entry chunk 537.9 -> 482.0 kB. The engine applies the chosen sculpture and scene objects when the renderer is ready.
- Performance: a single Draco decoder pair ships (removed a duplicated 285 kB wasm, a duplicated wrapper and the unused 719 kB `draco_decoder.js`).
- Performance: Tailwind scans only `src/` and `index.html`; CSS targets Chrome 111 / Safari 16.4 / Firefox 128 (no `@property` fallback layer): 165.9 -> 155.4 kB.
- Complete rename of the legacy GlyphForge / Plety brand to GlyphArt Studio (TD-011, ADR-006). Deprecated aliases kept until 7.0: `window.__GLYPHFORGE__`, `glyphforge:*` messages, `glyphforge://` URIs, `GlyphForge*` TS exports. Exported files are now `glyphart_*`; `.glyph` is written as `glyphart-project` (old files still import); presets live under `glyphart_presets_v1` (migrated once from `plety_ascii_hub_presets_v3`).
- Default share/embed URL is `https://andreafinazziinfo.github.io/glyphart-studio/` (TD-015).
- README privacy wording is precise (user-initiated network calls only) and npm install instructions are marked "coming soon" until the first publish.
- All GitHub Actions are pinned to full commit SHAs.
- `npm run lint` now fails on warnings (`--max-warnings=0`).
- TypeScript `noUnusedLocals` and `noUnusedParameters` are enabled.
- `CONTRIBUTING.md` and `LICENSE` use the GlyphArt Studio name (previously GlyphForge / Plety ASCII Hub).
- `@glyphart/player` ships only `dist`, `README.md` and `LICENSE` (the TypeScript source is no longer published).

## [6.0.0] - 2026-12-06

First release of GlyphArt Studio (successor of GlyphForge / Plety ASCII Hub).

### Added
- AI-native GPU ASCII and 3D textmode studio: WebGL2 multi-pass HDR pipeline with WebGL1 fallback, VFX passes, ASCII palettes and halftone/braille/dither modes.
- 3D builder with VRM/GLB support (three.js, `@pixiv/three-vrm`).
- Visual node graph, ASCII Paint animator and independent-track Bezier timeline.
- Export: MP4 with audio (mediabunny / WebCodecs), GIF, PNG ZIP, ANSI text; `.glyph` project format and shareable `#preset` URLs.
- Live inputs: webcam vision, microphone / audio-file reactivity, MIDI.
- `@glyphart/player`: zero-dependency `<glyph-player>` Web Component and runtime (ESM + CJS + d.ts, under 30 kB gzip).
- `@glyphart/mcp-bridge`: zero-dependency MCP stdio server (12 tools), two-way live WebSocket relay and headless CLI batch renderer.
- GitHub Pages deployment and CI (Node 22/24 matrix, Playwright WebGL E2E, bundle budget guard).

### Fixed
- CI Node 22/24 matrix, Rolldown chunk priorities, header layout at 1280/1440 px, root error boundary.
- E2E selectors for modal titles and the Templates button at 1280 px.

[Unreleased]: https://github.com/andreafinazziinfo/glyphart-studio/compare/v6.0.0...HEAD
[6.0.0]: https://github.com/andreafinazziinfo/glyphart-studio/releases/tag/v6.0.0
