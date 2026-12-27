# User Manual — GlyphArt Studio v6.0

> English edition. The Italian original is [USER_MANUAL.md](./USER_MANUAL.md). New here? Start with [Getting Started](./GETTING_STARTED.md). The application UI is available in English and Italian (see [Interface language](#interface-language-english--italian)); some control names are still quoted with their Italian label.

GlyphArt Studio is a **100% client-side**, GPU-accelerated studio (**WebGL2 HDR**, automatic WebGL1 fallback) for **ASCII HD 64, Halftone, Pixel, Atkinson and Braille** animations: 3D sculptures and models, a visual node graph, frame-by-frame ASCII painting, live GLSL shaders, an independent-track timeline with Bézier curves, crash-proof autosave, an optional **AI Copilot & Live MCP relay**, and broadcast exports with **offline-baked audio FFT**.

> **Privacy.** 3D rendering, audio analysis, webcam vision, autosave and MP4/GIF/ZIP encoding all run **locally**. Nothing is uploaded and there is no telemetry. The only network calls happen on your action: downloading a model from the online `.glb` catalog (or a URL you enter) and the optional bring-your-own-key AI Copilot (OpenAI-compatible endpoint or local Ollama), which sends your prompt only when you press send. The offline Copilot engine needs neither a key nor a network.

## Contents

1. [Interface overview, global drag & drop, AI Copilot, autosave](#1-interface-overview-global-drag--drop-ai-copilot-autosave)
2. [The 4 workspaces](#2-the-4-workspaces)
3. [GPU engine, 12 render styles, 5-layer stack, seamless loop](#3-gpu-engine-12-render-styles-5-layer-stack-seamless-loop)
4. [Animals, objects, characters and 3D logos (Asset Library)](#4-animals-objects-characters-and-3d-logos-asset-library)
5. [Template gallery](#5-template-gallery)
6. [Audio FFT, MIDI and webcam](#6-audio-fft-midi-and-webcam)
7. [Timeline, Bézier curves, presets](#7-timeline-bézier-curves-presets)
8. [Export Center and the `.glyph` project format](#8-export-center-and-the-glyph-project-format)
9. [Keyboard shortcuts & quick troubleshooting](#9-keyboard-shortcuts--quick-troubleshooting)
10. [Accessibility (keyboard, screen reader, reduced motion, high contrast)](#10-accessibility-keyboard-screen-reader-reduced-motion-high-contrast)

---

## 1. Interface overview, global drag & drop, AI Copilot, autosave

### Layout

- **Top toolbar**: the four workspace buttons (`3D Studio`, `Node Graph`, `Paint Pro`, `GLSL Lab`); the Asset Library (`A`), Templates (`T`), Command Palette (`Cmd/Ctrl + K`) and AI Copilot buttons; undo/redo, Zen mode (`H`), save `.glyph` (`Cmd/Ctrl + S`) and the Export Center (`Cmd/Ctrl + E`, "Esporta").
- **Left sidebar (sources and inputs)**: the 12 GPU scenes, the 3D Scene Builder (poses, primitives, VRM/GLB), media/video/webcam upload, Audio FFT and Auto-BPM, WebMIDI.
- **Centre viewport (60 FPS)**: drag to orbit the 3D camera, double-click to reset it. A telemetry HUD (FPS, ms/frame, GPU passes, resolution, estimated VRAM, an **estimated cost per frame** with a LIGHT / MEDIUM / HEAVY badge and the setting that costs most; "slower than estimated" appears when the real FPS fall well below it), a **Before/After split view**, and a per-axis 3D gizmo bar that appears when custom 3D objects exist.
- **Right inspector (4 tabs, plus Project)**:
  - `Scena` (Scene): speed, intensity, scale, kinetic text, seamless loop, the 5-layer stack, UV modifiers.
  - `Stile` (Style): the 12 render styles, cell size, 8 character ramps plus a custom ramp, 4 fonts plus custom `.ttf/.otf/.woff/.woff2`, Sobel edges, Bayer dither, invert, ANSI dual-colour background, temporal anti-flicker.
  - `Colori` (Colour): 4-stop palettes (6 presets plus custom pickers), `Palette` vs `Source colour` mode, contrast, brightness.
  - `VFX`: glow, Unreal bloom, motion trails, RGB split, ASCII glitch, 3D particles, CRT scanlines, vignette, audio routing.
  - `Progetto` (Project): extra tab for multi-scene projects (see [Multi-scene projects and variables](#multi-scene-projects-and-variables-inspector--project-glyph-v7)).
  - Tip: double-click any slider label to reset it to its default.
- **Bottom timeline**: independent tracks (`Camera`, `Motion`, `VFX`, `Palette`), draggable keyframes, Bézier curve editor, audio spectrum, local presets.

### Global drag & drop

Drop a file anywhere on the window and the Studio picks the right action:

| Extensions | What happens |
| :--- | :--- |
| `.glyph`, `.json` | Restores a whole project (config, layers, 3D objects, timeline, Paint Pro, Node Graph) or a legacy preset |
| `.svg` | Extrudes the vector into a 3D object (`svg3d`) in the `3D Builder` scene |
| `.glb`, `.gltf`, `.vrm`, `.obj` | Loads the model (local Draco and Meshopt decoders, PBR lighting, soft shadows, animation clips, VRM lip-sync) |
| `.ttf`, `.otf`, `.woff`, `.woff2` | Registers a custom font and rebuilds the glyph atlas live |
| `.mp3`, `.wav`, `.ogg`, `.flac`, `.m4a` | Starts the Audio FFT engine and plays the track (its FFT is baked offline in exports) |
| `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.mp4`, `.webm` | Switches to the `Video / Photo / Cam` scene and converts the media in real time |

### Command Palette (`Cmd/Ctrl + K`)

Works everywhere, including Paint Pro and GLSL Lab. Fuzzy-search and run any action: workspace switch, Asset Library, Templates, Export Center, save, render styles, scenes, Zen mode.

### Interface language (English / Italian)

The interface is available in **English** and **Italian**. On first launch the language follows the browser (Italian browsers get Italian, every other browser English). To change it:

- use the **Language** selector in the top bar (letters icon, right side next to Export);
- on narrow screens open the **More actions** menu (`…`) and choose **Switch to Italian (Italiano)**;
- or open the **Command Palette** and search for `language` / `lingua`.

The choice is saved in the browser and remembered on the next visits; it also sets the document language for screen readers and the number and date format. `.glyph` projects, exports and the automation API do not depend on the language. The offline Copilot understands Italian and English commands in either language. Names already saved (Paint layers, gallery works) keep the language they were created in.

### AI Copilot and Live MCP relay

The AI Copilot drawer is optional, closed by default and makes no background network calls.

- **Instant (offline, no key, Italian and English)**: natural-language commands such as "3D wolf in braille style with high bloom and 6 s loop" configure scenes, sculptures, palettes and VFX.
- **BYOK / Ollama**: connect an OpenAI-compatible endpoint (a local Ollama or LM Studio, or your own API key, kept in memory only and never saved: re-enter it after a reload). Actions returned by the model are filtered through the 28-method allowlist of `window.__GLYPHART__`.
- **Live MCP**: run `npm run mcp:relay`, paste the printed token and connect, so external agents (Claude Desktop, Cursor, Windsurf, Antigravity) can drive this tab through `@glyphart/mcp-bridge`. Agents can also request video exports (MP4, WebM with alpha, PNG sequence) with the `live_studio_export` tool: the viewport pauses while an export runs, one export at a time. See the [Automation API reference](./AUTOMATION_API.md).

### Autosave

The session (config, 3D objects, timeline keyframes, Paint Pro frames, Node Graph) is snapshotted to IndexedDB. After a crash, an accidental close or a restart, a banner offers a one-click restore.

---

## 2. The 4 workspaces

Switch with the toolbar or the keys **`1`**, **`2`**, **`3`**, **`4`** (the digit keys work from the 3D Studio and Node Graph workspaces; in Paint Pro and GLSL Lab, which use the keyboard, click the toolbar).

### 2.1 3D Studio (`1`)

| Scene id | Name | Description |
| :--- | :--- | :--- |
| `humanoid_3d` | Humanoid 3D ASCII | Raymarched humanoid figure with 5 poses, orbital rings, 360° rotation |
| `model_3d` | 3D Builder (VRM/GLB) | three.js engine: 16 offline sculptures, `SVG -> 3D`, primitives, `.vrm/.glb/.gltf/.obj`, PBR lighting |
| `ribbons` | Liquid Ribbons 3D | Sinusoidal 3D ribbons with Fresnel reflections |
| `sdf_torus` | Raymarched SDF 3D | Torus knot and metaballs |
| `fluid_swirl` | Fluid Swirl GPU | Interactive ping-pong fluid simulation reacting to cursor and audio |
| `curl_aurora` | Curl Aurora Plasma | Domain-warped FBM aurora bands |
| `topo_waves` | Topographic Ridge | Animated 3D contour lines |
| `kinetic_text` | Kinetic Text ASCII | Turns any word or brand into an animated typographic wave |
| `media_upload` | Video / Photo / Cam | Real-time conversion of images, video (with scrub bar) or live webcam |
| `fire_embers` | Fire & Embers | Domain-warped FBM flames with a blackbody ramp, rising embers and reactive wind |
| `water_caustics` | Water & Caustics | Animated Voronoi underwater caustics with Fresnel reflections and interactive ripples |
| `wind_flow` | Wind Flow-Field | Curl-noise flow field with silk ribbons, vortex wake and drifting motes |

### 2.2 Visual Node Graph and LFOs (`2`)

A node editor (`@xyflow/react`) beside a live preview.

1. **Six-stage pipeline**: `Source` -> `Geometry Warp` -> `Audio FFT Router` -> `Pro VFX Stack` -> `ASCII Engine HD` -> `Color & Output`.
2. **Bypass**: use the power switch on *Geometry Warp*, *Audio FFT Router* or *Pro VFX Stack*, or double-click / select a cable and press `Del` / `Backspace`, to switch a stage off and on live. One-click recipes: `Cosmic Cyber`, `Glitch Kaleidoscope`, `Liquid Ribbons Pure`, `Humanoid Edge Pro`, and `Rewire All`.
3. **Up to 3 LFO nodes** (`+ Nodo LFO`): waveforms `Sine`, `Triangle`, `Saw`, `Square`; frequency (Hz), amplitude, enabled switch, and a **target** among 7 parameters (`Bloom`, `Glitch`, `RGB Split`, `Wave Warp`, `Scale`, `Intensity`, `Kaleidoscope`). Nodes, positions and links are saved in the `.glyph` file.

### 2.3 ASCII Paint Pro (`3`)

A multi-frame, multi-layer ASCII/ANSI animation studio.

- **Grid and zoom**: presets `40×20`, `60×30` (default), `80×24`, `100×40` (projects may use up to `120×60`); zoom `75%` to `150%`.
- **Layers per frame**: create, reorder, rename, show/hide and set opacity.
- **Dual colour**: foreground and per-cell background (or transparent).
- **9 tools**: `B` Brush, `X` Smart Box-Draw (joins neighbouring cells into single `┌─┐│└┘├┤┬┴┼` or double `╔═╗║╚╝╠╣╦╩╬` box characters), `L` Line, `R` Rect, `C` Circle, `G` Flood fill, `I` Picker, `T` Text (type straight onto the canvas), `E` Eraser.
- **Animation**: add, duplicate, copy/paste and reorder frames; two-colour onion skin (previous/next); `Symmetry X`; playback at `4`, `8`, `12` or `24` FPS. Undo/redo is separate from the 3D Studio.
- **Export**: animated GIF, horizontal PNG spritesheet (`glyphart_paint_spritesheet.png`), 24-bit ANSI (`glyphart_paint.ans`), self-playing terminal script (`glyphart_paint_anim.sh`), or plain `.txt`. Press **"Invia al Motore GPU"** (send to the GPU engine) to run your hand-drawn animation through bloom, trails, wave warp, CRT or halftone.
- **Import** (the *Import* button or drop a file on the canvas): **`.ans`** (ANSI art, UTF-8 or CP437, 16/256/TrueColor, width from SAUCE), **`.xp`** (REXPaint, layers kept, magenta 255,0,255 background = transparent) and **`.txt`**. The art becomes a **new frame** after the active one and the grid grows if needed. Limits: file 2 MiB, max 120x60 cells, 9 layers, 1 MiB once decompressed. Oversized or corrupt files are rejected with a message. A `.ans` exported by Paint re-imports identically.

### 2.4 Live GLSL Lab (`4`)

Write Shadertoy-style shaders (`void mainImage(out vec4 fragColor, in vec2 fragCoord)`) that run through the whole ASCII/VFX pipeline.

- **Highlighting and exact diagnostics**: a WebGL1 compile error is mapped to its source line.
- **`@slider` uniforms**: a `#define` followed by `// @slider min max` becomes a live `uniform float` with a slider, updated at 60 FPS without recompiling:

  ```glsl
  #define RING_FREQ 18.0 // @slider 4.0 40.0
  #define GLOW_POW  3.0  // @slider 1.0 6.0
  ```

  **Bake to Code** writes tweaked values back into the source.
- **Uniforms**: `iTime`, `iResolution`, `iMouse`, `iFrame`, `vUv` and `u_audio` (`vec3(bass, mid, treble)`). Snippet buttons: `+ UV Centrate`, `+ Rot 2D`, `+ Glow Ring`, `+ Mouse Offset`, `+ Neon Mix`, `+ @slider`.
- **5 starters**: *Plasma Rings*, *Cyber Tunnel Warp*, *Black Hole Accretion*, *DNA Helix Field*, *Matrix Digital Rain*. `.glsl` import/export.
- `Ctrl/Cmd + Enter` compiles immediately; `Tab` inserts 2 spaces. Use GLSL ES 1.00 only (no `#version 300 es`, `texture()`, `uint`, `switch`, `while`, `round()`).

---

## 3. GPU engine, 12 render styles, 5-layer stack, seamless loop

### Render styles (`Stile` tab)

1. **ASCII HD 64 (`ascii`)**: a 64-level 8×8 glyph atlas with **8 built-in ramps** (*Full ASCII 64*, *Detailed 16*, *Letters & Numbers*, *Symbols only*, *Binary / Hex*, *Tech / Code*, *Shade blocks*, *Braille HD*) and a custom ramp (any string, dark to light). **Directional Sobel edges** draw oriented glyphs (`| - / \`) along silhouettes; **ANSI dual-colour** also colours each cell's background; 4 system fonts or your own font file.
2. **Halftone Dots (`halftone`)**: circular print screen.
3. **Pixel / Mosaic (`pixel`)**: 8-bit tiles with micro-bevel.
4. **Atkinson Dither (`atkinson`)**: 1984 Macintosh error-diffusion look.
5. **Braille Matrix (`braille_dots`)**: `2×4` sub-cell Braille dots.
6. **Edge Lines (`edge`)**: **edges only**. A Sobel filter on the scene luminance picks a directional glyph (`| - / \`) in cells that sit on an outline and leaves the others empty. Sensitivity is the edge-threshold slider (`edgeThreshold`, "Soglia Contorni" in the Italian UI); colour and the ANSI background follow the palette. It is an additional style and changes no existing file. 
7. **Native GPU (`native`)**: clean full-resolution GPU output with no glyph grid. In a sized export (up to 4K) the scene targets go to full resolution ([ADR-017](./adr/ADR-017-stili-gpu-oltre-ascii-e-fbo-4k-su-richiesta.md)).
8. **CRT / VHS (`crt_vhs`)**: RGB phosphor grid, barrel curvature and VHS tracking.
9. **Liquid Glass (`liquid_glass`)**: lenticular refraction with chromatic dispersion and highlights.
10. **Contour Ink (`contour_ink`)**: Sobel contours and ink level curves.
11. **Risograph (`risograph`)**: duotone print with stochastic grain and mis-registration.
12. **Stipple Dither (`stipple_dither`)**: organic blue-noise stippling and Bayer halftone.

### 5-layer compositor

In `Scena`, **`+ Aggiungi Layer`** stacks up to 5 layers over the main scene. Per layer: source scene, opacity, scale, speed and blend mode (`Normal`, `Add`, `Screen`, `Difference`, `Mask`); eye icon to toggle, arrows to reorder, and **Solo (`S`)** to isolate one layer.

### Seamless loop

Enable it in `Scena` and set `2 s` to `16 s`: time is mapped onto a closed cycle so the last frame flows into the first in **GIF**, **MP4** and `<glyph-embed>` exports.

### Text reveal animation (`Kinetic Text`)

With the `kinetic_text` scene the **Animated text** box has a **Reveal animation** menu with 13 presets: **Typewriter**, **Typewriter with cursor**, **Scramble**, **Decode**, **Shuffle in**, **Wave**, **Cascade**, **Slide in**, **Rain in**, **Fade by glyph**, **Neon flicker**, **Zoom pop** and **Glitch**. Once a preset is chosen you get **Duration** (`0.2–10 s`), **Seed** (same seed, same animation, always) and **Loop** (restarts after a 1 s hold on the final text). The text ends up exactly as you typed it.

- It also applies to a **layer** that uses the `kinetic_text` scene.
- **Exports**: MP4, GIF, PNG sequence, WebM with alpha, ANSI and wallpaper start the animation at the first frame and use the same calculation as the preview, so two exports of the same configuration give identical frames. Exports deliberately ignore "Reduce motion": they must not depend on the machine that renders them.
- **Reduced motion**: with "Reduce motion" on in the operating system the preview shows the final text at once, with no animation.
- With no preset (the default) the text is static, as before. The field is optional in `.glyph` files (`kineticReveal`, `kineticRevealDuration`, `kineticRevealSeed`, `kineticRevealLoop`). The `@glyphart/player` embed does not support it yet (see the ledger).

### Image depth and parallax (`Video / Photo / Cam`)

With the `media_upload` scene and **a still image** loaded (not video, webcam or a Paint frame) the **Image depth** box appears. Raise **Parallax strength** above 0: near and far parts shift differently, only a little (at most 2.5 % of the width), and the ASCII follows.

- **Depth map**: *Load depth map* takes a grayscale image with the **same aspect ratio** as the photo (white = near, any resolution). A map with another aspect ratio is refused with a notice. *Invert depth* swaps near and far, for maps that use the opposite convention.
- **Without a map** a built-in estimate is used (luminance, position in the frame and edges). It is a simple heuristic, not a model: good on photos with a clear foreground subject, weaker on flat scenes. A real (optional) estimation model is described in ADR-026 and in the ledger.
- **Motion**: *Slow sway* (clock) or *Follow pointer*. With "Reduce motion" on the image stays flat.
- **Exports**: MP4, GIF, PNG, WebM with alpha, ANSI and wallpaper use the same calculation with the export clock, so two identical exports give identical frames (with *Follow pointer* the export uses the centred position).
- The field is optional in `.glyph` files (`depthParallax`, `depthMotion`, `depthInvert`); the image and the map are **not** stored in the file, like any other media: load them again after reopening. The `@glyphart/player` embed does not support parallax yet (see the ledger).

### UV modifiers and VFX

`Wave Warp`, `Kaleidoscope`, `Twist`, `Mirror X/Y` apply to any scene, model, video or shader. VFX: **Unreal bloom** (separable two-pass), **motion trails** and **temporal anti-flicker**, **RGB split**, **ASCII glitch**, **GPU particles**, **4×4 Bayer dither**, **CRT scanlines**, **vignette**.

---

## 4. Animals, objects, characters and 3D logos (Asset Library)

Press **`A`** (or click **Asset 3D**). Three tabs:

### Tab 1: 16 offline procedural sculptures

| Category | Sculptures (id) |
| :--- | :--- |
| Animals (5) | Low-poly wolf (`wolf_lowpoly`), winged butterfly (`butterfly_wings`), bioluminescent jellyfish (`jellyfish_bio`), mechanical shark (`shark_mech`), eastern dragon (`dragon_coil`) |
| Sci-Fi (5) | Cyber humanoid (`cyber_humanoid`), cyber skull (`cyber_skull`), space rocket (`space_rocket`), bionic eye (`cyber_eye`), mech drone (`mech_drone`) |
| Nature (3) | Bonsai (`bonsai_tree`), Saturn (`saturn_planet`), floating crystal (`floating_crystal`) |
| Art & Symbols (3) | Classical bust (`ancient_bust`), beating heart (`pulsing_heart`), DNA double helix (`dna_helix`) |

They are generated in three.js and need no download (they work offline once the 3D chunk is cached).

### Tab 2: `SVG -> 3D`

Turn flat vector art into a bevelled, lit 3D mesh. 16 built-in emblems (wolf, eagle, dragon, butterfly, skull, bolt, star, heart, crown, rocket, cat, owl, crystal, guitar, shield, atom), your own `.svg` (upload, drop it on the viewport, or paste the markup). Then tune depth, roughness, metalness, wireframe, emissive colour and auto-spin in the 3D Scene Builder.

### Tab 3: online sample models, URL and external sources

- **12 curated Khronos sample models** (some skinned and animated): Fox, Duck, Barramundi Fish, Suzanne, BrainStem, CesiumMan, Damaged Helmet, FlightHelmet, Avocado, Lantern, WaterBottle, BoomBox. **Each entry shows its own license.** Most are CC0, but not all (for example Damaged Helmet is CC BY-NC and Duck is under the SCEA license): check it before using a model commercially.
- **Remote URL**: paste a direct HTTPS link to a `.glb`, `.gltf`, `.vrm` or `.obj` (the server must allow CORS; otherwise download the file and drop it on the window).
- The tab also links CC0 sources (Quaternius, Kenney, Poly Haven, Three D Scans).

### 3D Scene Builder and per-axis gizmo

With the `3D Builder` scene selected, the left sidebar shows the Scene Builder:

- **PBR and VRM**: `RoomEnvironment` image-based lighting, ACES Filmic tone mapping, soft shadows (`PCFShadowMap` with `shadow.radius`), local Draco and Meshopt decoders (no CDN), an animation-clip selector, and **VRM lip-sync and auto-blink** (`@pixiv/three-vrm`) driven by the microphone or audio track.
- **Humanoid and primitives**: 5 poses (`Idle`, `Levitate`, `T-Pose`, `Wave`, `Meditate`), bone sliders, and spawners for 7 primitives (`Sphere`, `Capsule`, `Torus`, `Box`, `Octahedron`, `Ring`, `3D Text`) plus `SVG 3D`.
- **Gizmo**: once there is at least one custom object, a gizmo bar appears at the top of the viewport with `Orbit`, `Move`, `Rotate` and `Scale` and X (red) / Y (green) / Z (blue) axes.

---

## 5. Template gallery

Press **`T`** to browse **60 templates** with live animated previews, then **"Remixa nello Studio"** to load one (scene, style, palette, layers, VFX) with every parameter editable. Search by text or filter by category and render style.

| Category | Count | Good for |
| :--- | :---: | :--- |
| SaaS Hero | 8 | Hero backgrounds, editorial grids, monoliths, auroras |
| Cyber Humanoid | 8 | 3D avatars, AI holograms, glitch sentinels |
| Animals & Nature | 8 | Alpha wolf, neon butterfly, abyssal jellyfish, dragon, bonsai |
| Objects & Sci-Fi | 8 | Cyber skull, orbital Saturn, DNA, rocket, drone, crystal |
| Audio & VFX | 7 | Club kaleidoscopes, GLSL warp tunnel, black hole, audio-reactive rave |
| Retro CRT | 7 | 1984 Mac Atkinson, Matrix mainframe, amber VT100, C64 Braille |
| 3D Showcase | 7 | Vaporwave bust, chrome torus, VRM/GLB stage |
| Typography | 7 | Kinetic brand waves, editorial posters, glitch 404 titles |

### 5.1 Personal gallery with remix (`G`)

Press **`G`** (the **Galleria** header button, or Command Palette -> "Apri Galleria") to open the local gallery. Works are stored **only on this device** (browser IndexedDB); nothing is sent over the network.

- **I miei lavori -> "Salva nella galleria"**: saves the current project (scene, timeline, 3D objects, Paint, nodes) with a viewport thumbnail. Every save creates a new work (max 60 works, max 8 MB each). If browser storage is full a message is shown: delete some works or export the `.glyph` files you no longer need in the gallery.
- **In evidenza** (featured): the 60 built-in templates with a static thumbnail painted only when the card scrolls into view. **Apri** applies the template to the current project (like the `T` gallery); **Remix** loads a copy as a new untitled project.
- **Remix**: loads the work as a **new untitled project** and keeps its origin (`remixOf` in the `.glyph`: source, id and name of the original). The next save suggests "Remix di ...", and the card shows "Remix di ...".
- **Per-work actions**: Open, Remix, Duplicate, Rename, Delete (with confirmation), Export `.glyph`, Copy link.
- **Copy link**: the same `#preset=` link as the Export Center, so it carries **the look only** (configuration), not timeline, 3D objects, Paint or nodes; export the `.glyph` for those. A project too large for a link (64 KB) is refused with a hint to export the file.
- **Keyboard**: `Tab` walks the buttons; on a card's **Apri** button the **arrow keys**, `Home` and `End` move to the next/previous card. `Esc` closes and returns focus to the Galleria button.

`.glyph` files saved before the gallery open as before: `remixOf` is an optional field.

#### 5.1.1 Community gallery (publish, and remix other people's works)

The **Community** tab lists the works published in the public gallery repository on GitHub (`andreafinazziinfo/glyphart-gallery`) and approved by its owner. There is no Studio server: the gallery is a set of static files on GitHub.

- **No network until you open the tab**: the local gallery stays offline; the list is downloaded only when you click **Community** (**Riprova** / Retry on error). If the repository does not exist yet, "the community gallery is not available yet" is shown.
- **Open / Remix**: the work is downloaded (max 2 MB, 10 seconds) and opened like any untrusted file: validated as a `.glyph`, with the same limits and cleanup. **A custom GLSL shader is never enabled**: the "GLSL shader from the link not enabled" banner appears and you enable it only if you trust it. **Remix** keeps the origin (`remixOf`) as for local works.
- **Source**: opens the work's `.glyph` on GitHub, to see what it contains before opening it.
- **Publish** (at the top, for the current project, or on the card of one of your works): pick a name and press **Open on GitHub**. GitHub's "new file" page of the gallery repository opens with the `.glyph` prefilled: with your GitHub account you confirm the commit and GitHub creates a fork and a **pull request**; the owner reviews and publishes it. If the work is too large for a link (more than ~8 KB) the `.glyph` is downloaded and the upload page opens: drop the file there. The Studio never asks for or stores tokens or passwords.
- **Note**: what you publish becomes public (scene, timeline, 3D, Paint, nodes and shader). Publish only works you have the rights to.
- **Copy #preset link** in the publish dialog: an alternative without GitHub, the look only (max 64 KB, like "Copy link").

Repository format and moderation: [docs/GALLERY.md](./GALLERY.md).

---

## 6. Audio FFT, MIDI and webcam

All live inputs are in the left sidebar.

### 6.1 Audio FFT 2048 and Auto-BPM

1. Choose the **live microphone** or load an audio file (MP3, WAV, OGG, FLAC; you can drop it on the window).
2. A 2048-point FFT feeds three logarithmic bands: **Bass** `20-250 Hz`, **Mid** `250-2000 Hz`, **Treble** `2000-16000 Hz`.
3. A spectral-flux onset detector (240 ms refractory window) estimates the tempo between `60` and `190 BPM` and pulses on the beat; **Tap-Tempo** lets you set it by hand.
4. **Routing matrix** (`VFX` tab): route Bass, Mid and Treble independently to `Intensity`, `Bloom`, `Glitch`, `RGB Split`, `Scale` or `Kaleidoscope`, with gain.
5. **Offline audio in exports**: with an audio file loaded, MP4 and GIF exports extract the FFT bands deterministically frame by frame, and the audio is muxed into the MP4.

### 6.2 WebMIDI live VJ

Works in Chromium-based browsers (Chrome, Edge, Brave) on `https://` or `localhost`.

1. Click **Connetti WebMIDI** (connect WebMIDI); hot-plug is supported.
2. Pick one of the **11 mappable parameters**: Unreal Bloom, ASCII Glitch, RGB Split, Motion Trails, Intensity, Speed, Scale / Zoom, Glyph size, Wave Warp, Kaleidoscope, Layer 2 opacity.
3. Press **MIDI Learn** and move a knob or fader (Control Change) or hit a pad (Note On, velocity-aware): the mapping is saved immediately.

### 6.3 Webcam silhouette and 3D MoCap

Select the `Video / Photo / Cam` scene (or enable the webcam in the sidebar) and choose a mode:

- **`Off`**: the whole webcam image converted to ASCII/Halftone/Braille.
- **`Silhouette`**: adaptive background removal without a green screen. Use **Ricalibra Sfondo** (recalibrate background) with the frame empty for about 10 frames and adjust **Sensibilità**.
- **`MoCap 3D`**: tracks head, torso and arms with a One-Euro filter and drives `headYaw`, `armsRaise` and `torsoTwist` of the 3D humanoid or your `.vrm` avatar.

Video and webcam frames never leave your browser.

---

## 7. Timeline, Bézier curves, presets

1. **Duration**: `4`, `8`, `12`, `16`, `24` or `30 s`.
2. **Independent tracks and keyframes**: place the playhead, choose which tracks the keyframe affects, and add it (`+` on a lane, or the add-keyframe button).
   - **Camera**: `orbitYaw`, `orbitPitch`.
   - **Motion**: `speed`, `intensity`, `scale`, `cellSize`, `waveWarp`, `kaleidoscope`.
   - **VFX**: `bloom`, `trails`, `glitch`, `rgbSplit`.
   - **Palette**: smooth interpolation of all four colours.
3. **Drag and duplicate** keyframe diamonds along the bar.
4. **Easing**: select a keyframe to open the SVG `cubic-bezier(x1, y1, x2, y2)` handle editor, or pick `Linear`, `Ease In/Out`, `Elastic` or `Spring`.
5. **Deterministic baking**: with two or more keyframes, MP4, GIF, PNG ZIP and ANSI `.sh` exports bake every track (and the offline audio FFT) frame by frame.
6. **Presets** are stored in `localStorage` (timeline `Preset` tab); autosave protects timeline, 3D objects and project.

---

## 8. Export Center and the `.glyph` project format

Press **`Cmd/Ctrl + E`** ("Esporta"). Seven tabs (`MP4 / GIF / ZIP / PNG`, `Wallpaper`, `ANSI 24-Bit`, `<glyph-embed>`, `React`, `HTML`, `.glyph project / JSON`):

### 8.1 `MP4 / GIF / ZIP / PNG`

- **Offline MP4 H.264** (`mediabunny` + WebCodecs): deterministic, frame-accurate, up to 60 FPS, with timeline baking, offline FFT baking and automatic AAC/Opus audio muxing. The encoder downloads on first use.
- **Animated GIF** (`gifenc`): enable **Seamless Loop** first for a perfect loop.
- **PNG sequence `.zip`**: a standard PKZIP with CRC-32 and numbered PNG frames, ready for After Effects, DaVinci Resolve, Premiere Pro or Blender.
- **Live WebM 60 FPS**: real-time viewport recording (includes live audio); useful where WebCodecs H.264 is missing.
- **Stills**: HD PNG, multi-style vector SVG (faithful for ASCII, Halftone, Pixel, Atkinson and Braille; the other styles use ASCII glyphs in the SVG), plain `.txt`, and **Cell grid (`.json`)**: glyph, text colour and background colour of every cell plus grid size, style and config hash (`glyphart-cell-grid` v1; the `chars` rows joined with `\n` equal the `.txt`). Also available through the API (`captureCellGridJson`, API 5.8.0) and MCP (`live_studio_capture_cells`): see the [automation API reference](./AUTOMATION_API.md).
- **From the command line**: `npm run render -- scene.glyph -o out.webm` renders a `.glyph` to WebM with alpha, MP4 or a ZIP of PNG frames without opening the Studio (for scripts and CI): see [HEADLESS_RENDER.md](./HEADLESS_RENDER.md).
- **Repeatable exports**: animated exports always start at the beginning of the animation, with your camera angle and without the preview's trails, so two identical exports give the same frames. The preview then resumes where it was (only a 3D clip cross-fade still running, 0.25 s at most, comes back already finished). The exceptions are microphone, webcam and uploaded video, which play live, and live WebM recording, which captures the preview in real time.
- **Transparent background** ("Sfondo trasparente" checkbox): exports with the background at alpha 0, to composite over video, slides or web pages. Works for **PNG**, **PNG sequence `.zip`**, **SVG** (no background; per-cell ANSI background rectangles stay), **WebM with alpha** (VP9/VP8; the button appears only with the option on and is disabled with an explanation if the browser cannot encode alpha) and **GIF** (1-bit transparency). **MP4 H.264** has no alpha channel and is disabled. Glyphs stay solid (dark ones too); bloom halo and glow become semi-transparent; over black the result matches the normal export. The viewport does not update during a transparent export. See [ADR-011](./adr/ADR-011-export-con-sfondo-trasparente.md).

### 8.1b `Wallpaper`

- **Wallpaper Engine (`.zip`)** and **Lively Wallpaper (`.zip`)** for Windows: ready-to-import bundles with `index.html`, the project file and a preview. If the scene uses external 3D or media assets the HTML bundle does not embed them; use the MP4 for full fidelity.
- **Static 4K / Ultrawide PNG**: native GPU render at the chosen resolution (*Desktop 4K* 3840×2160, *Ultrawide QHD* 3440×1440, *Super Ultrawide* 5120×1440, *Mobile FHD*, *Mobile 4K*, *Phone Lockscreen* 1290×2796).
- **Mobile 9:16 seamless-loop MP4**: vertical 1080×1920 video with a harmonic seamless loop, for Android / iOS live wallpapers and Reels. Details in [ADR-019](./adr/ADR-019-wallpaper-studio-e-export-wallpaper-engine-lively.md).

### 8.2 `ANSI 24-Bit (.ans / .sh)`

Choose the grid (`Cols × Rows`, default `100×40`), background colour, duration and FPS. `.ans` is a single TrueColor frame (`cat file.ans`); `.sh` is a self-contained POSIX/Bash animation (`chmod +x anim.sh && ./anim.sh`) that hides the cursor, loops, and restores the terminal on `Ctrl+C`.

### 8.3 `<glyph-embed>`, `React (.jsx)`, `HTML`

All three generate dependency-free production code with full 5-layer support and three **Web Embed Pro** switches: **Auto-Pause Offscreen** (`IntersectionObserver`), **Scroll-Reactive** (scroll drives phase and orbit) and **Hover Boost** (speed, intensity and bloom on pointer hover). For React, Next.js, Framer, Webflow, Wix or WordPress you can also use the compiled [`@glyphart/player`](../packages/player/README.md) (about 11 kB gzip; not yet published to npm): the `<glyph-player>` web component, a React wrapper (`@glyphart/player/react`), a Framer component and a classic `<script>` build. Paste the `#preset=` link copied from the Export Center into the player's `preset` attribute. Step-by-step guide: [Embed in your site](./EMBED.md) (until the package is on npm, follow the "now" path in that guide).

### 8.4 `Progetto .glyph / JSON` and share link

- **Save `.glyph`** (`Cmd/Ctrl + S`): one JSON file (`format: "glyphart-project"`, `version: "5.0"`) with the whole `StudioConfig` (scene, style, palette, VFX, GLSL, layers, active sculpture), all custom 3D objects, the timeline (keyframes, track masks, Bézier curves, duration), all Paint Pro frames and layers, and the Node Graph (nodes, links, LFOs). Older files with `format: "glyphforge-project"` still open.
- **Open**: from this tab or by dropping the file on the window.
- **Copy share link** (`#preset=...`): the configuration encoded in the URL fragment. A shared link never auto-compiles custom GLSL: you must confirm.
- **Remix attribution** (`remixOf`, optional): projects born from a gallery remix carry `{ source: "template" | "gallery" | "file", id, name }`. Files without it stay valid; older readers ignore it.

#### Multi-scene projects and variables (`Inspector → Project`, `.glyph` v7)
- **Scenes**: *Add scene* copies the open scene; each scene has its own configuration, timeline and 3D objects. Click a scene to open it: the edits of the one you leave stay in the project. Paint Pro and the Node Graph are shared by the whole project. When you switch scene, the undo/redo history starts again from zero.
- **Reorder scenes**: each scene has *Move up* / *Move down* arrow buttons, or press `Alt + Arrow Up` / `Alt + Arrow Down` while focus is on the scene name. The order of the list is the order of the sequence; the open scene stays open and each scene keeps its own transition to the next one (the last scene's has no effect). Reordering does not enter the undo/redo history. A screen-reader message announces the new position.
- **Transitions**: per scene, choose how it goes to the next one (*Cut* or *Fade*, 0 to 10 s); the *Sequence* strip shows the total length and the fades. During a fade the incoming scene is held on its first frame, then it starts.
- **Play the sequence**: *Play sequence* shows every scene one after another in the preview, once. Any edit stops it and the preview goes back to the open scene.
- **Export the sequence**: *Export*, media tab, *Whole sequence* checkbox, then MP4, GIF, WebM alpha (with a transparent background) or PNG ZIP. The file has the aspect ratio of the open scene. Limits: 10 minutes and 18,000 frames for MP4, 9,000 for WebM, 1,800 for GIF and ZIP. A 3D model loaded from a file shows in every 3D scene. GLSL Lab sliders moved but not written into the code apply to the open scene only. ANSI, wallpapers and the API export only the open scene.
- **Project variables**: numbers, colors or texts shared by every scene (name: letters, digits and `_`, max 32). In each scene you can link a variable to **several fields** of the same type (e.g. `bloom` and `glow`): choose *Add a field...* under the variable and use the **X** next to a field to unlink it. A field follows one variable: linking it to another variable moves it there (the list entry says so). Changing the value updates every linked field of every scene that uses them.
- **Publish one scene**: the download icon next to a scene saves only that scene as a classic `.glyph` (v5, variables applied), readable by any Studio version and the CLI. The **Gallery** also saves only the open scene (as `.glyph` v5): the *Save to gallery* dialog warns you when the project has several scenes. Use *Save .glyph project* to keep the whole project.
- **Format**: while the project has one scene and no variables, *Save .glyph* writes the usual v5. With more scenes or a variable it writes `format: "glyphart-multiscene"`, `version: "7.0"`. An older Studio refuses that file with "Unrecognised format" and leaves the open project untouched: to share with someone on an older version, export the scenes one by one.

---

## 9. Keyboard shortcuts & quick troubleshooting

### Shortcuts

| Shortcut | Context | Action |
| :--- | :--- | :--- |
| `Cmd/Ctrl + K` | Everywhere | Command Palette |
| `Cmd/Ctrl + S` | Everywhere | Save `.glyph` project |
| `Cmd/Ctrl + E` | Everywhere | Export Center |
| `1` `2` `3` `4` | Studio / Node Graph | Switch workspace (3D Studio, Node Graph, Paint Pro, GLSL Lab) |
| `A` | Studio / Node Graph | Asset Library |
| `T` | Studio / Node Graph | Template gallery |
| `G` | Studio / Node Graph | Personal gallery (save, remix, share) |
| `H` | Studio / Node Graph | Zen mode |
| `Space` | 3D Studio | Play / pause |
| `Cmd/Ctrl + Z` | Studio / Paint | Undo |
| `Cmd/Ctrl + Shift + Z` or `Ctrl + Y` | Studio / Paint | Redo |
| `Alt + Arrow Up / Down` | Inspector → Project, on a scene | Move the scene in the sequence |
| Drag canvas | 3D Studio | Orbit camera (or move the gizmo) |
| Double-click canvas | 3D Studio | Reset camera |
| Double-click slider label | Inspector | Reset slider |
| `B` `X` `L` `R` `C` `G` `I` `T` `E` | Paint Pro | Brush, Smart Box, Line, Rect, Circle, Fill, Picker, Text, Eraser |
| `Ctrl/Cmd + Enter` | GLSL Lab | Compile now |
| `Tab` | GLSL Lab | Insert 2 spaces |
| `Esc` | Modals | Close the active dialog |

Single-letter shortcuts are suspended while you type in a field, while a dialog or menu has focus, and inside Paint Pro and GLSL Lab (the `Cmd/Ctrl + K/S/E` combinations always work).

### Troubleshooting

| Problem | Likely cause | Fix |
| :--- | :--- | :--- |
| MP4 export unavailable | The browser has no WebCodecs `VideoEncoder` for H.264 (for example Firefox, or an insecure HTTP page) | Use current Chrome/Edge/Safari on `https://` or `localhost`, or use WebM live recording, GIF or PNG ZIP |
| Model from a URL is blocked | The remote server sends no CORS header | Download the `.glb` and drop it on the window |
| WebMIDI not detected | Needs a Chromium browser and `https://` or `localhost` | Check the MIDI permission in the address bar and replug the controller |
| GLSL compile error | GLSL ES 3.00 syntax (`texture()`, `uint`, `while`, `round()`) | Use `texture2D()`, constant-bound `for` loops, `pow(max(x, 0.0), y)` and a `mainImage` entry point |
| Webcam silhouette is inaccurate | Background or lighting changed | Press **Ricalibra Sfondo** with the frame empty, adjust **Sensibilità** |
| Low FPS with 5 layers + bloom + 4K | Many framebuffer passes on an integrated or battery-throttled GPU | Raise `Cell Size` (10-12 px), disable unused layers, use **Solo (`S`)** while working |
| Canvas frozen or black after a GPU reset (`contextlost`) | System sleep or a driver restart. Both the main engine and the 3D (three.js) renderer restore their context on their own. While the 3D context is lost the 3D layer is paused (the live preview keeps the last good frame) and exports, timeline bakes and captures fail with `3D context lost: cannot render the 3D scene.` instead of producing black frames: retry the export after the restore (the engine waits up to 3 s). If the 3D layer does not come back (state `failed`), it stays off until the page is reloaded | Reload the page and restore the autosave banner, or save first with `Cmd/Ctrl + S` |
| The page looks stale after an update | Cached offline copy | Accept the "Nuova versione disponibile" toast, or open the app once with `?sw=off` |

---

## 10. Accessibility (keyboard, screen reader, reduced motion, high contrast)

GlyphArt Studio can be used **with the keyboard alone** and with a screen reader. Automated checks in CI: axe-core on 21 views and states (empty baseline), keyboard-only E2E tests of the main workflows, ARIA snapshots and OS preference emulation. Tests with real NVDA and TalkBack are still to be done (item G of `LOCAL_ACTIONS.md`).

### Keyboard

| Where | How |
| :--- | :--- |
| Everywhere | `Tab` / `Shift + Tab` move between controls; the first `Tab` shows "Vai al contenuto principale" (skip link). Focus rings are always visible. |
| Dialogs (Templates, Assets, Copilot, Command Palette, Export) | Focus stays inside the dialog, `Esc` closes it and focus returns to the button that opened it. |
| Tabs (Inspector, Export Center, Copilot) | One tab stop; `Left` / `Right` change tab, `Home` / `End` jump to the first / last. |
| Command Palette | Type, `Up` / `Down` move through the results (the reader announces the active one), `Enter` runs it. |
| Sliders | `Left` / `Right` (or `Up` / `Down`) change the value; the reader also says the unit (e.g. "8px"). |
| Timeline | `Tab` to a keyframe marker: `Enter` selects it, `Left` / `Right` move it by 0.1 s (`Shift`: 1 s), `Delete` removes it. The "Aggiungi keyframe" button adds one at the current time. |
| 3D builder | Select the object from the list with `Enter`; Pos / Rot / Scale are keyboard-operable sliders. |
| Paint Pro | The "Strumenti di disegno" toolbar is a single tab stop (`Left` / `Right` change tool, or the letters `B X L R C G I T E`). Reach the canvas with `Tab`: **arrow keys** move the cursor (`Shift`: 5 cells), **`Space` or `Enter`** lower the pen (start a stroke, or anchor a shape) and lift it (commit), `Esc` lifts the pen. Fill, Picker and Text act immediately on `Space` / `Enter`; with the text cursor active you type directly. `Ctrl + Z` undoes a whole stroke. |

### Screen reader

- Two-state buttons (panels, styles, symmetry, grid, zoom, mute...) expose "pressed / not pressed"; tabs expose "selected".
- **3D canvas**: it has an always up-to-date description (scene, style, palette, effects, animation state). The **"Descrivi la scena"** button (revealed by keyboard focus, right after the viewport) opens a region with the description and the **current frame as ASCII text** (the same capture as the `.TXT` export).
- **Announcements**: informational messages are polite (`status`); errors (webcam, 3D model, SVG, font, encoder, GLSL compile, export) are immediate (`alert`). Export announces start, 25 / 50 / 75 %, completion or cancellation and keeps focus inside the dialog.
- Document language: `lang="it"`, defined in a single place (`src/i18n/locale.ts`).

### Reduced motion and high contrast

- With "Reduce motion" enabled in the operating system, UI animations are removed and **the canvas starts paused**; it stays under your control (`Space` or the Play button start it).
- In Windows **High Contrast** (forced colours) controls, borders, the focus ring, pressed / selected states, sliders and dialogs use system colours; colour swatches keep their colours.

### Known limits

- The per-axis 3D gizmo (move / rotate / scale an object) is still pointer-only: objects and poses can be adjusted with the sliders.
- **Keyboard orbit**: `Tab` focuses the 3D canvas (visible sky-blue ring; the screen reader reads its name, description and instructions). **Arrow keys** orbit the camera (`Shift`: triple steps), **`+` / `-`** or **`Page Up` / `Page Down`** zoom (same value as the "Scale / 3D zoom" slider), **`Home`** resets view and zoom. Every action is announced (yaw, pitch, zoom). Keys only act while the canvas itself has focus, never in text fields, the command palette or with `Ctrl` / `Alt`. With reduced motion the view changes at once, without the animated easing.
- The ASCII text of the frame is a raw description: for a screen reader the prose summary is more useful than the frame.
- No tests with real screen readers have been run yet.
