# Changelog

All notable changes to this project are documented here.
Format based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versioning follows [Semantic Versioning](https://semver.org/).
The npm packages (`@glyphart/player`, `@glyphart/mcp-bridge`) are tagged separately (`player-vX.Y.Z`, `mcp-bridge-vX.Y.Z`) but track the same major line.

## [Unreleased]

### Added
- Governance: `AGENTS.md`, `CLAUDE.md`, `SECURITY.md`, `CODEOWNERS`, pull request template with Definition of Done per tier, retroactive ADR-001..006, technical debt ledger, runbooks, `LOCAL_ACTIONS.md` and `NEXT_SESSION.md` (Operational Engineering Framework, brownfield adoption).
- CI: CodeQL analysis, Dependabot (npm and GitHub Actions, weekly, grouped minor/patch).
- Release: tag-driven npm publish workflow with OIDC trusted publishing and provenance (`release-npm.yml`).
- npm metadata (`repository`, `homepage`, `bugs`, `publishConfig`) and `LICENSE` in both packages.

### Changed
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
