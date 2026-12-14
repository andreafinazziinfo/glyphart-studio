# SLO: obiettivi di servizio e come si misurano

Livello 4 di maturita del framework (`FRAMEWORK_MATURITY`, criterio "SLO definiti + dashboard"; Piano v9 M7, [TD-043](../TECHNICAL_DEBT_LEDGER.md)). GlyphArt Studio e un sito statico su GitHub Pages senza backend: i servizi misurabili sono la **raggiungibilita del sito**, la **salute della CI su `main`** (che decide se si puo rilasciare) e il **peso del bundle**. Sono obiettivi interni (SLO), non impegni verso terzi (SLA). Owner: Andrea. Revisione: trimestrale o dopo un incidente P1/P2 ([runbook](../runbooks/README.md)).

## Gli SLO

| # | Obiettivo | Indicatore (SLI) | Target | Finestra | Budget di errore |
|---|-----------|------------------|--------|----------|------------------|
| 1 | **Pages raggiungibile** | Risposta HTTP 200 di `https://andreafinazziinfo.github.io/glyphart-studio/` con `index.html` che referenzia `./assets/` | >= 99,5% dei controlli | 30 giorni | ~3 h 36 min di indisponibilita al mese |
| 2 | **CI verde su `main`** | Run del workflow `CI` su push a `main` conclusi con `success` / run conclusi (`success` + `failure`) | >= 95% | 30 giorni | 1 run rosso ogni 20 |
| 3 | **Budget bundle rispettato** | `npm run check:bundle` su ogni merge: JS iniziale <= 725 kB raw e <= 201 kB gzip, entry < 460 kB, CSS <= 136 kB (valori in `BUDGETS`, Piano v9 M6), un solo decoder Draco, chunk 3D/media non nel carico iniziale (`scripts/check-bundle-budget.mjs`) | 100% dei merge su `main`; margine >= 5% sul budget | ogni merge | 0: un superamento blocca la PR |

Perche questi tre: (1) e l'unico servizio che gli utenti vedono; (2) una CI rossa su `main` blocca fix e release e fu la causa dei tre fallimenti del 2026-12-06; (3) il carico iniziale e la regressione piu probabile di un'app con molte dipendenze lazy (TD-012, TD-040).

## Come si misurano

Tutte le misure si ricavano con strumenti gia disponibili (nessun servizio a pagamento, nessun codice nell'app). Registra il risultato nella tabella "Registro" ogni mese e in un incidente.

### SLO 1: Pages

- **Controllo puntuale** (da PC o telefono): `curl -fsS -o /dev/null -w '%{http_code}\n' https://andreafinazziinfo.github.io/glyphart-studio/` deve stampare `200`; `curl -fsS https://andreafinazziinfo.github.io/glyphart-studio/ | grep -c './assets/'` deve essere >= 1.
- **Misura continua** (da attivare, voce LOCAL_ACTIONS N): un monitor esterno gratuito (es. UptimeRobot, controllo ogni 5 minuti, avviso e-mail) sullo stesso URL; la percentuale a 30 giorni e la misura dello SLO. Finche non e attivo lo SLO 1 e **dichiarato ma non misurato**.
- **Segnale in CI**: l'ultimo run di `Deploy to GitHub Pages` verde (`gh run list --workflow deploy-pages.yml --branch main --limit 1`) dice che il deploy e andato, non che il sito risponda.

### SLO 2: CI su `main`

```bash
SINCE=$(date -u -d '30 days ago' +%F)
gh api "repos/andreafinazziinfo/glyphart-studio/actions/workflows/ci.yml/runs?branch=main&event=push&status=completed&created=>=$SINCE&per_page=100" \
  --jq '[.workflow_runs[]|select(.conclusion=="success" or .conclusion=="failure")] | {totale:length, verdi:(map(select(.conclusion=="success"))|length)}'
```

Percentuale = `verdi / totale`. I run `cancelled` e `skipped` non contano. Un run rosso resta contato anche se il rerun e verde.

### SLO 3: bundle

`npm run check` (gia in CI nel job `Quality & Build`) esegue `check:bundle`; la CI rossa e la violazione. La misura per il trend sta nell'audit (JS iniziale, margine) e nel ledger (TD-040). Quando il margine scende sotto il 5% (oggi: 785,1 su 790 kB, circa 0,6%, quindi **gia sotto il margine richiesto**) si apre o si aggiorna la voce di debito prima di aggiungere codice all'entry.

## Misura automatica settimanale

Il workflow [`slo-report.yml`](../.github/workflows/slo-report.yml) gira ogni lunedi (e a mano da Actions, *Run workflow*) e scrive nel *job summary* della run:

| SLO | Cosa calcola il workflow | Limite |
|-----|--------------------------|--------|
| 2 | Rapporto verdi/(verdi+rossi) dei run di `ci.yml` su push a `main` negli ultimi 30 giorni (API di Actions, stesso criterio del comando sopra) | Nessuno: e la misura completa |
| 3 | Build di `main` e lettura di JS iniziale (raw e gzip) e CSS rispetto ai budget di `scripts/check-bundle-budget.mjs`, con il margine in percentuale e il confronto con il 5% richiesto | Misura il build del lunedi, non ogni merge (quello lo fa la CI) |
| 1 | **Una sola** richiesta `curl` all'URL di Pages: HTTP 200 e `index.html` che referenzia `./assets/` | **E l'unica misura possibile dal cloud**: dice che il sito risponde ora, non il 99,5% a 30 giorni. La percentuale continua richiede il monitor esterno (LOCAL_ACTIONS N, [LOCAL_ACTIONS](../LOCAL_ACTIONS.md)); fino ad allora lo SLO 1 resta dichiarato ma non misurato |

Il workflow non e bloccante (ogni passo ha `continue-on-error`), non fa commit e non tocca `main`: il risultato si copia a mano nel Registro qui sotto. Il pilastro osservabilita e in [OBSERVABILITY](./OBSERVABILITY.md).

## Registro (aggiornare ogni mese)

| Data | SLO 1 Pages | SLO 2 CI su `main` | SLO 3 bundle | Note |
|------|-------------|--------------------|--------------|------|
| 2026-12-08 | non misurato (monitor da attivare) | **90,3%** (28 su 31 run; i 3 rossi sono del 2026-12-06, primo giorno della repo; dal 2026-12-07 tutti verdi) | rispettato, ma margine 0,6% < 5% (TD-040) | Prima misura (`gh api`, sola lettura). SLO 2 sotto target per i run iniziali: esce dalla finestra il 2027-01-05 se non ci sono nuovi rossi. SLO 3 sotto il margine: azione M6 del Piano v9 |

## Cosa si fa quando uno SLO e violato

1. SLO 1: apri il runbook [deploy-pages-rollback](../runbooks/deploy-pages-rollback.md) e il piano [DR_BACKUP_PLAN](./DR_BACKUP_PLAN.md).
2. SLO 2: nessuna PR nuova finche `main` non e verde; il fix prevale su tutto (revert in PR).
3. SLO 3: la PR che supera il budget si divide o carica in modo lazy; alzare il budget richiede una motivazione scritta nella PR e nel ledger.
4. Budget di errore esaurito: congela le PR di funzionalita e lavora solo su affidabilita fino al rientro. Scrivi un post-mortem se l'evento e P1/P2.
