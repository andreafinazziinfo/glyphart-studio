# Azioni locali — GlyphArt Studio

**Cosa e**: le azioni che una sessione cloud non puo fare (impostazioni GitHub/npm, decisioni tue, hardware reale). Tutto il resto e gia nel repo.
**Quando cancellarlo**: quando tutte le caselle sono spuntate. Non e un artefatto permanente.
**Come e organizzato**: prima la tabella delle priorita (cosa blocca cosa), poi le voci con **lettere stabili A-Y** (non rinumerarle: altri documenti le citano come "LOCAL_ACTIONS K"). In fondo la tabella di corrispondenza con le vecchie numerazioni (1-9, A-O) usate dagli audit storici. Ogni voce: **perche**, **come**, **come verifico**.

## Stato (verificato il 2026-12-14 con le API GitHub e `npm view`)

- npm: `npm view @glyphart/player` e `@glyphart/mcp-bridge` rispondono **404**; **0 release** su GitHub; lo scope `glyphart` non e riservato (voci A-G aperte).
- GitHub: `gh api repos/andreafinazziinfo/glyphart-studio/rulesets` risponde `[]` (nessun ruleset), `delete_branch_on_merge` e `false`, Discussions disattivate (voce H aperta). Il secret scanning non si legge dal cloud (403, TD-025): resta da guardare a mano.
- Branch: 50 remoti: `main`, `debug/paint-undo-ci` (mai unito) e 48 gia uniti da cancellare (voce J; la sessione cloud non puo cancellarli).
- Galleria: `https://raw.githubusercontent.com/andreafinazziinfo/glyphart-gallery/main/index.json` risponde 404 (voce K aperta).
- Piano v9: PR #36-#53 unite in `main` (N4, voce V, inclusa); questa PR di allineamento documentale e l'unica aperta.
- Il PC non c'e sempre: le voci marcate *telefono* si fanno da Android (browser con **Sito desktop** + app GitHub); le voci *PC* aspettano.

## Priorità (cosa blocca cosa)

| # | Priorita | Voce | Dove | Blocca / sblocca | Stato |
|---|----------|------|------|------------------|-------|
| 1 | **Urgente** | **A** Organizzazione npm `glyphart` | telefono | Blocca B, C, D, F, G e poi U (embed). Oggi chiunque puo occupare il nome `@glyphart/*` (typosquatting sul bridge) | aperta |
| 2 | Alta | **B, C, D** token, environment `npm`, "npm bootstrap" (prima prova a vuoto) | telefono | Primo publish di `@glyphart/player` e `@glyphart/mcp-bridge` (+0,15 sul voto Distribuzione) | aperta |
| 3 | Alta | **F** Trusted Publisher, elimina token e secret; **G** prima release di prova | telefono | Dopo il primo publish; da qui si pubblica solo da `release-npm.yml` | aperta |
| 4 | Alta | **H** Import ruleset `.github/rulesets/main.json` + "Automatically delete head branches" + secret scanning | PC consigliato | Senza ruleset `main` non e protetta; senza cancellazione automatica i branch tornano a crescere (J) | aperta (ruleset `[]`) |
| 5 | Media | **I** Aggiungi `Lighthouse budget` ai check richiesti | telefono/PC | Dopo H e qualche run su `main` (soglie da tarare) | aperta |
| 6 | Media | **J** Cancella i 48 branch gia uniti | telefono | Meglio dopo H | aperta |
| 7 | Media | **K** Crea il repository `glyphart-gallery` | telefono/PC | Senza, la scheda **Community** dello Studio dice "non ancora disponibile" | aperta |
| 8 | Media | **L** Revisione umana del relay MCP | PC | Chiude M8/TD-047; la PR #38 ha avuto solo la revisione di un agente | aperta |
| 9 | Media | **N** Monitor Pages + drill di ripristino (rollback Pages, mirror) | PC | Maturita livello 4 (TD-043); il ripristino non e mai stato provato | aperta |
| 10 | Bassa | **M** Test relay con Claude Desktop, poi **V** export video via MCP | PC | V richiede M | aperta |
| 11 | Bassa | **O** NVDA / TalkBack, **P** GPU reale (+ **Q** stimatore), **R** webcam/mic/MIDI, **S** lingua, **T** golden in Docker | PC + telefono | Chiudono TD-024, TD-016, TD-053, TD-039, TD-022 | aperte |
| 12 | Bassa | **U** Prova dell'embed su Webflow, Wix, WordPress, Framer | browser | Dopo D: gli URL CDN funzionano solo dopo il publish (TD-050) | aperta |
| 13 | Facoltativa | **W** Dominio, **X** Installa la PWA | telefono/PC | Nessuno | aperte |

Ordine pratico: **A -> B -> C -> D -> F -> G**, in parallelo **H -> I -> J**; poi **K**, **L**, **N**; il resto quando hai il PC o i dispositivi.

> Per le pagine di impostazioni GitHub e npmjs.com apri il browser del telefono e attiva **Sito desktop** (menu ⋮ di Chrome -> *Sito desktop*): le versioni mobili nascondono diverse opzioni. L'app GitHub apre le Impostazioni solo in parte, usa il browser.

---


# Gruppo 1: distribuzione npm (A-G)

## A. URGENTE: crea l'organizzazione npm `glyphart`

*Dove*: telefono (sito desktop) · *Sblocca*: B, C, D, F, G e poi U

- [ ] Fatto

**Perche**: oggi `@glyphart/*` risponde 404 su npm: chiunque puo registrare l'organizzazione `glyphart` prima di te e occupare il nome (rischio typosquatting sul bridge, che gira sul tuo PC).

**Come** (gratis, pacchetti pubblici):
1. Browser -> <https://www.npmjs.com/login>, accedi (o crea l'account). Usa *Sito desktop*.
2. Avatar in alto a destra -> **Account** -> **Two-Factor Authentication** -> attiva la 2FA (app authenticator, o passkey/YubiKey via NFC). Salva i codici di recupero.
3. Avatar -> **+ Add Organization** -> nome `glyphart` -> piano **Unlimited public packages (Free)** -> **Create**.
4. Se `glyphart` e gia preso: scegli un altro scope (es. `glyphart-studio`) e dillo alla prossima sessione, che aggiorna `name` nei due `package.json`, README, CHANGELOG e `release-npm.yml`.

**Verifica**: <https://www.npmjs.com/org/glyphart> si apre e ti elenca come owner.

---

## B. Crea un token granulare npm (a scadenza breve)

*Dove*: telefono (sito desktop) · *Dopo*: A

- [ ] Creato (non incollarlo in chat ne in file)

**Perche**: il Trusted Publishing non puo *creare* un pacchetto che non esiste: il primo publish usa un token usa-e-getta, poi lo elimini (voce F).

**Come** (browser, Sito desktop):
1. npmjs.com -> avatar -> **Access Tokens** -> **Generate New Token** -> **Granular Access Token**.
2. Token name: `glyphart-bootstrap`. Expiration: **7 days**.
3. **Packages and scopes**: permessi **Read and write**, *All packages*  (il pacchetto non esiste ancora, quindi non puoi sceglierlo per nome).
4. **Organizations**: seleziona `glyphart` con permesso **Read and write**.
5. **Generate token**, conferma con la 2FA e **copia subito il token** (si vede una volta sola, tienilo negli appunti).

**Verifica**: il token compare in *Access Tokens* con scadenza tra 7 giorni.

---

## C. Environment GitHub `npm` + secret

*Dove*: telefono (sito desktop) · *Dopo*: B

- [ ] Environment `npm` con te come revisore
- [ ] Secret `NPM_BOOTSTRAP_TOKEN` aggiunto

**Perche**: il workflow usa `environment: npm`; con un revisore obbligatorio nessun publish parte senza il tuo tap. Il token vive solo come secret dell'environment.

**Come** (browser, Sito desktop, repo `andreafinazziinfo/glyphart-studio`):
1. **Settings** -> **Environments** -> **New environment** -> nome `npm` -> **Configure environment**.
2. **Required reviewers** -> spunta, cerca il tuo utente, **Save protection rules**.
3. (Opzionale) *Deployment branches and tags*: lascia *No restriction* per ora (il bootstrap parte da `main`; `release-npm.yml` parte dai tag).
4. Sezione **Environment secrets** -> **Add environment secret** -> Name `NPM_BOOTSTRAP_TOKEN` -> Value: incolla il token -> **Add secret**.

