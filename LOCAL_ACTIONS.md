# Azioni locali — GlyphArt Studio

**Cosa e**: le azioni che una sessione cloud non puo fare, perche servono il tuo PC Windows 11, le impostazioni di GitHub/npm o una decisione tua. Tutto il resto e gia nel repo.
**Quando cancellarlo**: quando tutte le caselle sono spuntate. Non e un artefatto permanente.
**Ultimo aggiornamento**: 2026-12-06

Ogni voce: **perche**, **come**, **come verifico**.

---

## 1. URGENTE: riserva lo scope npm `glyphart`

- [ ] Fatto

**Perche**: i pacchetti si chiamano `@glyphart/player` e `@glyphart/mcp-bridge`. Oggi rispondono 404 su npm: chiunque puo registrare l'organizzazione `glyphart` prima di te e occupare il nome (con rischio di confusione/typosquatting sul bridge, che gira sul tuo PC).

**Come** (gratis, pacchetti pubblici):
1. Entra su <https://www.npmjs.com> con il tuo account (attiva la 2FA se non c'e: Account -> Two-Factor Authentication).
2. Clic sull'avatar -> **Add Organization** -> nome `glyphart` -> piano **Unlimited public packages (free)**.
3. Se `glyphart` e gia preso: scegli un altro scope (es. `glyphart-studio`) e dillo alla prossima sessione, che aggiorna `name` nei due `package.json`, README, CHANGELOG e `release-npm.yml`.

**Verifica**: <https://www.npmjs.com/org/glyphart> esiste ed e tuo.

---

## 2. Primo publish di ciascun pacchetto dal tuo PC

- [ ] `@glyphart/player` pubblicato
- [ ] `@glyphart/mcp-bridge` pubblicato

**Perche**: il Trusted Publishing (OIDC) di npm non puo *creare* un pacchetto nuovo: il primo publish va fatto a mano. Dopo, le release partono dai tag.

**Come** (PowerShell, dopo il merge di questa PR e delle precedenti; Node >= 22):
```powershell
git clone https://github.com/andreafinazziinfo/glyphart-studio.git
cd glyphart-studio
npm login
npm ci
npm run build:player

cd packages\player
npm pack --dry-run          # controlla: LICENSE, README.md, dist/*
npm publish --access public
cd ..\..

cd packages\mcp-bridge
npm pack --dry-run          # controlla: LICENSE, README.md, 3 file .mjs
npm publish --access public
cd ..\..
```
`npm publish` chiede il codice 2FA. Il primo publish dal PC non avra la provenance: e normale, la avranno le release da GitHub.

Alternativa solo se preferisci: un *granular access token* (scope limitato a `@glyphart`, scadenza breve) da usare una volta, poi revocarlo. Non tenerlo come secret nel repo: il workflow usa OIDC e non ne ha bisogno.

**Verifica**: `npm view @glyphart/player version` e `npm view @glyphart/mcp-bridge version` restituiscono `6.0.0`.

---

## 3. Trusted Publisher su npmjs.com (per ogni pacchetto)

- [ ] `@glyphart/player` configurato
- [ ] `@glyphart/mcp-bridge` configurato
- [ ] "Require 2FA and disallow tokens" attivo su entrambi

**Perche**: cosi solo il workflow `release-npm.yml` di questa repo puo pubblicare, senza token a lunga durata, e ogni versione ha la provenance.

**Come** (per ciascun pacchetto): npmjs.com -> pacchetto -> **Settings** -> **Trusted Publisher** -> **GitHub Actions** e compila:
- Organization or user: `andreafinazziinfo`
- Repository: `glyphart-studio`
- Workflow filename: `release-npm.yml`
- Environment name: `npm`

Poi, nella stessa pagina Settings -> **Publishing access** -> **Require two-factor authentication and disallow tokens** -> Update.

**Verifica**: la pagina Settings mostra il Trusted Publisher; il punto 5 (release di prova) pubblica con il badge "Provenance".

---

## 4. Environment GitHub `npm`

- [ ] Creato con revisore obbligatorio

**Perche**: il workflow di release usa `environment: npm`; con un revisore obbligatorio nessun publish parte senza il tuo clic.

**Come**: GitHub -> repo -> **Settings** -> **Environments** -> **New environment** -> nome `npm` -> **Required reviewers** -> aggiungi te stesso -> Save. (Opzionale: **Deployment branches and tags** -> limita ai tag `player-v*` e `mcp-bridge-v*`.)

**Verifica**: alla prima release il run resta in "Waiting" finche non approvi.

---

## 5. Release future

- [ ] Provata una release di prova (es. patch)

**Perche**: processo ripetibile senza PC e senza token.

