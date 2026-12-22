# Headless render from the command line

Render a `.glyph` project to **WebM with alpha**, **MP4** or a **ZIP of PNG frames** without opening the Studio, for scripts and CI. Decision record: [ADR-028](./adr/ADR-028-render-headless-da-riga-di-comando.md).

```bash
npm ci && npm run build                      # the CLI serves dist/ on 127.0.0.1
npx playwright install chromium              # once
npm run render -- render examples/headless/ribbons-loop.glyph -o out.webm
npm run render -- scene.glyph -o out.mp4 --channel chrome      # MP4 needs Google Chrome
npm run render -- scene.glyph -o frames.zip --duration 1 --fps 12
```

(`node scripts/glyphart-render.mjs ...` is the same command; the `render` word is optional.)

## How it works

The script starts a real browser with Playwright, opens the **built Studio served on `127.0.0.1`** (or `--studio-url`, loopback only), imports the file with `window.__GLYPHART__.loadGlyphProject` (the same validation as dropping the file on the Studio) and calls the API 5.7.0 export (`exportMp4`, `exportWebmAlpha`, `exportPngSequence`), i.e. the Export Center pipeline with the timeline baked. The live relay is not used.

**Multi-scene projects (`.glyph` v7).** Only the scene that was open when the file was saved is rendered; the command says so on stderr. To get the whole sequence in one file, use the Export Center (*Whole sequence*). To render another scene, export it from the *Project* tab as a `.glyph` v5.

**Network.** The browser gets a dead proxy for every address except the Studio's own host and port, other local ports included. This blocks HTTP(S) requests and WebSockets from the page and from Workers, and redirects to another origin. So a remote model referenced by a project is not downloaded. It is not a sandbox: WebRTC (UDP) does not go through an HTTP proxy, and the browser itself runs with your user's rights. The Studio build is trusted code and a `.glyph` runs no JavaScript.

**Files.** The input, output and `--frame-hashes` paths must be three different files (symlinks and hard links are resolved), and the output folders must exist. Both are checked before the browser starts (exit 1).

Playwright is a **dev tool, loaded only when the command runs**. It is not a dependency of `@glyphart/mcp-bridge` (still zero dependencies) nor of `@glyphart/player`. The existing `glyphart-render` bin of the MCP bridge (`cli-render.mjs`: ANSI, SVG, HTML, URL, JSON without a browser) is unchanged.

## Options

| Option | Meaning |
|--------|---------|
| `-o, --output <file>` | Output file. `.webm` = WebM alpha, `.mp4` = MP4, `.zip` = PNG sequence |
| `-f, --format <fmt>` | `mp4`, `webm-alpha` or `png-sequence` (overrides the extension) |
| `-d, --duration <sec>` | 0.5-20, default 2 |
| `--fps <n>` | integer 1-60, default 24; duration x fps <= 600 frames |
| `--frame-hashes <file>` | Also write the SHA-256 of each frame's RGBA pixels (JSON) |
| `--channel <name>` | Browser channel, e.g. `chrome` (required for MP4 with Playwright's Chromium) |
| `--studio-dir <dir>` | Built Studio to serve (default `dist/`) |
| `--studio-url <url>` | Already running Studio, `localhost` / `127.0.0.1` / `[::1]` only |
| `--width`, `--height` | Page size, default 1280x720; the export size follows the canvas |
| `--timeout <sec>` | Overall limit for the whole command, default 300. With `--frame-hashes` the frames are drawn twice: raise it for long renders on a slow machine. The Studio also stops each export after about 170 s |

On success one JSON line goes to stdout (`{ ok, output, format, bytes, frames, ... }`); messages go to stderr.

**Exit codes**: `0` ok, `1` usage (bad option or path, remote URL, Studio not reachable, no build), `2` the Studio refused the `.glyph`, `3` browser or encoder unavailable (Playwright missing, no H.264), `4` render failed.

## MP4

Playwright's bundled Chromium is normally built **without an H.264 encoder**. The script checks before rendering and exits with code 3 and a hint. Install Google Chrome and pass `--channel chrome` (on GitHub's `ubuntu-latest` runners Chrome is preinstalled). WebM alpha and PNG sequences work with the bundled Chromium.

## Reproducibility

Each export runs in a fresh page with a fixed viewport, UTC, `en-US`, no service worker, a paused virtual clock and no live preview frame (the page reports itself hidden, so the engine's background pause skips the preview). Two renders of the same file with the same build and browser give the **same frame hashes**. Compare `--frame-hashes` output, not the video bytes: video encoders may write different bytes for identical frames. The hashes come from the lossless PNG frames of the same request (same alpha mode as the output), rendered from the same starting state.

## GitHub Actions

`.github/workflows/headless-render.yml` is a **manual** workflow (Actions -> *Headless render (manual)* -> *Run workflow*): choose a `.glyph` path in the repository, the format, duration and fps. It renders twice, fails if the frame hashes differ, and uploads the files and hashes as an artifact. It never runs on push or pull requests. To use it in another repository, copy the file and the `scripts/glyphart-render.mjs` + `scripts/headless-render/` folder, or check out this repository in a step.
