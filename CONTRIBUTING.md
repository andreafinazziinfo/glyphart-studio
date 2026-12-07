# Contributing to GlyphArt Studio

Thank you for your interest in contributing! Every contribution (new GLSL procedural scenes, VFX passes, 3D rigs, ASCII palettes, export formats, docs or bug fixes) is welcome.

Security problems: do **not** open a public issue, see [SECURITY.md](./SECURITY.md).
Agents and AI assistants: read [AGENTS.md](./AGENTS.md) first.

## Setup

Requires Node.js 22 or newer.

```bash
npm ci
npm run dev
```

## Workflow

1. Open an issue (or pick one) and agree on scope for anything larger than a small fix.
2. Create a branch from `main` (`feat/...`, `fix/...`, `docs/...`, `chore/...`); one logical change per pull request.
3. Use [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:`, `chore:`, `ci:`, `refactor:`, `test:`).
4. Run the quality gate locally, then open a PR; the template carries the Definition of Done.

## Quality checks before opening a pull request

```bash
npm run check       # typecheck + lint (--max-warnings=0) + vitest + production build
npm run build:player   # only if you touched packages/player
npm run test:e2e    # Playwright WebGL smoke suite (needs: npx playwright install chromium)
```

CI runs the same checks on Node 22 and 24, plus the E2E suite and CodeQL.

Set `PLAYWRIGHT_PORT` (default 4173) when several Playwright runs share a machine, so each uses its own preview server.

Golden frames (`e2e/golden/`) compare the ASCII grids of `AsciiWebGLEngine.renderStep` (exact text, fixed seed and simulated clock) and the bytes of the exports against `e2e/golden/baselines/`. After an intentional rendering change, regenerate them with `npm run test:e2e:golden:update` (`UPDATE_GOLDEN=1`), review the baseline diff like any other code, and commit it. Coverage thresholds in `vitest.config.ts` and the axe baseline in `e2e/a11y/baseline.json` are ratchets: raise them when the numbers improve, never lower them to make a PR pass.

## Definition of Done

The pull request template defines three tiers:

- **LIGHT**: docs, config, small reversible changes. `npm run check` green and the diff reread.
- **STANDARD**: features and fixes on persistent code. Tests, E2E for UI/rendering, docs and CHANGELOG updated, ADR if the decision is architectural.
- **CRITICO**: render/export engine, config import, MCP relay, release or security changes. Threat model, rollback plan and a final human review.

Known debt is tracked in [TECHNICAL_DEBT_LEDGER.md](./TECHNICAL_DEBT_LEDGER.md); do not hide new debt, add a row.
Architectural decisions live in [docs/adr/](./docs/adr/).

## Engine and App changes: GitNexus impact analysis

Some files are hot spots (see [AGENTS.md](./AGENTS.md)): `AsciiWebGLEngine.renderStep` (every export path), `mergeStudioConfig` (every import path) and `App.tsx` `updateConfig` (27 callers). For changes touching `src/engine/` or `src/App.tsx`:

```bash
npx gitnexus analyze --index-only      # refresh the local index (never committed)
npx gitnexus impact <symbol>           # before editing
npx gitnexus detect-changes            # before opening the PR
```

Attach both outputs to the PR. GitNexus is licensed PolyForm Noncommercial: use it for personal and open-source work only.

## Shader guidelines

- Keep all fragment shaders **WebGL1 (`GLSL ES 1.00`) compatible**.
- Never pass potentially zero or negative bases to `pow(x, y)` (use `x * x` for squares or `pow(max(x, 0.0001), y)`).
- Keep glyph atlas textures Power-Of-Two (`512x1024`, `256x128`) for universal GPU support.

## Releasing the npm packages

Maintainer only. Bump the version in `packages/<name>/package.json`, merge, then push a tag `player-vX.Y.Z` or `mcp-bridge-vX.Y.Z`. The `release-npm.yml` workflow publishes through npm trusted publishing with provenance. Details in [LOCAL_ACTIONS.md](./LOCAL_ACTIONS.md).

## License

By contributing you agree that your contributions are licensed under the [MIT License](./LICENSE).
