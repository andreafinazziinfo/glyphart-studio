# Azioni locali — GlyphArt Studio

**Cosa e**: le azioni che una sessione cloud non puo fare (impostazioni GitHub/npm, decisioni tue, hardware reale). Tutto il resto e gia nel repo.
**Quando cancellarlo**: quando tutte le caselle sono spuntate. Non e un artefatto permanente.

## Stato

- 2026-12-07: PR #1, #2 e #3 (fix funzionali, governance + release, sicurezza fase 0) sono in `main`. Le voci "ordine di merge" e "test del PR sicurezza" della versione precedente sono chiuse o spostate sotto.
- 2026-12-07: **non hai il PC**, quindi la parte 1 e pensata per essere fatta *solo dal telefono* (Android: browser + app GitHub). La parte 2 aspetta il PC.
- I pacchetti `@glyphart/player` e `@glyphart/mcp-bridge` **non sono ancora su npm**; lo scope `glyphart` non e ancora riservato.
- 2026-12-07: PR #5-#11 unite (la #11, recupero della #6, e in `main`); la PR Dependabot #4 (TypeScript 7) e stata chiusa dal proprietario. Restano i branch da cancellare (verificato: esistono ancora tutti e 9) e le voci npm/GitHub.
- 2026-12-08: PR #12-#35 unite (audit finale v8: **7,75/10**). Dal cloud non resta nulla del piano v8; restano solo le voci di questo file. Le voci 1-6 (npm + release) valgono da sole circa +0,15 sul voto.
- Ultimo aggiornamento: 2026-12-08 (verifica: `@glyphart/*` ancora 404 su npm; 0 release; cancellazione automatica dei branch disattivata)

Ogni voce: **perche**, **come**, **come verifico**.

---

# Parte 1 — Dal telefono (app GitHub / browser)

## 0. Unisci la PR di recupero e pulisci i branch

