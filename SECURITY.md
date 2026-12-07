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

Out of scope:

- Vulnerabilities that require a malicious browser extension or a compromised local machine.
- Denial of service by loading very large media files into your own browser tab.
- Findings in third-party dependencies with no demonstrable impact on GlyphArt Studio (report those upstream; Dependabot tracks them here).
- Social engineering and physical attacks.

## Safe harbour

Good-faith research that respects the scope above and avoids privacy violations and service disruption will not be pursued legally.
