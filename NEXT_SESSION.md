# Handover — Prossima Sessione

**Ultima sessione**: 2026-12-14 (`main` dopo le PR #36-#54 e l'audit v9) · **Da sovrascrivere** a fine di ogni sessione (non e un log).

---

## Stato al 14 dicembre 2026

**Audit finale v9: 8,42/10** (`docs/audits/08-audit-finale-v9.md`). Andamento verificato con lo stesso metodo: 5,84 (6 dic) -> 6,90 (7 dic) -> 7,75 (v8, 8 dic) -> **8,42** (v9, 14 dic).

Misurato su `main`: `npm run check` verde, **105 file / 1.341 test**, copertura righe **90,6%** (branch 82,6%), E2E 189 test in 30 spec (CI verde; in locale 187/189, 2 flake nuovi, TD-XXX), `npm audit` 0/0, JS iniziale **695 kB / 193 kB gzip** (budget 725 / 201), `check:docs` ok (63 file, 25 metodi API, 13 tool MCP), 16 ADR tutti con reversibilita, ledger 35 aperti / 22 chiusi. `App.tsx` 124 righe, 0 `useState`, fan-out 16.

Il Piano v9 e **completato per tutto cio che si puo fare dal cloud** (PR #36-#54). Voti piu bassi: **Distribuzione 5,8** (npm 404, 0 release), **Governance 7,0** (ruleset `[]`, 48 branch da cancellare, nessuna approvazione umana), **Architettura 8,0**, **Accessibilita 8,1**, **Sicurezza 8,6**. Maturita: **livello 3**; per il 4 serve il drill di ripristino (LOCAL_ACTIONS N).

## Cosa resta solo a te (`LOCAL_ACTIONS.md`, lettere A-Y)

- **A** (urgente) organizzazione npm `glyphart`; poi **B, C, D, F, G** token, environment, bootstrap, Trusted Publisher, prima release (+0,13).
- **H, I, J** ruleset `.github/rulesets/main.json`, check richiesti, auto-delete e pulizia dei 48 branch (+0,09).
- **K** repository `glyphart-gallery`; **L** revisione umana del relay; **N** monitor Pages + drill di ripristino (livello 4).
- **O** NVDA/TalkBack, **P, Q** GPU reale e taratura stimatore, **R** webcam/mic/MIDI, **S** lingua, **T** golden in Docker, **U, V, M** embed, export via MCP, relay con Claude Desktop.
- **Y**: la PR Dependabot #4 e gia chiusa, spunta la voce.

## Lezioni

- Agenti in parallelo: `PLAYWRIGHT_PORT` diverso per worktree; mai `pkill -f playwright`; ricostruire (`npm run build`) prima dell'E2E.
- Numeri di ADR e TD: usare placeholder (`ADR-XXX`, `TD-XXX`) e assegnarli al merge dopo aver controllato `origin/main`. Ultimi numeri usati: ADR-016, TD-060 (TD-059 flake E2E, TD-060 drift/ratchet lasco).
- Golden frame: fa fede la CI (TD-022); in locale `GOLDEN_LOCAL_TOLERANT=1`.
- Le PR CRITICO hanno ora una review di un secondo agente registrata (stato `COMMENTED`); l'approvazione umana la imposta il ruleset (H).
- Il proxy cloud blocca GitHub Pages e alcune API (branch protection, Dependabot, secret scanning): i controlli di questi punti restano all'owner.
- Dalla sessione cloud: `gh pr create` non funziona (GraphQL), usare `gh api .../pulls`; il merge via API funziona, la cancellazione dei branch no.

## Prossimi passi: Piano v10 (`docs/audits/08-audit-finale-v9.md` sezione 8)

1. **Owner**: A, poi B-D, H-J (+0,22 in 20-40 minuti da telefono).
2. **Q4 + Q10 + Q8** (piccoli): flake E2E (undo, palette Escape), guardie contro il drift di `SLO.md`, ratchet di copertura e `check:i18n` in CI.
3. **Q3 + Q5 + Q6** (CRITICO sui motori e l'export): chiudere TD-048 (5 funzioni dei motori, 4 eccezioni ESLint), TD-058/057 (chiamate mutanti durante un export API), TD-049 (rilevazione).
4. **Q7** (CRITICO): `App` fan-out <= 12, subscribe diretto del motore (TD-001), file dei motori sotto 1.500 righe; poi **Q9** (CSP senza `unsafe-inline`), **Q11**, **Q12**.
5. Prodotto: **F1** (Vue/Svelte + preset a variabili, dopo la pubblicazione npm), **F3** (stile a bordi e JSON della griglia), **F2** (shader via MCP), **F4** (multi-scena), **F6** (render headless).

Stima: circa 8,8 con Q3-Q12 lato cloud, circa 9,0-9,1 con le voci owner.

## Prompt per la prossima chat cloud (copia e incolla)

```text
Lavoriamo sulla mia repo GitHub andreafinazziinfo/glyphart-studio (studio ASCII/3D nel browser).
Riprendi da dove si e fermata la sessione precedente.
Prima di tutto:
1. Clona la repo e leggi AGENTS.md, NEXT_SESSION.md, LOCAL_ACTIONS.md (lettere A-Y), TECHNICAL_DEBT_LEDGER.md,
   docs/adr/README.md e docs/audits/08-audit-finale-v9.md (sezione 8, Piano v10).
2. Verifica lo stato reale su GitHub (non fidarti dei file): PR aperte e unite (usa gh api, GraphQL e bloccato),
   esito CI su main, branch ancora esistenti, ruleset, release, se @glyphart/player e @glyphart/mcp-bridge sono su npm,
   quali lettere di LOCAL_ACTIONS.md risultano fatte. Dimmi in poche righe cosa e cambiato.
Come lavorare (mie preferenze):
- Cio che si puo fare solo in locale o dalle impostazioni GitHub/npm va in LOCAL_ACTIONS.md, con i passi dal telefono prima.
- Lancia sub-agent Sonnet (Opus per i lavori CRITICO) con il framework operativo e GitNexus, una PR dedicata per
  blocco, ognuno nel suo worktree con un PLAYWRIGHT_PORT diverso; controllo finale tuo (rilancia npm run check,
  leggi i diff). Numeri di ADR e TD assegnati da te al merge. Puoi unire tu le PR quando la CI e tutta verde;
  mai push su main.
- Documentazione per me in italiano, codice e commit in inglese.
Cosa fare: il Piano v10 nell'ordine della sezione 8.4 (Q4, Q10, Q8, poi Q3, Q5, Q6, Q7, Q9, Q11, Q12, poi F1-F6),
partendo da TD-059 e TD-060 aperti dall'audit v9; poi un nuovo audit con lo stesso metodo (12 settori, stessi pesi)
e aggiorna NEXT_SESSION.md, ledger e LOCAL_ACTIONS.md.
```
