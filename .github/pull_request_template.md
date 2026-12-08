## Cosa cambia e perché

<!-- Una o due frasi. Link a issue / ADR / voce del ledger se esiste. -->

## Tier

Dichiara **un solo** tier. In dubbio scegli quello piu alto. Guida: [docs/GOVERNANCE.md](../docs/GOVERNANCE.md).

- [ ] LIGHT (< 2 h, reversibile, non critico, solo docs/config)
- [ ] STANDARD (feature o fix su codice persistente)
- [ ] CRITICO (engine di render/export, import/config, relay MCP, release, sicurezza)

## Definition of Done

Spunta solo il tier dichiarato sopra. Ogni tier include quelli precedenti.
Riferimento: [DEFINITION_OF_DONE](https://github.com/andreafinazziinfo/operational-engineering-framework/blob/main/DEFINITION_OF_DONE.md).

### LIGHT
- [ ] Test pertinenti eseguiti (o "N/A, solo docs" scritto qui)
- [ ] `npm run check` verde (typecheck, lint `--max-warnings=0`, vitest, build, budget bundle)
- [ ] Diff riletto; nessun debito nascosto (altrimenti voce in `TECHNICAL_DEBT_LEDGER.md`)
- [ ] Execution trace: comandi eseguiti e output chiave nella sezione "Come ho verificato"

### STANDARD
- [ ] **Test strategy scritta prima del codice** (sezione sotto): cosa si prova, a quale livello (unit / componente / E2E / manuale), quali casi limite
- [ ] Test aggiunti/aggiornati per il comportamento cambiato (o motivazione scritta)
- [ ] **Coverage >= 80% sui moduli toccati** (`npx vitest run src --coverage`, numeri nella sezione sotto) oppure motivazione scritta (es. modulo gia sotto soglia, vedi TD-005)
- [ ] **Pre-mortem** (sezione sotto): almeno 3 scenari di fallimento con mitigazione e verifica
- [ ] **Rollback**: come si torna indietro (di solito `git revert` della PR; se tocca dati/formati, dillo)
- [ ] E2E (`npm run test:e2e`) verde se tocca UI o rendering
- [ ] ADR in `docs/adr/` se la decisione e architetturale (con sezione "Reversibilita")
- [ ] Documentazione aggiornata (README / guide / `CHANGELOG.md` sezione Unreleased)
- [ ] **GitNexus impact + detect-changes allegati** se tocca engine (`src/engine/`) o `App.tsx` (incolla l'output sotto)

### CRITICO
- [ ] Threat model compilato o aggiornato (`docs/security/`) per il cambiamento
- [ ] Piano di rollback scritto **e** provato o simulato (vedi `runbooks/`); per una release: tag/versione da ritirare
- [ ] Nessuna nuova dipendenza senza verifica licenza e CVE; Actions solo pinnate a SHA
- [ ] Export (MP4/GIF/PNG ZIP/ANSI) e baking timeline verificati a mano se tocca `renderStep`
- [ ] Round-trip import `.glyph` / `#preset` verificato se tocca `mergeStudioConfig`; snapshot di caratterizzazione invariati (o ogni cambio spiegato)
- [ ] Security scan CI: 0 segreti, 0 CVE high/critical non mitigate
- [ ] **Review registrata** (vedi sotto): link alla review o al commento nel campo qui sotto. Senza questa voce la PR CRITICO non si unisce

**Review registrata** (solo CRITICO): <!-- URL della review / del commento -->

Come si registra, in ordine di preferenza:
1. **Review GitHub dell'owner** sulla PR (Files changed, Review changes, Approve o Comment, con una riga sui rischi controllati).
2. **Review di un secondo agente** (non quello che ha scritto la PR), postata come review o commento sulla PR con questa checklist: (a) diff letto per intero; (b) comandi di verifica rilanciati, non solo il report dell'autore; (c) punti caldi toccati (`renderStep`, `mergeStudioConfig`, `updateConfig`, relay) e snapshot invariati; (d) pre-mortem e rollback plausibili; (e) esito: approva / chiede modifiche, con i rischi residui. L'owner ha comunque l'ultima parola sul merge.
3. Se nessuna delle due e possibile (owner non raggiungibile): la PR resta aperta.

## Strategia di test (prima del codice, STANDARD e CRITICO)

<!-- Cosa verifico e come, scritto PRIMA di implementare. Esempio: "unit su X (casi A, B, C); E2E su Y; manuale su Z". -->

## Pre-mortem (STANDARD e CRITICO)

<!-- Almeno 3 scenari per modulo persistente. Immagina che tra un mese questa PR sia stata ritirata: perche? -->

| # | Scenario di fallimento | Probabilita / impatto | Mitigazione o test che lo copre |
|---|------------------------|-----------------------|---------------------------------|
| 1 | | | |
| 2 | | | |
| 3 | | | |

## Coverage dei moduli toccati (STANDARD e CRITICO)

<!-- Modulo -> % righe prima / dopo. Se < 80%, motivazione. -->

| Modulo | Righe prima | Righe dopo | Nota |
|--------|-------------|------------|------|
| | | | |

## Rollback

<!-- Come si annulla: `git revert <merge>`; dati o formati coinvolti; tempo stimato. Per CRITICO: dove e scritto il runbook. -->

## GitNexus (engine / App.tsx)

<details><summary>impact + detect-changes</summary>

```text
(incolla qui l'output di `npx gitnexus impact ...` e `npx gitnexus detect-changes`)
```

</details>

## Come ho verificato

<!-- Comandi eseguiti, screenshot, note su test manuali. -->

## Azioni per l'owner

<!-- Se serve qualcosa dal PC o dalle impostazioni GitHub: aggiungila a LOCAL_ACTIONS.md e linkala qui. Altrimenti "nessuna". -->
