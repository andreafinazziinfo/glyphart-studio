# Audit finale v9 — GlyphArt Studio dopo il Piano v9 (PR #36–#54)

> [!IMPORTANT]
> Questo audit e **basato su comandi eseguiti** su `main` (commit `b6f3d50`, merge della PR #54, 2026-12-14), non sui documenti ne sui report degli agenti. Usa **gli stessi 12 settori, gli stessi pesi e la stessa scala** di v7 e v8 ([`06`](./06-audit-confirm-v7.md), [`07`](./07-audit-finale-v8.md)): i numeri sono confrontabili. Un settore sale solo con una prova rieseguita in questa sessione; dove la prova richiede l'owner (impostazioni GitHub, npm, hardware reale) il voto non sale.
>
> **Risultato: 8,42 / 10** (+0,67 rispetto a v8 7,75; +2,58 rispetto all'audit iniziale 5,84). La crescita viene da **Test** (copertura 69,0% -> 90,6%, 766 -> 1.341 test unitari), **Architettura** (`App.tsx` 2.353 -> 124 righe, 0 `useState`, CC 46 -> 1) e **Governance** (review di un secondo agente registrata su tutte le PR CRITICO). Cio che resta sotto il 7: **Distribuzione 5,8** (npm ancora 404, 0 release, 0 tag: tutto nelle mani dell'owner).

Tier: **LIGHT** (solo documentazione). Repo: `andreafinazziinfo/glyphart-studio`. Framework di riferimento: Operational Engineering Framework (sola lettura, copia locale della sessione).

---

## 1. Sintesi

| | Voto |
|---|---|
| Audit reale 2026-12-06 | **5,84 / 10** |
| Audit v7 (2026-12-07, dopo PR #1–#11) | **6,90 / 10** |
| Audit v8 (2026-12-08, dopo PR #12–#34) | **7,75 / 10** |
| **Questo audit v9 (2026-12-14, dopo PR #36–#54)** | **8,42 / 10** (somma pesata esatta: 8,424) |
| Differenza vs v8 | **+0,67** |
| Differenza vs audit iniziale | **+2,58** |
| Stima v8 "con M1-M5 circa 8,4, con tutto il piano 8,7" | **8,42 raggiunto senza M1** (npm) e senza le parti owner di M3, M7, M8, M9; il +0,3 che manca per 8,7 e quasi tutto owner |

Dove sono arrivati i punti (delta x peso):

| Settore | Delta | Contributo |
|---|:---:|:---:|
| Architettura | +2,0 x 10% | **+0,20** |
| Test | +1,2 x 12% | **+0,14** |
| Sicurezza | +0,4 x 15% | +0,06 |
| Performance | +0,7 x 7% | +0,05 |
| Funzionalita | +0,3 x 14% | +0,04 |
| Documentazione | +0,7 x 6% | +0,04 |
| Governance | +1,0 x 4% | +0,04 |
| Qualita del codice | +0,5 x 8% | +0,04 |
| Accessibilita | +0,3 x 7% | +0,02 |
| CI/CD e supply chain | +0,3 x 6% | +0,02 |
| Distribuzione | +0,3 x 6% | +0,02 |
| Affidabilita | 0 x 5% | 0,00 |

Cosa tiene il voto sotto 9: **Distribuzione 5,8** (nulla su npm, nessun tag ne release, repository della galleria non creato), **Governance 7,0** (ruleset su `main` ancora vuoto: il file `.github/rulesets/main.json` e pronto ma non importato; 48 branch gia uniti ancora presenti; nessuna review *umana* registrata), **Architettura 8,0** (subscribe diretto del motore non fatto, `App` fan-out 16 contro il tetto di 15, file giganti nei motori), **Sicurezza 8,6** (CSP solo `<meta>`, revisione umana del relay non fatta), **Accessibilita 8,1** (nessuna prova con screen reader reali).

---

## 2. Tabella dei voti (12 settori)

| # | Settore | Peso | v8 | **v9** | Delta | Evidenza (comando / file, eseguito in questa sessione) |
|---|---|:---:|:---:|:---:|:---:|---|
| 1 | Sicurezza | 15% | 8,2 | **8,6** | +0,4 | `npm audit --omit=dev` e `npm audit`: **0 / 0**. CI su `main` (`ed5bef1`): `Supply chain (audit, SBOM)`, `Secret scan (gitleaks)` e CodeQL **verdi**. M8 (#38): `connect-src` senza `https:` generico (elenco host fisso, TD-046), **Trusted Types in report-only**, idempotenza del relay con `requestId`, E2E `csp-trusted-types.spec.ts`. Nuove superfici di input non fidato chiuse al confine: galleria community (#51: indice con schema rigido, download abortibili, caratteri bidi tolti, threat model 3.4.3), import `.ans/.xp/.txt` con tetti (#47), export da API con limiti 0,5-20 s / 600 frame / 32 MiB (#53). Review di un secondo agente registrata su **#38** (3 review, 4 finding sul relay corretti) e **#53** (2 review, hardening della cartella export). `GET /rulesets` = `[]`; private vulnerability reporting `enabled: true`. **Non sale oltre**: CSP solo `<meta>` con `style-src 'unsafe-inline'` (TD-044/045), Trusted Types non applicati, **revisione umana del relay non fatta** (TD-047, LOCAL_ACTIONS L), branch protection / secret scanning / alert Dependabot / code scanning: **403, non verificabili**. |
| 2 | Funzionalita | 14% | 9,0 | **9,3** | +0,3 | Tutto provato in E2E (189 test, sez. 5): **galleria community su GitHub senza backend** (`community-gallery.spec.ts`; ma il repo `glyphart-gallery` non esiste ancora: la scheda dice "non ancora disponibile"), **import `.ans`/`.xp` (REXPaint)/`.txt` in Paint** (#47), **7 nuovi metodi API** (18 -> **25**) per `exportMp4`/`exportWebmAlpha`/`exportPngSequence`, tool MCP `live_studio_export` (12 -> **13**) e segnale `window.__GLYPHART_READY__` (#53, `api-exports.spec.ts`), **stimatore di costo ms/frame nell'HUD** (#50), **embed per site builder**: wrapper React, preset da URL, a11y, CLI, snippet Framer (#42, `player-embed.spec.ts`), orbita 3D da tastiera (#48). Limiti: nessuna prova su GPU/webcam/microfono/MIDI reali (TD-016, LOCAL_ACTIONS P, R), render headless a MP4 non fatto (TD-056), stimatore non calibrato (TD-053), `#preset` non compresso (TD-054), niente indicatore UI per export da API (TD-057). |
| 3 | Test | 12% | 7,5 | **8,7** | +1,2 | `npm run check`: **105 file, 1.341 test** (v8: 62 / 766; di cui `src`: 98 / 1.307, il resto in `packages/*`). Copertura `vitest --coverage`: **righe 90,61%** (13.591/14.999), statement 89,11%, funzioni 87,61%, **branch 82,62%** (v8: 69,02 / 68,35 / 67,65 / 63,20). Il perimetro ora include `packages/player` (86,9% righe). Per area (righe / branch): `src/state` 99,5 / 95,6, `src/app` 97,7 / 89,8, `src/security` 97,7, **`src/engine` 93,7 / 80,3** (v8: 63,9 / 46,1), `src/utils` 95,4, componenti 86,8, galleria 82,8. Per file: `AsciiWebGLEngine` 87,9%, **`WebcamVisionEngine` 99,7%** (v8: 1,2%), **`AudioReactiveEngine` 99,8%** (24,9%), `ThreeModelRenderer` 87,2% (40,7%), `broadcastExporter` 99,1% (50,6%), `galleryStorage` 98,0% (IndexedDB con `fake-indexeddb`), `projectCodec` 99,4%, `App.tsx` 82,4% (49,1%). **E2E: 189 test in 30 spec** (v8: 170 / 26): **187 passati, 2 falliti** sotto carico in locale (sez. 5); CI su `main` verde, golden compresi. Limiti: **`packages/player/react.tsx` 0%** e `src/pwa` 0% (il wrapper React e coperto solo dall'E2E); le soglie vitest (righe 82,8, branch 72,9) stanno **8-10 punti sotto** il misurato (ratchet non stretto); i test del motore verificano chiamate GPU su un WebGL finto, non i pixel; golden locali ancora divergenti dalla CI e il container Docker (`test:golden:docker`) **mai eseguito** (TD-022, LOCAL_ACTIONS T); **2 flake E2E nuovi** (sez. 5). |
| 4 | Architettura | 10% | 6,0 | **8,0** | +2,0 | **`App.tsx` 2.353 -> 124 righe**, funzione `App` CC **46 -> 1**, **0 `useState`**, **0 `useStore`** nel file (v8: 7 e 18); logica spostata in 14 moduli `src/app/` (2.622 righe) per dominio (`useProjectIO`, `useExportActions`, `useMediaActions`, `useMidiActions`, `useShaderActions`, `useTimelineActions`, `useStudioAutomation`, `EngineHost` ...) con ratchet ESLint `complexity: 20` (M2, #40). GitNexus: **fan-out di `App.tsx` 35 -> 16** (metodo: relazioni `CodeRelation` tra file; tetto M2: 15, **mancato di 1**), `App` ora non ha dipendenti a monte (0). **`NodeGraphEditor.tsx` 2.983 -> 16 righe**, `AiCopilotDrawer.tsx` 1.781 -> 170, `AsciiPaintStudio.tsx` 159, `GalleryModal` 562 -> 389 (pannelli e hook). `renderStep` CC 16 (invariato), ma GitNexus lo dava **12 impattati / CRITICAL** e oggi **5 / MEDIUM** (1 processo). Residui: **TD-001** ancora aperto (subscribe diretto del motore allo store non fatto), file molto grandi nei motori (`ProceduralSculptures` 2.146, `AsciiWebGLEngine` 2.136, `ThreeModelRenderer` 1.980, `MultiTrackTimeline` 1.519, `codeExporter` 1.459, `packages/player/index.ts` 1.416), fan-out alti altrove (`GalleryModal` 22, `AsciiWebGLEngine` 19, `AsciiPaintStudio` 18), coesione bassa nei cluster `App` **0,62** e `Gallery` **0,61-0,66**; `mergeStudioConfig` ora **30 impattati / CRITICAL / 6 processi** (v8: 17 / 9), cioe piu dipendenti diretti dopo la divisione di `App`. |
| 5 | Qualita del codice | 8% | 8,3 | **8,8** | +0,5 | `tsc --noEmit` e `eslint . --max-warnings=0` verdi. **Ratchet globale `complexity: 25`** su `src` (M5, #39, TD-042) piu ratchet piu stretti per motore (18), `App` e hook (20), Paint (21). ESLint `complexity` misurato con soglia 15: **49 funzioni > 15** (v8: 58), **20 > 20** (v8: 35), **5 > 30** (v8: 35 > 20 senza tetti): le 5 sono tutte nei motori e coperte da eccezioni per-file in `eslint.config.js` (TD-048: `estimatePose` 50, `createExtrudedText3DGroup` 43, `sample` 36, `syncSceneObjects` 35, `buildSvgExtrudedGroup` 34). `ExportModal` (62), planner Copilot (61), `LeftSidebar` (50) non compaiono piu tra le prime. `check:docs` (63 file, 25 metodi RPC, 13 tool MCP, 4 risorse) ok, `check:i18n` **0** stringhe italiane fuori catalogo. Limiti: eccezioni TD-048 ancora 4; alias legacy GlyphForge 28 occorrenze (TD-019, rimozione a 7.0); `check:i18n` **non gira in CI ne in `npm run check`** (grep dei workflow e dello script `check`: solo a mano). |
| 6 | Accessibilita | 7% | 7,8 | **8,1** | +0,3 | `a11y/axe.spec.ts` **26 scenari con baseline vuota** (invariato), `keyboard.spec.ts`, `semantics.spec.ts`, `preferences.spec.ts` verdi in E2E. M9 (#48): **orbita della camera 3D da tastiera** (nuovo test) e **toast d'errore dell'import assertivi**; embed con a11y (#42). Limiti: **nessuna prova con screen reader reali** (LOCAL_ACTIONS O), le viste nuove (scheda Community, import Paint, HUD dello stimatore) **non hanno uno scenario axe dedicato**, contrasto in forced colors solo su stili calcolati (TD-024). |
| 7 | Performance | 7% | 7,8 | **8,5** | +0,7 | `npm run build` + `check:bundle` **PASS**: JS iniziale **695,36 kB raw / 193,36 kB gzip** (v8: 785,09 / 219,43), entry **441,02** (531,27), CSS **129,65 kB** (160,79). Budget stretti in M6 (#46): 725 / 201 kB, entry 460, CSS 136 -> uso **95,9% / 96,2%**, margine **4,1% / 3,8%** (M6 chiedeva >= 5%: mancato di poco). Il plugin `colorMixSupportsPlugin` ha tolto 334 blocchi `@supports`; palette comandi, modali e descrizione scena lazy. **Lighthouse bloccante** (job `Lighthouse budget`, 3 run, mediana, `minScore` performance 0,4, #52): verde su `ed5bef1`. N5 (#50): stimatore di costo nell'HUD, pausa del player a tab nascosta. `vendor-3d` 897 kB e `vendor-media` 275 kB solo su richiesta. Limiti: soglia Lighthouse 0,4 e larga (SwiftShader), **FPS su GPU reale mai misurati** (LOCAL_ACTIONS P, Q), `vendor-3d` 897 kB invariato. |
| 8 | CI/CD e supply chain | 6% | 8,4 | **8,7** | +0,3 | **30/30** `uses:` pinnati a SHA completo in 6 workflow (`ci`, `codeql`, `deploy-pages`, `npm-bootstrap`, `release-npm`, `slo-report`); job su `ed5bef1`: quality Node 22/24, E2E 2 shard, `Supply chain`, `Secret scan`, **`Lighthouse budget` (bloccante)**, `check:docs` in CI (#54), CodeQL, deploy Pages: **tutti verdi**. Ultimi 100 run su `main`: CI 25 success / 7 cancelled / 0 failure, CodeQL 29/3/0, Deploy 30/2/0. Dependabot: 4 job di aggiornamento verdi, PR #43-#45 unite, #4 chiusa. **SLO 2** (CI verde su `main` a 30 gg): **41/44 = 93,2%** (target 95%: v8 90,3%; i 3 rossi escono dalla finestra il 2027-01-05). Mancano: check richiesti (nessun ruleset), SBOM solo come artifact (0 release), `check:i18n` fuori CI. |
| 9 | Documentazione | 6% | 8,0 | **8,7** | +0,7 | **16 ADR**, **16/16 con sezione Reversibilita** (v8: 0/14), 4 runbook (+ post-mortem PR impilate), 15 scenari di pre-mortem (`docs/premortem/`), `SLO.md`, `DR_BACKUP_PLAN.md`, `OBSERVABILITY.md`, `GOVERNANCE.md`, `GALLERY.md`, `EMBED.md`; manuale utente IT 430 + EN 392 righe; `AI_AGENT_GUIDE` allineata a API 5.7.0 e verificata da `check:docs` (25 metodi, 13 tool); **LOCAL_ACTIONS riordinato in A-Y con tabella di priorita** (#54); audit 01-05 marcati storici. Limiti: **`docs/SLO.md` riga SLO 3 cita ancora "800 kB / 226 kB gzip"** mentre i budget reali sono 725 / 201 (drift trovato da questo audit: `check:docs` non guarda i budget); React/Vite/Tailwind ancora senza ADR; `NEXT_SESSION` e ledger a mano (TD-027 per gli audit storici). |
| 10 | Distribuzione | 6% | 5,5 | **5,8** | +0,3 | `npm view @glyphart/player` e `@glyphart/mcp-bridge`: **404** (ancora). `gh api releases` / `tags`: **0 / 0**. `build:player` **PASS**: `index.mjs`/`cjs` 33,7 kB raw / **10,85 gzip** (budget 30), `react.mjs` **0,91 gzip** (budget 2), `npm pack --dry-run` ok. Sale solo per la preparazione: wrapper React, snippet Framer, CLI, `docs/EMBED.md`, workflow `npm-bootstrap`/`release-npm` pronti, ruleset JSON pronto, galleria community codificata. **Niente di cio raggiunge utenti nuovi** finche l'owner non esegue LOCAL_ACTIONS A-G e K. |
| 11 | Affidabilita | 5% | 9,0 | **9,0** | 0 | Tenuto: context-loss 3D, `PanelErrorBoundary`, input ostili chiusi; export da API con tetti, deadline (~170 s), un export alla volta, annullamento mirato (#53). Contro: **TD-058 (Medio)**, chiamate mutanti durante un export API cambiano i frame a meta clip e `restore()` riallinea il motore ma non lo store; **TD-049** lacune di rilevazione (nessun `window.onerror`, nessun ricarico per chunk obsoleto dopo un deploy); 2 flake E2E nuovi; SLO 2 sotto il 95%; nessuna prova su hardware reale. |
| 12 | Governance | 4% | 6,0 | **7,0** | +1,0 | **Review di un secondo agente registrata su GitHub su tutte e 4 le PR CRITICO del piano** (#38 3 review, #40 2, #51 2, #53 2; esito "approvazione raccomandata" dopo la correzione dei finding, tutte con stato `COMMENTED`, stesso account dell'owner: **nessuna approvazione umana**). Template PR allineato alla DoD STANDARD (test strategy, coverage >= 80% o motivazione, pre-mortem), `docs/GOVERNANCE.md`, post-mortem PR impilate, `.github/rulesets/main.json` pronto. 19 PR (#36-#54) con tier, DoD e GitNexus. **Ma** (via API): `GET /rulesets` = `[]`, `delete_branch_on_merge: false`, **51 branch** (48 gia uniti + `debug/paint-undo-ci` mai unito + `main` + il branch di questa PR), Discussions off, branch protection 403; PR LIGHT/STANDARD #36, #37, #41, #42, #46-#48, #50 senza alcuna review. |

### Totale pesato

| Calcolo | Voto |
|---|:---:|
| Audit 2026-12-06 | **5,84** |
| v7 | **6,90** |
| v8 | **7,75** |
| **v9**: 8,6x0,15 + 9,3x0,14 + 8,7x0,12 + 8,0x0,10 + 8,8x0,08 + 8,1x0,07 + 8,5x0,07 + 8,7x0,06 + 8,7x0,06 + 5,8x0,06 + 9,0x0,05 + 7,0x0,04 = 1,290 + 1,302 + 1,044 + 0,800 + 0,704 + 0,567 + 0,595 + 0,522 + 0,522 + 0,348 + 0,450 + 0,280 | **8,42** |

---

## 3. Andamento degli audit

> [!NOTE]
> Solo le righe dall'audit reale 2026-12-06 in poi sono confrontabili tra loro (stessi 12 settori pesati, evidenza eseguita). Le righe v2-v6.0 erano auto-valutazioni (TD-027).

| Audit | Data / fase | Settori | Media | Natura |
|---|---|:---:|:---:|---|
| Audit reale | 2026-12-06 | 12 pesati | **5,84** | Evidenza eseguita |
| v7 (`06`) | 2026-12-07, dopo #1–#11 | 12 pesati | **6,90** | Evidenza eseguita |
| v8 (`07`) | 2026-12-08, dopo #12–#34 | 12 pesati | **7,75** | Evidenza eseguita |
| **v9 (questo)** | **2026-12-14, dopo #36–#54** | **12 pesati** | **8,42** | Evidenza eseguita |

| Settore | 2026-12-06 | v7 | v8 | **v9** |
|---|:---:|:---:|:---:|:---:|
| Sicurezza | 6,0 | 7,8 | 8,2 | **8,6** |
| Funzionalita | 8,5 | 8,7 | 9,0 | **9,3** |
| Test | 4,0 | 6,0 | 7,5 | **8,7** |
| Architettura | 4,0 | 3,8 | 6,0 | **8,0** |
| Qualita del codice | 7,5 | 8,0 | 8,3 | **8,8** |
| Accessibilita | 3,5 | 6,5 | 7,8 | **8,1** |
| Performance | 7,0 | 7,0 | 7,8 | **8,5** |
| CI/CD e supply chain | 7,0 | 7,5 | 8,4 | **8,7** |
| Documentazione | 6,5 | 7,0 | 8,0 | **8,7** |
| Distribuzione | 4,0 | 5,0 | 5,5 | **5,8** |
| Affidabilita | 8,5 | 8,7 | 9,0 | **9,0** |
| Governance | 1,5 | 5,5 | 6,0 | **7,0** |
| **Totale pesato** | **5,84** | **6,90** | **7,75** | **8,42** |

---

## 4. Engineering Gate (9 pilastri), maturita e brownfield

Riferimento: `1_DESIGN_FRAMEWORK.md` (bloccanti 2, 7, 8), `DEFINITION_OF_DONE.md`, `FRAMEWORK_MATURITY.md`, `5_BROWNFIELD_FRAMEWORK.md`.

| # | Pilastro | Sev. | App (Studio web) | Relay MCP (tier CRITICO) | v8 -> v9 |
|---|---|:---:|---|---|---|
| 1 | Pre-mortem | Alta | **Ok**: 15 scenari in `docs/premortem/` (motore/export, import, relay) + sezione obbligatoria nel template PR | Ok | Parziale -> Ok |
| 2 | ADR | **Bloccante** | **Ok con riserva**: 16 ADR con alternative e falsificazione, **16/16 con reversibilita**; React/Vite/Tailwind senza ADR | Ok: ADR-004, ADR-016 | Riserva ridotta |
| 3 | Blast radius | Alta | Ok | Ok: loopback, 4 tab, limiti; export con tetti | = |
| 4 | Data lineage | Alta | Parziale: `.glyph` versionato + `remixOf`; galleria community con indice a schema; nessun checksum | N/A | = |
| 5 | Idempotenza | Alta | N/A (client) | **Ok con riserva** (M8): `requestId`, cache in memoria, metodi `non-idempotent` marcati; limiti TD-047 (tool MCP senza `requestId`, riavvio azzera la cache) | Non dichiarata -> Ok con riserva |
| 6 | Chaos | Alta | Parziale: `WEBGL_lose_context`, input ostili su piu ingressi (galleria, import `.ans`, API export) | Parziale | = |
| 7 | Osservabilita | **Bloccante** | **Ok con riserva**: logger con ring buffer e redazione, `OBSERVABILITY.md`, SLO e report settimanale; **TD-049** (nessun gestore globale di errori, nessun ricarico per chunk obsoleto), nessun monitor esterno continuo | Parziale: rate limit e cap, nessuna metrica | Aperto -> Ok con riserva |
| 8 | Sicurezza e segreti | **Bloccante** | **Ok con riserva**: 0 CVE, gitleaks, CodeQL, CSP piu stretta, Trusted Types report-only; impostazioni GitHub non verificabili | **Ok con riserva**: review di un secondo agente, **non umana** | = |
| 9 | Costo e capacita | Media | Ok: budget bundle 96%, stimatore di costo | Ok | = |

**Verdetto Engineering Gate**

- **App: PASS CONDIZIONATO -> PASS CON RISERVE MINORI.** I tre bloccanti (2, 7, 8) sono soddisfatti; le riserve sono nominate (React/Vite senza ADR, TD-049, impostazioni GitHub).
- **Relay: PASS CONDIZIONATO** (invariato nella forma). Cambiato il contenuto: M8 ha aggiunto idempotenza e una review indipendente di un agente; manca la revisione **umana** (LOCAL_ACTIONS L).

**FRAMEWORK_MATURITY** (scorecard: `FRAMEWORK_MATURITY.md`)

| Criterio | v8 (dopo M7) | **v9** | Evidenza v9 |
|---|:---:|:---:|---|
| Brownfield A completata | 1 | 1 | Baseline + ledger, tier INCREMENTAL |
| Ledger attivo, revisionato <= 30 gg | 1 | 1 | 35 aperti + 22 chiusi; revisione 2026-12-14 (questo audit) |
| ADR su dipendenze critiche | 1 | 1 | Riserva: React/Vite/Tailwind |
| CI test + lint su ogni PR | 1 | 1 | Anche `check:docs` e Lighthouse bloccante |
| DoD applicata per tier | 1 | 1 | Template allineato; review registrata sulle 4 PR CRITICO (non umana) |
| Runbook >= 3 | 1 | 1 | 4 + 1 post-mortem |
| SLO + dashboard | 0 | **1** | `docs/SLO.md`, `slo-report.yml` settimanale nel job summary. Riserva: monitor esterno continuo non attivo, **SLO 2 al 93,2% (< 95%)** |
| DR/backup + drill <= 90 gg | 0 | **0** | Piano compilato, **"Registro dei drill" vuoto** |
| Threat model sull'ultimo change CRITICO | 1 | 1 | 3.4.3 (galleria community), API export (#53) |
| Post-mortem sull'ultimo P1/P2 | 0 | **1** | `runbooks/post-mortem-2026-12-07-pr-impilate.md` |

Grezzo **9/10** (la tabella darebbe livello 5; con la lettura conservativa del monitoring, 8/10 = livello 4). **Livello assegnato: 3 (Incremental), invariato**: i criteri sintetici del livello 4 sono "SLO + monitoring, **restore drill <= 90 gg**, post-mortem su P1/P2" e il drill **non e mai stato eseguito** (nessuna data nel registro). Si sale a 4 con LOCAL_ACTIONS N (monitor Pages + drill di rollback e di restore da mirror con una data) piu uno SLO 2 >= 95% (dal 2027-01-05 senza altri rossi). Il livello 5 richiede idempotenza 4/6+ e un DR testato: lontano.

**Brownfield Area A (confini)**

| Confine | Contratto | Test (eseguiti) |
|---|---|---|
| UI -> motore (`updateConfig`) | `StudioConfig` tipizzato | caratterizzazione su WebGL finto; golden E2E (solo CI) |
| Import (`.glyph`, `#preset`, autosave, galleria locale **e community**, Copilot, relay, **Paint `.ans/.xp/.txt`**) -> `mergeStudioConfig` / `sanitizeStudioConfigPatch` / `normalizeTimeline` | ADR-005, validazione al confine | `config_import_paths.characterization`, `project_codec_untrusted`, `community_gallery.test.ts`, E2E; GitNexus: `mergeStudioConfig` **CRITICAL, 30 impattati, 6 processi**; `parseGlyphProject` **CRITICAL, 23**; `sanitizeStudioConfigPatch` **HIGH, 27** |
| Pagina -> automazione (`window.__GLYPHART__`, `postMessage`) | **25 metodi** allowlist, API 5.7.0, `__GLYPHART_READY__` | `ai_and_mcp`, `automation_ready`, E2E `api-exports`, `security` |
| Agente -> relay WS -> tab | token, Origin, Host, limiti, `requestId` (ADR-004, ADR-016) | `security_relay`, E2E `security` |
| Agente -> MCP stdio (`server.mjs`) | **13 tool**, 4 risorse | `check:docs` confronta schema e guida |
| Browser storage (localStorage, IndexedDB) | chiavi versionate | **unit con `fake-indexeddb`** (TD-038 punto 1 chiuso) |
| Sito terzo -> `@glyphart/player` | web component + wrapper React, budget 30 / 2 kB | **nel perimetro di copertura** (index 92,4%; `react.tsx` 0% unit, coperto da E2E) |

**DoD delle PR CRITICO del piano**

| PR | Tier | check | test | ADR | GitNexus | Review registrata | Note |
|---|---|:---:|:---:|:---:|:---:|:---:|---|
| #38 sicurezza (M8) | CRITICO | si | si | si | si | **si** (secondo agente, 3 giri) | 4 finding sul relay corretti nella PR |
| #40 `App` fase 4 (M2) | CRITICO | si | si | si | si | **si** (2) | Snapshot di caratterizzazione invariati |
| #51 galleria community (N2) | CRITICO | si | si | ADR-015 | si | **si** (2) | Hardening dopo review (download abortibili, bidi) |
| #53 export da API (N4) | CRITICO | si | si | ADR-016 | si | **si** (2) | Cartella export per utente, annullamento mirato |

Esito: **per CRITICO la DoD e rispettata con revisione di un secondo agente registrata** (v8: 0 su 3). Resta il rilievo del framework "nessun rischio non mitigato senza approvazione umana": il merge dell'owner non lascia traccia di approvazione (le review sono `COMMENTED`). Il ruleset con "1 approvazione richiesta" chiuderebbe il punto (LOCAL_ACTIONS H).

---

## 5. Evidenza dei test (comandi eseguiti su `b6f3d50` / `ed5bef1`)

| Comando | Esito | Numeri chiave |
|---|:---:|---|
| `npm ci` | ok | 0 vulnerabilita |
| `npm run check` | **verde** | typecheck ok; lint `--max-warnings=0` ok; **105 file / 1.341 test** (`vitest run src`: 98 / 1.307); build ok; `check:bundle` PASS |
| Build (raw / gzip) | ok | iniziale: `index` 441,02 (113,93), `vendor-react` 218,35 (67,30), `vendor-icons` 33,61 (10,84), `logger` 1,59, runtime 0,78 = **695,36 / 193,36**; CSS **129,65**. Lazy: `vendor-3d` 897,02, `vendor-media` 274,82, `vendor-flow` 247,78, Draco wasm 192,42 (uno), Paint 85,37, `ThreeModelRenderer` 59,19, Node Graph 57,95, `templates` 53,67, `it` 48,59, `en` 46,02, Copilot 42,58, Galleria 34,79, GLSL Lab 25,40, Asset 23,75 |
| `npx vitest run src --coverage` | verde | righe **90,61%**, statement 89,11%, branch **82,62%**, funzioni 87,61% (soglie vitest 82,8 / 81,5 / 72,9 / 72,9: rispettate, ma lasche) |
| `npm run check:docs` | ok | 63 file Markdown, 25 metodi RPC, 13 tool MCP, 4 risorse |
| `npm run check:i18n` | ok | 0 stringhe italiane fuori catalogo |
| `npm run build:player` | **PASS** | `index.mjs` 33,67 / **10,85 gzip**, `index.cjs` idem, global 33,69 / 10,86, `react.mjs` 1,78 / **0,91**, `react.cjs` 1,53 / 0,83 (budget 30 e 2 kB) |
| `npm audit --omit=dev` / `npm audit` | ok | **0 / 0** |
| `npx eslint src` con `complexity` 15 | misurato | **49** funzioni > 15, **20** > 20, **5** > 30 (tutte nei motori, eccezioni TD-048); `renderStep` 16 |
| `PLAYWRIGHT_PORT=4570 GOLDEN_LOCAL_TOLERANT=1 npm run test:e2e` | **187 passati, 2 falliti** (189, 30 spec, 13,9 min) | i 2 falliti sono flake, sotto |
| GitNexus `analyze --index-only` | ok | **9.763 nodi, 24.196 archi, 242 cluster, 624 flussi** (v8: 7.101 / 17.995 / 229 / 533); l'estensione FTS non si installa dal proxy (nessun effetto sulle misure usate) |
| `gh api` (sola lettura) | ok | CI, CodeQL, Deploy Pages **verdi su `ed5bef1`** (HEAD prima di #54); PR aperte: solo questa; rulesets `[]`; releases/tags `[]`; private vulnerability reporting `enabled`; branch protection, alert Dependabot, code scanning, secret scanning, environments: **403** |
| `npm view @glyphart/player` / `mcp-bridge` | **404 / 404** | non pubblicati |

**Flake E2E osservati (locale, 2 vCPU, SwiftShader)**

| Test | Esito nella corsa completa | Rilancio isolato (`--repeat-each=3`) | Lettura |
|---|---|---|---|
| `e2e/sections/studio-controls.spec.ts:52` `undo restores the previous picture` | fallito (12,4 s) | **3/3 passati** | flake sotto carico: il confronto pixel dopo `Annulla` dipende da 6 frame di attesa su un render loop lento. E il flake di TD-022 segnalato da un revisore: ora riprodotto |
| `e2e/sections/templates-palette-copilot.spec.ts:41` `Command palette: Escape closes without side effects` | fallito (13,7 s, `toBeHidden` 10 s) | **1 fallito su 3** | **flake nuovo**, riproducibile anche da solo: dopo `Escape` il campo `Cerca comando` resta visibile con `aria-expanded="true"`. Ipotesi (non verificata): corsa tra il tasto e il caricamento lazy della palette introdotto da M6 (`CommandPaletteContainer-*.js`) |

Entrambi passano in CI su `main` (job E2E shard 1/2 e 2/2 verdi su `ed5bef1`), ma un test che fallisce 1 volta su 3 in isolamento non va lasciato: registrato come debito (sez. 9).

> [!WARNING]
> Come in v7 e v8, **questo audit non puo confermare in locale i pixel del motore**: le baseline golden vengono dal Chromium della CI e `test:golden:docker` non e mai stato eseguito (nessun demone Docker nella sessione). `GOLDEN_LOCAL_TOLERANT=1` rende le scene golden annotazioni. La prova vincolante resta la CI su `main`, verde. **SLO 1** (Pages raggiungibile) **non misurabile da qui**: il proxy blocca `andreafinazziinfo.github.io`; resta valido il deploy verde in CI.

---

## 6. Cosa ha consegnato il Piano v9

### 6.1 Mappa voci -> PR -> effetto misurato

| Voce | PR | Esito | Effetto misurato oggi |
|---|---|:---:|---|
| **M1** npm + prima release | — | **Non fatta** (owner) | `npm view` 404, 0 release, 0 tag |
| **M2** `App` fase 4 | #40 (CRITICO) | **Fatta**, un criterio mancato di 1 | `App.tsx` 124 righe (< 900), CC `App` 1 (<= 20), 0 `useState` nuovi; fan-out **16** (tetto 15); snapshot `config_import_paths` e motore invariati |
| **M3** governance verificabile | #36 + #54 | **Parziale** | template DoD, `GOVERNANCE.md`, post-mortem, ruleset JSON, review registrate (#38, #40, #51, #53); **ruleset non importato, branch non cancellati** (owner H, J) |
| **M4** test | #37 | **Fatta** (golden Docker non verificato) | righe 69,0 -> **90,6%**; webcam 1,2 -> 99,7; audio 24,9 -> 99,8; 3D 40,7 -> 87,2; exporter 50,6 -> 99,1; IndexedDB con `fake-indexeddb`; player nel perimetro |
| **M5** complessita | #39 (STANDARD) | **Fatta tranne i 5 motori** | 0 funzioni > 30 fuori dai motori; ratchet globale 25; `NodeGraphEditor` 2.983 -> 16 righe; TD-048 per le 5 residue |
| **M6** budget iniziale | #46, #49, #52 | **Fatta** (margine 4% invece di 5%) | JS iniziale 785 -> **695 kB**, entry 531 -> 441, CSS 161 -> 130; Lighthouse bloccante; FPS GPU reale: owner (P) |
| **M7** maturita livello 4 | #36, #41 | **Fatta lato cloud** | `SLO.md`, `slo-report.yml`, `DR_BACKUP_PLAN.md`, 15 pre-mortem, `OBSERVABILITY.md`; drill: owner (N). Livello resta 3 |
| **M8** sicurezza residua | #38 (CRITICO) | **Fatta tranne la revisione umana** | CSP senza `https:` generico, Trusted Types report-only, idempotenza relay, nota in `SECURITY.md`; revisione umana: owner (L) |
| **M9** accessibilita | #48 | **Fatta** tranne NVDA/TalkBack | orbita 3D da tastiera + toast assertivi; screen reader reali: owner (O) |
| **M10** documentazione | #36 | **Fatta** | 16/16 ADR con reversibilita, `AI_AGENT_GUIDE` a API 5.7.0, `check:docs` esteso alla versione API |
| **N1** embed per site builder | #42 | **Fatta** (non pubblicabile senza M1) | wrapper React 0,91 kB gzip, preset da URL, snippet Framer, CLI, `player-embed.spec.ts`; prova piattaforme: owner (U, TD-050) |
| **N2** galleria condivisa | #51 (CRITICO) | **Fatta** (repo non creato) | scheda Community, pubblicazione via PR GitHub, ADR-015, threat model 3.4.3; owner K (TD-055) |
| **N3** import `.ans`/`.xp`/`.txt` | #47 | **Fatta** | round-trip con tetti rigidi; limiti TD-052 (nessun undo dell'import, solo cella per cella) |
| **N4** export da API/MCP | #53 (CRITICO), #49 | **Fatta** tranne il render headless | 25 metodi, 13 tool, `live_studio_export`, ADR-016, TD-051 chiuso; TD-056 (headless) e TD-057/058 aperti |
| **N5** prestazioni come funzione | #50 | **Fatta** | stimatore nell'HUD, pausa del player a tab nascosta; taratura GPU reale: owner (Q, TD-053) |
| (fuori piano) | #43-#45 | Dependabot | 3 PR di aggiornamenti unite |
| (fuori piano) | #54 | docs | `LOCAL_ACTIONS` A-Y, README e manuali allineati, `check:docs` in CI |

**Score del piano**: M1 non fatta, M3/M7/M8/M9 completate solo per la parte cloud. Delle 15 voci, **11 chiuse per intero lato cloud**, 4 con un residuo esplicito affidato all'owner. Nessuna regressione misurata: gli snapshot di caratterizzazione sono invariati, CI verde su `main`.

### 6.2 Posizione competitiva (ricerca web del 2026-12-14)

Fonti: changelog di Unicorn Studio ([unicorn.studio/docs/changelog](https://www.unicorn.studio/docs/changelog/)), libreria [p5.asciify su npm](https://www.npmjs.com/package/p5.asciify), componente [Asciify su Framer](https://framer.com/marketplace/components/asciify/?via=elliot-li). Le righe sono quelle lette nelle pagine, non una valutazione completa dei prodotti.

| Competitor | Cosa offre oggi (fonte) | Stato GlyphArt v9 | Cambiato da v8 |
|---|---|---|---|
| Unicorn Studio | Pacchetto npm ufficiale `unicornstudio` con componenti React, Next.js, Vue, Svelte (13 nov); **preset a variabili** selezionabili da URL o API runtime (28 mag); progetti **multi-scena** con pubblicazione per scena (29 apr); **agente MCP "bring your own"** e GLSL custom via agente/MCP (nov-dic); 22 preset di animazione testo, effetti video sequence, cloth, particelle, **3D depth e relight** per immagini (dic) | Wrapper React + web component 10,85 kB gzip, preset da URL, MCP 13 tool, GLSL Lab, galleria con remix e community; **non su npm**, niente Vue/Svelte, niente preset a variabili, niente multi-scena, niente depth | **si**: embed React, MCP piu ampio (export), galleria community |
| p5.asciify | Renderer multipli in parallelo (brightness, **edge**), renderer personalizzati per cella (carattere, colore, sfondo), **sistema di plugin** condivisibili, export `.txt`/`.svg`/`.json`, WebGL1/2 con GLSL ES 1.0 | 5 stili + FG/BG per cella, export `.txt`/`.svg`/ANSI, GLSL Lab; **nessuno stile basato sui bordi, nessun plugin, nessun export JSON della griglia** | no |
| Asciify (Framer) | A pagamento (11 USD): immagini e video in ASCII in tempo reale, 10 palette, fit modes, **pausa in background e solo in viewport**, risoluzione e frame rate regolabili, tastiera e screen reader | Snippet Framer, `autoPause` (tab nascosta + viewport, N5), a11y dell'embed; **nessun componente nel marketplace Framer** | **si**: pausa e a11y dell'embed |
| ASCII Motion / REXPaint / Moebius | Paint multi-layer, ANSI 24 bit, formati `.xp`/`.ans` | Paint multi-layer, ANSI 24 bit, **import/export `.ans`/`.xp`** (#47) | **si**: import `.xp`/`.ans`/`.txt` |
| (trasversale) | lingue, accessibilita, offline | EN/IT, axe 26 scenari, tastiera (orbita 3D inclusa), PWA | **si**: orbita 3D |

Lettura: sul **prodotto** GlyphArt e alla pari o oltre per ASCII (3D, Paint, audio, MCP). Il distacco da Unicorn Studio e di **distribuzione e riuso**: pacchetto npm con componenti per i framework piu usati, variabili di preset, progetti multi-scena. Contro p5.asciify mancano **estendibilita** (plugin, renderer a bordi) e l'export JSON della griglia. Il prossimo vantaggio competitivo e ancora la pubblicazione (M1) piu un livello di **riuso programmabile** (variabili, plugin, scene).

---

## 7. Rischi residui e cosa resta solo all'owner

### 7.1 Rischi residui (misurati)

| # | Rischio | Gravita | Evidenza | Debito |
|---|---|:---:|---|---|
| R1 | Nome `@glyphart/*` non riservato su npm: chiunque puo occuparlo (typosquatting sul bridge MCP) | **Alta** | `npm view` 404 x2; LOCAL_ACTIONS A "urgente" | TD-050 |
| R2 | `main` senza ruleset: nessun check richiesto, nessuna approvazione, force-push possibile | Alta | `GET /rulesets` = `[]`; file `.github/rulesets/main.json` non importato | TD-041, TD-025 |
| R3 | Export da API: chiamate mutanti a meta export falsano i frame e disallineano motore e store | Media | TD-058 (review #53, punto 5); `createTimelineBakedStep` **HIGH, 16 impattati, 3 processi** | TD-058 |
| R4 | Relay MCP senza revisione umana indipendente | Media | `docs/security/RELAY_REVIEW.md` non eseguita | TD-047 |
| R5 | 2 test E2E instabili (undo, palette Escape): falsi rossi in CI o, peggio, un vero bug di concorrenza nella palette lazy | Media | sez. 5: 1/3 in isolamento | TD-022, nuovo |
| R6 | Nessun drill di ripristino: il piano DR non e mai stato provato; SLO 2 al 93,2% | Media | "Registro dei drill" vuoto; sez. 4 | TD-043 |
| R7 | Lacune di rilevazione (errori fuori da React, chunk obsoleti dopo deploy) | Bassa | TD-049 | TD-049 |
| R8 | Soglie di copertura lasche (82,8 contro 90,6 misurato), `react.tsx` e `src/pwa` a 0% | Bassa | sez. 2, riga Test | nuovo |
| R9 | Drift documentale: `docs/SLO.md` con budget 800/226 contro 725/201 reali | Bassa | grep `SLO.md` riga 11 | nuovo |
| R10 | `style-src 'unsafe-inline'` e CSP solo `<meta>` | Bassa | TD-044/045 (lo split del `NodeGraphEditor` ora permette di togliere lo `<style>` inline) | TD-045 |

### 7.2 Cosa resta solo all'owner (`LOCAL_ACTIONS.md`, lettere A-Y)

Stato verificato il 2026-12-14 con `gh api` e `npm view` (le lettere sono quelle di `LOCAL_ACTIONS.md` dopo #54).

| Lettera | Voce | Stato verificato | Impatto sul voto |
|---|---|---|---|
| **A** | Organizzazione npm `glyphart` (urgente) | **Non fatto** (404) | Distribuzione, Sicurezza (R1) |
| **B, C, D** | Token npm, environment `npm`, "npm bootstrap" | Non fatto | **Distribuzione +2,0 (+0,12)** con A-G |
| **E** | Primo publish dal PC (alternativa a D) | Non fatto | idem |
| **F, G** | Trusted Publisher, prima release da tag (con SBOM) | Non fatto (0 release, 0 tag) | Distribuzione, CI/CD |
| **H** | Ruleset `.github/rulesets/main.json`, auto-delete branch, secret scanning, Discussions | **Non fatto** (`[]`, `delete_branch_on_merge: false`) | **Governance +1,5 (+0,06)**, Sicurezza |
| **I** | `Lighthouse budget` tra i check richiesti | Non fatto (dipende da H) | CI/CD |
| **J** | Cancellare i 48 branch gia uniti | Non fatto (51 branch) | Governance |
| **K** | Creare `andreafinazziinfo/glyphart-gallery` | Non fatto (raw 404 secondo `LOCAL_ACTIONS`) | Funzionalita, Distribuzione |
| **L** | Revisione umana del relay (`RELAY_REVIEW.md`) | Non fatto | Sicurezza +0,2 |
| **M, V** | Relay con Claude Desktop; export video via MCP con Chrome vero | Non verificabile da qui | Sicurezza, Funzionalita (prova reale) |
| **N** | Monitor Pages + drill di rollback e restore da mirror | Non fatto (registro vuoto) | **Maturita livello 4**, Affidabilita |
| **O** | NVDA e TalkBack | Non fatto | **Accessibilita +0,5 (+0,04)** |
| **P, Q** | FPS su GPU reale; taratura dello stimatore | Non verificabile (TD-016, TD-053) | Performance |
| **R** | Webcam, microfono, MIDI | Non verificabile | Funzionalita, Affidabilita |
| **S** | Prova EN/IT | Non fatto | Documentazione |
| **T** | Golden nel container Docker | Non fatto | **Test (TD-022)** |
| **U** | Embed su Framer/Webflow | Non fatto (dipende da A-G) | Distribuzione |
| **W, X** | Dominio, installazione come app | Facoltative | — |
| **Y** | Chiudere la PR Dependabot #4 (TypeScript 7) | **Gia chiusa** (stato `closed`): la voce si puo spuntare | — |

A-G valgono **+0,13** sul totale (Distribuzione e CI/CD), H-J **+0,09**, L **+0,03**, O **+0,04**, N e T sbloccano livello 4 e il test golden riproducibile: in tutto circa **+0,3** senza scrivere codice.

---

## 8. Piano v10

Costruito con il framework: ogni voce ha tier (DoD), raggio d'impatto misurato con GitNexus (`impact` di oggi) e criterio di accettazione verificabile da comando. Guadagno = delta sul totale pesato se il criterio e soddisfatto (stesso metodo di §2).

**Mappa dei punti caldi (GitNexus, `b6f3d50`)**

| Simbolo | Impattati (upstream) | Rischio | Processi |
|---|:---:|:---:|:---:|
| `AsciiWebGLEngine.renderStep` | 5 (v8: 12) | MEDIUM | 1 |
| `mergeStudioConfig` | **30** (v8: 17) | CRITICAL | 6 |
| `parseGlyphProject` | 23 (17) | CRITICAL | — |
| `sanitizeStudioConfigPatch` | 27 (18) | HIGH | — |
| `createTimelineBakedStep` | 16 | HIGH | 3 |
| `ThreeModelRenderer.syncSceneObjects` | 9 | CRITICAL | 6 |
| `createExtrudedText3DGroup` / `buildSvgExtrudedGroup` | 6 / 6 | CRITICAL | 6 / 6 |
| `extractOfflineAudioBands` | 7 | HIGH | 3 |
| `estimatePose` / `computeSegmentationMask` | 1 / 1 | LOW | 1 / 1 |
| `dispatchRpcMethod` | 2 | LOW | 1 |
| `EngineHost` | 1 | LOW | 1 |

Fan-out per file (relazioni tra file): `GalleryModal.tsx` **22**, `AsciiWebGLEngine.ts` 19, `AsciiPaintStudio.tsx` 18, **`App.tsx` 16** (v8: 35), `StudioWorkspace.tsx` 16, `ExportModal.tsx` 16. Fan-in: `i18n.ts` 100, `types/studio.ts` 90, `logger.ts` 38, `createStore.ts` 29. Coesione piu bassa: cluster `App` **0,62**, `Gallery` 0,61-0,66; Paint 0,87, State 0,94, Engine 0,70-0,96.

### 8.1 Miglioramenti (qualita e debito)

| ID | Voce | Tier | Raggio d'impatto (GitNexus) | Criterio di accettazione | Guadagno |
|:-:|---|:---:|---|---|:---:|
| **Q1** | **Pubblicare `@glyphart/player` e `@glyphart/mcp-bridge` + prima release con SBOM** (LOCAL_ACTIONS A-G; poi tag `player-v6.0.0`, badge npm, verifica Framer/Webflow U) | CRITICO (release) | Solo `packages/*` e workflow | `npm view` restituisce `6.0.0` con provenance; 1 release con SBOM allegato; badge npm nel README; `docs/EMBED.md` con URL npm verificati | **+0,13** (Distribuzione 5,8 -> 7,8; CI/CD +0,2) |
| **Q2** | **Governance attiva**: importare il ruleset (H) con approvazione richiesta per CRITICO e check obbligatori (CI, E2E, Supply chain, Secret scan, Lighthouse), auto-delete branch, cancellare i 48 branch (J), revisione **umana** del relay (L) | LIGHT (docs) + owner | Nessun codice | `GET /rulesets` non vuoto; 0 branch uniti rimasti; `SECURITY.md` con esito della revisione umana; PR CRITICO con >= 1 approvazione (non `COMMENTED`) | **+0,09** (Governance 7,0 -> 8,5; Sicurezza +0,2) |
| **Q3** | **Chiudere TD-048**: spezzare `estimatePose` (50), `createExtrudedText3DGroup` (43), `AudioReactiveEngine.sample` (36), `syncSceneObjects` (35), `buildSvgExtrudedGroup` (34), `computeSegmentationMask` (27), `extractOfflineAudioBands` (25) e **cancellare le 4 eccezioni** in `eslint.config.js`; ratchet globale 25 -> 20 | CRITICO per `syncSceneObjects`, `createExtrudedText3DGroup`, `buildSvgExtrudedGroup` (6 processi, render 3D); STANDARD per audio/webcam | CRITICAL x3 (9, 6, 6), HIGH (7), LOW (1) | 0 funzioni > 20 in `src`; eccezioni TD-048 rimosse; snapshot e golden invariati in CI; copertura dei motori non scende | **+0,04** (Qualita 8,8 -> 9,2; Architettura +0,2) |
| **Q4** | **Stabilizzare l'E2E**: correggere il flake `studio-controls.spec.ts:52` (undo) e la palette Escape (`templates-palette-copilot.spec.ts:41`, verificare se e una corsa reale con la palette lazy: in tal caso e un bug di prodotto); eseguire `test:golden:docker` (T) e allineare le baseline | STANDARD (CRITICO se il fix tocca `CommandPaletteContainer`/tasti globali) | `CommandPaletteContainer`, `useKeyboardShortcuts` (cluster App) | `--repeat-each=10` su entrambi senza falliti; corsa completa locale a 0 falliti nel container; nessun `retries` per mascherare | **+0,04** (Test 8,7 -> 9,1) |
| **Q5** | **TD-058**: rifiutare (o accodare) i metodi mutanti mentre `getExportStatus().busy` e risincronizzare `restore()` dallo store; TD-057: indicatore "Export API in corso" con progresso; pulizia di `GLYPHART_EXPORT_DIR` | CRITICO (export + superficie API) | `createTimelineBakedStep` HIGH (16), `dispatchRpcMethod` LOW (2); superficie pubblica `AUTOMATION_API.md` (PR separata) | Test: `setConfig` durante `exportWebmAlpha` -> errore `exporter.busy` o frame identici; motore e store allineati a fine export; golden export verdi in CI | **+0,02** (Affidabilita 9,0 -> 9,4) |
| **Q6** | **TD-049 rilevazione**: `window.onerror`/`unhandledrejection` nel ring buffer, ricarico automatico su chunk obsoleto dopo un deploy, avviso prima di un export molto pesante, import che segnala i campi scartati, messaggio al rate limit del relay | STANDARD | `logger.ts` fan-in 38 (LOW per costruzione), `main.tsx`, `loadInitialLoad`, import (`mergeStudioConfig` CRITICAL se si tocca: segnalare solo, non cambiare i default) | Test per ogni punto; `OBSERVABILITY.md` aggiornato; pilastro 7 senza riserva "nessun gestore globale" | **+0,02** (Affidabilita; maturita) |
| **Q7** | **Architettura, fine lavoro**: chiudere TD-001 (subscribe diretto del motore allo store, ADR-008), `App` fan-out <= 12, `GalleryModal` fan-out <= 14, cluster `App` e `Gallery` con coesione >= 0,75, dividere in moduli i file > 1.400 righe dei motori (`ProceduralSculptures`, `AsciiWebGLEngine`, `ThreeModelRenderer`, `MultiTrackTimeline`, `codeExporter`, `packages/player/index.ts`) | CRITICO | `updateConfig` del motore, `EngineHost` (LOW), `mergeStudioConfig` 30 / 6 processi | `App` <= 12 dipendenze (cypher), nessun file di `src` > 1.500 righe, snapshot di caratterizzazione invariati, `detect-changes` senza simboli di `renderStep` non voluti | **+0,08** (Architettura 8,0 -> 9,0; Qualita +0,1) |
| **Q8** | **Ratchet di copertura e perimetro**: soglie vitest a righe 88 / statement 87 / funzioni 85 / branch 80; test unitari per `packages/player/react.tsx` (0%) e `src/pwa`; `check:i18n` in CI | STANDARD | `packages/player` fuori dal grafo di `src` | `vitest --coverage` con soglie nuove verdi; `react.tsx` >= 80%; job CI che esegue `check:i18n` | **+0,03** (Test +0,2; CI/CD +0,2) |
| **Q9** | **CSP senza `unsafe-inline`** (TD-045: spostare lo `<style>` inline del Node Graph in un foglio), Trusted Types da report-only a enforcing se il report e pulito, valutare un header reale (proxy Cloudflare davanti a Pages, owner) | CRITICO (superficie pubblica `index.html`, PR dedicata) | CSP in `index.html`; nessun simbolo del motore | E2E `security` e `csp-trusted-types` verdi con `style-src 'self'`; `csp_policy.test.ts` aggiornato; threat model aggiornato | **+0,03** (Sicurezza 8,6 -> 8,8) |
| **Q10** | **Guardie contro il drift della documentazione**: `check:docs` verifica i budget in `SLO.md` contro `check-bundle-budget.mjs` (oggi 800/226 vs 725/201), i conteggi di ADR e TD nel ledger, la presenza della riga di questo audit nell'indice; ledger: pulizia dei campi "Data" | LIGHT | `scripts/check-docs.mjs` | `npm run check:docs` fallisce se un budget citato diverge (test negativo); `SLO.md` corretto | **+0,02** (Documentazione +0,2; CI/CD +0,1) |
| **Q11** | **Performance, margine e prova reale**: entry 441 -> <= 400 kB (descrizione scena, modali residue lazy), margine del budget >= 5% (budget 700/190 con misura <= 665/181), Lighthouse `minScore` 0,4 -> 0,6 con asserzioni su LCP/TBT, tabella FPS su GPU reale (P) e taratura stimatore (Q) | STANDARD | Entry e `StudioWorkspace`; nessun simbolo del motore | `check:bundle` con margine >= 5%; job Lighthouse verde con soglie piu alte per 10 run consecutivi; tabella FPS nel README | **+0,03** (Performance 8,5 -> 8,9) |
| **Q12** | **Accessibilita residua**: scenari axe per scheda Community, import Paint e HUD dello stimatore, NVDA/TalkBack (O), contrasto forced colors misurato (TD-024) | STANDARD | Componenti UI (cluster Components) | axe >= 30 scenari a baseline vuota; esiti O tutti OK; TD-024 chiuso | **+0,04** (Accessibilita 8,1 -> 8,9) |

Somma teorica delle voci qualita: **+0,57** (circa **9,0**). Senza Q1, Q2, parte di Q12 e Q4 (owner) lo sblocco di cloud e circa **+0,3** (circa **8,7-8,8**).

### 8.2 Nuove implementazioni per essere leader (prodotto)

Ordinate per distacco dai concorrenti letti in §6.2. I guadagni sono piccoli perche Funzionalita e gia 9,3: servono al posizionamento, non al voto.

| ID | Voce (concorrente di riferimento) | Tier | Raggio d'impatto | Criterio di accettazione | Guadagno |
|:-:|---|:---:|---|---|:---:|
| **F1** | **Componenti per piu framework + preset a variabili**: wrapper Vue e Svelte accanto a quello React, **variabili di preset** (colore, testo, velocita) modificabili da URL e da API runtime senza ricaricare (Unicorn: pacchetto `unicornstudio` con React/Next/Vue/Svelte; variable presets) | STANDARD | Solo `packages/player` (fuori dal grafo di `src`); dipende da Q1 | Wrapper con budget < 2 kB gzip ciascuno; `<glyph-player vars="...">` aggiornabile a runtime; demo e test E2E; documentazione EMBED | +0,03 (Distribuzione, Funzionalita) |
| **F2** | **Shader scritti da un agente via MCP con feedback di compilazione**: tool MCP `live_studio_set_shader` che applica uno shader del GLSL Lab, restituisce errori di compilazione con riga e limita i costi (Unicorn: GLSL custom via "Edit code", Agent o MCP) | CRITICO (codice non fidato che arriva da MCP e passa dalla compilazione GPU) | `useShaderActions`, `dispatchRpcMethod` (LOW), `server.mjs` (superficie pubblica) | Metodo in allowlist e nel `check:docs`; shader ostili (loop infiniti, `#extension`) rifiutati o con tetto; test `ai_and_mcp`; threat model aggiornato | +0,03 (Funzionalita, Sicurezza) |
| **F3** | **Stile "edge" e renderer personalizzati**: stile di rendering basato sui bordi (Sobel) oltre alla luminanza; **API di renderer per cella** (carattere, colore, sfondo) estensibile da GLSL Lab; export JSON della griglia (p5.asciify: renderer brightness/edge, custom per cella, plugin, export `.txt/.svg/.json`) | STANDARD (CRITICO se tocca lo shader di `renderStep`) | `renderStep` (5, MEDIUM), `shaders.ts` | Nuovo stile con golden dedicato (rigenerato su base e branch); `exportCellGridJson` con round-trip; nessun cambio ai golden esistenti | +0,03 (Funzionalita) |
| **F4** | **Progetti multi-scena con pubblicazione per scena e variabili di progetto**: piu scene in un `.glyph`, transizioni sulla timeline, variabili condivise (Unicorn: multi-scene, project variables) | CRITICO (formato `.glyph` e import) | `mergeStudioConfig` 30 / CRITICAL, `parseGlyphProject` 23, `normalizeTimeline`; ADR nuovo per il formato | Round-trip `.glyph` v6 -> v7 con migrazione; i 45 snapshot d'import invariati per i file v5/v6; E2E su 2 scene | +0,04 (Funzionalita) |
| **F5** | **Animazioni di testo e reveal di glifi**: preset (typewriter, scramble, decode, onda) applicabili a testo e logo, esportabili come video/GIF e come embed (Unicorn: 22 preset di animazione testo) | STANDARD | Moduli puri e `ProceduralSculptures`/timeline; `renderStep` solo come consumatore | >= 10 preset con test sul tempo; export MP4/GIF identici in CI (golden) | +0,02 (Funzionalita) |
| **F6** | **Render headless da riga di comando e GitHub Action** (TD-056): `glyphart render scene.glyph -o out.mp4` con Chrome vero in CI, riuso di `exportMp4`/`exportWebmAlpha` dell'API 5.7.0 | CRITICO (export) | `renderStep` (5), `createTimelineBakedStep` (16, HIGH); `cli-render.mjs` superficie pubblica | Render riproducibile in CI su un `.glyph` di esempio, hash dei frame stabile, nessuna dipendenza di runtime nel pacchetto | +0,02 (Funzionalita, Distribuzione) |
| **F7** | **Immagini con profondita**: ASCII con mappa di profondita e parallasse (Unicorn: 3D depth e relight per immagini) | STANDARD | `ThreeModelRenderer` (LOW per i consumatori), nuovo modulo | Stima di profondita opzionale e lazy (chunk separato, budget invariato); fallback senza GPU | +0,02 (Funzionalita) |
| **F8** | **Presenza nei marketplace** (componente Framer a pagamento come Asciify, plugin Webflow, pagina "Showcase" con la galleria community) | LIGHT (docs) + owner | Nessun codice | Componente pubblicato e verificato (U); almeno 10 opere in `glyphart-gallery` (K) | +0,03 (Distribuzione) |

### 8.3 Solo owner (da spuntare in `LOCAL_ACTIONS.md`)

| Lettera | Cosa | Sblocca |
|---|---|---|
| **A-G** | npm org, token, environment, bootstrap, Trusted Publisher, prima release | Q1, F1, F8; +0,13 |
| **H, I, J** | Ruleset, check richiesti, auto-delete e pulizia branch | Q2; +0,09 |
| **K** | Repository `glyphart-gallery` | N2 operativo, F8 |
| **L** | Revisione umana del relay | Q2, TD-047 |
| **N** | Monitor Pages e drill di ripristino con data | **Maturita livello 4** (TD-043) |
| **O** | NVDA e TalkBack | Q12, TD-024 |
| **P, Q, R** | GPU reale, taratura stimatore, webcam/microfono/MIDI | Q11, TD-016, TD-053 |
| **T** | Golden nel container Docker | Q4, TD-022 |
| **U, V, M** | Embed su piattaforme, export via MCP, relay con Claude Desktop | F1, F6 |
| **Y** | Spuntare (PR Dependabot #4 gia chiusa) | — |

### 8.4 Ordine consigliato

1. **Owner subito**: A (urgente, R1), poi B-D e H-J. Sono 20-40 minuti da telefono e valgono +0,22.
2. **Q4** e **Q10** (piccoli, evitano falsi rossi e drift), poi **Q8**.
3. **Q3** e **Q5** (CRITICO, motori e export), **Q6**.
4. **Q7** (CRITICO, dopo Q3: i file dei motori si dividono una volta sola), poi **Q9**, **Q11**, **Q12**.
5. Prodotto: **F1** (dopo Q1), **F3** e **F2**, poi **F4** (ADR sul formato) e **F6**.

Stima: con Q3-Q12 lato cloud circa **8,8**; con le voci owner (A-J, L, N, O, T) circa **9,0-9,1**. Il livello di maturita sale a 4 con LOCAL_ACTIONS N.

---

## 9. Debito nuovo registrato

Aggiunte a `TECHNICAL_DEBT_LEDGER.md` (numeri definitivi assegnati al merge: i placeholder sono `TD-XXX` e `TD-YYY`):

- **TD-XXX** (Collaborazione/Tooling): **flake E2E** `studio-controls.spec.ts:52` (undo, fallisce solo sotto carico, 3/3 in isolamento) e `templates-palette-copilot.spec.ts:41` (Escape sulla palette comandi, **1 su 3 anche in isolamento**, ipotesi: corsa con il caricamento lazy di M6). Piano Q4.
- **TD-YYY** (Collaborazione/Tooling): **drift e ratchet lasco**: `docs/SLO.md` con budget 800/226 contro 725/201 reali; soglie vitest 8-10 punti sotto il misurato; `packages/player/react.tsx` e `src/pwa` a 0% di copertura unitaria; `check:i18n` non in CI. Piano Q8 e Q10.

Aggiornati con le misure di oggi: **TD-001** (`App.tsx` 124 righe, fan-out 16), **TD-005** (copertura 90,6%), **TD-022** (flake riprodotto), **TD-025** (rulesets ancora `[]`), **TD-043** (livello resta 3: drill mancante).

---

*Vedi anche l'[indice degli audit](./README.md), l'audit [v8](./07-audit-finale-v8.md) con il Piano v9, il [ledger](../../TECHNICAL_DEBT_LEDGER.md) e [LOCAL_ACTIONS.md](../../LOCAL_ACTIONS.md).*
