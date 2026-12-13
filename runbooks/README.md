# Runbook — Indice scenari

Runbook operativi di GlyphArt Studio (formato del Operational Engineering Framework, `3_OPERATIONS` Area A). Progetto one-person: TTD/TTR sono obiettivi best effort.

## Matrice severita

| Livello | Definizione | TTD target | TTR target | Esempio |
|---------|-------------|------------|------------|---------|
| **P1** | Compromissione di sicurezza o dati utente a rischio | <= 1 giorno | <= 24 h | Relay MCP compromesso, pacchetto npm malevolo |
| **P2** | App pubblica rotta, workaround esiste | <= 1 giorno | <= 48 h | Deploy Pages rotto, regressione WebGL |
| **P3** | Impatto limitato | best effort | best effort | Bug visivo su un solo browser |

| Scenario | Severita tipica | File |
|----------|-----------------|------|
| Relay MCP compromesso o anomalo | P1 | [relay-mcp-compromesso.md](./relay-mcp-compromesso.md) |
| Deploy GitHub Pages rotto / rollback | P2 | [deploy-pages-rollback.md](./deploy-pages-rollback.md) |
| Regressione WebGL dopo bump (three.js / Chromium) | P2 | [regressione-webgl-dopo-bump.md](./regressione-webgl-dopo-bump.md) |

## Post-mortem

| Data | Incidente | File |
|------|-----------|------|
| 2026-12-07 | PR impilate unite in branch intermedi (#6-#9, recupero #10/#11) | [post-mortem-2026-12-07-pr-impilate.md](./post-mortem-2026-12-07-pr-impilate.md) |

Formato: [POST_MORTEM_TEMPLATE](https://github.com/andreafinazziinfo/operational-engineering-framework/blob/main/POST_MORTEM_TEMPLATE.md), entro 48 h da ogni P1/P2.

Segnalazioni di sicurezza esterne: [SECURITY.md](../SECURITY.md). Dopo ogni P1/P2 scrivi un post-mortem breve e, se serve, una voce in [TECHNICAL_DEBT_LEDGER.md](../TECHNICAL_DEBT_LEDGER.md).

## Pre-mortem

Scenari di guasto ipotizzati per modulo (motore/export, import, relay) e relativa copertura: [docs/premortem/](../docs/premortem/README.md). Dopo un incidente confrontali con il post-mortem.
