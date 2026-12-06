```text
   ____ _  __   ______  _   _     _    ____  _____     ____  _____ _   _ ____   ___   ___
  / ___| | \ \ / /  _ \| | | |   / \  |  _ \|_   _|   / ___||_   _| | | |  _ \ |_ _| / _ \
 | |  _| |  \ V /| |_) | |_| |  / _ \ | |_) | | |     \___ \  | | | | | | | | | | | | | | |
 | |_| | |___| | |  __/|  _  | / ___ \|  _ <  | |      ___) | | | | |_| | |_| | | | | |_| |
  \____|_____|_| |_|   |_| |_|/_/   \_\_| \_\ |_|     |____/  |_|  \___/|____/ |___| \___/
                      v6.0 — AI-Native GPU ASCII & 3D Textmode Studio
```

[![CI](https://img.shields.io/badge/CI-Typecheck%20%7C%20Lint%20%7C%20Vitest%20%7C%20WebGL%20E2E-38bdf8?style=flat-square)](.github/workflows/ci.yml)
[![GitHub Pages](https://img.shields.io/badge/Deploy-GitHub%20Pages-0ea5e9?style=flat-square)](.github/workflows/deploy-pages.yml)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.9-3178c6?style=flat-square)](package.json)
[![Vite 8](https://img.shields.io/badge/Vite-8.4-a855f7?style=flat-square)](package.json)
[![WebGL2 HDR](https://img.shields.io/badge/GPU-WebGL2%20HDR%20%2F%20WebGL1-2563eb?style=flat-square)](#architecture)
[![100% Client-Side](https://img.shields.io/badge/Runtime-100%25%20Client--Side-10b981?style=flat-square)](#architecture)
[![AI-Native MCP](https://img.shields.io/badge/AI-12%20MCP%20Tools%20%2B%20Live%20WS%20Relay-8b5cf6?style=flat-square)](./docs/AI_AGENT_GUIDE.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-f43f5e?style=flat-square)](LICENSE)

> **GlyphArt Studio v6.0** is a 100% client-side, AI-native GPU-accelerated **ASCII, Halftone, Pixel, Atkinson & Braille 3D Animation Studio** built with React 19, TypeScript, Vite 8, WebGL2 HDR, Three.js (local Draco + soft shadows + per-axis XYZ Gizmo), and WebCodecs. Sculpt or import 3D animals, characters, logos, and `.vrm`/`.glb` models, composite up to 5 GPU layers, wire modular LFO node graphs with live meters, paint multi-layer ASCII animations with colored onion-skinning, author Shadertoy GLSL with zero-recompile live `@slider` uniforms, animate independent Cubic Bézier timeline tracks, route 2048-point FFT audio & WebMIDI (with baked offline FFT + IndexedDB crash autosave), control the live Studio via **12 MCP Tools + Two-Way WebSocket Relay + Optional In-App AI Copilot + Headless CLI Renderer**, and export broadcast-grade **MP4 H.264 (with Audio Mux)**, **GIF**, **PNG Sequence ZIP**, **24-bit ANSI `.ans`/`.sh`**, or **5-layer zero-dependency `<glyph-embed>` / React / HTML** — all at 60 FPS in the browser.
>
> *Note: This repository is packaged as `glyphart-studio` (formerly `ascii-hub`), and can be freely renamed or forked under any repository name without breaking relative builds or GitHub Pages deployment.*

---

## Documentation & Packages

| Resource | Audience | Description |
| :--- | :--- | :--- |
| **[User Manual (Italiano)](./docs/USER_MANUAL.md)** | Humans & Creators | Complete step-by-step guide to all 4 workspaces, 3D Asset Library, Audio/MIDI/Webcam, Independent Bezier Timeline, AI Copilot, Export Center, and shortcuts |
| **[AI Agent Guide](./docs/AI_AGENT_GUIDE.md)** | AI Agents & Automations | MCP server setup (12 tools + Two-Way Live WebSocket Relay + Headless CLI Renderer), `window.__GLYPHART__` browser API (with `window.__GLYPHFORGE__` alias), `postMessage` RPC, `.glyph` JSON schema & recipes |
| **[`public/llms.txt`](./public/llms.txt)** | LLMs & Crawlers | Machine-readable index of capabilities, APIs, 12 MCP tools, CLI renderer, and project formats |
| **[`@glyphart/player`](./packages/player/README.md)** | Web Developers | Compiled zero-dependency ESM/CJS/d.ts runtime (`~10 kB` gzip) & `<glyph-player>` Web Component for React, Next.js, Framer, Webflow, and HTML |
| **[`@glyphart/mcp-bridge`](./packages/mcp-bridge/README.md)** | Claude / Cursor / Antigravity | Zero-dependency Node.js JSON-RPC 2.0 MCP stdio bridge (12 tools), Two-Way Live WebSocket Relay (`live-relay.mjs`), and Headless CLI Renderer (`cli-render.mjs`) |

---

## Highlights & Feature Matrix

### 1. Four Integrated Creative Workspaces (`1` – `4`)
- **3D Studio (`1`)**: Real-time 60 FPS WebGL2 HDR viewport (automatic WebGL1 fallback) with 9 GPU scenes (`humanoid_3d`, `model_3d`, `ribbons`, `sdf_torus`, `fluid_swirl`, `curl_aurora`, `topo_waves`, `kinetic_text`, `media_upload`), interactive 360° orbit camera, per-axis raycasted **3D Viewport Gizmo** (`Orbit` / `Move` / `Rotate` / `Scale`), Local Draco + soft shadows (`PCFSoftShadowMap`), Before/After Split-View, global Drag & Drop, and Command Palette (`Cmd/Ctrl + K`).
- **Visual Node Graph + Modular LFOs (`2`)**: Interactive `@xyflow/react` shader pipeline (*Source → Geometry Warp → Audio FFT Router → Pro VFX Stack → ASCII Engine HD → Color & Output*) with one-click stage bypass, live audio/LFO signal meters, and up to **3 modular LFO nodes** (`Sine`, `Triangle`, `Saw`, `Square`) modulating `bloom`, `glitch`, `rgbSplit`, `waveWarp`, `scale`, `intensity`, or `kaleidoscope` in real time.
- **ASCII Paint Pro Animator (`3`)**: Multi-frame, **Multi-Layer** ASCII canvas (`40×20`, `60×30`, `80×24`, `100×40` presets, `75%–150%` zoom, `4/8/12/24 FPS`) with **FG + BG dual-color cells**, **Smart Box-Draw (`X`)** auto-joining single/double Unicode box lines (`┌─┐│└┘┼` / `╔═╗║╚╝╬`), 9 drawing tools (`Brush`, `Smart Box`, `Line`, `Rect`, `Circle`, `Fill`, `Picker`, `Text`, `Eraser`), Symmetry X, Colored Prev/Next Onion-Skinning, Frame Copy/Paste, direct exports (**Animated GIF**, **PNG Spritesheet**, **24-bit `.ans`**, **Executable Bash `.sh`**, `.txt`), and one-click **"Invia al Motore GPU"** to run hand-drawn art through Unreal Bloom, Trails, and Wave Warp.
- **Live GLSL Lab Pro (`4`)**: Shadertoy-compatible (`void mainImage(out vec4 fragColor, in vec2 fragCoord)`) WebGL1 GLSL ES 1.00 IDE with real-time syntax highlighting, exact line-mapped compile error diagnostics, **zero-recompile live WebGL uniform `#define PARAM 1.0 // @slider 0.0 5.0` auto-generated UI sliders**, one-click uniform & helper chips (`iTime`, `iResolution`, `iMouse`, `u_audio`, `iFrame`, `vUv`), and 5 starter presets (`Plasma Rings`, `Cyber Tunnel Warp`, `Black Hole Accretion`, `DNA Helix Field`, `Matrix Digital Rain`).

### 2. Multi-Style GPU Engine & 5× N-Layer Compositor Stack
- **5 GPU Render Styles**:
  1. **ASCII HD 64 (`ascii`)** — 64-level 8×8 POT glyph atlas, 8 built-in character ramps + custom strings, 4 built-in font stacks + **custom `.ttf`/`.otf`/`.woff`/`.woff2` font upload**, Acerola-style directional Sobel edge detection (`|`, `-`, `/`, `\`), and ANSI Dual-Color BG.
  2. **Halftone Dots (`halftone`)** — Circular CMYK/neon print screen dots.
  3. **Pixel / Mosaic (`pixel`)** — Crisp 8-bit mosaic tiles with micro-bevel shading.
  4. **Atkinson Dither (`atkinson`)** — Classic 1984 Macintosh high-contrast error-diffusion dithering.
  5. **Braille Matrix (`braille_dots`)** — High-density `2×4` sub-cell Braille dot matrix.
- **N-Layer 5× Compositor Stack + Solo (`S`)**: Stack up to **5 independent scene layers** with `Normal`, `Add (Glow)`, `Screen`, `Difference`, and `Luma Mask` blend modes, per-layer opacity/scale/speed, visibility toggles, and **Solo (`S`)** isolation.
- **Harmonic Seamless Loop (`2–16s`)**: Mathematically continuous phase wrapping for perfectly looping GIF and MP4 renders.
- **Multi-Pass Pro VFX**: Dual-pass separable **Unreal Bloom**, ping-pong **Motion Trails / Afterimage** + **Temporal Anti-Flicker**, **RGB Chromatic Split**, **ASCII Row-Tear Glitch**, **GPU 3D Particle Field**, **4×4 Bayer Dithering**, **CRT Scanlines**, **Vignette**, plus no-code UV modifiers (`Wave Warp`, `Kaleidoscope 2..12×`, `Twist`, `Mirror X/Y`).

### 3. 3D Asset Library (`A`), SVG → 3D & 60 Live-Preview Templates (`T`)
- **16 Offline Procedural 3D Sculptures**: Instant zero-network 3D models across 4 categories — *Animali* (`wolf_lowpoly`, `butterfly_wings`, `jellyfish_bio`, `shark_mech`, `dragon_coil`), *Sci-Fi* (`cyber_humanoid`, `cyber_skull`, `space_rocket`, `cyber_eye`, `mech_drone`), *Natura* (`bonsai_tree`, `saturn_planet`, `floating_crystal`), and *Arte & Simboli* (`ancient_bust`, `pulsing_heart`, `dna_helix`).
- **Instant `SVG → 3D` Extruder**: 16 built-in vector emblems + drag-and-drop or paste any custom `.svg` logo with live extrusion depth, PBR roughness/metalness, wireframe toggle, and auto-spin.
- **12 One-Click CC0/Open Online `.glb`/`.gltf` Models + External Importer**: Built-in Khronos glTF catalog (`Fox`, `Damaged Helmet`, `Avocado`, `Duck`, `Lantern`, `BrainStem`, `CesiumMan`, `Barramundi Fish`, `Suzanne`, `WaterBottle`, `BoomBox`, `FlightHelmet`), direct remote URL loader, drag-and-drop `.vrm` / `.glb` / `.gltf` / `.obj` with **Local DRACO & Meshopt decoding**, **RoomEnvironment PBR IBL + ACES Filmic + PCFSoftShadowMap soft shadows**, **VRM Audio Lip-Sync + Auto-Blink**, and curated CC0 links (**Quaternius**, **Kenney**, **Poly Haven**, **Three D Scans**).
- **60 Curated Live-Preview Templates (`T`)**: Real-time animated previews across 8 categories (*SaaS Hero*, *Cyber Humanoid*, *Animali & Natura*, *Oggetti & Sci-Fi*, *Audio & VFX*, *Retro CRT*, *3D Showcase*, *Typography*).

### 4. Audio FFT 2048 / Auto-BPM, WebMIDI Live VJ, Webcam MoCap & IndexedDB Autosave
- **Audio FFT 2048 + Offline FFT Baking + Auto-BPM**: 2048-point FFT (1024 bins, calibrated log bands: Bass `20–250 Hz`, Mid `250–2k Hz`, Treble `2k–16k Hz`), spectral-flux onset beat detector, **Auto-BPM (`60–190`)**, **Tap-Tempo**, 16-bar live spectrum, independent `Bass / Mid / Treble` routing matrix, live Microphone or MP3/WAV/OGG transport, and **deterministic offline FFT baking** for frame-accurate MP4/GIF exports.
- **WebMIDI Live VJ**: Native zero-dependency WebMIDI with Control Change (CC) faders/knobs, Note On velocity pulses, hot-plug detection, and 1-click **MIDI Learn** across 11 live parameters.
- **Webcam Silhouette & 3D MoCap**: Client-side webcam computer vision with adaptive **Silhouette Isolation** (background recalibration + sensitivity) and **3D MoCap Pose Tracking** (`headYaw`, `armsRaise`, `torsoTwist` smoothed with a velocity-adaptive One-Euro filter) driving the 3D Humanoid / VRM avatar live.
- **IndexedDB Crash-Recovery Autosave**: Automatically snapshots your active studio config, 3D objects, timeline keyframes, paint frames, and node graph locally in IndexedDB with one-click session restore on reload.

### 5. Independent Bezier Timeline & Broadcast Export Center (`Cmd/Ctrl + E`)
- **Independent-Track Cubic Bézier Timeline**: Unlimited draggable/duplicable keyframes (`4–30s`) with independent `Camera`, `Motion`, `VFX`, and `Palette` track masks (`trackMask`), interactive SVG **Cubic Bézier** curve handles (`cubic-bezier(x1, y1, x2, y2)`), plus `Linear`, `Ease In/Out`, `Elastic`, and `Spring` presets — baked deterministically alongside Offline Audio FFT into offline exports.
- **Broadcast Export Center**:
  - **Offline Frame-Accurate MP4 H.264/AVC** (`mediabunny` + WebCodecs) with **AAC/Opus Audio Muxing** & **Offline Audio FFT Baking**
  - **Animated GIF** (`gifenc`) & **Live 60 FPS WebM** (with audio)
  - **PNG Sequence `.zip`** (zero-dependency PKZIP STORE + CRC-32 for After Effects / DaVinci Resolve)
  - **24-Bit TrueColor ANSI** (`.ans` frame + executable Bash `.sh` terminal animation)
  - **Multi-Style Vector SVG**, **HD PNG**, **Pure `.txt`**, and **Shareable `#preset=...` URL**
  - **Web Embed & Code Export**: 5-layer zero-dependency `<glyph-embed>` Custom Element, **React (`.jsx`)**, and **Standalone HTML** (with `Auto-Pause`, `Scroll-Reactive`, and `Hover Boost`)
  - **Complete `.glyph` Project File**: Saves StudioConfig, N-Layer stack, 3D objects, Timeline keyframes, ASCII Paint frames/layers, and Node Graph state.
- **Standalone Compiled Runtime (`@glyphart/player`)**: ~10 kB gzip compiled ESM/CJS/d.ts zero-dependency WebGL runtime + `<glyph-player>` Web Component for production websites.

### 6. AI-Native Control Plane (12 MCP Tools + Live Relay + AI Copilot + CLI)
- **`@glyphart/mcp-bridge`** (`packages/mcp-bridge/server.mjs`): Local zero-dependency MCP stdio server giving Claude Desktop, Cursor, Windsurf, and Antigravity **12 structured tools** (including `live_studio_status` & `live_studio_call`) to explore catalogs, compose `.glyph` projects, build `#preset=` URLs, validate WebGL1 GLSL shaders, generate `<glyph-player>` embeds, render 24-bit ANSI banners, and drive open Studio tabs live.
- **Two-Way Live WebSocket Relay (`npm run mcp:relay`) & Optional In-App AI Copilot**: Connect external MCP clients to your live browser viewport over `ws://127.0.0.1:4179`, or open the optional **AI Copilot** drawer inside GlyphArt Studio for zero-key offline natural-language control and optional BYOK/Ollama LLM integration.
- **Headless CLI Batch Renderer (`npm run cli:render`)**: Render `.glyph` projects headlessly in CI/scripts directly to `ansi`, `svg`, `html`, `url`, or `json`.
- **`window.__GLYPHART__` & `window.postMessage` RPC**: Programmatic live control of the running studio from Playwright or browser-capable AI agents (with full backward-compatible `window.__GLYPHFORGE__` alias and `glyphart:call` / `glyphforge:call` RPC envelopes).
- **`public/llms.txt`**: Standard LLM discovery index deployed directly alongside the static app (`/llms.txt`).

---

## Quick Start

```bash
# 1. Install dependencies (Node.js >= 20 recommended)
npm install

# 2. Start development server (Vite 8)
npm run dev

# 3. Run full quality gate (typecheck + eslint + vitest + production build)
npm run check

# 4. Build standalone single-file HTML bundle (dist/index.html) & @glyphart/player (~10 kB gzip)
npm run build:single
npm run build:player

# 5. Start Two-Way Live WebSocket Relay or render headlessly via CLI
npm run mcp:relay
npm run cli:render -- project.glyph --format ansi

# 6. Run Playwright WebGL E2E smoke tests
npm run test:e2e
```

---

## Keyboard Shortcuts

| Shortcut | Scope | Action |
| :--- | :--- | :--- |
| `Cmd / Ctrl + K` | Global | Open / Close Command Palette |
| `Cmd / Ctrl + S` | Global | Save complete `.glyph` project |
| `Cmd / Ctrl + E` | Global | Open Broadcast Export Center |
| `1` / `2` / `3` / `4` | Studio & Nodes | Switch Workspace (`1` Studio, `2` Nodes, `3` Paint Pro, `4` GLSL Lab) |
| `A` | Studio & Nodes | Open / Close 3D Asset Library (Sculptures, `SVG → 3D`, CC0 `.glb`) |
| `T` | Studio & Nodes | Open / Close 60 Live-Preview Template Gallery |
| `H` | Studio & Nodes | Toggle Zen Mode (fullscreen distraction-free canvas) |
| `Space` | Studio | Play / Pause animation |
| `Cmd / Ctrl + Z` | Studio / Paint | Undo |
| `Cmd / Ctrl + Shift + Z` / `Ctrl + Y` | Studio / Paint | Redo |
| `Drag Canvas` | Studio | Orbit 3D camera 360° (or drag active per-axis 3D Viewport Gizmo) |
| `Double-Click Canvas` | Studio | Reset 3D camera orbit |
| `Double-Click Slider Label` | Inspector | Reset parameter to default value |
| `B` / `X` / `L` / `R` / `C` / `G` / `I` / `T` / `E` | Paint Pro | Select tool (Brush, Smart Box, Line, Rect, Circle, Fill, Picker, Text, Eraser) |
| `Ctrl / Cmd + Enter` | GLSL Lab | Compile & hot-reload shader immediately |
| `Esc` | Modals | Close active modal or palette |

---

## Architecture

```text
glyphart-studio/
├── docs/
│   ├── USER_MANUAL.md              # Comprehensive Italian manual for human creators
│   └── AI_AGENT_GUIDE.md           # Full reference for AI agents (12 MCP tools, Relay, CLI, __GLYPHART__, .glyph, GLSL)
├── public/
│   └── llms.txt                    # Machine-readable LLM discovery index
├── packages/
│   ├── player/                     # @glyphart/player (~10 kB gzip compiled ESM/CJS/d.ts runtime & <glyph-player>)
│   └── mcp-bridge/                 # @glyphart/mcp-bridge (12-tool MCP stdio server, live-relay.mjs, cli-render.mjs)
├── e2e/
│   └── smoke.spec.ts               # Playwright WebGL E2E smoke test suite
└── src/
    ├── App.tsx                     # Root orchestrator, shortcuts, drag-drop, timeline, autosave & exports
    ├── components/                 # Studio UI, NodeGraph + LFO, Paint Pro, GLSL Lab, Bezier Timeline, AI Copilot, Modals
    ├── data/                       # presets.ts, assetLibrary.ts (16+16+12 assets), templates.ts (60)
    ├── engine/                     # AsciiWebGLEngine, ThreeModelRenderer (Local Draco + Soft Shadows + XYZ Gizmo),
    │                               # ProceduralSculptures, AudioReactiveEngine (FFT 2048 + Offline Baking),
    │                               # MidiEngine, WebcamVisionEngine, shaders.ts, glyphAtlas.ts
    ├── types/                      # studio.ts, project.ts (.glyph v5.0 schema)
    └── utils/                      # aiAutomationApi.ts, autosaveDb.ts, broadcastExporter.ts,
                                    # ansiAndZipExporter.ts, codeExporter.ts, projectCodec.ts
```

### Multi-Pass GPU Pipeline

```text
[Sources: 9 GPU Scenes / 16 3D Sculptures / SVG→3D / VRM-GLB / Webcam MoCap / Paint Pro / GLSL Lab]
                                              │
                                              ▼
      [Pass 1: Scene FBO + UV Modifiers (Warp, Kaleidoscope, Twist, Mirror) + GPU 3D Particles]
                                              │
                                              ▼
      [Pass 2: N-Layer 5× Compositor (Normal / Add / Screen / Difference / Luma Mask + Solo)]
                                              │
                                              ▼
      [Pass 3: Motion Trails / Afterimage + Temporal Anti-Flicker Ping-Pong FBO (WebGL2 HDR)]
                                              │
                                              ▼
      [Pass 4: Dual-Pass Separable Unreal Bloom (Threshold + Horizontal & Vertical Gaussian Blur)]
                                              │
                                              ▼
      [Pass 5: Multi-Style Renderer (ASCII HD 64 + Sobel / Halftone / Pixel / Atkinson / Braille)
               + RGB Split + Glitch + ANSI Dual-Color BG + CRT Scanlines + Vignette + Split-View]
                                              │
                                              ▼
      [Broadcast Export: MP4 H.264 Audio Mux / GIF / PNG ZIP / ANSI .ans & .sh / SVG / <glyph-embed>]
```

---

## License

MIT © 2026 — Free for personal, open-source, and commercial projects.
