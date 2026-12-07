# Handover — Prossima Sessione

**Ultima sessione**: 2026-12-06 (adozione governance + supply chain + release npm) · **Da sovrascrivere** a fine di ogni sessione (non e un log).

---

## Stato al 2026-12-06

- Repo brownfield adottata al Operational Engineering Framework: tier **ASSESSMENT concluso**, ora **INCREMENTAL**. Debito seminato in [TECHNICAL_DEBT_LEDGER.md](./TECHNICAL_DEBT_LEDGER.md) (TD-001..TD-017), ADR retroattivi in [docs/adr/](./docs/adr/), runbook in [runbooks/](./runbooks/).
- PR aperte (ordine di merge consigliato): 1) PR dei fix funzionali, 2) PR sicurezza (relay MCP, token), 3) questa PR (governance + release). Numeri: controlla su GitHub.
- Supply chain: Actions pinnate a SHA, Dependabot, CodeQL, `lint --max-warnings=0`, `noUnused*` attivi.
- npm: `@glyphart/player` e `@glyphart/mcp-bridge` pronti ma **non ancora pubblicati** (404): servono le azioni locali 1-3 in [LOCAL_ACTIONS.md](./LOCAL_ACTIONS.md).

## Primo task esplicito

1. **Owner**: [LOCAL_ACTIONS.md](./LOCAL_ACTIONS.md), nell'ordine (1 = urgente: riservare lo scope npm `glyphart`).
2. **Sessione cloud**: incolla il prompt qui sotto in una nuova chat.

## Prossimi passi (priorita)

1. TD-005: test di caratterizzazione (round-trip `.glyph`/`#preset`, golden frame) — prerequisito di ogni refactor.
2. TD-004 + TD-009: logger minimo, niente `catch` vuoti, errori audio/export visibili.
3. TD-008: autosave di Paint e Node Graph.
4. TD-013: accessibilita (etichette slider, focus trap, `h1`) con axe in E2E.
5. TD-001/TD-003: estrazione graduale da `App.tsx` e `renderStep` (sempre con GitNexus impact).
6. TD-007, TD-010, TD-011, TD-012, TD-015 a seguire.

## Prompt per la prossima chat cloud (copia e incolla)

```text
Lavoriamo sulla mia repo GitHub andreafinazziinfo/glyphart-studio (studio ASCII/3D nel browser).
Riprendi da dove si e fermata la sessione precedente.

Prima di tutto:
1. Clona la repo e leggi AGENTS.md, NEXT_SESSION.md, LOCAL_ACTIONS.md,
   TECHNICAL_DEBT_LEDGER.md e docs/adr/README.md.
2. Verifica lo stato reale su GitHub (non fidarti dei file): PR aperte e il loro esito CI,
   cosa e gia su main, issue e PR di Dependabot, ultima release/tag, se i pacchetti
   @glyphart/player e @glyphart/mcp-bridge sono su npm. Dimmi in poche righe cosa e cambiato
   rispetto a NEXT_SESSION.md.

Come lavorare (mie preferenze):
- Lancia sub-agent con Sonnet per i lavori sulla repo, una PR dedicata per ogni blocco,
  e fai tu (Claude) il controllo finale: rilancia npm run check, leggi i diff, poi push.
- Per modifiche a src/engine/, src/App.tsx o mergeStudioConfig: GitNexus
  (npx gitnexus analyze --index-only, impact prima, detect-changes prima della PR) e allegali alla PR.
- Ciò che si può fare solo dal mio PC Windows o dalle impostazioni GitHub va in LOCAL_ACTIONS.md.
- Documentazione per me in italiano, codice e commit in inglese. Non fare push su main, il merge lo faccio io.

Cose da fare, in ordine:
a) Segnalami cosa di LOCAL_ACTIONS.md risulta ancora aperto (scope npm, primo publish, trusted publisher).
b) TD-005: aggiungi test di caratterizzazione (round-trip .glyph e #preset, mergeStudioConfig).
c) TD-004 e TD-009: logger minimo, sostituisci i catch vuoti, errori audio visibili all'utente.
d) TD-008: includi Paint e Node Graph in autosaveChangeKey.
e) A fine sessione: aggiorna NEXT_SESSION.md, TECHNICAL_DEBT_LEDGER.md e LOCAL_ACTIONS.md.
```
