# Disaster Recovery e backup

Compilato dal template [DR_BACKUP_PLAN](https://github.com/andreafinazziinfo/operational-engineering-framework/blob/main/DR_BACKUP_PLAN.md) del framework (Piano v9 M7, [TD-043](../TECHNICAL_DEBT_LEDGER.md)). GlyphArt Studio e un sito statico senza server e senza account: non c'e un database da ripristinare. Si ripristinano **il sito (Pages)**, **il codice**, **i pacchetti npm** e si dichiara cosa **non** e recuperabile (i dati nel browser degli utenti).

## Obiettivi di recovery

| Metrica | Target | Note |
|---------|--------|------|
| **RTO** sito (Pages) | <= 4 h | Ridistribuire un commit buono = un run di `Deploy to GitHub Pages` (pochi minuti) piu l'attesa dell'owner |
| **RPO** codice | 0 per i commit su GitHub; <= 7 giorni per il mirror locale | Il remoto e la fonte; il mirror e la copia indipendente (vedi sotto) |
| **RPO** dati utente | non applicabile lato server | I dati (autosave, preset, galleria) sono nel browser dell'utente: l'RPO e l'ultimo export `.glyph` fatto dall'utente |
| MTTR operativo P1/P2 | <= 24 h / <= 48 h | Matrice in [runbooks/README.md](../runbooks/README.md) |

## Scope

- **In scope**: sito su GitHub Pages (workflow `deploy-pages.yml`), repository `andreafinazziinfo/glyphart-studio`, pacchetti `@glyphart/player` e `@glyphart/mcp-bridge` (quando pubblicati, LOCAL_ACTIONS 1-6), configurazione GitHub (ruleset in `.github/rulesets/main.json`).
- **Fuori scope (degradazione accettata)**: dati nel browser degli utenti (IndexedDB `glyphart_autosave_v1` e `glyphart_gallery_v1`, `localStorage` dei preset): non c'e copia lato nostro, e voluto (local-first, ADR-013). Disponibilita di GitHub Pages stessa (si attende, [githubstatus.com](https://www.githubstatus.com)).
- **Segreti**: nessuno nel repo. I token npm sono a scadenza breve o sostituiti dal Trusted Publisher (LOCAL_ACTIONS 2, 5); `NPM_TOKEN` esiste solo come secret dell'environment `npm`.

## Backup

| Asset | Frequenza | Retention | Dove | Test restore |
|-------|-----------|-----------|------|--------------|
| Codice e storia git | continuo (ogni push) | illimitata | GitHub (primario) | Clone pulito + `npm ci && npm run check` |
| Mirror del repo | settimanale, manuale dal PC dell'owner: `git clone --mirror` poi `git remote update` | ultime 4 copie | disco dell'owner (fuori da GitHub) | Voce LOCAL_ACTIONS I |
| Sito pubblicato | a ogni deploy; riproducibile da qualsiasi commit | = storia git | artefatto di Pages (non e un backup: si ricostruisce) | Drill di rollback, LOCAL_ACTIONS I |
| Release/SBOM | a ogni release (`release-npm.yml`) | allegati alla release | GitHub Releases (dopo M1) | n/a |
| Impostazioni GitHub (ruleset) | a ogni modifica | storia git | `.github/rulesets/main.json` | Reimport (LOCAL_ACTIONS 7) |
| Galleria e progetti degli utenti | **mai in automatico** | n/a | solo il browser | Export `.glyph` per lavoro (galleria: menu del lavoro; non esiste ancora un backup di tutta la galleria, TD-038) |

- [ ] Backup automatici: **no** per il mirror (manuale, dichiarato); si, per il codice (GitHub)
- [ ] Copia in account separato: il mirror locale lo e
- [ ] Restore drill: **mai eseguito**; da fare entro 90 giorni dal 2026-12-08 (LOCAL_ACTIONS I). Ultimo: n/d

## Procedure di restore

### 1. Sito rotto o compromesso (Pages)

1. Individua l'ultimo commit buono: `git log --oneline origin/main`.
2. Rimedio preferito, storia intatta: `git revert <sha-cattivo>` in una PR verso `main`; il merge fa partire `deploy-pages.yml` da solo ([runbook](../runbooks/deploy-pages-rollback.md)).
3. **Da un tag o da un commit senza toccare `main`**: GitHub, Actions, "Deploy to GitHub Pages", *Run workflow*, scegli il tag (o il branch) da ridistribuire. Oggi la repo ha **0 tag**: il primo e da creare dopo il primo drill (proposta: `site-v6.0.0`, che non fa partire `release-npm.yml`, i cui tag sono `player-v*` e `mcp-bridge-v*`). Attenzione: la regola dell'environment `github-pages` puo limitare i ref ammessi al deploy; il drill verifica se un tag e accettato e, in caso contrario, il rimedio e il revert del punto 2.
4. Verifica: `curl -fsS https://andreafinazziinfo.github.io/glyphart-studio/ | grep -c './assets/'` e apertura da finestra anonima.
5. Tempo stimato: 10-20 minuti piu i tempi dell'owner.

### 2. Repo perso o account compromesso

1. Se GitHub e raggiungibile ma l'account no: contatta il supporto GitHub; nel frattempo ripristina dal mirror: `git clone <mirror> glyphart-studio && cd glyphart-studio && git remote add origin <nuovo-remoto> && git push --mirror origin`.
2. Riattiva Pages (Settings, Pages, sorgente "GitHub Actions"), reimporta il ruleset, ricrea environment `npm` e secret (LOCAL_ACTIONS 3).
3. Ruota ogni token (npm, eventuali PAT) e segui [relay-mcp-compromesso](../runbooks/relay-mcp-compromesso.md) se si sospetta un segreto esposto.

### 3. Pacchetto npm sbagliato o malevolo (politica `unpublish` / `deprecate`)

La pubblicazione su npm e **permanente nella pratica**: una versione non si riusa mai.

| Situazione | Azione |
|-----------|--------|
| Versione con bug, nessun rischio | Pubblica la patch successiva (`player-v6.0.1`); `npm deprecate @glyphart/<pkg>@<versione> "motivo, usa >= x.y.z"` |
| Versione pericolosa (segreto, codice malevolo, vulnerabilita) | `npm deprecate` subito con avviso chiaro, patch corretta il prima possibile, advisory GitHub (SECURITY.md); ruota i token |
| Errore appena pubblicato (< 72 ore) e nessun altro pacchetto dipende dalla versione | `npm unpublish @glyphart/<pkg>@<versione>` e consentito dalle regole di npm; usalo solo se il pacchetto e dannoso, perche il numero di versione resta bruciato |
| Pacchetto da ritirare del tutto | `npm deprecate @glyphart/<pkg> "non piu mantenuto"` (non `unpublish` dopo le 72 ore), annuncio nel README e nel CHANGELOG |

Il drill dei pacchetti e a vuoto (workflow `npm bootstrap` in modalita prova, LOCAL_ACTIONS 4): non pubblica nulla.

### 4. Dati utente persi (browser)

Non recuperabili da noi. Mitigazioni gia presenti: autosave, export `.glyph`, link `#preset`. Mitigazioni mancanti (debito TD-038): richiesta `navigator.storage.persist()`, backup dell'intera galleria.

## Escalation DR

| Severita | Condizione | Azione |
|----------|------------|--------|
| **DR-P1** | Account o repo non raggiungibile, token npm esposto, pacchetto malevolo pubblicato | Procedure 2 o 3, post-mortem entro 48 h |
| **DR-P2** | Pages non serve il sito e il rollback fallisce due volte | Procedura 1 da tag; sospendi i merge |
| **DR-P3** | Drill fallito o in ritardo di oltre 90 giorni | Voce nel ledger entro 7 giorni |

## Checklist trimestrale

- [ ] Drill di rollback Pages eseguito e annotato (data, tempo, esito) nel registro sotto
- [ ] Mirror aggiornato e un clone dal mirror passa `npm ci && npm run check`
- [ ] RTO e RPO ancora validi
- [ ] Aggiornato dopo un incidente reale

## Registro dei drill

| Data | Drill | Esito | Tempo | Note |
|------|-------|-------|-------|------|
| (da eseguire) | Rollback Pages da tag/commit | | | LOCAL_ACTIONS I |
| (da eseguire) | Restore da mirror | | | LOCAL_ACTIONS I |
