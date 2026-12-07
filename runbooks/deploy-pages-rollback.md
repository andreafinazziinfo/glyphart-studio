## Incidente: deploy GitHub Pages rotto

**Severita**: P2
**Rilevamento**: la CI `Deploy to GitHub Pages` e rossa · <https://andreafinazziinfo.github.io/glyphart-studio/> mostra pagina bianca, 404 sugli asset o errore JS al caricamento · segnalazione utente

### Passi immediati (primi 15 min)

1. Apri la pagina in finestra anonima con DevTools: errori 404 su `./assets/...` indicano base path o deploy parziale; errore JS indica bug di codice.
2. Guarda l'ultimo run di `deploy-pages.yml` (tab Actions): fallito il build, la verifica del bundle o il deploy?
3. Se il run e verde ma la pagina e rotta: confronta con l'ultimo commit buono (`git log --oneline main`).
4. **Rollback rapido**: sul commit buono precedente, rilancia il deploy da Actions -> Deploy to GitHub Pages -> Run workflow su un ref noto, oppure ripristina `main`:
   ```bash
   git revert <sha-cattivo>      # preferito: storia pubblica intatta
   git push origin main          # il workflow ridistribuisce da solo
   ```
5. Se Pages stesso e in errore (non il nostro codice): controlla <https://www.githubstatus.com> e attendi.

### Rollback / mitigazione

- Il sito e statico e senza stato: ridistribuire un commit precedente e sufficiente. Nessun dato utente lato server (progetti in `localStorage` del browser).
- Se la build fallisce solo in CI: riproduci con `npm ci && npm run build -- --base=./` e controlla il budget del chunk principale (< 750 kB).
- Se e un problema di Pages (Settings -> Pages): la sorgente deve essere "GitHub Actions".

### Post-incidente

- [ ] Causa trovata e test/controllo aggiunto in CI (es. verifica asset nel passo "Verify Pages bundle")
- [ ] Voce in [CHANGELOG.md](../CHANGELOG.md) se visibile agli utenti; [ledger](../TECHNICAL_DEBT_LEDGER.md) se debito
