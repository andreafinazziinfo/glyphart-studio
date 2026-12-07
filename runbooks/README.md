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

Segnalazioni di sicurezza esterne: [SECURITY.md](../SECURITY.md). Dopo ogni P1/P2 scrivi un post-mortem breve e, se serve, una voce in [TECHNICAL_DEBT_LEDGER.md](../TECHNICAL_DEBT_LEDGER.md).
