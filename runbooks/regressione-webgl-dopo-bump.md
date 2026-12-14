## Incidente: regressione WebGL dopo un bump (three.js, Chromium, Playwright)

**Severita**: P2
**Rilevamento**: PR di Dependabot con E2E rosso · canvas nero o glifi sbagliati dopo un aggiornamento · errori shader in console · export MP4/GIF corrotti · segnalazione che il rendering differisce tra GPU

Contesto: pipeline [ADR-001](../docs/adr/ADR-001-webgl2-con-fallback-webgl1.md), 3D [ADR-002](../docs/adr/ADR-002-three-js-e-pixiv-three-vrm.md). La CI usa Chromium con SwiftShader (GPU software): non prova le prestazioni ne i driver reali.

### Passi immediati (primi 15 min)

1. **Non unire** (o ripristina) il bump: `git revert <sha>` oppure chiudi la PR di Dependabot. Il blocco delle versioni e `package-lock.json`.
2. Riproduci: `npm ci && npm run build && npm run test:e2e`. Apri la console: errori di compilazione shader o `THREE.*` deprecazioni?
3. Isola il pacchetto: bump a una versione alla volta (`npm install three@<versione> --save-exact` in un branch) e ripeti.
4. Controlla le note di rilascio di three.js (rimozioni note: `PCFSoftShadowMap`, vedi TD-007) e di `@pixiv/three-vrm`.
5. Se serve GPU reale: l'owner prova dal proprio PC (LOCAL_ACTIONS P, test GPU) e confronta con SwiftShader.
6. Controlla `renderStep` e gli export con un progetto di riferimento: MP4, GIF, PNG ZIP, ANSI (percorso CRITICO, vedi [AGENTS.md](../AGENTS.md)).

### Rollback / mitigazione

- Fissa temporaneamente la versione precedente in `package.json` (senza `^`) e documenta il motivo in un commento della PR e in [ledger](../TECHNICAL_DEBT_LEDGER.md).
- Se la regressione e solo su un browser/driver: abilita il fallback WebGL1 o disattiva il pass interessato dietro flag, e apri una issue upstream.
- Se `vendor-3d` cambia peso: verifica il budget CI prima di unire.

### Post-incidente

- [ ] Test di regressione (frame di riferimento / shader compile test in `src/__tests__/`)
- [ ] Nota nel [CHANGELOG.md](../CHANGELOG.md) e, se la decisione sulla libreria cambia, aggiorna l'ADR-002
