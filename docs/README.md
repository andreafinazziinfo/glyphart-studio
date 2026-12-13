# GlyphArt Studio documentation

Public-facing documentation is written in **English**. Owner and governance documents (handover, technical-debt ledger, ADRs, audits, runbooks, local actions) are written in **Italian**, as required by [AGENTS.md](../AGENTS.md). Code comments, commit messages and technical error messages are in English; the application UI is available in English and Italian (see [Getting Started](./GETTING_STARTED.md#interface-language)).

## For users

| Document | Language | What it covers |
| :--- | :---: | :--- |
| [Project README](../README.md) | EN | What GlyphArt Studio is, feature tour, quick start, keyboard shortcuts |
| [Getting Started](./GETTING_STARTED.md) | EN | Open the studio, first animation, export, offline install, where your data lives |
| [User Manual](./USER_MANUAL.en.md) | EN | Complete guide to the four workspaces, assets, audio/MIDI/webcam, timeline, exports, shortcuts, troubleshooting |
| [Manuale Utente](./USER_MANUAL.md) | IT | Italian original of the User Manual |

## For integrators and AI agents

| Document | Language | What it covers |
| :--- | :---: | :--- |
| [Automation API Reference](./AUTOMATION_API.md) | EN | `window.__GLYPHART__`, `postMessage` RPC, the 13 MCP tools and 4 resources, the live relay, the CLI renderer |
| [AI Agent Guide](./AI_AGENT_GUIDE.md) | EN | Client setup, recipes and a runnable Playwright script |
| [`public/llms.txt`](../public/llms.txt) | EN | Machine-readable capability index for LLMs |
| [Embed in your site](./EMBED.md) | EN | `<glyph-player>` in React / Next.js, Framer, Webflow, Wix, WordPress: preset link to attributes, the CLI, CSP notes |
| [`@glyphart/player`](../packages/player/README.md) | EN | Embeddable `<glyph-player>` Web Component and `mountGlyphPlayer()` API |
| [`@glyphart/mcp-bridge`](../packages/mcp-bridge/README.md) | EN | MCP stdio server, live relay and CLI renderer |

The npm packages are **not published yet** (pending an owner action tracked in [LOCAL_ACTIONS.md](../LOCAL_ACTIONS.md)); both READMEs explain how to use them from a clone of this repository meanwhile.

## For contributors

| Document | Language | What it covers |
| :--- | :---: | :--- |
| [CONTRIBUTING](../CONTRIBUTING.md) | EN | Setup, workflow, quality gate, golden frames, shader rules, releases |
| [Architecture Overview](./ARCHITECTURE.md) | EN | Render pipeline, state slices, lazy chunks, project format, security model |
| [SECURITY](../SECURITY.md) | EN | Supported versions, how to report a vulnerability, scope |
| [Threat model](./security/THREAT_MODEL.md) | EN | STRIDE analysis of the relay, `postMessage` bridge, untrusted documents and exporters |
| [CHANGELOG](../CHANGELOG.md) | EN | Release notes |

## Owner and governance documents (Italian)

| Document | What it covers |
| :--- | :--- |
| [AGENTS.md](../AGENTS.md) / [CLAUDE.md](../CLAUDE.md) | Rules for AI agents working on the repository, hot spots, workflow |
| [NEXT_SESSION.md](../NEXT_SESSION.md) | Handover: current state and next steps (overwritten every session) |
| [LOCAL_ACTIONS.md](../LOCAL_ACTIONS.md) | Actions only the owner can perform (GitHub settings, npm, hardware) |
| [TECHNICAL_DEBT_LEDGER.md](../TECHNICAL_DEBT_LEDGER.md) | Known debt, with owner and trigger for each item |
| [docs/adr/](./adr/README.md) | Architecture Decision Records (ADR-001 to ADR-009) |
| [docs/audits/](./audits/README.md) | Historical audits |
| [runbooks/](../runbooks) | Incident runbooks (for example a compromised MCP relay) |

## Keeping the docs honest

`node scripts/check-docs.mjs` (also `npm run check:docs`) checks that every relative link in the Markdown files resolves (including `#anchors`) and that the API reference still lists every RPC method and every MCP tool defined in the code. Run it after editing documentation.