**Verifica**: l'environment `npm` elenca te come reviewer e il secret `NPM_BOOTSTRAP_TOKEN` (valore nascosto).

---

## D. Lancia "npm bootstrap" (prima in prova, poi per davvero)

*Dove*: telefono · *Dopo*: A, B, C · *Sblocca*: F, G, U

- [ ] Dry run ok
- [ ] `@glyphart/player` pubblicato
- [ ] `@glyphart/mcp-bridge` pubblicato

**Perche**: pubblica la prima versione di entrambi i pacchetti dal cloud, senza PC, con provenance. Il workflow salta i pacchetti gia presenti sul registry.

**Come** (richiede che il PR di distribuzione sia mergiato in `main`):
1. App GitHub o browser -> repo -> **Actions** -> workflow **npm bootstrap** (nella lista a sinistra; sul telefono: icona menu).
2. **Run workflow** -> Branch `main`, `package` = `both`, `dry_run` = **true** -> **Run workflow**.
3. Apri il run: tocca **Review deployments** -> spunta `npm` -> **Approve and deploy**. Attendi il verde e apri il log dello step *Publish*: devi vedere i due pacchetti con la lista dei file (LICENSE, README, dist/ o i 3 `.mjs`) e `dry-run`.
4. Se tutto torna: **Run workflow** di nuovo con `dry_run` = **false**, approva di nuovo l'environment.

**Verifica**: <https://www.npmjs.com/package/@glyphart/player> e <https://www.npmjs.com/package/@glyphart/mcp-bridge> mostrano `6.0.0` con il badge **Provenance**. Se uno step fallisce, copia l'errore alla prossima sessione (il token non compare mai nei log).

Alternativa: *staged publishing* di npm (changelog GitHub 2026-10-02) permette di creare pacchetti nuovi con un token granulare "solo stage" e approvare dal sito npm; usalo se non vuoi dare al token il diritto di pubblicare direttamente.

---

## E. (Facoltativo) Primo publish dal PC, alternativa a D

*Dove*: PC · Sostituisce D (non serve il token delle voci B e C)

- [ ] Solo se non usi il workflow "npm bootstrap"

**Come** (PowerShell, Node >= 22):
```powershell
git clone https://github.com/andreafinazziinfo/glyphart-studio.git
cd glyphart-studio
npm login
npm ci
npm run build:player
cd packages\player
npm pack --dry-run
npm publish --access public
cd ..\mcp-bridge
npm pack --dry-run
npm publish --access public
```
`npm publish` chiede il codice 2FA; il publish dal PC non ha provenance. Poi continua dalla voce F (Trusted Publisher; niente token da eliminare).

**Verifica**: `npm view @glyphart/player version` e `npm view @glyphart/mcp-bridge version` restituiscono `6.0.0`.

---

## F. Trusted Publisher, poi elimina token e secret

*Dove*: telefono (sito desktop) · *Dopo*: D (o E)

- [ ] Trusted Publisher su `@glyphart/player`
- [ ] Trusted Publisher su `@glyphart/mcp-bridge`
- [ ] "Require 2FA and disallow tokens" su entrambi
- [ ] Token npm eliminato
- [ ] Secret GitHub eliminato

**Perche**: da qui in poi solo il workflow `release-npm.yml` di questa repo puo pubblicare, senza token a lunga durata.

**Come**:
1. npmjs.com -> pacchetto -> **Settings** -> **Trusted Publisher** -> **GitHub Actions**: Organization or user `andreafinazziinfo`, Repository `glyphart-studio`, Workflow filename `release-npm.yml`, Environment name `npm` -> **Set up connection**. Ripeti per l'altro pacchetto.
2. Stessa pagina, **Publishing access** -> **Require two-factor authentication and disallow tokens** -> **Update Package Settings**.
3. npmjs.com -> avatar -> **Access Tokens** -> `glyphart-bootstrap` -> **Delete**.
4. GitHub -> Settings -> Environments -> `npm` -> **NPM_BOOTSTRAP_TOKEN** -> cestino -> conferma.

**Verifica**: Settings del pacchetto mostra il Trusted Publisher; *Access Tokens* non contiene piu `glyphart-bootstrap`; l'environment non ha secret.

---

## G. Release future dal telefono

*Dove*: telefono · *Dopo*: F

- [ ] Provata una release di prova (patch)

**Perche**: l'app GitHub non crea tag con `git push`, ma una *Release* crea il tag e fa partire `release-npm.yml` (trigger sui tag `player-v*` / `mcp-bridge-v*`).

**Come**:
1. Alza la versione in `packages/player/package.json` (es. `6.0.1`) e aggiorna `CHANGELOG.md`: da browser (matita sul file) o chiedendolo a una sessione; PR e merge in `main`.
2. Repo -> **Releases** -> **Draft a new release** -> **Choose a tag** -> scrivi `player-v6.0.1` -> **Create new tag: player-v6.0.1 on publish**; Target `main`; titolo `player 6.0.1` -> **Publish release**. (Per il bridge: `mcp-bridge-v6.0.1`.)
3. **Actions** -> **Release npm packages** -> approva l'environment `npm`.

**Verifica**: `npm view @glyphart/player version` (o la pagina npm) mostra la nuova versione con "Built and signed on GitHub Actions". Il workflow rifiuta il tag se la versione nel `package.json` non coincide.

---

# Gruppo 2: protezione della repository (H-J)

## H. Impostazioni GitHub: ruleset, secret scanning, cancellazione automatica dei branch, Discussions

