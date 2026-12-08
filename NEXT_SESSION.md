# Handover — Prossima Sessione

**Ultima sessione**: 2026-12-07 → 2026-12-08 (`main` dopo le PR #12-#35) · **Da sovrascrivere** a fine di ogni sessione (non e un log).

---

## Stato all'8 dicembre 2026

**Audit finale v8: 7,75/10** (`docs/audits/07-audit-finale-v8.md`, PR #35). Andamento verificato: 5,84 (v6, 6 dic) → 6,90 (v7, 7 dic) → **7,75** (v8, 8 dic).

Verificato su `main`: `npm run check` verde, 62 file / **766 test**, copertura righe **69%**; E2E 170 test (in CI tutti verdi, golden compresi); `npm audit` 0/0; budget bundle rispettati (JS iniziale 785/790 kB: margine quasi finito, TD-040).

Il piano v8 e **completato per tutto cio che si puo fare dal cloud**. Fatto nelle PR #12-#34:

| Area | PR | Risultato |
|---|---|---|
| Performance | #14, #19 | JS iniziale 1.945 → 750 kB (oggi 785 con i18n, galleria, a11y); 3D, encoder video e GIF solo su richiesta |
| Test | #15, #20, #27 | motore 0,5% → 88%; caratterizzazione di motore, import config, Paint |
| Architettura | #16, #17, #20, #27, #31 | `renderStep` CC 86 → 16; Paint 4.025 → 149 righe; `App` 52 → 7 `useState`, 0 rirender in riproduzione |
| Affidabilita/sicurezza | #21, #25, #26 | crash da `.glyph` malformati, ripristino contesto 3D, nessun aggiornamento perso tra chiamate API |
| CI/supply chain | #24, #30 | `npm audit`, gitleaks, SBOM, CI anche sulle PR impilate, golden indipendenti |
| Funzioni | #29, #33, #34 | export trasparenti (PNG, ZIP, SVG, WebM alpha, GIF), galleria con remix, interfaccia inglese/italiano |
| Accessibilita | #32 | tastiera completa (Paint compreso), screen reader, riduci movimento, colori forzati, 21 scenari axe |
| Documentazione | #23, #28 | docs in inglese, API di automazione, superfici pubbliche corrette |

## Cosa resta solo a te (`LOCAL_ACTIONS.md`)

- Voce 0: cancellare i 33 branch gia uniti e attivare "Automatically delete head branches".
- Voci 1-6: scope npm `glyphart`, token, environment, bootstrap, Trusted Publisher, prima release (da sole circa +0,15 sul voto).
- Voce 7 e F: protezione/ruleset di `main` con i check obbligatori (CI, E2E, Supply chain, Secret scan), secret scanning.
- Voci A-D, G, H: prove su hardware reale (relay MCP con Claude Desktop, webcam/MIDI, GPU reale, screen reader NVDA/TalkBack, lingua).

## Lezioni

- Agenti in parallelo: `PLAYWRIGHT_PORT` diverso per worktree; mai `pkill -f playwright`.
- Numeri di ADR e TD: con piu agenti in parallelo collidono. Prima di unire, controllare `docs/adr/` e il ledger su `origin/main` e rinumerare.
- Golden frame: fa fede la CI (TD-022); in locale `GOLDEN_LOCAL_TOLERANT=1`.
- I test di caratterizzazione non si aggiornano mai con `vitest -u` durante un refactor.
- Dalla sessione cloud: `gh pr create` non funziona (GraphQL bloccato), usare `gh api .../pulls`; il merge via API funziona, la cancellazione dei branch no.
- Se GitHub Actions resta in coda, non unire: aspettare.
- Il limite di utilizzo ferma i sub-agent: riprenderli con un messaggio dopo il reset.
- Le PR CRITICO sono state unite senza review umana registrata (rilievo dell'audit v8, Governance): con M3 serve una review dell'owner o di un secondo agente registrata su GitHub.

## Prossimi passi: Piano v9 (`docs/audits/07-audit-finale-v8.md` §8)

1. **M1 + M3** (soprattutto owner): pubblicazione npm + prima release; ruleset su `main`, review registrata per le PR CRITICO, template PR allineato alla DoD del framework, post-mortem delle PR impilate. Circa +0,25.
2. **M4** (STANDARD): test dove la copertura e bassa (webcam 1%, audio 25%, 3D 41%, exporter, IndexedDB della galleria).
3. **M2** (CRITICO, Opus): `App` fase 4, handler in hook per dominio (< 900 righe, CC <= 20, fan-out <= 15).
4. **M5** (STANDARD): funzioni sopra CC 30 (`ExportModal` 62, planner Copilot 61), ratchet globale, `NodeGraphEditor` (2.983 righe).
5. **M6, M8, M9, M7, M10**: margine bundle, sicurezza residua (CSP, Trusted Types, review relay), accessibilita residua, maturita livello 4 (SLO, drill, post-mortem), allineamento docs (`AI_AGENT_GUIDE` 5.6.0).
6. Prodotto: **N1** embed per site builder (dopo M1), **N2** galleria condivisa, **N3** import `.ans`/`.xp`, **N4** export video da API/MCP, **N5** stimatore di prestazioni.

Stima dell'audit: circa 8,4 con M1-M5, circa 8,7 con tutto il piano.

## Prompt per la prossima chat cloud (copia e incolla)

```text
Lavoriamo sulla mia repo GitHub andreafinazziinfo/glyphart-studio (studio ASCII/3D nel browser).
Riprendi da dove si e fermata la sessione precedente.
Prima di tutto:
1. Clona la repo e leggi AGENTS.md, NEXT_SESSION.md, LOCAL_ACTIONS.md, TECHNICAL_DEBT_LEDGER.md,
   docs/adr/README.md e docs/audits/07-audit-finale-v8.md (sezione 8, Piano v9).
2. Verifica lo stato reale su GitHub (non fidarti dei file): PR aperte e unite (usa gh api, GraphQL e bloccato),
   esito CI su main, branch ancora esistenti, release, se @glyphart/player e @glyphart/mcp-bridge sono su npm,
   quali voci di LOCAL_ACTIONS.md risultano fatte. Dimmi in poche righe cosa e cambiato.
Come lavorare (mie preferenze):
- Cio che si puo fare solo in locale o dalle impostazioni GitHub/npm va in LOCAL_ACTIONS.md, con i passi dal telefono prima.
- Lancia sub-agent Sonnet (Opus per i lavori CRITICO) con il framework operativo e GitNexus, una PR dedicata per
  blocco, ognuno nel suo worktree con un PLAYWRIGHT_PORT diverso; controllo finale tuo (rilancia npm run check,
  leggi i diff). Puoi unire tu le PR quando la CI e tutta verde; mai push su main.
- Documentazione per me in italiano, codice e commit in inglese.
Cosa fare: il Piano v9 nell'ordine della sezione 8.3 (M4, M2, M5, M6, M8, M9, M7, M10, poi N1-N5),
poi un nuovo audit con lo stesso metodo e aggiorna NEXT_SESSION.md, ledger e LOCAL_ACTIONS.md.
```
