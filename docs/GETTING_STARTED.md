# Getting started with GlyphArt Studio

GlyphArt Studio turns 3D scenes, shaders, images, video, webcam and hand-drawn frames into animated text art (ASCII, Halftone, Pixel, Atkinson dither or Braille) on your GPU, entirely in the browser. Nothing is uploaded: there is no backend and no telemetry.

## 1. Open the studio

- **Hosted**: <https://andreafinazziinfo.github.io/glyphart-studio/>
- **Locally** (needs Node.js 22 or newer):

  ```bash
  git clone https://github.com/andreafinazziinfo/glyphart-studio.git
  cd glyphart-studio
  npm ci
  npm run dev        # http://localhost:5173
  ```

- **Single file**: `npm run build:single` writes a self-contained `dist/index.html` that you can open from disk (it never registers the offline service worker).

A browser with **WebGL2** is recommended; the engine falls back to WebGL1 automatically. MP4 export needs WebCodecs H.264 (current Chrome, Edge and Safari); GIF, PNG ZIP, ANSI and WebM recording work everywhere WebGL does. WebMIDI needs a Chromium-based browser.

### Interface language

The application UI is available in **English** and **Italian**. It follows your browser language on first launch (Italian browsers get Italian, every other browser English); switch it with the language selector in the top bar, the "More actions" menu on narrow screens or the command palette (search `language`). The choice is remembered in the browser. Some documentation still quotes the Italian label of a control (for example `Esporta` = Export, `Scena` / `Stile` / `Colori` = Scene / Style / Colors tabs). The offline AI Copilot understands prompts in both Italian and English.

## 2. Your first animation (two minutes)

1. Press **`T`** to open the **Templates** gallery (60 live previews), pick one and click **Remixa nello Studio** (remix in the studio). Every parameter stays editable.
2. Press **`A`** to open the **3D Asset Library** and click a sculpture (for example the wolf), or drag a `.glb`, `.vrm`, `.svg`, image, video or audio file anywhere onto the window.
3. In the right **Inspector** try the `Stile` tab (twelve render styles), `Colori` (palettes) and `VFX` (bloom, trails, glitch...).
4. Press **`Space`** to pause or play, drag the viewport to orbit, double-click it to reset the camera, **`H`** for Zen mode.
5. Press **`Cmd/Ctrl + K`** to search every action from the keyboard.

## 3. Export

Press **`Cmd/Ctrl + E`** (the **Esporta** button) to open the Export Center:

| Tab | Output |
| :--- | :--- |
| `MP4 / GIF / ZIP / PNG` | Frame-accurate H.264 MP4 (with muxed audio when you loaded a track), animated GIF, PNG sequence `.zip`, live WebM recording, PNG / SVG / TXT stills |
| `ANSI 24-Bit (.ans / .sh)` | TrueColor terminal art, or a self-playing Bash animation |
| `<glyph-embed>` | Drop-in HTML snippet for any site |
| `React (.jsx)` | A `<GlyphArtCanvas />` component |
| `HTML` | A standalone single-file page |
| `Progetto .glyph / JSON` | Save the whole project, or copy a `#preset=...` share link |

For a clean loop enable **Seamless Loop** in the `Scena` tab before exporting a GIF or MP4. The first MP4/GIF export downloads its encoder on demand, so it can pause briefly the first time.

## 4. Save, share and recover

- **`Cmd/Ctrl + S`** saves a `.glyph` project file (scene, layers, 3D objects, timeline, Paint Pro frames, Node Graph). With several scenes (`Progetto` tab in the Inspector) the file is a multi-scene `.glyph` v7. Open it again from the `Progetto .glyph / JSON` tab or by dropping it on the window.
- **Share links** (`#preset=...`) carry the configuration in the URL fragment, so it is never sent to a server. A shared link never auto-runs a custom shader: you are asked to click first.
- **Autosave**: the session is snapshotted to your browser's IndexedDB (nothing leaves the device). After a crash or an accidental close, a banner offers a one-click recovery.

## 5. Install as an app and work offline

The production site is a Progressive Web App. Use **Install** / **Installa come app** in the browser menu. After the first visit the shell and its assets are cached (network-first for the page, cache-first for hashed assets), so the studio, the 16 procedural sculptures and the offline AI Copilot keep working without a connection. When a new version is available a "Nuova versione disponibile" toast offers a reload. Opening the app with `?sw=off` unregisters the service worker and clears its caches (useful if something looks stale). 3D models loaded from the online catalog or a URL, and a bring-your-own-key LLM endpoint, naturally still need the network.

## 6. What goes over the network

Only things you start yourself: loading a model from the online `.glb` catalog or a URL you type, and the optional AI Copilot BYOK mode (an OpenAI-compatible endpoint or a local Ollama server), which sends your prompt when you press send. The API key stays in memory only (it is not saved; re-enter it after a reload).

## 7. Next steps

- [User Manual](./USER_MANUAL.en.md): every workspace and panel in depth.
- [Automation API Reference](./AUTOMATION_API.md): drive the studio from scripts, Playwright, or an AI agent (Claude Desktop, Cursor, Windsurf, Antigravity) through MCP.
- [Headless render](./HEADLESS_RENDER.md): render a `.glyph` to video from the command line (`npm run render`).
- [`@glyphart/player`](../packages/player/README.md): embed finished animations in your own site with a ~17 kB (gzip) web component.
- [Architecture Overview](./ARCHITECTURE.md) and [CONTRIBUTING](../CONTRIBUTING.md) if you want to hack on it.