*Dove*: PC consigliato (l'import del ruleset), telefono con sito desktop per il resto · *Sblocca*: I, J (i prossimi branch spariscono da soli)

- [ ] Secret scanning + push protection
- [ ] Private vulnerability reporting
- [ ] Ruleset su `main` (file pronto: `.github/rulesets/main.json`) con check obbligatori, niente force push ne cancellazione
- [ ] Cancellazione automatica dei branch uniti ("Automatically delete head branches")
- [ ] Discussions attive
- [ ] Check dei nuovi job CI (supply chain, secret scan) inclusi nel ruleset (ex voce F)

**Perche**: difendono la repo (segreti, merge non verificati) e abilitano il canale di [SECURITY.md](./SECURITY.md).

**Come** (repo -> Settings):
1. **Code security** (o *Advanced Security*): *Secret scanning* **Enable**, *Push protection* **Enable**, *Private vulnerability reporting* **Enable**, *Dependabot alerts* e *security updates* **Enable**.
2. **Ruleset su `main`** (il file e pronto, non serve ricostruirlo a mano; regole e motivi in [docs/GOVERNANCE.md](./docs/GOVERNANCE.md)):
   - **Da PC**: apri il repo su GitHub -> **Settings** -> **Rules** -> **Rulesets** -> **New ruleset** -> **Import a ruleset** -> scegli `.github/rulesets/main.json` (scaricalo da GitHub: apri il file, pulsante *Download raw file*). Controlla che *Enforcement status* sia **Active** e che le righe "Require status checks" siano 7 (Quality & Build Node 22 e 24, E2E shard 1/2 e 2/2, Supply chain, Secret scan, Analyze), poi **Create**.
   - **Da telefono** (browser Android, "Sito desktop" attivo nel menu di Chrome): stessi passi; se il pulsante *Import a ruleset* non e raggiungibile, usa *New branch ruleset* e inserisci a mano: nome `main protection`, Active, target *Default branch*, spunta *Restrict deletions*, *Block force pushes*, *Require a pull request before merging* (0 approvazioni), *Require status checks to pass* con i 7 check sopra (compaiono nel cercatore dopo il primo run; "Strict" lasciato spento).
   - Se un check non compare nel cercatore, apri una PR qualsiasi per far girare la CI e riprova.
   - Facoltativo: spunta anche *Require linear history* solo se vuoi vietare i merge commit (oggi la repo li usa).
   - Lighthouse resta fuori dal ruleset importato: si aggiunge dopo, vedi voce I.
   - **Salva anche**: *Automatically delete head branches* -> **Settings** -> **General** -> sezione *Pull Requests* -> spunta **Automatically delete head branches**. Serve anche a evitare un nuovo incidente delle PR impilate ([post-mortem](./runbooks/post-mortem-2026-12-07-pr-impilate.md)).
3. **General** -> Features -> spunta **Discussions**.

**Verifica**: `gh api repos/andreafinazziinfo/glyphart-studio/rulesets` non e piu `[]`; una PR con check rossi non e unibile; un `git push --force origin main` viene rifiutato; dopo un merge il branch sparisce da solo; Security -> "Report a vulnerability" e visibile.

**Check richiesti per i nuovi job CI** (ex voce F, non va fatto a parte): Il ruleset importato in questa voce H (`.github/rulesets/main.json`) richiede gia `Supply chain (audit, SBOM)` e `Secret scan (gitleaks)` insieme ai check di qualita ed E2E. Lascia `Lighthouse budget` fuori dal ruleset finche le soglie non sono tarate (voce I, TD-021). **Verifica**: una PR con un `npm audit` rosso o un segreto finto non e mergeabile.

---

## I. Lighthouse: soglie e check richiesto (Piano v9 M6)

*Dove*: PC o telefono (sito desktop) · *Dopo*: H e qualche run della CI su `main`

- [ ] Soglie tarate e `Lighthouse budget` tra i check richiesti

Il job CI `Lighthouse budget` ora e bloccante (3 run, mediana; `categories:performance` minScore 0.4). Da fare dopo qualche run su `main`:
1. Apri il job summary di una run CI (sezione "Lighthouse runs") e annota performance, LCP, TBT e byte misurati.
2. Stringi le soglie in `.github/lighthouse/lighthouserc.json` (margine ~20-30% sul peggiore dei valori visti).
3. In GitHub, Settings, Branches, aggiungi `Lighthouse budget` ai check richiesti (il vecchio nome `Lighthouse budget (non-blocking)` non esiste piu).

---

## J. Pulisci i branch gia uniti

*Dove*: telefono (app GitHub o browser) · Meglio *dopo* H (la cancellazione automatica evita nuovi residui)

- [x] PR "PWA e npm su main (recupero di #6)" unita (#11, 2026-12-07)
- [ ] Branch gia uniti cancellati (elenco sotto, verificato il 2026-12-14 incrociando `gh api repos/andreafinazziinfo/glyphart-studio/branches` con le PR unite)
- [ ] Branch `debug/paint-undo-ci` cancellato (diagnostica temporanea, "do not merge", mai unito)
- [ ] Impostazioni repo -> General -> **Automatically delete head branches** attivo (voce H: cosi i prossimi branch spariscono da soli dopo il merge)

**Perche**: le PR #1-#53 sono chiuse (52 unite, la #4 di Dependabot chiusa senza merge) e i loro branch restano. La sessione cloud puo unire le PR ma non cancellare i branch (il proxy lo blocca).

**Branch gia uniti da cancellare (48)**: `chore/governance-and-release`, `ci/lighthouse-stable-median`, `ci/supply-chain-hardening`, `dependabot/github_actions/treosh/lighthouse-ci-action-13.8.0`, `docs/audit-v7-confirm`, `docs/audit-v8-final`, `docs/english-docs`, `docs/handover-2026-12-07-evening`, `docs/handover-2026-12-07-night`, `docs/m3-m10-governance`, `docs/m7-maturity-l4`, `docs/plan-status-2026-12-07`, `docs/public-surfaces-td033`, `feat/a11y-and-responsive`, `feat/a11y-keyboard-sr`, `feat/alpha-exports`, `feat/distribution-pwa-npm-bootstrap`, `feat/gallery-remix`, `feat/i18n-en`, `feat/m9-a11y-orbit`, `feat/n1-embed-wrappers`, `feat/n2-shared-gallery`, `feat/n3-ans-xp-import`, `feat/n4-api-video-export`, `feat/n5-perf-estimator`, `feat/node-graph-fix-and-complete-readme`, `fix/api-same-tick-updates`, `fix/e2e-wait-automation-api`, `fix/logger-and-error-handling`, `fix/rename-and-functional-bugs`, `fix/three-context-loss`, `fix/timeline-untrusted-keyframes`, `perf/bundle-lazy-3d`, `perf/lazy-video-export`, `perf/m6-bundle-budget`, `refactor/app-remaining-slices`, `refactor/app-store-slices`, `refactor/config-slice`, `refactor/m2-app-phase4`, `refactor/m5-complexity`, `refactor/paint-studio-split`, `refactor/render-step-passes`, `security/fase-0-hardening`, `security/m8-csp-relay`, `test/coverage-and-golden-frames`, `test/engine-safety-net`, `test/golden-independent-scenes`, `test/m4-low-coverage`

Note: `fix/rename-and-functional-bugs` e `test/coverage-and-golden-frames` risultano "avanti" di 1-2 commit rispetto a `main`: sono solo i merge commit delle PR impilate #5-#9 (incidente del 2026-12-07, [post-mortem](./runbooks/post-mortem-2026-12-07-pr-impilate.md)); il contenuto e in `main` tramite la #11. Si possono cancellare. Dopo il merge di questa PR cancella anche il suo branch `docs/v9-handover`.

**Come** (app GitHub): repo -> **Branches** -> cestino accanto a ciascun branch elencato (non `main`). Da PC, in alternativa: `git push origin --delete <branch> <branch> ...` oppure `gh api -X DELETE repos/andreafinazziinfo/glyphart-studio/git/refs/heads/<branch>` (dal tuo PC, non dal cloud).

**Aggiornamento 2026-12-28 (comando unico)**: il 28 dicembre ho riverificato con `gh api repos/andreafinazziinfo/glyphart-studio/compare/main...<branch>` che tutti i branch qui sotto hanno 0 commit non presenti in `main` (compresi quelli nati dopo il 14 dicembre, le due PR Dependabot unite il 28 e i residui `fix/*`, `feat/*`, `docs/*` della sessione cloud). Il tentativo di cancellarli dal cloud e fallito con 403 del proxy. Dal PC, in una sola riga (84 branch; `main` e `debug/paint-undo-ci` esclusi, il secondo e il punto sopra):

```bash
git push origin --delete chore/governance-and-release ci/lighthouse-stable-median ci/supply-chain-hardening dependabot/github_actions/minor-and-patch-4997c1283a dependabot/github_actions/treosh/lighthouse-ci-action-13.8.0 dependabot/npm_and_yarn/minor-and-patch-8c430ef2c3 dependabot/npm_and_yarn/minor-and-patch-9718406b4e docs/audit-v7-confirm docs/audit-v8-final docs/audit-v9 docs/docs-manuals docs/docs-readmes docs/english-docs docs/handover-2026-12-07-evening docs/handover-2026-12-07-night docs/m3-m10-governance docs/m7-maturity-l4 docs/next-session-v10b docs/next-session-v10c docs/next-session-v10d docs/next-session-v10e docs/plan-status-2026-12-07 docs/public-surfaces-td033 docs/v9-handover docs/v10-handover feat/a11y-and-responsive feat/a11y-keyboard-sr feat/alpha-exports feat/api-grid-depth-methods feat/distribution-pwa-npm-bootstrap feat/f3-edge-grid feat/f4-multiscene feat/f5-text-reveal feat/f6-headless-render feat/f7-depth feat/f11-natural-elements-gpu feat/gallery-remix feat/i18n-en feat/m9-a11y-orbit feat/n1-embed-wrappers feat/n2-shared-gallery feat/n3-ans-xp-import feat/n4-api-video-export feat/n5-perf-estimator feat/node-graph-fix-and-complete-readme feat/player-td061-063 feat/q6-detection feat/q8-coverage feat/q9-csp feat/q12-axe feat/scenes-ux feat/td065-style-catalogs feat/td068-sequence-playback fix/api-same-tick-updates fix/depth-copilot-hardening fix/e2e-flakes-ci fix/e2e-sequence-preview-split fix/e2e-wait-automation-api fix/f11-followup fix/logger-and-error-handling fix/owner-decisions-2026-12-27 fix/player-cli-v7-reveal fix/rename-and-functional-bugs fix/td070-f4-followups fix/td071-export-reproducible fix/three-context-loss fix/timeline-untrusted-keyframes perf/bundle-lazy-3d perf/lazy-video-export perf/m6-bundle-budget refactor/app-remaining-slices refactor/app-store-slices refactor/config-slice refactor/m2-app-phase4 refactor/m5-complexity refactor/paint-studio-split refactor/q7-architecture refactor/render-step-passes security/fase-0-hardening security/m8-csp-relay test/coverage-and-golden-frames test/engine-safety-net test/golden-independent-scenes test/m4-low-coverage
```

I branch che non esistono piu danno un errore innocuo. Con **Automatically delete head branches** attivo i prossimi spariscono da soli.

**Verifica**: in Branches restano solo `main` (piu eventuali branch di Dependabot e PR aperte).

---

# Gruppo 3: sicurezza, community e ripristino (K-N)

## K. Galleria della community: crea il repository e modera (Piano v9 N2, TD-055)

*Dove*: telefono (sito desktop) o PC · *Sblocca*: la scheda Community dello Studio

- [ ] Repository pubblico `andreafinazziinfo/glyphart-gallery` creato con `index.json` vuoto
- [ ] Impostazioni: branch `main` protetto, Actions disattivate, **GitHub Pages NON attivo**
- [ ] Prima pubblicazione di prova dallo Studio (fork + PR) e prima moderazione

**Perche**: lo Studio legge la galleria da `https://raw.githubusercontent.com/andreafinazziinfo/glyphart-gallery/main/` e pubblica aprendo la pagina "nuovo file" di quel repository. Una sessione cloud non deve creare repository ne cambiare impostazioni del tuo account. Finche il repository non esiste la scheda **Community** mostra "non ancora disponibile" (nessun errore).

**Come** (browser, anche dal telefono in modalita *Sito desktop*, 10 minuti):
1. github.com -> **New repository** -> nome `glyphart-gallery`, **Public**, *Add a README file*.
2. **Add file -> Create new file**, nome `index.json`, contenuto:
   ```json
   { "format": "glyphart-gallery-index", "version": 1, "items": [] }
   ```
   Commit su `main`. Crea anche `works/.gitkeep` e `thumbs/.gitkeep`.
3. Aggiungi un `LICENSE` per i contenuti (consigliato CC-BY-4.0) e nel README il link a `docs/GALLERY.md` dello Studio.
4. Settings -> **Actions** -> *Disable actions*. Settings -> **Pages**: lascia *None* (Pages servirebbe i file sulla stessa origine dello Studio, vedi `docs/GALLERY.md`). Settings -> **Branches/Rulesets**: proteggi `main` (PR obbligatoria).
5. Prova: Studio -> `G` -> **Pubblica** -> **Apri su GitHub** da un secondo account (o dal tuo: GitHub propone un branch + PR). Controlla che il file arrivi in `works/` e che la PR si apra.
6. Moderazione: per ogni PR segui la checklist di `docs/GALLERY.md`, unisci, poi aggiungi la voce in `index.json`.

**Verifica**: `https://raw.githubusercontent.com/andreafinazziinfo/glyphart-gallery/main/index.json` risponde con il JSON; nello Studio la scheda **Community** mostra il lavoro di prova (entro ~5 minuti, cache di GitHub) e **Remix** lo apre con "Remix di ...". Se l'URL "nuovo file" di un lavoro piccolo da errore 414, dillo alla prossima sessione (tetto in `src/gallery/publishLink.ts`).

---

## L. Sicurezza residua: revisione umana del relay, secret scanning, host consentiti (Piano v9 M8)

*Dove*: PC (la revisione), telefono per le impostazioni

- [ ] Revisione umana indipendente del relay MCP con [docs/security/RELAY_REVIEW.md](./docs/security/RELAY_REVIEW.md)
- [ ] Secret scanning e push protection verificati attivi nelle impostazioni GitHub
- [ ] (Quando serve) decisione su altri host per modelli 3D o LLM
- [ ] (Facoltativo, Piano v10 Q9) Header CSP reale con un proxy davanti a Pages

**Perche**: la voce M8 del piano v9 chiede una revisione del relay fatta da una persona che non l'ha scritto: la PR #38 ha avuto solo la revisione di un secondo agente. Le impostazioni di sicurezza del repo rispondono 403 alle sessioni cloud (TD-025). La CSP ora elenca gli host uno per uno: un host nuovo va aggiunto a mano (TD-046).

**Come**:
1. **Revisione del relay** (mezza giornata, dal PC; puo farla anche una persona di fiducia): segui la checklist in `docs/security/RELAY_REVIEW.md` sul commit di `main` dopo il merge della PR #38. Per un problema sfruttabile usa un *security advisory* privato (scheda Security del repo), altrimenti un'issue. Poi scrivi esito, data e commit nella tabella "Reviews" di `SECURITY.md` (o manda l'esito alla prossima sessione, che aggiorna il file e TD-047).
2. **Secret scanning e push protection** (anche dal telefono, sito desktop): Settings, *Code security* (o *Advanced Security*), controlla che **Secret Protection** / *Secret scanning* e **Push protection** siano *Enabled*. Se non lo sono, attivali.
3. **Host**: oggi sono consentiti `raw.githubusercontent.com` per i modelli e OpenAI, OpenRouter, Anthropic, Google Gemini, Groq, Mistral, Together, DeepSeek per il Copilot (piu localhost). Se ti serve un altro host (un CDN per i GLB, un altro provider, un Ollama su un altro PC della rete), dillo alla prossima sessione: va aggiunto a `index.html` e a `src/security/cspPolicy.ts`.
4. **Header CSP reale (facoltativo, Piano v10 Q9, TD-044)**: la CSP e nel `<meta>` (gia senza `'unsafe-inline'` e con Trusted Types applicati), ma il `<meta>` non puo avere `frame-ancestors` ne inviare report. Se metti un proxy davanti a Pages (es. Cloudflare con il tuo dominio, voce W): aggiungi alle risposte HTML l'header `Content-Security-Policy` uguale al `<meta>` di `index.html` piu `frame-ancestors 'none'`, e un `Content-Security-Policy-Report-Only` con `report-to` verso un endpoint tuo. Poi dillo alla prossima sessione, che aggiorna `SECURITY.md` e TD-044.

**Verifica**: riga "Live MCP relay" in `SECURITY.md` con esito e data; la pagina Settings mostra *Secret scanning: Enabled* e *Push protection: Enabled*.

---

## M. Test relay MCP con Claude Desktop (Windows 11)

*Dove*: PC · *Sblocca*: V

- [ ] Provato

**Perche**: il relay ora richiede un token: la configurazione reale del client non si prova in cloud.

**Come**: avvia `npm run mcp:relay` (crea il token in `~/.glyphart/relay-4179.token`, cioe `C:\Users\<tu>\.glyphart\relay-4179.token`). Nel file di configurazione di Claude Desktop, nella voce del server MCP, aggiungi `"env": { "GLYPHART_RELAY_TOKEN": "<contenuto del file token>" }`; incolla lo stesso token nel pannello Live MCP dello Studio. Segui [packages/mcp-bridge/README.md](./packages/mcp-bridge/README.md), riavvia Claude Desktop e chiedi di cambiare una scena. Prova anche un token sbagliato (deve essere rifiutato).

**Verifica**: la tab reagisce ai comandi col token giusto e li ignora con uno sbagliato. Anomalie: [runbooks/relay-mcp-compromesso.md](./runbooks/relay-mcp-compromesso.md).

---

## N. Monitor Pages e drill di ripristino (SLO e DR, Piano v9 M7)

*Dove*: PC (il monitor anche dal telefono) · *Sblocca*: maturita livello 4 (TD-043)

- [ ] Monitor esterno attivo sul sito
- [ ] Drill di rollback Pages eseguito e annotato
- [ ] Mirror del repo creato e clone di prova verificato

**Perche**: [docs/SLO.md](./docs/SLO.md) (SLO 1 oggi non misurato) e [docs/DR_BACKUP_PLAN.md](./docs/DR_BACKUP_PLAN.md) (restore mai provato). Servono per il livello 4 di maturita e non si possono fare dal cloud.

**Come** (dal PC; il punto 1 va bene anche dal telefono):
1. **Monitor**: crea un account gratuito su un servizio di uptime (es. UptimeRobot), nuovo monitor HTTP(s) su `https://andreafinazziinfo.github.io/glyphart-studio/`, intervallo 5 minuti, avviso e-mail. Segna la data in `docs/SLO.md` (tabella Registro).
2. **Mirror**: `git clone --mirror https://github.com/andreafinazziinfo/glyphart-studio.git glyphart-studio-mirror.git` in una cartella fuori dal repo; poi `git clone glyphart-studio-mirror.git prova && cd prova && npm ci && npm run check` (deve passare). Aggiorna il mirror ogni settimana con `git -C glyphart-studio-mirror.git remote update`.
3. **Drill di rollback Pages**: su GitHub crea un tag leggero sul commit attuale di `main` (Releases, *Draft a new release*, tag `site-v6.0.0`, *Publish* come pre-release o solo il tag). Poi Actions, *Deploy to GitHub Pages*, *Run workflow*, scegli il tag `site-v6.0.0` e avvia. Cronometra dal clic a quando `curl -fsS https://andreafinazziinfo.github.io/glyphart-studio/ | grep -c './assets/'` risponde >= 1. Se GitHub rifiuta il tag per la regola dell'environment `github-pages`, annotalo: il piano usa allora il revert in PR.
4. Annota data, tempo ed esito nel "Registro dei drill" di `docs/DR_BACKUP_PLAN.md` (anche solo mandando l'esito alla prossima sessione, che aggiorna il file).

**Verifica**: monitor "Up" nel pannello del servizio; clone dal mirror con `npm run check` verde; run di deploy da tag verde e sito raggiungibile.

---

# Gruppo 4: prove su dispositivi reali e piattaforme (O-V)

## O. Test accessibilita con screen reader reali (TD-024)

*Dove*: PC (NVDA) e telefono Samsung (TalkBack)

- [ ] NVDA su Windows 11 (Chrome o Edge, ultima versione)
- [ ] TalkBack sul Samsung Android (Chrome)

**Perche**: le prove automatiche (axe, snapshot ARIA di Playwright, tastiera) non dicono come *suona* l'interfaccia. Gli screen reader non girano nelle sessioni cloud.

**Come, NVDA** (scarica gratis da nvaccess.org, avvia con `Ctrl + Alt + N`, apri lo Studio in locale o su GitHub Pages; `Insert` e il tasto NVDA):
1. **Pagina e lingua**: all'apertura NVDA legge il titolo; la voce deve essere italiana (se legge in inglese, `<html lang>` non e applicato). `Tab` una volta: "Vai al contenuto principale"; `Invio` porta al viewport.
2. **Landmark**: `D` scorre i landmark: barra strumenti, "Sorgente e scena", "Anteprima GPU live", "Ispettore proprieta", "Timeline e preset". Atteso: nessun landmark senza nome.
3. **Canvas**: sul viewport (ora un controllo focalizzabile, ruolo "applicazione") NVDA legge "Anteprima ASCII GPU live..." seguito dalla descrizione e dalle istruzioni ("Usa le frecce per orbitare..."). Con il focus sul canvas premi frecce, `+`, `-`, `Home`: NVDA deve annunciare "Vista 3D: rotazione ..." (se in modalita applicazione NVDA non passa i tasti, annotalo) e il testo seguente: la descrizione ("Scena: ..., resa in ..., effetti ..."). `Tab` fino a "Descrivi la scena" (compare solo col focus), `Invio`: si apre la regione con la descrizione; "Fotogramma come testo ASCII" si espande; `Esc` chiude e il focus torna sul pulsante. Annota se la lettura del testo ASCII e utilizzabile o solo rumore.
4. **Pulsanti a stato**: dopo `Tab` su "Split-View Originale vs ASCII" NVDA dice "pulsante a due stati, non premuto/premuto"; cambia stato con `Spazio`. Stesso controllo per un pulsante stile nell'Ispettore (es. "Halftone Dots").
5. **Schede**: nell'Ispettore (Scena, Stile, Colori, VFX) e nell'Export Center il lettore dice "scheda, 1 di 4"; le frecce sinistra/destra cambiano scheda e leggono il nuovo pannello.
6. **Slider**: sull'Ispettore, "Dimensione Cella / Glifo" deve dire "8px" (non solo "8"); frecce su/giu cambiano il valore e lo rileggono con l'unita.
7. **Toast**: `Ctrl + S` (salva): NVDA annuncia il messaggio senza spostare il focus. Con scena "Video / Foto / Cam" e "Attiva Webcam Live" senza webcam: l'errore viene annunciato subito (assertivo).
8. **Export**: apri Export Center (`Ctrl + E`), scegli GIF da 2 sec: NVDA annuncia "Esportazione GIF avviata", poi i passi 25/50/75% e "completata"; il focus resta nella finestra. Provalo anche con "Annulla".
9. **Command Palette** (`Ctrl + K`): scrivi "paint", con le frecce NVDA legge ogni risultato ("opzione, 1 di N"), `Invio` esegue.
10. **Paint** (tasto `3`): `Tab` fino a "Strumenti di disegno" (barra strumenti: una sola tappa, frecce per cambiare strumento), poi al canvas ("Canvas Paint, griglia ..."): frecce muovono il cursore e NVDA legge "Cella X, Y"; `Spazio` abbassa la penna ("penna abbassata"), le frecce disegnano, `Spazio` la solleva.
11. **Timeline**: `Tab` fino al marker di un keyframe: NVDA legge nome e tempo; frecce sinistra/destra lo spostano (0,1 s, con Maiusc 1 s), `Canc` lo elimina.
12. **Builder 3D**: scena "3D Builder", aggiungi una Sphere: il gruppo "Oggetto Sphere" ha un pulsante di selezione a due stati; gli slider Pos X/Y/Z leggono il valore.
13. **Scheda Community** (tasto `G`, scheda "Community"): l'elenco e "Lavori della community"; ogni scheda ha "Apri", "Remix" e "Sorgente" (il link dice "Sorgente: apri il file di ... su GitHub (nuova scheda)"); con la rete bloccata il messaggio d'errore va letto e "Riprova" e raggiungibile da tastiera. Dopo "Remix" l'avviso "Shader GLSL dal link non attivato" viene annunciato senza spostare il focus.
14. **Import Paint** (Paint, pulsante "Importa"): scegli un `.ans` valido: NVDA annuncia "Importato ... celle ... nuovo frame"; poi un file non valido (es. un `.xp` che non e gzip): l'errore viene annunciato.
15. **Stimatore e export pesanti**: con il HUD attivo (pulsante "Telemetria GPU") il badge dice "PESANTE · stima ... ms" e "voce top"; in Export Center scegli la durata piu lunga a 60 FPS e premi MP4: compare l'avviso di export pesante, letto subito (ruolo alert), con "Esporta comunque" e "Indietro". Durante un export lanciato dall'API (banner "Export API ... in corso"), il progresso e annunciato e "Annulla" e raggiungibile.

**Come, TalkBack** (Impostazioni, Accessibilita, TalkBack; `Esplora al tocco`; scorri con un dito a destra/sinistra tra gli elementi):
1. Apri lo Studio in Chrome: scorri fino al viewport, TalkBack legge l'etichetta del canvas e la descrizione.
2. Pulsanti a stato: TalkBack dice "attivato/disattivato" per Split-View, pannelli sinistro/destro, stile attivo.
3. Slider: scorri fino a uno slider e usa i controlli del volume o "scorri su/giu con due dita" per cambiare il valore; deve leggere l'unita (es. "8px").
4. Toast ed export: stessa verifica dei punti 7 e 8 (l'annuncio deve arrivare senza muovere il focus).
5. Menu "Altre azioni" (compare sul telefono, larghezza stretta): si apre, il primo elemento prende il focus, "Indietro" lo chiude.
6. Con "Rimuovi animazioni" attivo (Impostazioni, Accessibilita, Rimuovi animazioni) ricarica lo Studio: l'animazione deve partire in pausa (pulsante "Riproduci animazione").

**Verifica**: per ogni punto annota OK / non OK / commento. Per ogni "non OK" aprire una issue con titolo "a11y: <punto>" (screenshot non serve; basta il testo letto dal lettore). Quando tutti i punti sono OK chiudi TD-024 nel ledger.

---

## P. Prestazioni con GPU reale

*Dove*: PC con GPU · *Sblocca*: Q

- [ ] FPS misurati per template

**Come**: apri la Galleria (`T`), per alcuni template (almeno uno leggero, uno con 3D, uno con GLSL) guarda gli FPS (overlay dello Studio o DevTools -> Performance) e fai un export MP4 di 10 s.

**Verifica**: tabella template/FPS da passare alla prossima sessione.

---

## Q. Taratura dello stimatore di costo su GPU reale (Piano v9 N5, TD-053)

*Dove*: PC con GPU · Facoltativo, dopo P

- [ ] Facoltativo, serve un PC con GPU

**Come**: apri lo Studio, attiva l'HUD di telemetria (in basso a sinistra) e per 4-5 template diversi (uno leggero, uno con 3D e bloom, uno con piu layer) annota la **fascia** (LEGGERA / MEDIA / PESANTE), la **stima** in ms e gli FPS reali. Per forzare un frame lento alza la risoluzione della finestra (4K) e porta bloom, scie e RGB split al massimo.

**Verifica**: la fascia deve ordinare i casi come li senti (il leggero a 60 FPS, il pesante sotto i 40). Se un caso e fuori posto scrivi quale nella prossima sessione: i pesi sono in `src/perf/costEstimator.ts` (`WEIGHTS`, `SCENE_MS_PER_MP`).

---

## R. Webcam, microfono, MIDI

*Dove*: PC

- [ ] Webcam (Webcam Vision)
- [ ] Microfono / file audio
- [ ] MIDI

**Perche**: i test cloud usano WebGL software e non hanno periferiche (TD-016).

**Come**: Chrome/Edge sul PC, concedi i permessi e prova ciascuna sorgente; annota anche i fallimenti silenziosi (TD-009).

**Verifica**: ogni sorgente muove i parametri attesi; problemi alla prossima sessione.

---

## S. Prova della lingua inglese / italiana (TD-014 chiuso, residui TD-039)

*Dove*: PC e telefono · Meglio insieme a O

- [ ] Cambio lingua provato sul PC (Chrome o Edge) e sul telefono Samsung
- [ ] Testi inglesi riletti

**Perche**: i test automatici verificano che ogni testo abbia la traduzione e che il cambio lingua funzioni, non che l'inglese suoni naturale ne che i testi lunghi stiano nei pulsanti su un telefono vero.

**Come**:
1. Apri lo Studio (locale o GitHub Pages). Con il browser in italiano l'interfaccia e in italiano. Nella barra superiore, a destra accanto a "Esporta", scegli **English** nel selettore lingua: testata, pannelli e finestre passano in inglese senza ricaricare; ricarica la pagina: resta in inglese.
2. Sul telefono: menu **...** (Altre azioni), voce "Switch to Italian (Italiano)" / "Passa all'inglese (English)". Controlla che nessun pulsante della testata o di Paint sia tagliato o vada a capo male.
3. Con NVDA (voce O) in inglese: la voce deve passare all'inglese (segno che `<html lang="en">` e applicato).
4. Rileggi l'inglese delle finestre principali (Export Center, Galleria, Libreria asset, Template, AI Copilot, Paint). Le correzioni si fanno solo in `src/i18n/messages/en.ts` (e `data.en.ts` per le descrizioni di template e asset).

**Verifica**: annota OK / non OK per i punti 1-4; per una traduzione sbagliata apri una issue "i18n: <chiave o testo>".

---

## T. Prima esecuzione dei golden nel container Docker (TD-022, Piano v9 M4)

*Dove*: PC con Docker Desktop

- [ ] `npm run test:golden:docker` provato sul PC (Docker Desktop installato)

**Perche**: lo script `scripts/golden-docker.sh` e stato scritto da una sessione cloud senza demone Docker: la sintassi e controllata, l'esecuzione no. Serve per sapere se, nello stesso container Playwright della CI, i 9 golden locali tornano a 0 diff (oggi 9/9 divergono sul tuo Chromium).

**Come**: con Docker Desktop avviato, dalla radice della repo: `npm ci` (serve a leggere la versione di Playwright), poi `npm run test:golden:docker`. La prima volta scarica l'immagine `mcr.microsoft.com/playwright:v<versione>-noble` (~2 GB) e fa `npm ci` + build nel container (volume `glyphart-golden-node-modules`). Per tutta la suite: `npm run test:golden:docker -- e2e`.

**Verifica**: 9/9 scene golden verdi. Se divergono ancora, annota quali e di quanto (miniatura) in TD-022: significa che la differenza non e solo il Chromium ma anche font o locale di sistema, e la CI resta l'unica autorita. Se Docker non parte (WSL2 disattivato), dimmelo: non e un problema del repo.

---

## U. Embed per site builder: prova sulle piattaforme (Piano v9 N1, TD-050)

*Dove*: browser · *Dopo*: D (o E)

- [ ] Dopo il primo publish di `@glyphart/player` (voce D): provate le piattaforme che usi

**Perche**: il wrapper React sta *dentro* `@glyphart/player` (sottopercorso `@glyphart/player/react`), quindi non c'e un pacchetto nuovo da pubblicare ne da aggiungere ai workflow `release-npm.yml` / `npm-bootstrap.yml`: il primo publish del player (voce D) lo include gia. Quello che da qui non si puo verificare e il comportamento nelle piattaforme reali (Webflow, Wix, WordPress, Framer): gli URL CDN in `docs/EMBED.md` e nel componente Framer funzionano solo dopo il publish.

**Come** (browser, 10 minuti per piattaforma, con un account di prova):
1. Dallo Studio: Export Center -> **Copy link**. Tieni il link.
2. Webflow / Wix / WordPress: segui la sezione 4 di `docs/EMBED.md` con quel link nell'attributo `preset` e lo script `https://cdn.jsdelivr.net/npm/@glyphart/player@<versione>/dist/glyph-player.global.js`.
3. Framer: Assets -> Code -> New Component, incolla `packages/player/framer/GlyphPlayer.tsx`, trascinalo sulla pagina, incolla il link in **Preset**, pubblica.
4. Se un passo della guida non corrisponde alla piattaforma, dillo alla prossima sessione (aggiorna `docs/EMBED.md`).
5. Dopo ogni nuova release del player aggiorna la versione `@6.0.0` negli URL del componente Framer e di `docs/EMBED.md`.

**Verifica**: su ciascuna pagina pubblicata l'animazione si muove, sta ferma con "Riduci movimento" attivo nel sistema, e la console non mostra errori.

---

## V. Export video dall'API con Chrome vero e Claude Desktop (Piano v9 N4)

*Dove*: PC · *Dopo*: M

- [ ] Provato

**Perche**: in cloud gli E2E usano la Chromium di Playwright, che non ha l'encoder H.264: `exportMp4` dall'API e verificato solo nei test unitari (il percorso e quello del pulsante MP4 dell'Export Center, coperto dai golden in CI). Anche lo strumento MCP `live_studio_export` con un client reale (cartella di uscita su Windows) non si prova da qui.

**Come** (15 minuti, dopo la voce M):
1. Apri lo Studio in Chrome, connetti la tab al relay (AI Copilot -> Live MCP).
2. In Claude Desktop chiedi: "usa live_studio_export con format mp4, durationSec 2" e poi "con format webm-alpha".
3. Facoltativo: imposta `"GLYPHART_EXPORT_DIR": "C:\\Users\\<tu>\\Videos\\glyphart"` nell'`env` del server MCP.

**Verifica**: lo strumento risponde con un `path`; il file si apre (MP4 in un player, WebM trasparente in un editor video o in Chrome); durante l'export la viewport della tab si ferma e poi riparte; una seconda richiesta mentre la prima gira risponde `[EXPORT_BUSY]`.

---

# Gruppo 5: facoltativo (W-X)

## W. Decisione dominio

*Dove*: telefono o PC · Facoltativo (TD-015 e chiuso: il default oggi e GitHub Pages)

- [ ] Deciso: compro `glyphart.studio` / uso GitHub Pages

**Perche**: l'URL di condivisione predefinito `https://glyphart.studio` oggi non risolve (TD-015): i link condivisi sono rotti.

**Come**: (a) compra `glyphart.studio` da un registrar (anche dal telefono), poi repo Settings -> Pages -> Custom domain e record DNS (CNAME verso `andreafinazziinfo.github.io`), *Enforce HTTPS*; oppure (b) usa `https://andreafinazziinfo.github.io/glyphart-studio/` e chiedi alla prossima sessione di cambiare il default.

**Verifica**: l'URL scelto apre lo Studio e un link `#preset=...` condiviso si carica.

---

## X. Installa lo Studio come app (telefono e PC)

*Dove*: telefono e PC · Facoltativo

- [ ] Installato

**Perche**: dopo il merge del PR PWA lo Studio funziona anche offline.

**Come**: Chrome Android -> <https://andreafinazziinfo.github.io/glyphart-studio/> -> menu ⋮ -> **Installa app** (o *Aggiungi a schermata Home*). Quando appare "Nuova versione disponibile — Ricarica" tocca *Ricarica* quando non stai lavorando (mai durante un export). Se l'app resta bloccata su una versione vecchia, apri `.../glyphart-studio/?sw=off` per disinstallare il service worker e svuotare la cache, poi riapri l'URL normale.

**Verifica**: l'icona "GlyphArt" si apre a schermo intero; con modalita aereo lo Studio parte comunque.

**Sul PC** (ex voce D della Parte 2): Chrome/Edge -> apri il sito su GitHub Pages -> icona *Installa* nella barra indirizzi. **Verifica**: finestra standalone, funziona offline (spegni il Wi-Fi e riapri).

---

# Voci chiuse (Y)

## Y. Chiudi la PR Dependabot #4 (TypeScript 7)

- [x] PR #4 chiusa (non unita) — chiusa dal proprietario il 2026-12-07

**Perche**: porta TypeScript 7, che rompe `npm run check` (typecheck/build): unirla manda `main` in rosso.

**Come** (app GitHub o browser): repo -> **Pull requests** -> #4 -> in fondo **Close pull request**. Per non rivederla subito, commenta `@dependabot ignore this major version` prima di chiudere.

**Verifica**: la PR risulta *Closed* e Dependabot non la riapre.

## Z. Scene naturali (ADR-020): fps su GPU reale e golden di CI (follow-up F11)

*Dove*: PC con GPU integrata (e telefono per i passi rapidi) + GitHub Actions dal browser

- [ ] Criterio (b) dell'ADR-020 misurato: `fire_embers`, `water_caustics`, `wind_flow` a **>= 30 fps** in `native` 1080p su GPU integrata
- [ ] (opzionale) baseline golden di CI per le scene 9..11

**Perche**: il criterio di falsificazione (b) dell'ADR-020 non e mai stato misurato (SwiftShader nel cloud non e una GPU reale). Se una scena scende sotto 30 fps l'ADR va rivisto (meno ottave o una sola passata Voronoi).

**Come (prima dal telefono)**: apri lo Studio dal telefono (PWA, voce X), scegli la scena dal pannello Scene, attiva l'HUD fps (telemetria) e guarda il valore per ~10 s per ciascuna delle 3 scene; annota il modello del telefono. **Poi dal PC con GPU integrata**: `npm run build && npm run preview`, apri lo Studio in Chrome, stile `native`, risoluzione 1080p, stesse 3 scene, annota gli fps dell'HUD (tienila in primo piano, niente altre schede pesanti). Dimmi i numeri: li scrivo nell'ADR-020 (o apro la revisione se < 30).

**Golden (opzionale)**: lo smoke E2E delle 3 scene ora e deterministico (orologio finto, due frame della stessa scena), ma non c'e una baseline di pixel per le scene 9..11. Se la vuoi: GitHub -> Actions -> workflow **CI** -> *Run workflow* sul branch della PR, `update_baselines` = `golden` (workflow `Update E2E baselines`); il job rigenera le baseline col Chromium di CI e pusha un commit `test(e2e): regenerate ... baselines`. Servira prima aggiungere le 3 scene alla lista di `e2e/golden/engine-frames.spec.ts`; non committare baseline generate in locale (TD-022).

**Verifica**: 3 numeri >= 30 fps annotati (telefono e PC) e, se fatto, il commit di baseline rivisto nel diff.

---

# Corrispondenza con le vecchie numerazioni

Gli audit storici ([06](./docs/audits/06-audit-confirm-v7.md), [07](./docs/audits/07-audit-finale-v8.md)) e i vecchi post-mortem citano le voci con la numerazione precedente. Tabella di conversione:

| Vecchia voce | Nuova voce |
|--------------|-----------|
| 0 (PR di recupero, pulizia branch) | **J** |
| 1 (organizzazione npm) | **A** |
| 2 (token npm) | **B** |
| 3 (environment `npm` + secret) | **C** |
| 4 (npm bootstrap) | **D** |
| 5 (Trusted Publisher) | **F** |
| 6 (release future) | **G** |
| 7 e F (impostazioni GitHub, check richiesti) | **H** |
| 7bis (PR Dependabot #4) | **Y** |
| 8 (dominio) | **W** |
| 9 e D (installa la PWA) | **X** |
| A (relay con Claude Desktop) | **M** |
| B (webcam, microfono, MIDI) | **R** |
| C (GPU reale) | **P** |
| E (publish dal PC) | **E** (invariata) |
| G (screen reader) | **O** |
| H (lingua) | **S** |
| I (monitor e restore drill) | **N** |
| J (golden in Docker) | **T** |
| K (revisione relay) | **L** |
| L (embed piattaforme) | **U** |
| M (stimatore di costo) | **Q** |
| N (galleria community) | **K** |
| O (export video API) | **V** |
| "Lighthouse" (senza lettera) | **I** |

---

## AA. Stile `edge` (ADR-024, Piano v10 F3): baseline golden di CI

*Dove*: GitHub Actions dal browser (telefono ok)

- [ ] Dopo il merge della PR F3 (o sul suo branch): GitHub -> Actions -> workflow **CI** -> *Run workflow*, `update_baselines` = `golden`, poi rivedi il commit di baseline: deve aggiungere **solo** `e2e/golden/baselines/edge-style.json` e lasciare invariati i 9 file esistenti
- [ ] (opzionale, GPU reale) guarda `edge` con celle piccole (6-8 px) e bloom alto, annota se e leggibile (criterio (b) dell'ADR-024)

**Perche**: le baseline golden si generano solo con il Chromium della CI (TD-022); in locale non si committano. Finche manca `edge-style.json`, `e2e/golden/edge-style.spec.ts` esegue solo i controlli di proprieta (frame non vuoto, diverso da `ascii`, deterministico) e annota `golden-baseline-missing`.

**Verifica**: il job `e2e` verde con il file presente e nessuna annotazione `golden-baseline-missing`.

---

## AB. Immagini con profondità (ADR-026, Piano v10 F7): prova con foto vere ed eventuale stima ML

*Dove*: il tuo PC (Chrome con GPU) e, per la stima ML, una macchina con rete libera

- [ ] Carica 3-4 foto tue (ritratto, paesaggio, oggetto su sfondo chiaro, scena piatta) con la scena **Video / Foto / Cam**, porta **Intensità parallasse** a 0,5 e 1 e guarda se l'effetto con la sola stima integrata è accettabile; annota quali foto sono «tirate» (bordi sfilacciati) o piatte
- [ ] Carica una **mappa di profondità** vera (es. generata da un servizio o da un modello esterno, stesse proporzioni) e confronta con la stima; prova **Inverti profondità** se vicino e lontano sembrano scambiati
- [ ] Misura il costo del warp: DevTools -> Performance, 5 s con *Oscillazione lenta* a intensità 1 su una foto 16:9; il criterio di falsificazione (b) dell'ADR chiede <= ~12 ms per fotogramma (copia di lavoro 768 x 432). Annota il numero in `README` accanto alla tabella FPS (voce P)
- [ ] Prova un export MP4/GIF con la parallasse accesa e controlla che il movimento sia fluido e uguale a due esportazioni consecutive
- [ ] **Decisione sulla stima ML (opzionale)**: se la stima integrata non basta, decidi se aggiungere un modello. Candidato: Depth Anything V2 Small (ONNX, ~25 MB) con `@huggingface/transformers` o `onnxruntime-web`. Prima di aggiungere qualunque cosa: verifica **licenza** del pacchetto e del modello (il progetto e MIT; i pesi *Small* risultano Apache-2.0, *Base/Large* no: da controllare sulla scheda del modello), **CVE** (`npm audit`), dimensione del chunk (deve restare lazy, bundle iniziale invariato) e apri la CSP (`connect-src`) solo verso l'host che serve il modello. Poi chiedi la PR (TD-067 (1)); non va fatto dal sandbox, dove l'host del modello e bloccato

**Perche**: il sandbox non ha foto reali, GPU ne rete verso i modelli: la qualita dell'euristica e il costo su hardware vero si giudicano solo da te. Nessuna di queste azioni blocca il merge.

**Verifica**: annotazioni nel ledger (TD-067) con l'esito; se decidi per il modello, una PR dedicata con ADR.

## AC. Player: scene naturali e animazioni di testo su schermo vero (TD-061 / TD-063, ADR-025)

*Dove*: PC con GPU reale (o telefono) + un account Framer

- [ ] Apri un sito di prova con `<glyph-player scene="fire_embers">` (poi `water_caustics`, `wind_flow`) dalla build locale (`npm run build:player`, poi la pagina di `docs/EMBED.md`): le 3 scene devono muoversi fluide (>= 30 fps) e assomigliare a quelle dello Studio (senza audio)
- [ ] Prova `<glyph-player scene="kinetic_text" kinetic-text="CIAO" kinetic-reveal="typewriter" kinetic-reveal-loop>` con 2-3 preset diversi; con "riduci movimento" attivo nel sistema deve comparire subito il testo finale
- [ ] Framer (voce U, TD-050): incolla `framer/GlyphPlayer.tsx` e controlla che i nuovi controlli (scene naturali, "Text reveal", "Reveal secs", "Reveal loop") compaiano e funzionino
- [ ] Dopo il merge e prima della release del player (voce E): `npm run build:player` e `cd packages/player && npm pack --dry-run` devono elencare 23 file

**Perche**: il cloud usa SwiftShader (non una GPU reale) e Framer non e raggiungibile da qui: la parita dei pixel e provata contro lo Studio, ma fps e resa nei builder no.

**Verifica**: 3 scene fluide, almeno 2 reveal visti dal vivo, Framer mostra i controlli; annota l'esito qui.

## AD. Progetti multi-scena (`.glyph` v7, ADR-027, Piano v10 F4): prova con uno Studio vecchio e decisione sulla sequenza

*Dove*: il tuo PC (Chrome) con lo Studio pubblicato **prima** del merge di F4 (GitHub Pages o l'app installata, voce X) e la build locale della PR

- [ ] Nella build della PR crea un progetto con 2 scene e una variabile, salvalo (`Ctrl+S`): il file deve avere `"format": "glyphart-multiscene"`
- [ ] Apri quel file nello Studio pubblicato (pre-F4): deve comparire «Formato non riconosciuto ...» e il progetto aperto deve restare com'era (nessuna scena cambiata, nessun autosave sovrascritto)
- [ ] Sempre dalla build della PR usa «Esporta la scena come .glyph» su una scena e apri quel file nello Studio pubblicato e con `node packages/mcp-bridge/cli-render.mjs <file>`: deve aprirsi normalmente
- [ ] **Decisione**: servono i metodi di scena e la sequenza nell'API/MCP e nel render headless (TD-068 (2))? Annota la priorita nel ledger (riproduzione ed export della sequenza dallo Studio sono fatti: ADR-031, prova alla voce AG)

**Perche**: il comportamento dello Studio vecchio e verificato dal codice e da un test di contratto, non aprendo davvero una versione pubblicata; la priorita della sequenza e una scelta di prodotto. Nessuna di queste azioni blocca il merge.

**Verifica**: errore chiaro nello Studio vecchio, scena esportata leggibile ovunque; esito e decisione annotati in TD-068.

---

## AE. Render headless: prima esecuzione del workflow con MP4 (TD-056, ADR-028, Piano v10 F6)

*Dove*: telefono (app GitHub o browser con *Sito desktop*) · *Dopo*: merge della PR di F6

- [ ] GitHub -> repository -> **Actions** -> *Headless render (manual)* -> **Run workflow** su `main` con `format = mp4` (gli altri campi lasciali di default)
- [ ] Il job deve finire verde: il passo *Compare frame hashes* scrive "Reproducible: 48 frames ..." nel riepilogo
- [ ] Scarica l'artifact `headless-render-mp4` e apri `render-1.mp4` sul telefono: deve vedersi l'animazione dell'esempio (nastri blu in ASCII, 2 secondi)
- [ ] Facoltativo: rilancia con `format = webm-alpha` (deve essere verde anche questo)

**Perche**: l'MP4 richiede l'encoder H.264 di Google Chrome (`--channel chrome`); la Chromium di Playwright normalmente non ce l'ha e il sandbox cloud non puo scaricare Chrome (proxy). Nel cloud sono provati WebM alpha, sequenza PNG e un MP4 con la Chromium del sandbox, non con il Chrome dei runner GitHub. Il workflow e solo manuale: non parte su push o PR e non va aggiunto ai check richiesti.

**Verifica**: run verde con `mp4`, video che si apre; annota qui la data e il link del run. Se fallisce con codice 3 ("no H.264 encoder"), scrivilo qui: la prossima sessione aggiunge l'installazione di Chrome al workflow.

---

## AF. API 5.8.0: griglia e mappa di profondità da un client MCP vero (ADR-030)

*Dove*: il tuo PC (Chrome con GPU + Claude Desktop, Cursor o Claude Code) · *Dopo*: merge della PR e deploy di Pages

- [ ] Riavvia il relay (`npm run mcp:relay`) e il server MCP nel client: le versioni già in esecuzione non conoscono i metodi nuovi e rispondono `not in the 25-method ... allowlist`
- [ ] Con lo Studio collegato chiedi al client di usare `live_studio_capture_cells`, prima senza argomenti e poi con `frame: 48`: deve restituire un percorso; apri il JSON e controlla che `chars` somigli a quello che vedi
- [ ] Carica una foto nello Studio (scena **Video / Foto / Cam**), porta **Intensità parallasse** a 0,5 e applica una mappa PNG con `setDepthMap` (console della pagina o `POST /rpc`): il pannello deve mostrare «Mappa di profondità: API»; con `live_studio_depth_map` e `action: clear` deve tornare la stima
- [ ] Annota quanto impiega `frame: 599, fps: 60`: se supera 25 s risponde `[EXPORT_TIMEOUT]` (criterio di falsificazione (c) dell'ADR)

**Perche**: nel cloud relay, server MCP e Studio sono provati con i test, ma non con un client MCP reale ne con una GPU vera. Nessuna di queste azioni blocca il merge.

**Verifica**: file JSON scritto, mappa visibile e rimossa, tempo del fotogramma 599 annotato qui.

---

## AG. Sequenza multi-scena su PC vero (TD-068, ADR-031)

*Dove*: il tuo PC (Chrome, GPU reale) · *Dopo*: merge della PR della sequenza

- [ ] Apri un progetto con almeno 2 scene e una dissolvenza da 1 s, scheda **Progetto** -> «Riproduci la sequenza»: deve scorrere fluida, con al massimo una breve pausa all'ingresso di una scena, e tornare alla scena aperta
- [ ] **Esporta** -> «Intera sequenza» -> MP4 con un file audio caricato: il video deve avere tutte le scene, la dissolvenza e l'audio in sincrono per tutta la durata
- [ ] Guarda la dissolvenza: la scena in arrivo e ferma sul primo fotogramma finche non finisce. Se ti da fastidio, annotalo in TD-068 (1b)
- [ ] Facoltativo: esporta in ZIP di PNG una sequenza vicina al limite (1.800 fotogrammi, per esempio 60 s a 30 FPS) e controlla che la scheda non si chiuda: la memoria vicino ai limiti non e provata

**Perche**: nel cloud il rendering e via software (SwiftShader): fotogrammi e ripristino sono verificati al pixel, ma fluidita, audio e resa visiva no. Non blocca il merge.

**Verifica**: esito annotato qui.

---
