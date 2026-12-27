# Security Policy

## Supported versions

| Version | Supported |
|---------|-----------|
| 6.x     | Yes (security fixes) |
| < 6.0   | No (releases before the GlyphArt rename, see ADR-006) |

This applies to the Studio web app and to the npm packages `@glyphart/player` and `@glyphart/mcp-bridge`.

## Reporting a vulnerability

**Do not open a public issue for security problems.**

Use GitHub private vulnerability reporting: open the repository's **Security** tab, then **Report a vulnerability**
(<https://github.com/andreafinazziinfo/glyphart-studio/security/advisories/new>).

Please include: affected component and version, reproduction steps or proof of concept, expected vs. actual impact.

What to expect (best effort, this is a one-maintainer project):

- acknowledgement within 7 days;
- an assessment and a fix or mitigation plan within 30 days for confirmed issues;
- credit in the advisory and in [CHANGELOG.md](./CHANGELOG.md), unless you prefer to stay anonymous.

## Scope

In scope:

- The Studio web app (everything under `src/`), including `.glyph` project import, `#preset` URL decoding and the `window.__GLYPHART__` RPC surface (and its deprecated `window.__GLYPHFORGE__` alias, see ADR-006) used by the AI Copilot.
- **The MCP bridge and live WebSocket relay** (`packages/mcp-bridge`): authentication of relay clients, loopback binding, origin checks, message validation, command injection through tool arguments, path traversal in the CLI renderer.
- The `@glyphart/player` Web Component (XSS through scene configuration or attributes).
- GitHub Actions workflows and the npm release pipeline (supply-chain issues).
- **Secrets in the browser**: the BYOK LLM API key of the AI Copilot is held in memory only. It is never written to `sessionStorage`, `localStorage`, IndexedDB or the logs, and must be re-entered after a reload (the old `glyphart_copilot_apikey` entry is deleted on load). The endpoint URL and the model name are the only Copilot values kept in `sessionStorage`. Covered by a test in `src/__tests__/AiCopilotDrawer.characterization.test.tsx`.

Out of scope:

- Vulnerabilities that require a malicious browser extension or a compromised local machine.
- Denial of service by loading very large media files into your own browser tab.
- Findings in third-party dependencies with no demonstrable impact on GlyphArt Studio (report those upstream; Dependabot tracks them here).
- Social engineering and physical attacks.

## Supply-chain controls

CI (`.github/workflows/ci.yml`) runs on every push to `main` and on pull requests to **any** base branch (stacked PRs included):

- `npm audit --omit=dev --audit-level=high` blocks on high/critical advisories in production dependencies; a full-tree audit is reported without blocking. `packages/player` and `packages/mcp-bridge` have no lockfile and no dependencies: `scripts/check-package-deps.mjs` fails if either declares one without adding a lockfile, so the audit cannot silently lose coverage.
- Secret scan: gitleaks (binary pinned by version and SHA-256) over the full history; known false positives live in `.gitleaks.toml`, each narrowed by path and pattern.
- SBOM: CycloneDX 1.6 for the app and both packages (`scripts/generate-sbom.mjs`, `@cyclonedx/cyclonedx-npm` pinned and run through `npx`, not a project dependency), uploaded as the `sbom-cyclonedx` artifact on `main` and, at release, as `sbom-<tag>` in `release-npm.yml`.
- Actions are pinned to full SHA; Dependabot covers `/`, `packages/player`, `packages/mcp-bridge` and GitHub Actions.

## Browser hardening (CSP and Trusted Types)

The Studio is served by GitHub Pages, which cannot send HTTP headers, so the Content Security Policy is a `<meta>` in `index.html`:

- `script-src 'self' 'wasm-unsafe-eval'`: no inline scripts, no `eval`; the single-file build allows its one inline bundle by sha256 hash computed at build time.
- No generic `https:` source anywhere (since Piano v9 M8). Remote origins are listed one by one: `https://raw.githubusercontent.com` (online 3D models and, since Piano v9 N2, the read-only community gallery `andreafinazziinfo/glyphart-gallery`, narrowed in code to that repository prefix; `connect-src` + `img-src`; see threat model 3.4.3), the AI providers below (`connect-src`), plus loopback `http`/`ws` for the Live MCP relay and Ollama. The list is kept in `src/security/cspPolicy.ts`; a unit test fails if `index.html` and the list disagree.
- AI providers allowed in `connect-src` (owner decision, 2026-12-08). The Copilot sends an OpenAI-style chat completions request (`POST <endpoint>`, `{ model, messages }`, `Authorization: Bearer <key>`, answer read from `choices[0].message.content`), so the endpoint must be the provider's **OpenAI-compatible** URL:

  | Provider | Allowed origin | Endpoint to paste in the Copilot |
  |----------|----------------|----------------------------------|
  | OpenAI (preset) | `https://api.openai.com` | `https://api.openai.com/v1/chat/completions` |
  | OpenRouter (preset) | `https://openrouter.ai` | `https://openrouter.ai/api/v1/chat/completions` |
  | Anthropic | `https://api.anthropic.com` | `https://api.anthropic.com/v1/chat/completions` (OpenAI SDK compatibility layer) |
  | Google Gemini | `https://generativelanguage.googleapis.com` | `https://generativelanguage.googleapis.com/v1beta/openai/chat/completions` |
  | Groq | `https://api.groq.com` | `https://api.groq.com/openai/v1/chat/completions` |
  | Mistral | `https://api.mistral.ai` | `https://api.mistral.ai/v1/chat/completions` |
  | Together | `https://api.together.xyz` | `https://api.together.xyz/v1/chat/completions` |
  | DeepSeek | `https://api.deepseek.com` | `https://api.deepseek.com/chat/completions` |
  | Ollama / LM Studio / other local servers | loopback `http://localhost:*`, `http://127.0.0.1:*` | e.g. `http://localhost:11434/v1/chat/completions` |

  The CSP allows these origins; whether a provider accepts direct calls from a browser (CORS) is up to the provider. The non-preset providers were not tested live (no API keys in the session that made the change). Any other endpoint (a LAN Ollama host included) is refused by the Copilot before the request, with a message naming the allowed providers (`isLlmEndpointAllowedByCsp`); adding a host needs `index.html` + `src/security/cspPolicy.ts` (TD-046).

  **Decision 2026-12-27 (TD-046):** the host list stays fixed. A user-configurable list would loosen the CSP for every visitor. To reach a self-hosted LLM on another machine of your LAN, bring it to loopback instead: an SSH port-forward (`ssh -L 11434:otherhost:11434 user@otherhost`, then use `http://localhost:11434/v1/chat/completions`) or a local reverse proxy listening on `127.0.0.1`. Loopback is already allowed; the remote host is never added to the CSP. Note that the server must still accept the browser's CORS request (for Ollama, set `OLLAMA_ORIGINS` to the Studio origin).
- `style-src 'self'` (since Piano v10 Q9, TD-045 closed): no `'unsafe-inline'` for styles either. The Node Graph theme is a stylesheet (`src/components/nodegraph/nodeGraph.css`); React `style` props and `element.style` writes use the CSSOM, which CSP does not govern. The single-file build allows its inlined CSS by sha256 hash. `csp_policy.test.ts` fails if `'unsafe-inline'` or `'unsafe-hashes'` returns to any script or style directive.
- Trusted Types are **enforced** (since Piano v10 Q9): `require-trusted-types-for 'script'; trusted-types default glyphart-sw`. Only two policies may exist: `glyphart-sw` (service worker, same-origin `sw.js` only) and `default`, which accepts worker script URLs of the page's own origin and `blob:` URLs, and HTML **only** for the inert `DOMParser.parseFromString` sink used by three's SVGLoader (SVG extrude); `innerHTML`, `srcdoc`, `document.write` and script text stay blocked. Verified by the whole E2E suite under the report-only probe (zero app violations) and by `e2e/csp-trusted-types.spec.ts`. The single-file build (opened from `file://`, origin `null`) ships without the Trusted Types directives. Decision record: `docs/adr/ADR-021-csp-senza-unsafe-inline-e-trusted-types-applicati.md`.

Limits of a `<meta>` CSP: no `frame-ancestors` (clickjacking), no violation reporting, no report-only mode, so a Trusted Types sink added by a future dependency would fail for users without a report (re-run the probe, `GLYPHART_CSP_REPORT_FILE` in `vite.config.ts`, on dependency updates). Moving to a host that sends headers, or a proxy in front of Pages (owner action, `LOCAL_ACTIONS.md` L), would lift them. Details and residual risks: [docs/security/THREAT_MODEL.md](./docs/security/THREAT_MODEL.md).

## Reviews

| Component | Review | Status |
|-----------|--------|--------|
| Live MCP relay (`packages/mcp-bridge/live-relay.mjs`) | Independent human review with [docs/security/RELAY_REVIEW.md](./docs/security/RELAY_REVIEW.md) | **Pending** (requested 2026-12-08, Piano v9 M8). Automated coverage: `security_relay.test.ts`, `relay_idempotency.test.ts`, E2E `security.spec.ts` |

The relay declares the retry semantics of each RPC method and de-duplicates mutating calls by `requestId`: see the idempotency section of [docs/AUTOMATION_API.md](./docs/AUTOMATION_API.md).

## Safe harbour

Good-faith research that respects the scope above and avoids privacy violations and service disruption will not be pursued legally.
