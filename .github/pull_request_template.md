## Cosa cambia e perché

<!-- Una o due frasi. Link a issue / ADR / voce del ledger se esiste. -->

## Tier

- [ ] LIGHT (< 2 h, reversibile, non critico, solo docs/config)
- [ ] STANDARD (feature o fix su codice persistente)
- [ ] CRITICO (engine di render/export, import/config, relay MCP, release, sicurezza)

## Definition of Done

Spunta solo il tier dichiarato sopra. Ogni tier include quelli precedenti.
Riferimento: [DEFINITION_OF_DONE](https://github.com/andreafinazziinfo/operational-engineering-framework/blob/main/DEFINITION_OF_DONE.md).

### LIGHT
- [ ] `npm run check` verde (typecheck, lint `--max-warnings=0`, vitest, build)
- [ ] Diff riletto; nessun debito nascosto (altrimenti voce in `TECHNICAL_DEBT_LEDGER.md`)

### STANDARD
- [ ] Test aggiunti/aggiornati per il comportamento cambiato (o motivazione scritta)
- [ ] E2E (`npm run test:e2e`) verde se tocca UI o rendering
- [ ] ADR in `docs/adr/` se la decisione e architetturale
- [ ] Documentazione aggiornata (README / guide / `CHANGELOG.md` sezione Unreleased)
- [ ] **GitNexus impact + detect-changes allegati** se tocca engine (`src/engine/`) o `App.tsx` (incolla l'output sotto)

### CRITICO
- [ ] Threat model compilato (`docs/security/`) per il cambiamento
- [ ] Piano di rollback scritto (vedi `runbooks/`)
- [ ] Nessuna nuova dipendenza senza verifica licenza e CVE; Actions solo pinnate a SHA
- [ ] Export (MP4/GIF/PNG ZIP/ANSI) e baking timeline verificati a mano se tocca `renderStep`
- [ ] Round-trip import `.glyph` / `#preset` verificato se tocca `mergeStudioConfig`
- [ ] Revisione finale umana prima del merge

## GitNexus (engine / App.tsx)

<details><summary>impact + detect-changes</summary>

```text
(incolla qui l'output di `npx gitnexus impact ...` e `npx gitnexus detect-changes`)
```

</details>

## Come ho verificato

<!-- Comandi eseguiti, screenshot, note su test manuali. -->