**Come**:
```powershell
# 1) alza la versione in packages/player/package.json (es. 6.0.1), aggiorna CHANGELOG.md, PR e merge
git checkout main; git pull
git tag player-v6.0.1
git push origin player-v6.0.1      # idem mcp-bridge-v6.0.1 per l'altro pacchetto
```
Poi approva il run in Actions -> **Release npm packages**. Il workflow verifica che la versione nel `package.json` coincida col tag e pubblica con `--provenance`. Alternativa: Actions -> Release npm packages -> Run workflow, campo `tag`.

**Verifica**: `npm view @glyphart/player version` mostra la nuova versione; la pagina npm mostra "Built and signed on GitHub Actions".

---

## 6. Impostazioni GitHub

- [ ] Secret scanning + push protection
- [ ] Branch protection su `main`
- [ ] Discussions attive
- [ ] Private vulnerability reporting attivo

**Perche**: difendono la repo (segreti, merge non verificati) e abilitano il canale descritto in [SECURITY.md](./SECURITY.md).

**Come** (Settings della repo):
1. **Code security** -> *Secret scanning* **Enable**, *Push protection* **Enable**; *Private vulnerability reporting* **Enable**; *Dependabot alerts* e *security updates* **Enable**.
2. **Branches** -> **Add branch ruleset** (o classic rule) per `main`: *Require a pull request before merging*, *Require status checks to pass* con `Quality & Build (Node 22)`, `Quality & Build (Node 24)`, `E2E WebGL Smoke Suite (Chromium SwiftShader)` e `Analyze (javascript-typescript)` (compaiono dopo il primo run), *Block force pushes*. Se sei l'unico sviluppatore e ti blocca, lascia 0 approvazioni richieste ma i check obbligatori.
3. **General** -> Features -> **Discussions** spunta.

**Verifica**: una PR di prova senza check verdi non e unibile; Security -> "Report a vulnerability" e visibile.

---

## 7. Decisione dominio

- [ ] Deciso: compro `glyphart.studio` / uso GitHub Pages

**Perche**: l'URL di condivisione predefinito `https://glyphart.studio` oggi non risolve (TD-015): i link condivisi sono rotti.

**Come**: (a) compra `glyphart.studio` da un registrar, poi repo Settings -> Pages -> Custom domain e record DNS (CNAME verso `andreafinazziinfo.github.io`), HTTPS forzato; oppure (b) usa `https://andreafinazziinfo.github.io/glyphart-studio/` e chiedi alla prossima sessione di cambiare il default.

**Verifica**: l'URL scelto apre lo Studio e un link `#preset=...` condiviso si carica.

---

## 8. Test relay MCP con Claude Desktop (Windows)

- [ ] Provato dopo il merge del PR sicurezza

**Perche**: il PR sicurezza introduce il token del relay: la configurazione reale del client non si puo provare in cloud.

**Come**: dopo il merge, segui la sezione relay di [packages/mcp-bridge/README.md](./packages/mcp-bridge/README.md): avvia `npm run mcp:relay`, imposta il token nel client (file di configurazione di Claude Desktop) e nella tab dello Studio, poi chiedi a Claude di cambiare una scena. Prova anche con un token sbagliato (deve rifiutare).

**Verifica**: la tab reagisce ai comandi con token giusto e ignora quelli con token sbagliato. Se qualcosa e anomalo: [runbooks/relay-mcp-compromesso.md](./runbooks/relay-mcp-compromesso.md).

---

## 9. Test su hardware reale

- [ ] Webcam
- [ ] Microfono / file audio
- [ ] MIDI
- [ ] Prestazioni con GPU reale

**Perche**: i test cloud usano WebGL software (SwiftShader) e non hanno periferiche (TD-016).

**Come**: apri lo Studio (Chrome/Edge) dal tuo PC, concedi i permessi e prova: Webcam Vision, reattivita al microfono e a un file audio, un controller MIDI; esporta un MP4 di 10 s e controlla gli FPS (DevTools -> Performance, o l'overlay dello Studio).

**Verifica**: annota problemi (anche i fallimenti silenziosi, TD-009) e passali alla prossima sessione.

---

## 10. Ordine di merge delle PR aperte

- [ ] Merge nell'ordine

**Perche**: le PR toccano file in parte sovrapposti; questo ordine riduce i conflitti.

**Come**: 1) PR dei fix funzionali; 2) PR sicurezza (relay, token, threat model); 3) questa PR (governance + release). Rebase/aggiorna ciascuna su `main` dopo il merge della precedente e attendi la CI verde. Dopo il merge: punti 6, 4 e 3 sopra, poi la release.

**Verifica**: `main` ha CI verde (Quality Node 22/24, E2E, CodeQL) e il deploy Pages e andato a buon fine.
