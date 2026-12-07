<div align="center">

<img src="./docs/media/hero-banner.svg" alt="GlyphArt Studio v6.0 — AI-Native GPU ASCII & 3D Textmode Studio" width="100%" />

<br />

[![CI — Quality, Build & WebGL E2E](https://github.com/andreafinazziinfo/glyphart-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/andreafinazziinfo/glyphart-studio/actions/workflows/ci.yml)
[![Deploy to GitHub Pages](https://github.com/andreafinazziinfo/glyphart-studio/actions/workflows/deploy-pages.yml/badge.svg)](https://github.com/andreafinazziinfo/glyphart-studio/actions/workflows/deploy-pages.yml)
[![Live Studio](https://img.shields.io/badge/Launch-Live_Studio-38bdf8?style=flat-square&logo=webgl&logoColor=white)](https://andreafinazziinfo.github.io/glyphart-studio/)
[![TypeScript 5.9](https://img.shields.io/badge/TypeScript-5.9-3178c6?style=flat-square&logo=typescript&logoColor=white)](package.json)
[![React 19 + Vite 8](https://img.shields.io/badge/React_19_+_Vite_8-a855f7?style=flat-square&logo=vite&logoColor=white)](package.json)
[![100% Client-Side](https://img.shields.io/badge/Runtime-100%25_Client--Side-10b981?style=flat-square)](#gpu-pipeline--architecture)
[![AI-Native MCP](https://img.shields.io/badge/AI-12_MCP_Tools_+_Live_WS_Relay-8b5cf6?style=flat-square)](./docs/AI_AGENT_GUIDE.md)
[![License: MIT](https://img.shields.io/badge/License-MIT-f43f5e?style=flat-square)](LICENSE)
[![CodeQL](https://github.com/andreafinazziinfo/glyphart-studio/actions/workflows/codeql.yml/badge.svg)](https://github.com/andreafinazziinfo/glyphart-studio/actions/workflows/codeql.yml)

<sub>**Sicurezza / Contribuire**: [SECURITY.md](./SECURITY.md) · [CONTRIBUTING.md](./CONTRIBUTING.md) · [CHANGELOG.md](./CHANGELOG.md)</sub>

<h3>
  <a href="https://andreafinazziinfo.github.io/glyphart-studio/"><strong>🚀 Launch GlyphArt Studio Live</strong></a>
  &nbsp;·&nbsp;
  <a href="./docs/USER_MANUAL.md"><strong>📖 Manuale Utente (IT)</strong></a>
  &nbsp;·&nbsp;
  <a href="./docs/AI_AGENT_GUIDE.md"><strong>🤖 AI Agent &amp; MCP Guide</strong></a>
  &nbsp;·&nbsp;
  <a href="./public/llms.txt"><strong>📄 llms.txt</strong></a>
</h3>

<p>
  <strong>GlyphArt Studio v6.0</strong> is a <strong>100% client-side, AI-native GPU 3D &amp; Textmode Animation Studio</strong> running at 60 FPS directly in the browser. Sculpt or import 3D animals, characters, logos &amp; <code>.vrm</code>/<code>.glb</code> models, composite up to <strong>5 GPU layers</strong>, patch modular <strong>LFO Node Graphs</strong>, animate frame-by-frame in <strong>ASCII Paint Pro</strong>, author Shadertoy <strong>GLSL</strong> with zero-recompile <code>@slider</code> uniforms, drive scenes with <strong>Audio FFT 2048, WebMIDI &amp; Webcam MoCap</strong>, control the live viewport via <strong>12 MCP Tools + Two-Way WebSocket Relay</strong>, and export <strong>MP4 H.264 (with Audio + Offline FFT)</strong>, <strong>GIF</strong>, <strong>24-bit ANSI</strong>, or a <strong>~10 KB Web Component</strong>.
</p>

<br />

<img src="./docs/media/ascii-showcase.gif" alt="GlyphArt Studio v6.0 — Real-Time GPU Render Styles: ASCII HD 64, Halftone, Braille 2x4, Pixel Mosaic" width="760" />

<sub><em>48-frame looping preview of GlyphArt Studio's multi-style GPU textmode shaders: <strong>ASCII HD 64</strong> → <strong>Halftone Dots</strong> → <strong>Braille 2×4</strong> → <strong>Pixel Mosaic</strong>.</em></sub>

</div>

---

## Visual Tour — Inside GlyphArt Studio v6.0

<table>
  <tr>
    <td width="50%" valign="top">
      <a href="./docs/media/studio-3d.png">
        <img src="./docs/media/studio-3d.png" alt="GlyphArt Studio — 3D Studio Workspace with 3D ASCII Humanoid, 5 GPU Render Styles, and Multi-Track Timeline" width="100%" />
      </a>
      <p align="center">
        <strong>1. 3D Studio &amp; Multi-Style GPU Viewport (<code>[1]</code>)</strong><br />
        <sub>9 real-time GPU scenes, 16 offline 3D sculptures, <code>SVG → 3D</code>, VRM/GLB PBR + soft shadows, per-axis XYZ Gizmo, 5× N-Layer stack, 5 GPU styles, and independent-track Cubic Bézier timeline.</sub>
      </p>
    </td>
    <td width="50%" valign="top">
      <a href="./docs/media/paint-pro.png">
        <img src="./docs/media/paint-pro.png" alt="GlyphArt Studio — ASCII Paint Pro Multi-Layer Frame-by-Frame Animator" width="100%" />
      </a>
      <p align="center">
        <strong>2. ASCII Paint Pro Animator (<code>[3]</code>)</strong><br />
        <sub>Multi-layer frame-by-frame canvas (<code>20×12</code>–<code>120×60</code>), FG+BG dual-color, Smart Box-Draw (<code>╔═╗</code>), colored Prev/Next Onion-Skinning, Frame Copy/Paste, GIF/Spritesheet/<code>.ans</code>/<code>.sh</code> export, and 1-click <em>Send to GPU</em>.</sub>
      </p>
    </td>
  </tr>
</table>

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
║       .-+*#%@@@@@@%#*+-.     ║      ⠙⢿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⡿⠋      ║   ║ 12 MCP   ║ LIVE WS   ║   ║
║          .-=++**++=-.        ║        ⠈⠙⠻⠿⣿⣿⣿⣿⠿⠟⠋⠁        ║   ╚══════════╩═══════════╝   ║
╚══════════════════════════════╩══════════════════════════════╩══════════════════════════════╝
```

</details>

---

## GPU Pipeline & Architecture

GlyphArt Studio runs an entire **multi-pass HDR WebGL2 compositor** (with seamless WebGL1 fallback) directly inside a single browser tab — zero backend, zero telemetry, zero data leaving your device.

```mermaid
flowchart LR
    subgraph Sources["1. Creative Sources & 4 Workspaces"]
        S1["3D Studio (9 GPU Scenes)\nHumanoid · Torus · Fluid · Aurora"]
        S2["3D Asset Engine (Three.js)\n16 Sculptures · SVG->3D · VRM/GLB\nLocal Draco · PCFSoftShadowMap · Gizmo XYZ"]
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
        O1["60 FPS Canvas\nSplit-View · Zen · Telemetry HUD"]
        O2["Offline Broadcast\nMP4+Audio+FFT · GIF · PNG ZIP"]
        O3["Terminal & Code\n24-bit .ans/.sh · SVG · React · HTML\n@glyphart/player (~10 kB)"]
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
        M1["@glyphart/mcp-bridge\n12 MCP Tools + 4 Resources\nJSON-RPC 2.0 Stdio"]
        R1["Live Two-Way WebSocket Relay\nws://127.0.0.1:4179\nRFC 6455 + HTTP /rpc & /status"]
        CLI["Headless CLI Batch Renderer\nnpm run cli:render\nANSI · SVG · HTML · URL · JSON"]
    end

    subgraph Browser["GlyphArt Studio Browser Runtime"]
        API["window.__GLYPHART__\n18 Allowlisted Methods\n+ postMessage RPC Bridge"]
        ENG["Live WebGL2 HDR Engine\n3D · 5x Layers · GLSL · Timeline\nPNG / SVG / TXT / ANSI Capture"]
    end

    A1 <-->|"MCP Stdio (12 Tools)"| M1
    M1 <-->|"live_studio_status /\nlive_studio_call"| R1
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
    PROJ --> V3["Zero-Dependency Web Embeds\n• @glyphart/player Compiled ESM/CJS/d.ts (~10 kB gzip)\n• Drop-in <glyph-player> / <glyph-embed> Web Component\n• 5-Layer Uniform-Cached React .jsx (GlyphArtCanvas) & HTML"]
```

---

## Why GlyphArt Studio? (Competitive Benchmark)

| Capability | **GlyphArt Studio v6.0** | Unicorn Studio | ASCII Motion | Cables.gl | REXPaint |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **100% Client-Side, Open Source & Free** | **Yes (MIT)** | SaaS (Paid) | Partial | Partial | Desktop Only |
| **WebGL2 HDR + 5 GPU Textmode Styles** | **ASCII · Braille · Halftone · Pixel · Atkinson** | Shaders only | ASCII only | Custom patches | Static ASCII |
| **Built-In 3D Studio (16 Sculptures + SVG→3D + VRM/GLB + Gizmo)** | **Yes (Local Draco + Soft Shadows)** | Limited | No | Manual nodes | No |
| **4 Integrated Workspaces (Studio + Nodes + Paint + GLSL Lab)** | **All 4 Unified** | 1 | 1 (Paint) | 1 (Nodes) | 1 (Paint) |
| **Audio FFT 2048 + Auto-BPM + WebMIDI + Webcam MoCap** | **Yes + Offline FFT Baking** | No | No | Manual | No |
| **Independent-Track Timeline + Draggable Cubic Bézier** | **Yes (Baked in Exports)** | Partial | Frame-only | Yes | No |
| **MP4+Audio, GIF, PNG ZIP, 24-bit ANSI & ~10 kB Player** | **All Included** | Embed/Video | GIF/ANSI | Web only | Static PNG/TXT |
| **AI-Native Control (12 MCP Tools + Live WS Relay + Copilot + CLI)** | **Yes (First in Category)** | No | No | No | No |

---

## Documentation & Packages

| Resource | Audience | Description |
| :--- | :--- | :--- |
| **[User Manual (Italiano)](./docs/USER_MANUAL.md)** | Humans & Creators | Complete step-by-step guide to all 4 workspaces, 3D Asset Library, Audio/MIDI/Webcam, Timeline, Export Center, AI Copilot, and shortcuts |
| **[AI Agent Guide](./docs/AI_AGENT_GUIDE.md)** | AI Agents & Automations | MCP server setup (12 tools + Live WebSocket Relay + CLI batch renderer), `window.__GLYPHART__` browser API, `postMessage` RPC, `.glyph` JSON schema & recipes |
| **[`public/llms.txt`](./public/llms.txt)** | LLMs & Crawlers | Machine-readable index of capabilities, APIs, MCP tools, CLI renderer, and project formats |
| **[`@glyphart/player`](./packages/player/README.md)** | Web Developers | Compiled zero-dependency ESM/CJS/d.ts runtime (`~10 KB` gzip) & `<glyph-player>` Web Component for React, Next.js, Framer, Webflow, and HTML |
| **[`@glyphart/mcp-bridge`](./packages/mcp-bridge/README.md)** | Claude / Cursor / Antigravity | Zero-dependency Node.js JSON-RPC 2.0 MCP stdio bridge (12 tools), Two-Way Live WebSocket Relay (`live-relay.mjs`), and Headless CLI Renderer (`cli-render.mjs`) |

---

## Feature Highlights

### 1. Four Integrated Creative Workspaces (`1` – `4`)
- **3D Studio (`1`)**: Real-time 60 FPS WebGL2 HDR viewport (automatic WebGL1 fallback) with 9 GPU scenes (`humanoid_3d`, `model_3d`, `ribbons`, `sdf_torus`, `fluid_swirl`, `curl_aurora`, `topo_waves`, `kinetic_text`, `media_upload`), interactive 360° orbit camera, per-axis raycasted **3D Viewport Gizmo** (`Orbit` / `Move` / `Rotate` / `Scale`), Before/After Split-View, IndexedDB crash-recovery autosave, global Drag & Drop, and Command Palette (`Cmd/Ctrl + K`).
- **Visual Node Graph + Modular LFOs (`2`)**: Interactive `@xyflow/react` shader pipeline (*Source → Geometry Warp → Audio FFT Router → Pro VFX Stack → ASCII Engine HD → Color & Output*) with one-click stage bypass, live audio/LFO signal meters, and up to **3 modular LFO nodes** (`Sine`, `Triangle`, `Saw`, `Square`).
- **ASCII Paint Pro Animator (`3`)**: Multi-frame, **Multi-Layer** ASCII canvas (`20×12` to `120×60`, `75%–150%` zoom, `4/8/12/24 FPS`) with **FG + BG dual-color cells**, **Smart Box-Draw (`X`)** auto-joining single/double Unicode box lines, 9 drawing tools, Symmetry X, **colored Prev/Next Onion-Skinning**, **Frame Copy/Paste**, direct exports (**Animated GIF**, **PNG Spritesheet**, **24-bit `.ans`**, **Executable Bash `.sh`**, `.txt`), and one-click **"Invia al Motore GPU"**.
- **Live GLSL Lab Pro (`4`)**: Shadertoy-compatible (`void mainImage(out vec4 fragColor, in vec2 fragCoord)`) WebGL1 GLSL ES 1.00 IDE with syntax highlighting, exact line-mapped compile diagnostics, **zero-recompile 0ms live WebGL uniform `#define PARAM 1.0 // @slider 0.0 5.0` controls** (+ *Bake to Code*), `u_audio`, `iFrame`, and 5 starter presets.

### 2. 3D Asset Library (`A`), SVG → 3D & 60 Live-Preview Templates (`T`)
- **16 Offline Procedural 3D Sculptures**: *Animali* (`wolf_lowpoly`, `butterfly_wings`, `jellyfish_bio`, `shark_mech`, `dragon_coil`), *Sci-Fi* (`cyber_humanoid`, `cyber_skull`, `space_rocket`, `cyber_eye`, `mech_drone`), *Natura* (`bonsai_tree`, `saturn_planet`, `floating_crystal`), and *Arte & Simboli* (`ancient_bust`, `pulsing_heart`, `dna_helix`).
- **Instant `SVG → 3D` Extruder**: 16 built-in vector emblems + drag-and-drop or paste any custom `.svg` logo with live extrusion depth, PBR roughness/metalness, wireframe toggle, and auto-spin.
- **12 One-Click CC0 Online `.glb`/`.gltf` Models + Local Draco/VRM Importer**: Built-in Khronos glTF catalog, direct remote URL loader, drag-and-drop `.vrm` / `.glb` / `.gltf` / `.obj` with **local bundled DRACO & Meshopt decoding**, **RoomEnvironment PBR IBL + ACES Filmic + `PCFSoftShadowMap`**, and **VRM Audio Lip-Sync + Auto-Blink**.
- **60 Curated Live-Preview Templates (`T`)**: Real-time animated previews across 8 categories (*SaaS Hero*, *Cyber Humanoid*, *Animali & Natura*, *Oggetti & Sci-Fi*, *Audio & VFX*, *Retro CRT*, *3D Showcase*, *Typography*).

---

## Quick Start

Requires **Node.js `>= 22`** and **npm `>= 10`**.

```bash
# 1. Clone & install
git clone https://github.com/andreafinazziinfo/glyphart-studio.git
cd glyphart-studio
npm install

# 2. Start local dev studio
npm run dev

# 3. Full quality gate (TypeScript strict + ESLint + 42 Vitest tests + Production build)
npm run check

# 4. Build compiled standalone @glyphart/player (ESM + CJS + d.ts < 30 kB gzip)
npm run build:player

# 5. Build self-contained single-file HTML bundle (dist/index.html)
npm run build:single

# 6. Start the local Two-Way Live MCP WebSocket Relay (ws://127.0.0.1:4179)
npm run mcp:relay

# 7. Render any .glyph project headlessly from the CLI
npm run cli:render -- my-scene.glyph --format ansi --cols 80 --rows 28

# 8. Run Playwright Chromium WebGL E2E smoke suite
npx playwright test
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
| `Space` / `H` | Play/Pause animation / Toggle **Zen Mode** (fullscreen clean viewport) |
| `Cmd/Ctrl + Z` / `Shift + Z` | Undo / Redo (isolated per workspace so Paint Pro never collides with Studio) |
| `Double-Click Canvas` | Reset 3D Orbit Camera |

---

## Tech Stack & Quality Gates

- **Frontend & GPU:** React 19, TypeScript 5.9 (`strict`), Tailwind CSS v4, Vite 8 (Rolldown), WebGL2 HDR (`RGBA16F`) / WebGL1, Three.js (`RoomEnvironment`, `DRACOLoader`, `PCFSoftShadowMap`, `SVGLoader`), `@pixiv/three-vrm`, `@xyflow/react`.
- **Media & Encoding:** `mediabunny` (WebCodecs H.264 MP4 + AAC/Opus audio mux), `gifenc`, pure-TS PKZIP CRC-32 exporter, Web Audio API (2048-point FFT + offline deterministic baker), WebMIDI API, IndexedDB crash autosave.
- **Automated CI (`.github/workflows/ci.yml`):** Node 22 & 24 matrix running strict TypeScript, ESLint (`--max-warnings=0`), **42 Vitest tests** (shaders, ZIP CRC-32, 60 templates, 16 sculptures, Independent Bezier Timeline, 5-layer CodeExporter, IndexedDB autosave, 12-tool MCP stdio, real RFC 6455 WebSocket Live Relay, CLI batch renderer), compiled `@glyphart/player` `< 30 kB` gzip budget, main chunk `< 750 kB` budget, single-file HTML artifact, Playwright Chromium WebGL E2E, and automated **GitHub Pages** deployment.

---

<div align="center">
  <sub>Built with WebGL2 HDR, Three.js, React 19 &amp; Model Context Protocol — MIT License.</sub>
</div>