- [x] PR "PWA e npm su main (recupero di #6)" unita (#11, 2026-12-07)
- [ ] Branch gia uniti cancellati (verificato il 2026-12-08: 33 branch, tutti gia su `main`; la sessione cloud puo unire le PR ma non cancellare i branch): `chore/governance-and-release`, `ci/supply-chain-hardening`, `debug/paint-undo-ci`, `docs/audit-v7-confirm`, `docs/audit-v8-final`, `docs/english-docs`, `docs/handover-2026-12-07-evening`, `docs/handover-2026-12-07-night`, `docs/plan-status-2026-12-07`, `docs/public-surfaces-td033`, `feat/a11y-and-responsive`, `feat/a11y-keyboard-sr`, `feat/alpha-exports`, `feat/distribution-pwa-npm-bootstrap`, `feat/gallery-remix`, `feat/i18n-en`, `feat/node-graph-fix-and-complete-readme`, `fix/api-same-tick-updates`, `fix/logger-and-error-handling`, `fix/rename-and-functional-bugs`, `fix/three-context-loss`, `fix/timeline-untrusted-keyframes`, `perf/bundle-lazy-3d`, `perf/lazy-video-export`, `refactor/app-remaining-slices`, `refactor/app-store-slices`, `refactor/config-slice`, `refactor/paint-studio-split`, `refactor/render-step-passes`, `security/fase-0-hardening`, `test/coverage-and-golden-frames`, `test/engine-safety-net`, `test/golden-independent-scenes` (piu `docs/audit-v8-final` dopo il merge)
- [ ] Impostazioni repo → General → **Automatically delete head branches** attivo (cosi i prossimi branch spariscono da soli dopo il merge)

**Perche**: le PR #5-#10 sono unite; la #6 era finita in un branch intermedio e torna su `main` con la PR di recupero. I branch rimasti non servono piu e la sessione cloud non puo cancellarli.

**Come** (app GitHub): Pull requests → la PR di recupero → **Merge pull request**. Poi repo → **Branches** → cestino accanto a ciascun branch elencato (non `main`).

**Verifica**: su `main` esistono `src/pwa/register.ts` e `.github/workflows/npm-bootstrap.yml`; la CI di `main` e verde; in Branches resta solo `main` (piu eventuali branch di Dependabot).

---

> Per le pagine di impostazioni GitHub e npmjs.com apri il browser del telefono e attiva **Sito desktop** (menu ⋮ di Chrome -> *Sito desktop*): le versioni mobili nascondono diverse opzioni. L'app GitHub apre le Impostazioni solo in parte, usa il browser.

## 1. URGENTE: crea l'organizzazione npm `glyphart`

- [ ] Fatto

**Perche**: oggi `@glyphart/*` risponde 404 su npm: chiunque puo registrare l'organizzazione `glyphart` prima di te e occupare il nome (rischio typosquatting sul bridge, che gira sul tuo PC).

**Come** (gratis, pacchetti pubblici):
1. Browser -> <https://www.npmjs.com/login>, accedi (o crea l'account). Usa *Sito desktop*.
2. Avatar in alto a destra -> **Account** -> **Two-Factor Authentication** -> attiva la 2FA (app authenticator, o passkey/YubiKey via NFC). Salva i codici di recupero.
3. Avatar -> **+ Add Organization** -> nome `glyphart` -> piano **Unlimited public packages (Free)** -> **Create**.
4. Se `glyphart` e gia preso: scegli un altro scope (es. `glyphart-studio`) e dillo alla prossima sessione, che aggiorna `name` nei due `package.json`, README, CHANGELOG e `release-npm.yml`.

**Verifica**: <https://www.npmjs.com/org/glyphart> si apre e ti elenca come owner.

---

## 2. Crea un token granulare npm (a scadenza breve)

- [ ] Creato (non incollarlo in chat ne in file)

**Perche**: il Trusted Publishing non puo *creare* un pacchetto che non esiste: il primo publish usa un token usa-e-getta, poi lo elimini (punto 5).

**Come** (browser, Sito desktop):
1. npmjs.com -> avatar -> **Access Tokens** -> **Generate New Token** -> **Granular Access Token**.
2. Token name: `glyphart-bootstrap`. Expiration: **7 days**.
3. **Packages and scopes**: permessi **Read and write**, *All packages*  (il pacchetto non esiste ancora, quindi non puoi sceglierlo per nome).
4. **Organizations**: seleziona `glyphart` con permesso **Read and write**.
5. **Generate token**, conferma con la 2FA e **copia subito il token** (si vede una volta sola, tienilo negli appunti).

**Verifica**: il token compare in *Access Tokens* con scadenza tra 7 giorni.

---

## 3. Environment GitHub `npm` + secret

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

## 4. Lancia "npm bootstrap" (prima in prova, poi per davvero)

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

## 5. Trusted Publisher, poi elimina token e secret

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

## 6. Release future dal telefono

- [ ] Provata una release di prova (patch)

**Perche**: l'app GitHub non crea tag con `git push`, ma una *Release* crea il tag e fa partire `release-npm.yml` (trigger sui tag `player-v*` / `mcp-bridge-v*`).

**Come**:
1. Alza la versione in `packages/player/package.json` (es. `6.0.1`) e aggiorna `CHANGELOG.md`: da browser (matita sul file) o chiedendolo a una sessione; PR e merge in `main`.
2. Repo -> **Releases** -> **Draft a new release** -> **Choose a tag** -> scrivi `player-v6.0.1` -> **Create new tag: player-v6.0.1 on publish**; Target `main`; titolo `player 6.0.1` -> **Publish release**. (Per il bridge: `mcp-bridge-v6.0.1`.)
3. **Actions** -> **Release npm packages** -> approva l'environment `npm`.

**Verifica**: `npm view @glyphart/player version` (o la pagina npm) mostra la nuova versione con "Built and signed on GitHub Actions". Il workflow rifiuta il tag se la versione nel `package.json` non coincide.

---

## 7. Impostazioni GitHub (browser, Sito desktop)

- [ ] Secret scanning + push protection
- [ ] Private vulnerability reporting
- [ ] Ruleset su `main` (file pronto: `.github/rulesets/main.json`) con check obbligatori, niente force push ne cancellazione
- [ ] Cancellazione automatica dei branch uniti ("Automatically delete head branches")
- [ ] Discussions attive

**Perche**: difendono la repo (segreti, merge non verificati) e abilitano il canale di [SECURITY.md](./SECURITY.md).

**Come** (repo -> Settings):
1. **Code security** (o *Advanced Security*): *Secret scanning* **Enable**, *Push protection* **Enable**, *Private vulnerability reporting* **Enable**, *Dependabot alerts* e *security updates* **Enable**.
2. **Ruleset su `main`** (il file e pronto, non serve ricostruirlo a mano; regole e motivi in [docs/GOVERNANCE.md](./docs/GOVERNANCE.md)):
   - **Da PC**: apri il repo su GitHub -> **Settings** -> **Rules** -> **Rulesets** -> **New ruleset** -> **Import a ruleset** -> scegli `.github/rulesets/main.json` (scaricalo da GitHub: apri il file, pulsante *Download raw file*). Controlla che *Enforcement status* sia **Active** e che le righe "Require status checks" siano 7 (Quality & Build Node 22 e 24, E2E shard 1/2 e 2/2, Supply chain, Secret scan, Analyze), poi **Create**.
   - **Da telefono** (browser Android, "Sito desktop" attivo nel menu di Chrome): stessi passi; se il pulsante *Import a ruleset* non e raggiungibile, usa *New branch ruleset* e inserisci a mano: nome `main protection`, Active, target *Default branch*, spunta *Restrict deletions*, *Block force pushes*, *Require a pull request before merging* (0 approvazioni), *Require status checks to pass* con i 7 check sopra (compaiono nel cercatore dopo il primo run; "Strict" lasciato spento).
   - Se un check non compare nel cercatore, apri una PR qualsiasi per far girare la CI e riprova.
   - Facoltativo: spunta anche *Require linear history* solo se vuoi vietare i merge commit (oggi la repo li usa).
   - Lighthouse resta fuori dai richiesti finche le soglie non sono tarate (TD-021).
   - **Salva anche**: *Automatically delete head branches* -> **Settings** -> **General** -> sezione *Pull Requests* -> spunta **Automatically delete head branches**. Serve anche a evitare un nuovo incidente delle PR impilate ([post-mortem](./runbooks/post-mortem-2026-12-07-pr-impilate.md)).
3. **General** -> Features -> spunta **Discussions**.

**Verifica**: `gh api repos/andreafinazziinfo/glyphart-studio/rulesets` non e piu `[]`; una PR con check rossi non e unibile; un `git push --force origin main` viene rifiutato; dopo un merge il branch sparisce da solo; Security -> "Report a vulnerability" e visibile.

---

## 7bis. Chiudi la PR Dependabot #4 (TypeScript 7)

- [x] PR #4 chiusa (non unita) — chiusa dal proprietario il 2026-12-07

**Perche**: porta TypeScript 7, che rompe `npm run check` (typecheck/build): unirla manda `main` in rosso.

**Come** (app GitHub o browser): repo -> **Pull requests** -> #4 -> in fondo **Close pull request**. Per non rivederla subito, commenta `@dependabot ignore this major version` prima di chiudere.

**Verifica**: la PR risulta *Closed* e Dependabot non la riapre.

---

## 8. Decisione dominio

- [ ] Deciso: compro `glyphart.studio` / uso GitHub Pages

**Perche**: l'URL di condivisione predefinito `https://glyphart.studio` oggi non risolve (TD-015): i link condivisi sono rotti.

**Come**: (a) compra `glyphart.studio` da un registrar (anche dal telefono), poi repo Settings -> Pages -> Custom domain e record DNS (CNAME verso `andreafinazziinfo.github.io`), *Enforce HTTPS*; oppure (b) usa `https://andreafinazziinfo.github.io/glyphart-studio/` e chiedi alla prossima sessione di cambiare il default.

**Verifica**: l'URL scelto apre lo Studio e un link `#preset=...` condiviso si carica.

---

## 9. Installa lo Studio come app sul telefono (facoltativo)

- [ ] Installato

**Perche**: dopo il merge del PR PWA lo Studio funziona anche offline.

**Come**: Chrome Android -> <https://andreafinazziinfo.github.io/glyphart-studio/> -> menu ⋮ -> **Installa app** (o *Aggiungi a schermata Home*). Quando appare "Nuova versione disponibile — Ricarica" tocca *Ricarica* quando non stai lavorando (mai durante un export). Se l'app resta bloccata su una versione vecchia, apri `.../glyphart-studio/?sw=off` per disinstallare il service worker e svuotare la cache, poi riapri l'URL normale.

**Verifica**: l'icona "GlyphArt" si apre a schermo intero; con modalita aereo lo Studio parte comunque.

---

# Parte 2 — Dal PC (quando lo avrai)

## A. Test relay MCP con Claude Desktop (Windows 11)

- [ ] Provato

**Perche**: il relay ora richiede un token: la configurazione reale del client non si prova in cloud.

**Come**: avvia `npm run mcp:relay` (crea il token in `~/.glyphart/relay-4179.token`, cioe `C:\Users\<tu>\.glyphart\relay-4179.token`). Nel file di configurazione di Claude Desktop, nella voce del server MCP, aggiungi `"env": { "GLYPHART_RELAY_TOKEN": "<contenuto del file token>" }`; incolla lo stesso token nel pannello Live MCP dello Studio. Segui [packages/mcp-bridge/README.md](./packages/mcp-bridge/README.md), riavvia Claude Desktop e chiedi di cambiare una scena. Prova anche un token sbagliato (deve essere rifiutato).

**Verifica**: la tab reagisce ai comandi col token giusto e li ignora con uno sbagliato. Anomalie: [runbooks/relay-mcp-compromesso.md](./runbooks/relay-mcp-compromesso.md).

## B. Webcam, microfono, MIDI

- [ ] Webcam (Webcam Vision)
- [ ] Microfono / file audio
- [ ] MIDI

**Perche**: i test cloud usano WebGL software e non hanno periferiche (TD-016).

**Come**: Chrome/Edge sul PC, concedi i permessi e prova ciascuna sorgente; annota anche i fallimenti silenziosi (TD-009).

**Verifica**: ogni sorgente muove i parametri attesi; problemi alla prossima sessione.

## C. Prestazioni con GPU reale

- [ ] FPS misurati per template

**Come**: apri la Galleria (`T`), per alcuni template (almeno uno leggero, uno con 3D, uno con GLSL) guarda gli FPS (overlay dello Studio o DevTools -> Performance) e fai un export MP4 di 10 s.

**Verifica**: tabella template/FPS da passare alla prossima sessione.

## D. Installa la PWA sul PC

- [ ] Installata

**Come**: Chrome/Edge -> apri il sito su GitHub Pages -> icona *Installa* nella barra indirizzi. **Verifica**: finestra standalone, funziona offline (spegni il Wi-Fi e riapri).

## F. Check richiesti per i nuovi job CI

- [ ] Fatto insieme alla voce 7 (stesso ruleset)

**Come**: non va fatto a parte. Il ruleset importato nella voce 7 (`.github/rulesets/main.json`) richiede gia `Supply chain (audit, SBOM)` e `Secret scan (gitleaks)` insieme ai check di qualita ed E2E. Lascia `Lighthouse budget (non-blocking)` fuori finche le soglie non sono tarate (TD-021). **Verifica**: una PR con un `npm audit` rosso o un segreto finto non e mergeabile.

## G. Test accessibilita con screen reader reali (TD-024)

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

**Come, TalkBack** (Impostazioni, Accessibilita, TalkBack; `Esplora al tocco`; scorri con un dito a destra/sinistra tra gli elementi):
1. Apri lo Studio in Chrome: scorri fino al viewport, TalkBack legge l'etichetta del canvas e la descrizione.
2. Pulsanti a stato: TalkBack dice "attivato/disattivato" per Split-View, pannelli sinistro/destro, stile attivo.
3. Slider: scorri fino a uno slider e usa i controlli del volume o "scorri su/giu con due dita" per cambiare il valore; deve leggere l'unita (es. "8px").
4. Toast ed export: stessa verifica dei punti 7 e 8 (l'annuncio deve arrivare senza muovere il focus).
5. Menu "Altre azioni" (compare sul telefono, larghezza stretta): si apre, il primo elemento prende il focus, "Indietro" lo chiude.
6. Con "Rimuovi animazioni" attivo (Impostazioni, Accessibilita, Rimuovi animazioni) ricarica lo Studio: l'animazione deve partire in pausa (pulsante "Riproduci animazione").

**Verifica**: per ogni punto annota OK / non OK / commento. Per ogni "non OK" aprire una issue con titolo "a11y: <punto>" (screenshot non serve; basta il testo letto dal lettore). Quando tutti i punti sono OK chiudi TD-024 nel ledger.

---

## H. Prova della lingua inglese / italiana (TD-014 chiuso, residui TD-039)

- [ ] Cambio lingua provato sul PC (Chrome o Edge) e sul telefono Samsung
- [ ] Testi inglesi riletti

**Perche**: i test automatici verificano che ogni testo abbia la traduzione e che il cambio lingua funzioni, non che l'inglese suoni naturale ne che i testi lunghi stiano nei pulsanti su un telefono vero.

**Come**:
1. Apri lo Studio (locale o GitHub Pages). Con il browser in italiano l'interfaccia e in italiano. Nella barra superiore, a destra accanto a "Esporta", scegli **English** nel selettore lingua: testata, pannelli e finestre passano in inglese senza ricaricare; ricarica la pagina: resta in inglese.
2. Sul telefono: menu **...** (Altre azioni), voce "Switch to Italian (Italiano)" / "Passa all'inglese (English)". Controlla che nessun pulsante della testata o di Paint sia tagliato o vada a capo male.
3. Con NVDA (voce G) in inglese: la voce deve passare all'inglese (segno che `<html lang="en">` e applicato).
4. Rileggi l'inglese delle finestre principali (Export Center, Galleria, Libreria asset, Template, AI Copilot, Paint). Le correzioni si fanno solo in `src/i18n/messages/en.ts` (e `data.en.ts` per le descrizioni di template e asset).

**Verifica**: annota OK / non OK per i punti 1-4; per una traduzione sbagliata apri una issue "i18n: <chiave o testo>".

---

## I. Monitor Pages e drill di ripristino (SLO e DR, Piano v9 M7)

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

## J. Prima esecuzione dei golden nel container Docker (TD-022, Piano v9 M4)

- [ ] `npm run test:golden:docker` provato sul PC (Docker Desktop installato)

**Perche**: lo script `scripts/golden-docker.sh` e stato scritto da una sessione cloud senza demone Docker: la sintassi e controllata, l'esecuzione no. Serve per sapere se, nello stesso container Playwright della CI, i 9 golden locali tornano a 0 diff (oggi 9/9 divergono sul tuo Chromium).

**Come**: con Docker Desktop avviato, dalla radice della repo: `npm ci` (serve a leggere la versione di Playwright), poi `npm run test:golden:docker`. La prima volta scarica l'immagine `mcr.microsoft.com/playwright:v<versione>-noble` (~2 GB) e fa `npm ci` + build nel container (volume `glyphart-golden-node-modules`). Per tutta la suite: `npm run test:golden:docker -- e2e`.

**Verifica**: 9/9 scene golden verdi. Se divergono ancora, annota quali e di quanto (miniatura) in TD-022: significa che la differenza non e solo il Chromium ma anche font o locale di sistema, e la CI resta l'unica autorita. Se Docker non parte (WSL2 disattivato), dimmelo: non e un problema del repo.

## K. Sicurezza residua: revisione umana del relay, secret scanning, host consentiti (Piano v9 M8)

- [ ] Revisione umana indipendente del relay MCP con [docs/security/RELAY_REVIEW.md](./docs/security/RELAY_REVIEW.md)
- [ ] Secret scanning e push protection verificati attivi nelle impostazioni GitHub
- [ ] (Quando serve) decisione su altri host per modelli 3D o LLM

**Perche**: la voce M8 del piano v9 chiede una revisione del relay fatta da una persona che non l'ha scritto: la PR #38 ha avuto solo la revisione di un secondo agente. Le impostazioni di sicurezza del repo rispondono 403 alle sessioni cloud (TD-025). La CSP ora elenca gli host uno per uno: un host nuovo va aggiunto a mano (TD-046).

**Come**:
1. **Revisione del relay** (mezza giornata, dal PC; puo farla anche una persona di fiducia): segui la checklist in `docs/security/RELAY_REVIEW.md` sul commit di `main` dopo il merge della PR #38. Per un problema sfruttabile usa un *security advisory* privato (scheda Security del repo), altrimenti un'issue. Poi scrivi esito, data e commit nella tabella "Reviews" di `SECURITY.md` (o manda l'esito alla prossima sessione, che aggiorna il file e TD-047).
2. **Secret scanning e push protection** (anche dal telefono, sito desktop): Settings, *Code security* (o *Advanced Security*), controlla che **Secret Protection** / *Secret scanning* e **Push protection** siano *Enabled*. Se non lo sono, attivali.
3. **Host**: oggi sono consentiti `raw.githubusercontent.com` per i modelli e OpenAI, OpenRouter, Anthropic, Google Gemini, Groq, Mistral, Together, DeepSeek per il Copilot (piu localhost). Se ti serve un altro host (un CDN per i GLB, un altro provider, un Ollama su un altro PC della rete), dillo alla prossima sessione: va aggiunto a `index.html` e a `src/security/cspPolicy.ts`.

**Verifica**: riga "Live MCP relay" in `SECURITY.md` con esito e data; la pagina Settings mostra *Secret scanning: Enabled* e *Push protection: Enabled*.

---

## L. Embed per site builder: prova sulle piattaforme (Piano v9 N1, TD-050)

- [ ] Dopo il primo publish di `@glyphart/player` (punto 4 della Parte 1): provate le piattaforme che usi

**Perche**: il wrapper React sta *dentro* `@glyphart/player` (sottopercorso `@glyphart/player/react`), quindi non c'e un pacchetto nuovo da pubblicare ne da aggiungere ai workflow `release-npm.yml` / `npm-bootstrap.yml`: il primo publish del player (voce 4) lo include gia. Quello che da qui non si puo verificare e il comportamento nelle piattaforme reali (Webflow, Wix, WordPress, Framer): gli URL CDN in `docs/EMBED.md` e nel componente Framer funzionano solo dopo il publish.

**Come** (browser, 10 minuti per piattaforma, con un account di prova):
1. Dallo Studio: Export Center -> **Copy link**. Tieni il link.
2. Webflow / Wix / WordPress: segui la sezione 4 di `docs/EMBED.md` con quel link nell'attributo `preset` e lo script `https://cdn.jsdelivr.net/npm/@glyphart/player@<versione>/dist/glyph-player.global.js`.
3. Framer: Assets -> Code -> New Component, incolla `packages/player/framer/GlyphPlayer.tsx`, trascinalo sulla pagina, incolla il link in **Preset**, pubblica.
4. Se un passo della guida non corrisponde alla piattaforma, dillo alla prossima sessione (aggiorna `docs/EMBED.md`).
5. Dopo ogni nuova release del player aggiorna la versione `@6.0.0` negli URL del componente Framer e di `docs/EMBED.md`.

**Verifica**: su ciascuna pagina pubblicata l'animazione si muove, sta ferma con "Riduci movimento" attivo nel sistema, e la console non mostra errori.

---

## M. Taratura dello stimatore di costo su GPU reale (Piano v9 N5, TD-053)

- [ ] Facoltativo, serve un PC con GPU

**Come**: apri lo Studio, attiva l'HUD di telemetria (in basso a sinistra) e per 4-5 template diversi (uno leggero, uno con 3D e bloom, uno con piu layer) annota la **fascia** (LEGGERA / MEDIA / PESANTE), la **stima** in ms e gli FPS reali. Per forzare un frame lento alza la risoluzione della finestra (4K) e porta bloom, scie e RGB split al massimo.

**Verifica**: la fascia deve ordinare i casi come li senti (il leggero a 60 FPS, il pesante sotto i 40). Se un caso e fuori posto scrivi quale nella prossima sessione: i pesi sono in `src/perf/costEstimator.ts` (`WEIGHTS`, `SCENE_MS_PER_MP`).

---

## N. Galleria della community: crea il repository e modera (Piano v9 N2, TD-055)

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
## O. Export video dall'API con Chrome vero e Claude Desktop (Piano v9 N4)

- [ ] Provato

**Perche**: in cloud gli E2E usano la Chromium di Playwright, che non ha l'encoder H.264: `exportMp4` dall'API e verificato solo nei test unitari (il percorso e quello del pulsante MP4 dell'Export Center, coperto dai golden in CI). Anche lo strumento MCP `live_studio_export` con un client reale (cartella di uscita su Windows) non si prova da qui.

**Come** (15 minuti, dopo la voce A):
1. Apri lo Studio in Chrome, connetti la tab al relay (AI Copilot -> Live MCP).
2. In Claude Desktop chiedi: "usa live_studio_export con format mp4, durationSec 2" e poi "con format webm-alpha".
3. Facoltativo: imposta `"GLYPHART_EXPORT_DIR": "C:\\Users\\<tu>\\Videos\\glyphart"` nell'`env` del server MCP.

**Verifica**: lo strumento risponde con un `path`; il file si apre (MP4 in un player, WebM trasparente in un editor video o in Chrome); durante l'export la viewport della tab si ferma e poi riparte; una seconda richiesta mentre la prima gira risponde `[EXPORT_BUSY]`.

## E. (Facoltativo) Primo publish dal PC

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
`npm publish` chiede il codice 2FA; il publish dal PC non ha provenance. Poi continua dal punto 5 della Parte 1 (Trusted Publisher; niente token da eliminare).

**Verifica**: `npm view @glyphart/player version` e `npm view @glyphart/mcp-bridge version` restituiscono `6.0.0`.

## Lighthouse: soglie e check richiesto (Piano v9 M6)

Il job CI `Lighthouse budget` ora e bloccante. Da fare dopo qualche run su `main`:
1. Apri il job summary di una run CI (sezione "Lighthouse runs") e annota performance, LCP, TBT e byte misurati.
2. Stringi le soglie in `.github/lighthouse/lighthouserc.json` (margine ~20-30% sul peggiore dei valori visti).
3. In GitHub, Settings, Branches, aggiungi `Lighthouse budget` ai check richiesti (il vecchio nome `Lighthouse budget (non-blocking)` non esiste piu).
