<div align="center">

<img src="./docs/media/hero-banner.svg" alt="GlyphArt Studio v6.0 — AI-Native GPU ASCII & 3D Textmode Studio" width="100%" />

<br />

[![CI — Quality, Build & WebGL E2E](https://github.com/andreafinazziinfo/glyphart-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/andreafinazziinfo/glyphart-studio/actions/workflows/ci.yml)
[![Deploy to GitHub Pages](https://github.com/andreafinazziinfo/glyphart-studio/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/andreafinazziinfo/glyphart-studio/actions/workflows/deploy-pages.yml)
[![Live Studio](https://img.shields.io/badge/Launch-Live_Studio-38bdf8?style=flat-square&logo=webgl&logoColor=white)](https://andreafinazziinfo.github.io/glyphart-studio/)
[![TypeScript 5.9](https://img.shields.io/badge/TypeScript-5.9-3178c6?style=flat-square&logo=typescript&logoColor=white)](package.json)
[![React 19 + Vite 8](https://img.shields.io/badge/React_19_+_Vite_8-a855f7?style=flat-square&logo=vite&logoColor=white)](package.json)
[![100% Client-Side](https://img.shields.io/badge/Runtime-100%25_Client--Side-10b981?style=flat-square)](#gpu-pipeline--architecture)
[![AI-Native MCP](https://img.shields.io/badge/AI-14_MCP_Tools_+_Live_WS_Relay-8b5cf6?style=flat-square)](./docs/AI_AGENT_GUIDE.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-f43f5e?style=flat-square)](LICENSE)
[![CodeQL](https://github.com/andreafinazziinfo/glyphart-studio/actions/workflows/codeql.yml/badge.svg)](https://github.com/andreafinazziinfo/glyphart-studio/actions/workflows/codeql.yml)

<sub>**Documentation**: [Docs index](./docs/README.md) · [Getting started](./docs/GETTING_STARTED.md) · **Project**: [SECURITY.md](./SECURITY.md) · [CONTRIBUTING.md](./CONTRIBUTING.md) · [CHANGELOG.md](./CHANGELOG.md)</sub>

<h3>
  <a href="https://andreafinazziinfo.github.io/glyphart-studio/"><strong>🚀 Launch GlyphArt Studio Live</strong></a>
  &nbsp;·&nbsp;
  <a href="./docs/GETTING_STARTED.md"><strong>📖 Getting Started</strong></a>
  &nbsp;·&nbsp;
  <a href="./docs/USER_MANUAL.en.md"><strong>User Manual (EN)</strong></a> / <a href="./docs/USER_MANUAL.md"><strong>(IT)</strong></a>
  &nbsp;·&nbsp;
  <a href="./docs/AI_AGENT_GUIDE.md"><strong>🤖 AI Agent &amp; MCP Guide</strong></a>
  &nbsp;·&nbsp;
  <a href="./docs/README.md"><strong>Docs index</strong></a>
  &nbsp;·&nbsp;
  <a href="./public/llms.txt"><strong>📄 llms.txt</strong></a>
</h3>

<p>
  <strong>GlyphArt Studio v6.0</strong> is a <strong>100% client-side, AI-native GPU 3D &amp; Textmode Animation Studio</strong> running at 60 FPS directly in the browser. Sculpt or import 3D animals, characters, logos &amp; <code>.vrm</code>/<code>.glb</code> models, composite up to <strong>5 GPU layers</strong>, patch modular <strong>LFO Node Graphs</strong>, animate frame-by-frame in <strong>ASCII Paint Pro</strong>, author Shadertoy <strong>GLSL</strong> with zero-recompile <code>@slider</code> uniforms, drive scenes with <strong>Audio FFT 2048, WebMIDI &amp; Webcam MoCap</strong>, control the live viewport via <strong>16 MCP tools + Two-Way WebSocket Relay</strong>, and export <strong>MP4 H.264 (with Audio + Offline FFT)</strong>, <strong>GIF</strong>, <strong>24-bit ANSI</strong>, or a <strong>~17 KB gzip Web Component</strong>.
</p>

<br />

<img src="./docs/media/ascii-showcase.gif" alt="GlyphArt Studio v6.0 — Real-Time GPU Render Styles: ASCII HD 64, Halftone, Braille 2x4, Pixel Mosaic" width="760" />

<sub><em>48-frame looping preview of GlyphArt Studio's multi-style GPU textmode shaders: <strong>ASCII HD 64</strong> → <strong>Halftone Dots</strong> → <strong>Braille 2×4</strong> → <strong>Pixel Mosaic</strong>.</em></sub>

</div>

---

## Table of Contents

- [Complete Tour of Every Section in GlyphArt Studio](#complete-tour-of-every-section-in-glyphart-studio)
  - [1. 3D Studio, 12 GPU Render Styles, 5× N-Layer Stack & Inspector (`1`)](#1-3d-studio-12-gpu-render-styles-5-n-layer-stack--inspector-1)
  - [2. Visual Node Graph, 3 Modular LFOs & Live Signal Meters (`2`)](#2-visual-node-graph-3-modular-lfos--live-signal-meters-2)
  - [3. ASCII Paint Pro — Multi-Layer Frame-by-Frame Animator (`3`)](#3-ascii-paint-pro--multi-layer-frame-by-frame-animator-3)
  - [4. Live GLSL / Shadertoy Lab & 0ms `@slider` Uniforms (`4`)](#4-live-glsl--shadertoy-lab--0ms-slider-uniforms-4)
  - [5. 3D Asset Library — 16 Offline Sculptures, `SVG → 3D` & 12 Sample GLBs (`A`)](#5-3d-asset-library--16-offline-sculptures-svg--3d--12-sample-glbs-a)
  - [6. 60 Remixable Templates Gallery (`T`), Local Gallery & Community Gallery (`G`)](#6-60-remixable-templates-gallery-t)
  - [7. Broadcast & Pro Export Center (`Cmd/Ctrl + E`)](#7-broadcast--pro-export-center-cmdctrl--e)
  - [8. AI Copilot Drawer, 16-Tool MCP Bridge, Live WS Relay & CLI](#8-ai-copilot-drawer-16-tool-mcp-bridge-live-ws-relay--cli)
  - [9. Independent-Track Timeline, Cubic Bézier Editor, `Cmd+K` & Autosave](#9-independent-track-timeline-cubic-bézier-editor-cmdk--autosave)
  - [10. Real-Time Inputs — Audio FFT 2048, WebMIDI & Webcam MoCap](#10-real-time-inputs--audio-fft-2048-webmidi--webcam-mocap)
- [GPU Pipeline & Architecture (Mermaid)](#gpu-pipeline--architecture)
- [AI-Native 5-Path Control Plane (Mermaid)](#ai-native-5-path-control-plane-mcp-live-relay--copilot)
- [Live Inputs, Audio-Reactivity & Motion Design (Mermaid)](#live-inputs-audio-reactivity--motion-design)
- [Export & Web Embed Ecosystem (Mermaid)](#export--web-embed-ecosystem)
- [Why GlyphArt Studio? (Competitive Benchmark)](#why-glyphart-studio-competitive-benchmark)
- [Documentation & Packages](#documentation--packages)
- [Quick Start & MCP Setup](#quick-start)
- [Keyboard Shortcuts](#keyboard-shortcuts)
- [Tech Stack & Automated CI Quality Gates](#tech-stack--quality-gates)

---

## Complete Tour of Every Section in GlyphArt Studio

Every section of **GlyphArt Studio v6.0** shares one unified WebGL2 HDR state (`StudioConfig`), meaning you can sculpt a 3D animal in **Asset Library**, composite it with a custom shader from **GLSL Lab** and a frame-by-frame sprite from **ASCII Paint Pro**, wire LFO modulators in **Node Graph**, keyframe camera & VFX in the **Timeline**, or drive everything from **AI Copilot / MCP** — all without leaving the browser.

---

### 1. 3D Studio, 12 GPU Render Styles, 5× N-Layer Stack & Inspector (`1`)

<a href="./docs/media/studio-3d.png">
  <img src="./docs/media/studio-3d.png" alt="GlyphArt Studio — 3D Studio Workspace with 12 GPU Scenes, 12 GPU Render Styles, 5x N-Layer Stack, and 5-Tab Inspector" width="100%" />
</a>

The primary workspace (`[1]`) combines a **left Scene & 3D Sources sidebar**, a **60 FPS WebGL2 HDR center viewport**, a **right 5-tab Inspector** (`Scena`, `Stile`, `Colori`, `VFX`, `Progetto`), and the **bottom Multi-Track Timeline**:

- **12 Real-Time GPU & 3D Scenes:**
  - `Humanoid 3D ASCII` — Sculpted procedural 3D humanoid with interactive pose sliders, orbital rings, and 360° orbit camera.
  - `3D Builder (VRM / GLB / GLTF / OBJ)` — Full Three.js scene with **RoomEnvironment PBR IBL**, **ACES Filmic tone mapping**, **PCF soft shadows (`PCFShadowMap` + shadow radius)**, local bundled **DRACO & Meshopt WASM decoders**, multi-object scene list, and interactive **per-axis XYZ Viewport Gizmo** (`Orbit` / `Move` / `Rotate` / `Scale`).
  - `Liquid Ribbons 3D`, `Raymarched SDF 3D` (Torus Knot & Metaballs), `Fluid Swirl GPU` (interactive ping-pong FBO), `Curl Aurora Plasma`, `Topographic Ridge`, `Kinetic Text ASCII` (3D animated brand typography), `Video / Foto / Cam` (image, MP4/WebM with scrub bar, or live webcam), and three natural-element GPU scenes: `Fire & Embers`, `Water Caustics` and `Wind Flow` ([ADR-020](./docs/adr/ADR-020-scene-elementi-naturali-gpu-glsl-es100.md)).
- **12 GPU Render Styles (`Stile` tab):**
  - `ASCII HD 64` (64-level glyph atlas + directional **Sobel Edge** detection + custom `.ttf/.otf/.woff2` font upload & custom character ramps)
  - `Halftone Dots` (CMYK-style circular print screen)
  - `Pixel / Mosaic` (8-bit micro-bevel tessellation)
  - `Atkinson Dither` (classic 1984 Macintosh error-diffusion look)
  - `Braille Matrix` (ultra-dense `2×4` Unicode Braille dot grid)
  - `Native 4K` (full-resolution GPU pass-through without a cell grid; 4K FBO on demand), `CRT / VHS`, `Liquid Glass`, `Contour Ink`, `Risograph` and `Stipple Dither` ([ADR-017](./docs/adr/ADR-017-stili-gpu-oltre-ascii-e-fbo-4k-su-richiesta.md))
  - `Edge Lines` (Sobel edges only, direction-aware glyphs; [ADR-024](./docs/adr/ADR-024-stile-edge-export-griglia-json-e-contratto-renderer-per-cella.md))
  - The standalone `@glyphart/player` and the headless CLI draw the first 5 only (the other 7 fall back to the ASCII look there, see the package READMEs).
- **Image depth & parallax:** with `Video / Foto / Cam` set to an image, an optional depth map (your own grayscale PNG, or a built-in luminance/edge estimate) shifts near and far pixels for a subtle parallax (slow sway or follow-pointer; exports included) ([ADR-026](./docs/adr/ADR-026-immagini-con-profondita-e-parallasse.md)).
- **Text reveal animations:** `Kinetic Text ASCII` has 13 presets (typewriter, scramble, decode, wave, glitch…) that play in the preview and in MP4 / GIF / PNG exports ([ADR-023](./docs/adr/ADR-023-animazioni-di-comparsa-del-testo.md)).
- **Multi-scene Project (`Progetto` tab):** several scenes in one `.glyph` v7 file with transitions and project variables, sequence playback in the preview and a **Whole sequence** export (MP4, GIF, WebM alpha, PNG ZIP) ([ADR-027](./docs/adr/ADR-027-progetti-multi-scena-glyph-v7.md), [ADR-031](./docs/adr/ADR-031-riproduzione-ed-export-della-sequenza.md)).
- **N-Layer 5× GPU Compositor (`Scena` tab):** Stack up to **5 simultaneous GPU layers** with per-layer opacity, scale, solo isolation (`S`), mute/visibility, and 5 blend modes (`Normal`, `Add`, `Screen`, `Difference`, `Mask`).
- **Color Grading & Post-FX (`Colori` & `VFX` tabs):** 6 curated 4-stop palettes plus custom colour pickers, true-color `Source RGB` mode, dual-pass 9-tap **Unreal Bloom**, **Motion Trails**, **Temporal Anti-Flicker**, **RGB Chromatic Split**, **ASCII Glitch**, **3D Particles**, **CRT Scanlines**, **Bayer Dither**, **Before/After Split-View**, **Zen Mode (`H`)**, and a live **GPU Telemetry HUD** (FPS, frame time ms, active GPU passes, canvas resolution, estimated VRAM MB, a **light / medium / heavy cost badge** from a pure frame-cost estimator (estimated ms per frame, the most expensive factor, and a "slower than estimated" flag when the measured frame time disagrees), and automatic 0% GPU idle pause when paused or covered by fullscreen modals).
- **Keyboard 3D orbit:** the viewport is a focusable control (`role="application"`): arrows orbit, `+` / `-` zoom, `Home` resets, with a visible focus ring and a screen-reader scene description (reduced motion respected).

---

### 2. Visual Node Graph, 3 Modular LFOs & Live Signal Meters (`2`)

<a href="./docs/media/node-graph.png" alt="GlyphArt Studio — Visual Node Graph & FX Composer with 6 Wired Custom GPU Nodes, 3 Modular LFOs, Recipes, and Live Preview" width="100%" />

Switch to **Node Graph (`[2]`)** to patch and rewire the live GPU pipeline visually with `@xyflow/react` while watching your 3D ASCII output update in real time on the right:

- **6 Live Wired Pipeline Nodes:**
  1. `Source Generator` — Active 3D/shader scene selector, speed, intensity, and scale.
  2. `Geometry Warp` — Wave Warp, Kaleidoscope symmetry (`OFF` – `8×`), Spiral Twist, and Mirror X/Y domain modifiers.
  3. `Audio FFT Router` — Live 3-band modulation bus (`Bass`, `Mid`, `Treble`) with gain control, animated audio energy meter, and target parameter routing.
  4. `Pro VFX Stack` — Direct sliders for Unreal Bloom, Motion Trails, RGB Split, ASCII Glitch, 3D Particles, and CRT Scanlines.
  5. `ASCII Engine HD` — Live switching between all 12 GPU render styles, cell size, character ramp, Sobel Edge, ANSI mode, Bayer Dither, Invert, Seamless Loop, and Temporal Smooth.
  6. `Color & Output` — Palette Map vs. Source RGB, quick palette swatches, live signal VU meter, and active spectrum readout.
- **One-Click Stage Bypass & Recipes:** Double-click (or press `Del`) on any glowing cable to bypass a shader stage cleanly (`SRC → WARP → VFX → ASCII HD → OUT`), or apply 1-click graph recipes (`Cosmic Cyber`, `Glitch Kaleidoscope`, `Liquid Ribbons Pure`, `Humanoid Edge Pro`, `Rewire All`).
- **Up to 3 Modular LFO Nodes (`+ Nodo LFO 0/3`):** Spawn independent waveform oscillators (`Sine`, `Triangle`, `Saw`, `Square`) with frequency, amplitude, live phase meters, and target parameter routing.

---

### 3. ASCII Paint Pro — Multi-Layer Frame-by-Frame Animator (`3`)

<a href="./docs/media/paint-pro.png" alt="GlyphArt Studio — ASCII Paint Pro Multi-Layer Frame-by-Frame Animator with Dual FG+BG Color, Smart Box-Draw, and Onion-Skinning" width="100%" />

Switch to **Paint Pro (`[3]`)** for a full standalone frame-by-frame ASCII & ANSI art studio (inspired by REXPaint + Aseprite) that also feeds directly into the GPU shader stack:

- **Multi-Layer, Multi-Frame Canvas:** Grid presets (`40×20`, `60×30`, `80×24`, `100×40`; projects may use up to `120×60`), `75%–150%` canvas zoom, `4 / 8 / 12 / 24 FPS` playback, independent layers (add, rename, toggle visibility, reorder, merge), and isolated Undo/Redo history (`Cmd/Ctrl + Z`) that never collides with 3D Studio.
- **9 Drawing Tools + Smart Box-Draw (`X`):** Brush (`B`), Eraser (`E`), Flood Fill (`G`), Line (`L`), Rectangle (`R`), Circle (`C`), Text (`T`), Eyedropper (`I`), and **Smart Box-Draw (`X`)** that automatically joins single (`┌─┐│└─┘`) and double (`╔═╗║╚═╝`) Unicode box corners and T-junctions as you drag.
- **Dual FG + BG Color Cells & Symmetry:** Independent foreground + background 24-bit color palettes, horizontal `Symmetry X` mirror drawing, and **colored Previous/Next Onion-Skinning** (`Red` previous frame / `Cyan` next frame) with Frame Copy/Paste (`Copy` / `Paste` / `Duplicate`).
- **Import `.ans` / `.xp` / `.txt`:** the **Import** button or drag & drop brings ANSI art (UTF-8 or IBM CP437, 16/256/TrueColor, SAUCE width), REXPaint `.xp` files (layers kept, magenta = transparent) and plain text into Paint as a new frame, with hard size limits and typed errors (round trip with the `.ans` export is cell-identical).
- **Direct Exports & GPU Bridge:** Export directly to **Animated GIF**, **PNG Spritesheet**, **24-bit TrueColor ANSI (`.ans`)**, **Self-Playing Bash Script (`.sh`)**, or plain `.txt` — or click **"Invia al Motore GPU"** to send your hand-drawn animation straight into the 3D WebGL2 Bloom/Glitch/CRT compositor!

---

### 4. Live GLSL / Shadertoy Lab & 0ms `@slider` Uniforms (`4`)

<a href="./docs/media/glsl-lab.png" alt="GlyphArt Studio — Live GLSL Lab Shadertoy-Compatible IDE with Syntax Highlighting, Starter Presets, and Live ASCII Output" width="100%" />

Switch to **GLSL Lab (`[4]`)** to write custom **Shadertoy-compatible WebGL1 GLSL ES 1.00** shaders whose output flows straight through GlyphArt Studio's ASCII/Braille/Halftone/Bloom pipeline:

- **Shadertoy Signature & Built-In Uniforms:** Write standard `void mainImage(out vec4 fragColor, in vec2 fragCoord)` with `iTime`, `iResolution`, `iMouse`, `iFrame`, and live audio-reactive `u_audio` (`vec3(bass, mid, treble)`).
- **Zero-Recompile 0ms `@slider` Uniforms:** Annotate any `#define` with `// @slider min max` (e.g. `#define SPEED 1.2 // @slider 0.1 5.0`) to automatically generate real-time UI sliders that update live WebGL uniforms in **0ms without recompiling the shader**, plus one-click **Bake to Code** to freeze tweaked values back into your GLSL source.
- **IDE Productivity:** Syntax highlighting, auto-compile (`Ctrl+Enter`), exact line-mapped WebGL compiler error diagnostics, one-click snippet inserters (`+ UV Centrate`, `+ Rot 2D`, `+ Glow Ring`, `+ Mouse Offset`, `+ Neon Mix`, `+ @slider`), `.glsl` file import/export, and 5 starter shaders (*Plasma Rings*, *Cyber Tunnel Warp*, *Black Hole Accretion*, *DNA Helix Field*, *Matrix Digital Rain*).

---

### 5. 3D Asset Library — 16 Offline Sculptures, `SVG → 3D` & 12 Sample GLBs (`A`)

<a href="./docs/media/asset-library.png" alt="GlyphArt Studio — 3D Asset Library with 16 Instant Offline Sculptures, SVG to 3D Extruder, and 12 Online GLB Sample Models" width="100%" />

Press **`A`** (or click the **Asset 3D** cube icon) to open the 3-tab 3D Asset Library — zero network wait for offline assets and zero external CDN lock-in:

1. **Offline 3D Sculptures (`16` Instant Procedural Models):**
   - *Animali (5):* `Lupo Low-Poly`, `Farfalla Alata` (animated flapping wings), `Medusa Bioluminescente`, `Squalo Meccanico`, `Drago Orientale`.
   - *Sci-Fi (5):* `Umanoide Cyber`, `Teschio Cyber`, `Razzo Spaziale`, `Occhio Bionico`, `Drone Meccanico`.
   - *Natura (3):* `Albero Bonsai`, `Pianeta Saturno`, `Cristallo Fluttuante`.
   - *Arte & Simboli (3):* `Busto Classico`, `Cuore Pulsante`, `Doppia Elica DNA`.
2. **`SVG → 3D` Instant Extruder (`16` Built-In Emblems + Custom SVG Upload/Paste):** Turn any brand logo or vector icon into an extruded 3D PBR mesh in one click with live depth, bevel, roughness, metalness, wireframe, and auto-spin controls.
3. **Online `.GLB` Catalog & Local Importer (`12` Curated Khronos glTF Sample Models + URL + Drag & Drop):** each catalog entry shows its own license (most are CC0, a few are not: e.g. Damaged Helmet is CC BY-NC, Duck is SCEA), so check it before using a model commercially. Load `.vrm`, `.glb`, `.gltf`, or `.obj` locally (with bundled offline **DRACO & Meshopt WASM** decoders) or from any remote CORS-enabled URL, complete with **VRM Audio Lip-Sync**, **Auto-Blink**, skeletal animation clip selector, and **per-axis 3D Viewport Gizmo**.

---

### 6. 60 Remixable Templates Gallery (`T`)

<a href="./docs/media/templates-60.png" alt="GlyphArt Studio — 60 Live-Preview Remixable Templates Gallery across 8 Categories and 5 Classic GPU Styles" width="100%" />

Press **`T`** (or click the **Templates** grid icon) to browse **60 curated, live-animated presets** across **8 categories**, each built on one of the 5 classic GPU render styles (the other 7 are available from the `Stile` tab):

- **8 Curated Categories:** *SaaS Hero (8)* · *Cyber Humanoid (8)* · *Animali & Natura (8)* · *Oggetti & Sci-Fi (8)* · *Audio & VFX (7)* · *Retro CRT (7)* · *3D Showcase (7)* · *Typography (7)*.
- **Instant Filtering & Search:** Filter by category, GPU style (`ASCII`, `Halftone`, `Pixel`, `Atkinson`, `Braille`), or full-text search across names, tags, and descriptions (including multi-layer `2-Layer` / `3-Layer`, `3D`, `Loop`, and `GLSL` badges).
- **100% Remixable:** Clicking **"Remixa nello Studio"** loads the entire configuration (scene, layers, sculpture, shaders, palette, and VFX) directly into the live studio so every parameter stays editable.

### 6b. Local Gallery with Remix (`G`)

Press **`G`** (or **Galleria** in the header) to open a **local-first gallery**: save the current project with a thumbnail into the browser's IndexedDB ("Salva nella galleria"), then open, **remix** (loads a copy as a new untitled project that records `remixOf` attribution in the `.glyph`), duplicate, rename, delete, export `.glyph` or copy a `#preset=` share link. The 60 templates appear as *featured* works with lazily generated thumbnails. Nothing leaves your device; all stored data is re-validated on load.

### 6c. Community Gallery (`G` → *Community*)

The **Community** tab reads works published in the public repository `andreafinazziinfo/glyphart-gallery` as static files from `raw.githubusercontent.com` (nothing is fetched until the tab is opened; a strict index schema, byte caps and a timeout apply, and every work goes through the same untrusted `.glyph` import as a dropped file). **Remix** opens a copy with attribution. **Publish** opens GitHub's prefilled "new file" page of the gallery repository (fork + pull request with your own account, no token and no backend). Repository format and moderation checklist: [docs/GALLERY.md](./docs/GALLERY.md) (owner guide, Italian). Until the owner creates the repository the tab says "not yet available".

---

### 7. Broadcast & Pro Export Center (`Cmd/Ctrl + E`)

<a href="./docs/media/export-center.png" alt="GlyphArt Studio — Broadcast & Pro Export Center for Frame-Accurate MP4 H.264, GIF, PNG Sequence ZIP, 24-bit ANSI, Web Component, React, and HTML" width="100%" />

Press **`Cmd/Ctrl + E`** (or click **Esporta**) to access all **6 professional export tabs** directly in the browser — zero cloud queue, zero watermarks:

1. **`MP4 / GIF / ZIP / PNG` (Broadcast Offline & Live):**
   - **Frame-Accurate Offline Render (Zero Frame Drop):** Deterministically steps the GPU engine, Independent-Track Timeline keyframes, and **Baked Offline Audio FFT** frame-by-frame to export **H.264 MP4 (with muxed AAC/Opus audio via `mediabunny` WebCodecs)**, **Animated GIF (`gifenc`)**, or **Lossless PNG Sequence `.zip`** (pure TypeScript PKZIP + CRC-32).
   - **Transparent background ("Sfondo trasparente"):** PNG snapshot, PNG Sequence `.zip` and SVG with alpha, **WebM with alpha (VP9/VP8 via WebCodecs, when the browser supports it)** and GIF with 1-bit transparency, ready to composite over video, slides or web pages. MP4/H.264 has no alpha channel, so it is disabled while the option is on ([ADR-011](./docs/adr/ADR-011-export-con-sfondo-trasparente.md)).
   - **Live 60 FPS WebM REC:** Record real-time camera orbits, mouse interactions, and live audio/MIDI performances.
   - **Instant Stills:** High-res **PNG Snapshot**, scalable **Vector SVG** (custom font, Sobel edges, SVG glow filter), and pure **ASCII `.txt`**.
2. **`ANSI 24-Bit (.ans / .sh)`:** Export TrueColor 24-bit ANSI art for terminals (`cat art.ans`) or a **self-playing executable Bash animation script (`.sh`)**.
3. **`<glyph-embed>` / `@glyphart/player`:** Copy a drop-in HTML snippet powered by the compiled **`~17 kB` gzip zero-dependency Web Component** (`<glyph-player>`, with a **React wrapper** `@glyphart/player/react`, a **Framer** component, a classic `<script>` build for Webflow / Wix / WordPress, and a `preset` attribute that takes the Studio share link; guide: [Embed in your site](./docs/EMBED.md)).
4. **`React (.jsx)`:** Generates a clean, uniform-cached 5-layer `<GlyphArtCanvas />` React component ready for Next.js / Vite.
5. **`HTML`:** Generates a standalone single-file HTML bundle with embedded WebGL runtime.
6. **`Progetto .glyph / JSON` & Shareable URL:** Save or share complete `.glyph` projects (single scene = v5.0; several scenes with transitions and project variables = multi-scene v7, see [ADR-027](./docs/adr/ADR-027-progetti-multi-scena-glyph-v7.md); including layers, 3D objects, Paint Pro frames, Node Graph, Timeline, and custom GLSL) or copy a compressed `#preset=...` deep link. The Studio imports both versions; the player and the CLI use one scene of a v7 file (the one that was open when saved), so publish a single scene with the per-scene **Export scene … as .glyph** button in the *Project* tab (it writes a v5 file).

- **Reproducible exports:** every export runs in its own session isolated from the live preview (trails, smoothing, simulation clock, orbit), so two exports of the same project give the same frames ([ADR-029](./docs/adr/ADR-029-sessione-di-export-isolata-dall-anteprima.md)).

---

### 8. AI Copilot Drawer, 16-Tool MCP Bridge, Live WS Relay & CLI

<a href="./docs/media/ai-copilot.png" alt="GlyphArt Studio — AI Copilot v6.0 Drawer with Offline Zero-Key Instant Engine, BYOK/Ollama, and Live MCP Bridge" width="100%" />

Click the **AI Copilot** sparkles button in the top bar (100% opt-in, zero background network calls) to control GlyphArt Studio via natural language or connect external AI coding agents:

- **3 Copilot Modes inside the Drawer:**
  1. **`Instant` (Offline Zero-API-Key NL Engine — IT / EN):** Built-in deterministic creative command parser with 1-click prompt chips (*"Lupo Cyber Braille"*, *"Drago 3D Oro Glitch"*, *"Testo 3D HELLO WORLD"*, *"Shader Plasma Arcobaleno"*, *"Matrix Rain 3 Layer"*, *"Cyber Skull Halftone"*).
  2. **`BYOK / Ollama`:** Connect your own OpenAI-compatible API key or local **Ollama** server directly from the browser for open-ended multi-step scene generation & GLSL shader authoring.
  3. **`Live MCP`:** Connect the open browser tab to the local **Two-Way RFC 6455 WebSocket Relay** (`ws://127.0.0.1:4179`) so external AI agents (**Antigravity, Claude Desktop, Cursor, Windsurf**) can inspect the live canvas, apply changes, author GLSL, and capture PNG/SVG/TXT frames directly from your active session!
- **Full Agent Ecosystem:** Backed by [`@glyphart/mcp-bridge`](./packages/mcp-bridge/README.md) (**16 MCP tools + 4 resources**), [`window.__GLYPHART__`](./docs/AI_AGENT_GUIDE.md) (**28 allowlisted browser methods + `postMessage` RPC**), the **Headless CLI Batch Renderer** (`npm run cli:render`: ANSI, SVG, HTML, URL, JSON, no browser) and the **headless video render** (`npm run render`: WebM alpha / MP4 / PNG ZIP through a real browser, [docs/HEADLESS_RENDER.md](./docs/HEADLESS_RENDER.md)). Since API **5.7.0** an agent can also render **video and sequences** (`exportMp4`, `exportWebmAlpha`, `exportPngSequence`, MCP `live_studio_export`), validate & compile custom GLSL with live diagnostics (`live_studio_set_shader`), and wait for `window.__GLYPHART_READY__` instead of polling. Since API **5.8.0** it can also read the per-cell glyph grid as JSON (`captureCellGridJson`, MCP `live_studio_capture_cells`) and set or clear the depth map of an image (`setDepthMap` / `getDepthStatus`, MCP `live_studio_depth_map`) ([ADR-030](./docs/adr/ADR-030-metodi-api-griglia-di-celle-e-mappa-di-profondita.md)).

---

### 9. Independent-Track Timeline, Cubic Bézier Editor, `Cmd+K` & Autosave

- **Independent-Track Keyframe Timeline (bottom dock):** Add keyframes (`+ KF`) with independent track toggles for **Camera (`Yaw`/`Pitch`)**, **Motion (`Speed`/`Intensity`/`Scale`)**, **VFX (`Bloom`/`Glitch`/`RGB Split`)**, and **Palette/Style** — plus an expandable **Draggable SVG Cubic Bézier Curve Editor** (`easeIn`, `easeOut`, `easeInOut`, `linear`, or custom `(x1, y1, x2, y2)` handles) that bakes identically into offline MP4/GIF/PNG ZIP exports.
- **Command Palette (`Cmd/Ctrl + K`):** Fuzzy-search every studio action, workspace, 3D sculpture, render style, export command, and all 60 templates from the keyboard.
- **Crash-Proof IndexedDB Autosave:** Automatically snapshots your full multi-workspace session into local IndexedDB (zero cloud upload) and offers one-click recovery if the tab or browser closes unexpectedly.

---

### 10. Real-Time Inputs — Audio FFT 2048, WebMIDI & Webcam MoCap

- **Audio FFT 2048 & Auto-BPM:** Load local audio tracks (`.mp3/.wav/.ogg`) or enable live microphone input with calibrated logarithmic `Bass`/`Mid`/`Treble` bands, automatic BPM detection (`60–190 BPM`), Tap-Tempo, Beat pulses, and **Offline Deterministic Audio FFT Baking** so audio-reactive visuals stay 100% frame-locked inside exported MP4/GIF videos.
- **WebMIDI Live VJ:** Connect any hardware MIDI controller with **1-click MIDI Learn** across 11 studio targets (Bloom, Glitch, RGB Split, Motion Trails, Intensity, Speed, Scale, Cell Size, Wave Warp, Kaleidoscope, Layer 2 Opacity) plus Note-On beat triggers.
- **Webcam Silhouette & 3D MoCap:** Real-time browser computer vision with adaptive background silhouette isolation and **One-Euro filtered 3D Humanoid Motion Capture** driving head/torso/arms live in ASCII/Braille.

---

<details>
<summary><strong>Explore Built-In Textmode &amp; Glyph Render Styles (Live Text Samples)</strong></summary>

```text
╔══════════════════════════════╦══════════════════════════════╦══════════════════════════════╗
║  1. ASCII HD 64 + SOBEL EDGE ║  2. BRAILLE 2×4 HIGH-DENSITY ║  3. BOX-DRAW & ANSI 24-BIT   ║
╠══════════════════════════════╬══════════════════════════════╬══════════════════════════════╣
║          .-=++**++=-.        ║        ⢀⣠⣤⣶⣾⣿⣿⣷⣶⣤⣄⡀        ║   ╔══════════════════════╗   ║
║       .-+*#%@@@@@@%#*+-.     ║      ⣠⣾⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣷⣄      ║   ║  GLYPHART STUDIO v6  ║   ║
║     ./+#@@W88B$$B88W@@#+\.   ║    ⢠⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⡄    ║   ╠══════════╦═══════════╣   ║
║     |:%@8   .:::.   8@%:|    ║    ⣾⣿⣿⣿⡿⠛⠉⠀⠀⠉⠛⢿⣿⣿⣿⣷    ║   ║ WEBGL2   ║ 60 FPS    ║   ║
║     \+#@@W88B$$B88W@@#+/     ║    ⠹⣿⣿⣿⣷⣄⡀⠀⠀⢀⣠⣾⣿⣿⣿⠏    ║   ║ 5× LAYER ║ HDR 16F   ║   ║
║       .-+*#%@@@@@@%#*+-.     ║      ⠙⢿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⡿⠋      ║   ║ 16 MCP   ║ LIVE WS   ║   ║
║          .-=++**++=-.        ║        ⠈⠙⠻⠿⣿⣿⣿⣿⠿⠟⠋⠁        ║   ╚══════════╩═══════════╝   ║
╚══════════════════════════════╩══════════════════════════════╩══════════════════════════════╝
```

</details>

---

## GPU Pipeline & Architecture

GlyphArt Studio runs an entire **multi-pass HDR WebGL2 compositor** (with seamless WebGL1 fallback) directly inside a single browser tab — zero backend and zero telemetry. Your projects, media, microphone and webcam are processed locally and are never uploaded. The only network calls are user-initiated: loading a model from the remote `.glb` catalog or a URL you enter, and the optional bring-your-own-key AI Copilot (OpenAI-compatible endpoint or local Ollama), which sends your prompt only when you press send.

```mermaid
flowchart LR
    subgraph Sources["1. Creative Sources & 4 Workspaces"]
        S1["3D Studio (12 GPU Scenes)\nHumanoid · Torus · Fluid · Aurora"]
        S2["3D Asset Engine (Three.js)\n16 Sculptures · SVG->3D · VRM/GLB\nLocal Draco · PCF soft shadows · Gizmo XYZ"]
        S3["ASCII Paint Pro\nMulti-Layer · Multi-Frame\nSmart Box-Draw · Send to GPU"]
        S4["Live GLSL Lab\nShadertoy mainImage\n0ms @slider Uniforms · u_audio"]
        S5["Visual Node Graph\n@xyflow/react + 3 LFOs\nLive Audio/LFO Meters"]
    end

    subgraph Compositor["2. WebGL2 HDR RGBA16F Pipeline"]
        C1["N-Layer 5x Stack\nPing-Pong FBOs\nNormal · Add · Screen · Diff · Mask\nSolo Isolation + Seamless Loop"]
        C2["Motion Trails &\nTemporal Anti-Flicker"]
        C3["Dual-Pass 9-Tap\nUnreal Bloom"]
    end

    subgraph Textmode["3. Multi-Style Textmode Pass"]
        T1["ASCII HD 64 + Sobel Edges\n+ Custom TTF/WOFF2 Atlas"]
        T2["Halftone · Pixel · Atkinson\n· Braille 2x4 Matrix"]
        T3["Post-FX Stack\nRGB Split · Glitch · Scanlines\n3D Particles · Bayer Dither"]
    end

    subgraph Output["4. Live Viewport & Exporters"]
        O1["60 FPS Canvas\nSplit-View · Zen · Telemetry HUD\n0% GPU Idle Pause"]
        O2["Offline Broadcast\nMP4+Audio+FFT · GIF · PNG ZIP"]
        O3["Terminal & Code\n24-bit .ans/.sh · SVG · React · HTML\n@glyphart/player (~17 kB)"]
    end

    S1 --> C1
    S2 --> C1
    S3 --> C1
    S4 --> C1
    S5 -.-> C1
    C1 --> C2 --> C3 --> T1 --> T3
    C3 --> T2 --> T3
    T3 --> O1
    T3 --> O2
    T3 --> O3
```

---

## AI-Native 5-Path Control Plane (MCP, Live Relay & Copilot)

Unlike closed SaaS generators, **GlyphArt Studio** is built from the ground up so **both humans and AI agents** (Antigravity, Claude Desktop, Cursor, Windsurf, Playwright, Ollama) can inspect capabilities, compose scenes, write GLSL shaders, animate keyframes, and capture frames autonomously.

```mermaid
flowchart TB
    subgraph Agents["AI Agents & Automation Clients"]
        A1["Claude Desktop / Cursor /\nAntigravity / Windsurf"]
        A2["In-App AI Copilot Drawer\nOffline NL Engine (Zero-Key)\nor BYOK / Local Ollama"]
        A3["CI Pipelines &\nPlaywright / Terminal Scripts"]
    end

    subgraph Bridge["Zero-Dependency Node.js Control Layer"]
        M1["@glyphart/mcp-bridge\n16 MCP Tools + 4 Resources\nJSON-RPC 2.0 Stdio"]
        R1["Live Two-Way WebSocket Relay\nws://127.0.0.1:4179\nRFC 6455 + HTTP /rpc & /status"]
        CLI["Headless CLI Batch Renderer\nnpm run cli:render\nANSI · SVG · HTML · URL · JSON"]
    end

    subgraph Browser["GlyphArt Studio Browser Runtime"]
        API["window.__GLYPHART__\n25 Allowlisted Methods\n+ postMessage RPC Bridge"]
        ENG["Live WebGL2 HDR Engine\n3D · 5x Layers · GLSL · Timeline\nPNG / SVG / TXT / ANSI Capture"]
    end

    A1 <-->|"MCP Stdio (16 Tools)"| M1
    M1 <-->|"live_studio_status /\nlive_studio_call /\nlive_studio_set_shader"| R1
    R1 <-->|"Two-Way Live WS"| API
    A2 -->|"Direct Allowlisted Calls"| API
    A3 -->|"Batch Render .glyph"| CLI
    A3 -->|"Playwright / iframe RPC"| API
    API <--> ENG
```

---

## Live Inputs, Audio-Reactivity & Motion Design

```mermaid
flowchart LR
    subgraph Inputs["Real-Time & Offline Modulators"]
        I1["Audio FFT 2048\nCalibrated Log Bands (Bass/Mid/Treble)\nAuto-BPM (60–190) · Tap-Tempo\nOffline Deterministic FFT Baker"]
        I2["WebMIDI Live VJ\nCC Knobs · Note On Pulses\n1-Click MIDI Learn (11 Targets)"]
        I3["Webcam Computer Vision\nAdaptive Silhouette Isolation\n3D Humanoid MoCap (One-Euro Filter)"]
        I4["Independent-Track Timeline\nSeparate Camera · Motion · VFX · Palette\nDraggable SVG Cubic Bezier Handles"]
    end

    subgraph Engine["GPU Modulation & Persistence"]
        E1["Audio Routing Matrix &\nVRM Lip-Sync / Auto-Blink"]
        E2["Live WebGL Uniforms\nZero-Recompile 60 FPS Scrubbing"]
        E3["IndexedDB Crash Autosave\n+ Unified .glyph v5.0 Format"]
    end

    I1 --> E1 --> E2
    I2 --> E2
    I3 --> E1
    I4 --> E2
    E2 --> E3
```

---

## Export & Web Embed Ecosystem

```mermaid
flowchart TB
    PROJ["Unified .glyph Project\n(Scene + 5x Layers + 3D + Paint + Nodes + Timeline + GLSL)"]

    PROJ --> V1["Broadcast Video & Frames\n• Frame-Accurate H.264 MP4 (Audio Mux + Baked Offline FFT)\n• Animated GIF (gifenc) & Live 60 FPS WebM\n• Lossless PNG Sequence .zip (Pure TS PKZIP + CRC-32)"]
    PROJ --> V2["Terminal & Vector Art\n• 24-bit TrueColor ANSI (.ans)\n• Self-Playing Executable Terminal Script (.sh)\n• Multi-Style Vector SVG (Custom Font + Glow Filter + Sobel)"]
    PROJ --> V3["Zero-Dependency Web Embeds\n• @glyphart/player Compiled ESM/CJS/d.ts (~17 kB gzip)\n• React wrapper · Framer · <script> build\n• Drop-in <glyph-player> / <glyph-embed> Web Component\n• 5-Layer Uniform-Cached React .jsx (GlyphArtCanvas) & HTML"]
```

---

## Why GlyphArt Studio? (Competitive Benchmark)

| Capability | **GlyphArt Studio v6.0** | Unicorn Studio | ASCII Motion | Cables.gl | REXPaint |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **100% Client-Side, Open Source & Free** | **Yes (MIT)** | SaaS (Paid) | Partial | Partial | Desktop Only |
| **WebGL2 HDR + 12 GPU Textmode Styles** | **ASCII · Braille · Halftone · Pixel · Atkinson · Native 4K · CRT/VHS · Liquid Glass · Contour Ink · Risograph · Stipple · Edge** | Shaders only | ASCII only | Custom patches | Static ASCII |
| **Built-In 3D Studio (16 Sculptures + SVG→3D + VRM/GLB + Gizmo)** | **Yes (Local Draco + Soft Shadows)** | Limited | No | Manual nodes | No |
| **4 Integrated Workspaces (Studio + Nodes + Paint + GLSL Lab)** | **All 4 Unified** | 1 | 1 (Paint) | 1 (Nodes) | 1 (Paint) |
| **Audio FFT 2048 + Auto-BPM + WebMIDI + Webcam MoCap** | **Yes + Offline FFT Baking** | No | No | Manual | No |
| **Independent-Track Timeline + Draggable Cubic Bézier** | **Yes (Baked in Exports)** | Partial | Frame-only | Yes | No |
| **MP4+Audio, GIF, PNG ZIP, 24-bit ANSI & ~17 kB Player** | **All Included** | Embed/Video | GIF/ANSI | Web only | Static PNG/TXT |
| **AI-Native Control (16 MCP tools + Live WS Relay + Copilot + CLI)** | **Yes (First in Category)** | No | No | No | No |

---

## Documentation & Packages

Everything public-facing is in English; owner/governance documents (handover, technical-debt ledger, ADRs, audits, runbooks) are in Italian. The full map is the **[Docs index](./docs/README.md)**.

| Resource | Audience | Description |
| :--- | :--- | :--- |
| **[Getting Started](./docs/GETTING_STARTED.md)** | New users | Open the studio, make a first animation, export it, install it as an offline app |
| **[User Manual (English)](./docs/USER_MANUAL.en.md)** · [(Italiano)](./docs/USER_MANUAL.md) | Humans & Creators | Complete guide to all 4 workspaces, 3D Asset Library, Audio/MIDI/Webcam, Timeline, Export Center, AI Copilot, and shortcuts. The app UI is in English and Italian (see [Getting Started](./docs/GETTING_STARTED.md#interface-language)) |
| **[Architecture Overview](./docs/ARCHITECTURE.md)** | Contributors | Render pipeline, state slices, lazy chunks, project format, security model |
| **[Embed in your site](./docs/EMBED.md)** | Web Developers & Site Builders | `<glyph-player>` in React / Next.js, Framer, Webflow, Wix, WordPress: from a Studio share link to attributes, the `encode` CLI, CSP notes |
| **[Community gallery](./docs/GALLERY.md)** | Gallery maintainers | Public gallery repository format, publishing and remix flow, moderation checklist (Italian) |
| **[Automation API Reference](./docs/AUTOMATION_API.md)** | Integrators | `window.__GLYPHART__`, `postMessage` RPC, MCP tools, live relay, CLI renderer |
| **[AI Agent Guide](./docs/AI_AGENT_GUIDE.md)** | AI Agents & Automations | MCP server setup (16 tools + Live WebSocket Relay + CLI batch renderer), `window.__GLYPHART__` browser API, `postMessage` RPC, `.glyph` JSON schema & recipes |
| **[Threat model](./docs/security/THREAT_MODEL.md)** · [SECURITY.md](./SECURITY.md) | Security reviewers | Relay, `postMessage` bridge, untrusted documents, exporters |
| **[`public/llms.txt`](./public/llms.txt)** | LLMs & Crawlers | Machine-readable index of capabilities, APIs, MCP tools, CLI renderer, and project formats |
| **[`@glyphart/player`](./packages/player/README.md)** | Web Developers | Compiled zero-dependency ESM/CJS/d.ts runtime (`~17 kB` gzip) & `<glyph-player>` Web Component with a React wrapper, a Framer component and a classic `<script>` build for Webflow, Wix, WordPress and plain HTML (guide: [Embed GlyphArt in your site](./docs/EMBED.md)). *Not yet published to npm (pending owner action): build it from this repository for now.* |
| **[`@glyphart/mcp-bridge`](./packages/mcp-bridge/README.md)** | Claude / Cursor / Antigravity | Zero-dependency Node.js JSON-RPC 2.0 MCP stdio bridge (16 tools), Two-Way Live WebSocket Relay (`live-relay.mjs`), and Headless CLI Renderer (`cli-render.mjs`). *Not yet published to npm (pending owner action): run it from this repository for now.* |

---

## Quick Start

Requires **Node.js `>= 22`** and **npm `>= 10`**.

```bash
# 1. Clone & install
git clone https://github.com/andreafinazziinfo/glyphart-studio.git
cd glyphart-studio
npm ci

# 2. Start local dev studio  (production build: installable as an app / works offline — "Installa come app" from the browser menu)
npm run dev

# 3. Full quality gate (TypeScript strict + ESLint + Vitest unit tests + Production build + bundle budget)
npm run check

# 4. Build compiled standalone @glyphart/player (ESM + CJS + d.ts < 30 kB gzip)
npm run build:player

# 5. Build self-contained single-file HTML bundle (dist/index.html)
npm run build:single

# 6. Start the local Two-Way Live MCP WebSocket Relay (ws://127.0.0.1:4179)
npm run mcp:relay

# 7. Render any .glyph project headlessly from the CLI
npm run cli:render -- my-scene.glyph --format ansi --cols 80 --rows 28

# 7b. Render a .glyph to video through a real browser (needs `npm run build` and `npx playwright install chromium` once; MP4 needs --channel chrome)
npm run render -- scene.glyph -o out.webm

# 8. Run Playwright Chromium WebGL E2E smoke suite (first time: npx playwright install chromium)
npm run test:e2e
```

### Connect Your AI Agent via MCP (Claude Desktop / Cursor / Antigravity)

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

---

## Keyboard Shortcuts

| Shortcut | Action |
| :--- | :--- |
| `Cmd/Ctrl + K` | Open Command Palette (fuzzy search actions, scenes, styles & 60 templates) |
| `Cmd/Ctrl + S` | Save complete `.glyph` project (Scenes + Layers + 3D + Paint + Nodes + Timeline) |
| `Cmd/Ctrl + E` | Open Broadcast & Pro Export Center |
| `1` / `2` / `3` / `4` | Switch workspace: **3D Studio** · **Node Graph** · **Paint Pro** · **GLSL Lab** |
| `T` / `A` | Toggle **60 Templates Gallery** / **3D Asset Library** |
| `G` | Toggle the **local Gallery** (save, remix, share) |
| `Space` / `H` | Play/Pause animation (3D Studio workspace only) / Toggle **Zen Mode** (fullscreen clean viewport) |
| `Cmd/Ctrl + Z` / `Cmd/Ctrl + Shift + Z` (or `Ctrl + Y`) | Undo / Redo (isolated per workspace so Paint Pro never collides with Studio) |
| `Double-Click Canvas` | Reset 3D Orbit Camera |
| Arrows / `+` `-` / `Home` (canvas focused) | Orbit / zoom / reset the 3D view from the keyboard |
| `B` `X` `L` `R` `C` `G` `I` `T` `E` | Paint Pro tools: Brush, Smart Box-Draw, Line, Rect, Circle, Fill, Picker, Text, Eraser |
| `Ctrl/Cmd + Enter` | GLSL Lab: compile now |

Single-letter shortcuts are suspended while typing in a text field, inside dialogs/menus, and (except `Cmd/Ctrl + K/S/E`) in Paint Pro and GLSL Lab. The full list is in the [User Manual](./docs/USER_MANUAL.en.md#9-keyboard-shortcuts--quick-troubleshooting).

### Languages

The interface is available in **English** and **Italian**. The language is picked from the browser (`it*` browsers get Italian, every other browser English) and can be changed from the language selector in the header, the "More actions" menu on narrow screens, or the command palette ("Language"). The choice is saved in the browser (`localStorage`) and sets `<html lang>`. Numbers and dates follow the selected language. Projects, exports and the automation API are language-independent. Adding a language: see [CONTRIBUTING.md](./CONTRIBUTING.md#ui-text-and-translations) and [ADR-014](./docs/adr/ADR-014-interfaccia-multilingua-catalogo-tipizzato.md).

---

## Tech Stack & Quality Gates

- **Frontend & GPU:** React 19, TypeScript 5.9 (`strict`), Tailwind CSS v4, Vite 8 (Rolldown), WebGL2 HDR (`RGBA16F`) / WebGL1, Three.js (`RoomEnvironment`, `DRACOLoader`, `PCFShadowMap`, `SVGLoader`), `@pixiv/three-vrm`, `@xyflow/react`.
- **Media & Encoding:** `mediabunny` (WebCodecs H.264 MP4 + AAC/Opus audio mux), `gifenc`, pure-TS PKZIP CRC-32 exporter, Web Audio API (2048-point FFT + offline deterministic baker), WebMIDI API, IndexedDB crash autosave.
- **Automated CI (`.github/workflows/ci.yml`):** Node 22 & 24 matrix running strict TypeScript, ESLint (`--max-warnings=0`), **Vitest unit tests** (shaders, ZIP CRC-32, 60 templates, 16 sculptures, Independent Bezier Timeline, 5-layer CodeExporter, IndexedDB autosave, 16-tool MCP stdio, real RFC 6455 WebSocket Live Relay, CLI batch renderer), compiled `@glyphart/player` `< 30 kB` gzip budget, main chunk `< 750 kB` budget, single-file HTML artifact, Playwright Chromium WebGL E2E, and automated **GitHub Pages** deployment.

---

<div align="center">
  <sub>Built with WebGL2 HDR, Three.js, React 19 &amp; Model Context Protocol — MIT License.</sub>
</div>
