# Audit finale v8 — GlyphArt Studio dopo le PR #12–#34

> [!IMPORTANT]
> Questo audit e **basato su comandi eseguiti** su `main` (commit `cb89686`, merge della PR #34, 2026-12-08), non sui documenti ne sui report degli agenti. Usa **gli stessi 12 settori, gli stessi pesi e lo stesso metodo** degli audit reali precedenti: 2026-12-06 (**5,84**) e v7 del 2026-12-07 (**6,90**, [`06`](./06-audit-confirm-v7.md)). Un settore sale solo con una prova rieseguita in questa sessione; dove la prova non e riproducibile (impostazioni GitHub, hardware reale) il voto non sale.
>
> **Risultato: 7,75 / 10** (+0,85 rispetto a v7). La crescita viene soprattutto da **architettura** (stato in 14 slice, Paint diviso, `renderStep` spezzato) e **test** (copertura 43,9% -> 69,0%, 294 -> 766 test unitari, 80 -> 170 E2E). Cio che resta sotto il 7: **Distribuzione 5,5** (npm ancora 404, zero release) e **Architettura 6,0** (`App.tsx` resta di 2.353 righe con fan-out su 35 file).

Tier: **LIGHT** (solo documentazione). Repo: `andreafinazziinfo/glyphart-studio`. Framework di riferimento: Operational Engineering Framework (sola lettura, commit `e91c648`).

---

## 1. Sintesi

| | Voto |
|---|---|
| Audit reale 2026-12-06 | **5,84 / 10** |
| Audit v7 (2026-12-07, dopo PR #1–#11) | **6,90 / 10** |
| **Questo audit v8 (2026-12-08, dopo PR #12–#34)** | **7,75 / 10** (somma pesata esatta: 7,752) |
| Differenza vs v7 | **+0,85** |
| Differenza vs audit iniziale | **+1,91** |
| Stima v7 "dopo i punti 1-6 del piano" | ~7,9: **non raggiunta** (mancano npm e il refactor finale di `App`) |

Dove sono arrivati i punti (delta x peso):

| Settore | Delta | Contributo |
|---|:---:|:---:|
| Architettura | +2,2 x 10% | **+0,22** |
| Test | +1,5 x 12% | **+0,18** |
| Accessibilita | +1,3 x 7% | +0,09 |
| Sicurezza | +0,4 x 15% | +0,06 |
| Documentazione | +1,0 x 6% | +0,06 |
| Performance | +0,8 x 7% | +0,06 |
| CI/CD e supply chain | +0,9 x 6% | +0,05 |
| Funzionalita | +0,3 x 14% | +0,04 |
| Distribuzione | +0,5 x 6% | +0,03 |
| Qualita del codice | +0,3 x 8% | +0,02 |
| Governance | +0,5 x 4% | +0,02 |
| Affidabilita | +0,3 x 5% | +0,02 |

Cosa tiene il voto sotto 8: **Distribuzione 5,5** (nulla su npm, nessun tag ne release: tutte azioni dell'owner), **Architettura 6,0** (`App` ancora la funzione centrale: 2.009 righe, complessita 46, 88 hook base + 18 `useStore`, dipende da 35 file), **Governance 6,0** (0 review formali sulle PR CRITICO, nessun ruleset su `main`, 32 branch gia uniti ancora presenti), **Test 7,5** (golden non riproducibili in locale, `WebcamVisionEngine` 1,2%, `AudioReactiveEngine` 24,9%).

---

## 2. Tabella dei voti (12 settori)

| # | Settore | Peso | v7 | **v8** | Evidenza (comando / file, eseguito in questa sessione) |
|---|---|:---:|:---:|:---:|---|
| 1 | Sicurezza | 15% | 7,8 | **8,2** | `npm audit --omit=dev` e `npm audit`: **0 / 0**. CI su `main` con job `Supply chain (audit, SBOM)` (audit `--audit-level=high` bloccante, SBOM CycloneDX) e `Secret scan (gitleaks)` verdi (run `48039723653`). Input non fidati chiusi al confine: `normalizeTimeline`/`normalizeSceneObjects` e tetti su Paint/Node Graph (TD-031, `project_codec_untrusted.test.ts`, E2E `untrusted-timeline.spec.ts` 2/2), `PanelErrorBoundary`. Threat model esteso a galleria IndexedDB (3.4.1), lingua (3.4.2), capture trasparenti (3.5). `gh api .../private-vulnerability-reporting`: **`enabled: true`** (verificato). E2E `security.spec.ts` 4/4 (CSP senza violazioni, XSS in `#preset`, `postMessage`). **Invariati**: relay (nessun commit in `live-relay.mjs` da v7), CSP solo `<meta>` con `style-src 'unsafe-inline'` e `connect-src https:` aperto; nessuna revisione esterna. Branch protection, secret scanning, alert Dependabot: **403, non verificabili**; `GET /rulesets` = `[]` (nessun ruleset). |
| 2 | Funzionalita | 14% | 8,7 | **9,0** | Nuovo e provato in E2E: export **trasparenti** PNG/PNG ZIP/SVG/WebM alpha/GIF 1 bit (`transparent-export.spec.ts` 5/5), **galleria locale con remix** e `remixOf` nel `.glyph` (`sections/gallery.spec.ts` 7/7), **UI inglese/italiano** (`i18n.spec.ts` 5/5), disegno da tastiera in Paint, recupero del context-loss 3D (`context-loss.spec.ts` 2/2). `golden/exports.spec.ts` 7/7 (MP4, GIF, PNG ZIP, ANSI, round-trip). Limiti: nessuna prova su GPU reale, webcam, microfono, MIDI (TD-016); export video trasparenti non esposti all'API; galleria solo locale (niente condivisione online); nessun import `.ans`/`.xp`. |
| 3 | Test | 12% | 6,0 | **7,5** | `npm run check`: **62 file, 766 test** (v7: 25 / 294). Copertura (`vitest --coverage`): **righe 69,02%** (8.987/13.019), statement 68,35%, branch 63,20%, funzioni 67,65% (v7: 43,92%). Per area: `src/state` **99,5%**, Paint **96,7%**, `i18n` 86,9%, componenti 75,8%, utils 74,1%, **motore 63,9%** (branch 46,1%), galleria 65,9%. Per file: `AsciiWebGLEngine` **87,9%** (v7: 0,46%), `asciiFrameCapture` 100%, `configValidation` 100%, `projectCodec` 90,6%, `App.tsx` 49,1% (v7: 34%), `ThreeModelRenderer` 40,7% (v7: 0,5%), `AudioReactiveEngine` **24,9%**, `WebcamVisionEngine` **1,2%**, `broadcastExporter` 50,6%. E2E: **170 test in 26 spec** (v7: 80 in 11): **161 passati, 9 falliti** (tutti golden locali, sez. 5). Limiti: i test del motore verificano le chiamate GPU su un WebGL finto, non i pixel; l'unica prova pixel (golden) non e riproducibile in locale (TD-022); `@glyphart/player` fuori dal perimetro di copertura (`include: src/**`); l'adattatore IndexedDB della galleria senza unit (TD-038). |
| 4 | Architettura | 10% | 3,8 | **6,0** | **Stato in 14 slice** (`src/state/`, ADR-008): `useState` in `App` **53 -> 7** (+1 che conserva gli store); ri-render di `App` durante il playback audio-reattivo 0/s (test `app_render_rate`). **Paint diviso** (ADR-010): file 4.025 -> 149 righe, componente CC 74 -> 3. **`renderStep` CC 86 -> 16**, `captureAsciiFrame` CC 85 -> 9 (ESLint `complexity`, misurato ora; il ledger dice 7). `App` CC 63 -> **46**. Ma: `App.tsx` **2.353 righe** (funzione `App` righe 173-2181 = **2.009**; il ledger diceva 2.284 righe di file dopo il passo 3: +69 con galleria e i18n), **88 hook base + 18 `useStore`**, 69 occorrenze di `updateConfig` nel file; GitNexus: `App.tsx` ha il **fan-out piu alto (35 file)**, il doppio del secondo (`AsciiPaintStudio` 14). `NodeGraphEditor.tsx` 2.983 righe (file piu grande, mai toccato), `AiCopilotDrawer.tsx` 1.781. |
| 5 | Qualita del codice | 8% | 8,0 | **8,3** | `tsc --noEmit` e `eslint . --max-warnings=0` verdi; ratchet `complexity` su motore (18) e Paint (21); catalogo i18n tipizzato (chiave mancante = errore `tsc`); guardie `check:docs` (48 file Markdown, 18 metodi RPC, 12 tool MCP, 4 risorse: **ok**) e `check:i18n` (**0** stringhe italiane fuori catalogo). Ma fuori dai ratchet: **35 funzioni con CC > 20**, 58 con CC > 15 in `src` (prime: `ExportModal` arrow **62**, `planOfflinePromptActions` **61**, `LeftSidebar` arrow 50, `estimatePose` 50, `App` 46). Alias legacy GlyphForge: 26 occorrenze (TD-019). |
| 6 | Accessibilita | 7% | 6,5 | **7,8** | axe: **26 scenari con baseline vuota** (21 IT + 5 EN; v7: 7 viste) in `a11y/axe.spec.ts` 26/26; **solo tastiera** `keyboard.spec.ts` 15/15; semantica (`aria-pressed`, schede, combobox, live region) `semantics.spec.ts` 14/14; `prefers-reduced-motion` e `forced-colors` `preferences.spec.ts` 10/10; `accessibility.spec.ts` 21/21 (360/390/768 px). `<html lang>` dinamico (IT/EN). Canvas con descrizione e "Descrivi la scena". Limiti: **nessuna prova con screen reader reali** (LOCAL_ACTIONS G non spuntata), orbita della camera 3D senza tastiera, contrasto in forced colors verificato solo su stili calcolati (TD-024). |
| 7 | Performance | 7% | 7,0 | **7,8** | `check:bundle` **PASS**: JS iniziale **785,09 kB raw / 219,43 kB gzip** (v7: entry 537,9 + `vendor-3d` 897 in `modulepreload`, circa 1.945 kB / 521 kB). `vendor-3d` (897 kB) e `vendor-media` (275 kB) solo su richiesta (`lazy-3d.spec.ts` 4/4, `lazy-media.spec.ts` 4/4); un solo decoder Draco (192 kB wasm); cataloghi i18n lazy (43,6 / 41,4 kB). Lighthouse in CI (non bloccante, verde). **Regressione**: dal 2026-12-07 (ADR-009) il JS iniziale e salito **749,7 -> 785,1 kB** (entry 482 -> 531 kB) con accessibilita e galleria: **99,4%** del budget raw (790) e **98,8%** del gzip (222); budget CSS alzato 160 -> 165 kB (CSS 160,8). FPS su GPU reale mai misurati (LOCAL_ACTIONS C). |
| 8 | CI/CD e supply chain | 6% | 7,5 | **8,4** | **28/28** `uses:` pinnati a SHA in 5 workflow; job CI: quality Node 22/24, E2E 2 shard, `supply-chain` (audit bloccante + SBOM), `secret-scan` (gitleaks con SHA-256), `lighthouse` (non bloccante), `update-baselines` manuale; CI anche sulle PR verso qualsiasi branch (fine dell'incidente PR impilate). Ultima CI completa su `main` (`c95709f`): **tutti i job verdi**; ultimi 100 run su `main`: 93 success, 1 failure, 5 cancelled. Mancano: check richiesti non verificabili (403) e nessun ruleset; SBOM solo come artifact (nessuna release); Lighthouse ancora `continue-on-error` (TD-021). |
| 9 | Documentazione | 6% | 7,0 | **8,0** | Set inglese completo (#23: README, GETTING_STARTED, ARCHITECTURE, AUTOMATION_API, CONTRIBUTING), manuale utente **IT 415 + EN 377 righe**, **14 ADR** (v7: 6), threat model, 3 runbook, ledger rivisto il 2026-12-08, superfici pubbliche corrette (TD-033) e controllate da `check:docs`. Limiti: **nessun ADR ha la sezione reversibilita** (grep: 0/14); `docs/AI_AGENT_GUIDE.md` non cita ancora API 5.6.0 ne `{ transparent: true }` (TD-037 punto 4, verificato); titoli delle PR #29 e #33 con numeri ADR sbagliati (ADR-010/012 invece di 011/013); audit 01-05 auto-valutati (TD-027). |
| 10 | Distribuzione | 6% | 5,0 | **5,5** | `npm view @glyphart/player` e `@glyphart/mcp-bridge`: **404** (ancora). `gh api releases` / `tags`: **0 / 0**. `build:player` **PASS** (mjs 10,29 kB gzip, cjs 9,81, budget 30); `npm pack --dry-run`: player 6 file / 25,9 kB, mcp-bridge 7 file / 56,5 kB. Deploy Pages verde su `cb89686`. Sale di poco per: UI in inglese (pubblico non italiano), galleria con remix, PWA. Niente di cio raggiunge utenti nuovi finche i pacchetti non sono pubblicati e manca una galleria condivisa. |
| 11 | Affidabilita | 5% | 8,7 | **9,0** | TD-006 chiuso (context-loss 3D: 15 unit + 2 E2E), TD-031 (crash della UI da keyframe malformati) e TD-032 (aggiornamenti persi nello stesso tick, 9 test) chiusi; `PanelErrorBoundary` su timeline, Node Graph e Paint. Restano: nessuna prova su hardware reale (TD-016), galleria in IndexedDB senza `navigator.storage.persist()` ne backup complessivo (TD-038). |
| 12 | Governance | 4% | 5,5 | **6,0** | 23 PR (#12–#34) tutte con tier, checklist DoD, GitNexus e ledger; 14 ADR; ledger con 17 voci aperte e 21 chiuse (prima di questo audit). Ma (verificato via API): **0 review formali** su 10 PR campionate (#16-#34), comprese le CRITICO #29, #31, #34; la casella "Revisione finale umana" **non spuntata** in 3/3 PR CRITICO campionate, unite 19-48 min dopo l'apertura; `GET /rulesets` = `[]`; `delete_branch_on_merge: false` e **32 branch di PR gia chiuse** ancora presenti (LOCAL_ACTIONS 0); Discussions off; nessun post-mortem dell'incidente PR impilate. Il template PR omette 3 voci della DoD STANDARD del framework (test strategy prima del codice, coverage >= 80% sui moduli toccati, pre-mortem). Branch protection classica: 403. |

### Totale pesato

| Calcolo | Voto |
|---|:---:|
| Audit 2026-12-06: 6,0x0,15 + 8,5x0,14 + 4,0x0,12 + 4,0x0,10 + 7,5x0,08 + 3,5x0,07 + 7,0x0,07 + 7,0x0,06 + 6,5x0,06 + 4,0x0,06 + 8,5x0,05 + 1,5x0,04 | **5,84** |
| v7: 7,8x0,15 + 8,7x0,14 + 6,0x0,12 + 3,8x0,10 + 8,0x0,08 + 6,5x0,07 + 7,0x0,07 + 7,5x0,06 + 7,0x0,06 + 5,0x0,06 + 8,7x0,05 + 5,5x0,04 | **6,90** |
| **v8**: 8,2x0,15 + 9,0x0,14 + 7,5x0,12 + 6,0x0,10 + 8,3x0,08 + 7,8x0,07 + 7,8x0,07 + 8,4x0,06 + 8,0x0,06 + 5,5x0,06 + 9,0x0,05 + 6,0x0,04 = 1,230 + 1,260 + 0,900 + 0,600 + 0,664 + 0,546 + 0,546 + 0,504 + 0,480 + 0,330 + 0,450 + 0,240 | **7,75** |

---

## 3. Andamento degli audit

> [!NOTE]
> Solo le ultime tre righe sono confrontabili tra loro (stessi 12 settori pesati, evidenza eseguita). Le righe v2-v6.0 usavano settori diversi e in parte erano auto-valutazioni (TD-027).

| Audit | Data / fase | Settori | Media | Natura |
|---|---|:---:|:---:|---|
| v2 (`02`) | v2.0 -> v3.0 | 8 | 7,1 | Primo audit, criteri larghi |
| v4 (`03`/`04`) | v4.0 | 10 | 5,80 | Audit severo riga per riga |
| v5.5 (`04`) | pre-AI | 10 / 11 | 8,66 / 8,38 | Auto-valutazione |
| v5.5+AI (`05`) | AI/CI | 11 | 8,77 | Auto-valutazione |
| v6.0 (`README`) | "stato attuale" | 11 | 9,47 | Auto-valutazione, nessun comando |
| Audit reale | 2026-12-06 | 12 pesati | **5,84** | Evidenza eseguita |
| v7 (`06`) | 2026-12-07, dopo #1–#11 | 12 pesati | **6,90** | Evidenza eseguita |
| **v8 (questo)** | **2026-12-08, dopo #12–#34** | **12 pesati** | **7,75** | Evidenza eseguita |

Per settore, sui 12 settori pesati:

| Settore | 2026-12-06 | v7 | v8 |
|---|:---:|:---:|:---:|
| Sicurezza | 6,0 | 7,8 | 8,2 |
| Funzionalita | 8,5 | 8,7 | 9,0 |
| Test | 4,0 | 6,0 | 7,5 |
| Architettura | 4,0 | 3,8 | 6,0 |
| Qualita del codice | 7,5 | 8,0 | 8,3 |
| Accessibilita | 3,5 | 6,5 | 7,8 |
| Performance | 7,0 | 7,0 | 7,8 |
| CI/CD e supply chain | 7,0 | 7,5 | 8,4 |
| Documentazione | 6,5 | 7,0 | 8,0 |
| Distribuzione | 4,0 | 5,0 | 5,5 |
| Affidabilita | 8,5 | 8,7 | 9,0 |
| Governance | 1,5 | 5,5 | 6,0 |
| **Totale pesato** | **5,84** | **6,90** | **7,75** |

---

## 4. Engineering Gate (9 pilastri), maturita e brownfield

Riferimento: `1_DESIGN_FRAMEWORK.md` (bloccanti 2, 7, 8), `DEFINITION_OF_DONE.md`, `FRAMEWORK_MATURITY.md`, `5_BROWNFIELD_FRAMEWORK.md`.

| # | Pilastro | Sev. | App (Studio web) | Relay MCP (tier CRITICO) |
|---|---|:---:|---|---|
| 1 | Pre-mortem | Alta | **Parziale** (invariato): sezioni rischi in ADR e threat model, nessun pre-mortem >= 3 scenari per modulo (grep: 0 file) | Ok: STRIDE con residui |
| 2 | ADR | **Bloccante** | **Ok con riserva**: 14 ADR con alternative e falsificazione; **0/14 con reversibilita**; React/Vite/Tailwind senza ADR | Ok: ADR-004 |
| 3 | Blast radius | Alta | **Ok** (era parziale): chunk lazy, `PanelErrorBoundary`, context-loss 3D gestito (TD-006 chiuso) | Ok: loopback, 4 tab, limiti |
| 4 | Data lineage | Alta | Parziale, migliorato: `.glyph` versionato + `remixOf` (provenienza dei remix); nessun checksum | N/A |
| 5 | Idempotenza | Alta | N/A (client) | **Non dichiarata** (invariato) |
| 6 | Chaos | Alta | Parziale (era debole): fault injection `WEBGL_lose_context` in E2E, input ostili su 5 ingressi | Parziale: flood, peer morti, JSON ostile |
| 7 | Osservabilita | **Bloccante** | **Aperto** (invariato): logger locale con ring buffer, nessuna telemetria, nessun SLO dichiarato | Parziale: rate limit e cap, nessuna metrica |
| 8 | Sicurezza e segreti | **Bloccante** | **Ok con riserva**: 0 CVE, gitleaks e audit in CI, CodeQL, CSP; riserve nel settore 1 | **Ok con riserva**: nessuna revisione esterna; impostazioni GitHub non verificabili |
| 9 | Costo e capacita | Media | Ok | Ok |

**Verdetto Engineering Gate**

- **App: PASS CONDIZIONATO** (invariato). Bloccanti 2 e 8 soddisfatti con riserve; **pilastro 7 aperto e dichiarato** (app statica senza backend: serve almeno un SLO su disponibilita Pages e salute della CI). Migliorati 3, 4, 6.
- **Relay: PASS CONDIZIONATO** (invariato). Codice non toccato da v7; mancano dichiarazione di idempotenza, revisione umana indipendente, verifica delle impostazioni GitHub.

**FRAMEWORK_MATURITY**

| Criterio | v7 | v8 | Nota v8 |
|---|:---:|:---:|---|
| Brownfield A completata | 1 | 1 | Vedi sotto |
| Ledger attivo, revisionato <= 30 gg | 1 | 1 | Revisione 2026-12-08 |
| ADR su dipendenze critiche | 1 | 1 | Riserva: React/Vite/Tailwind senza ADR |
| CI test + lint su ogni PR | 1 | 1 | Ora anche PR verso branch non `main` |
| DoD applicata per tier | 1 | 1 | Riserva: revisione umana CRITICO mai registrata; template senza 3 voci STANDARD |
| Runbook >= 3 | 1 | 1 | 3 esatti |
| SLO + dashboard | 0 | **0** | Nessun SLO (grep) |
| DR/backup + drill <= 90 gg | 0 | **0** | Nessun piano DR ne drill |
| Threat model sull'ultimo change CRITICO | 1 | 1 | #34: sezione 3.4.2 |
| Post-mortem sull'ultimo P1/P2 | 0 | **0** | Incidente PR impilate senza post-mortem |

Grezzo **7/10** (la tabella darebbe livello 4). **Livello assegnato: 3 (Incremental)**, invariato: i criteri sintetici del livello 4 (SLO + monitoring, restore drill <= 90 gg, post-mortem su P1/P2) sono **tutti a 0**. Per salire: 2-3 SLO (Pages raggiungibile, CI verde su `main` >= 95% dei run, budget bundle), un drill di rollback Pages con data, il post-mortem delle PR impilate (Piano v9, M7).

**Aggiornamento M7 (2026-12-09): cosa e in piedi e cosa serve dall'owner**

Il livello assegnato sopra (3) e la fotografia del 2026-12-08; questa tabella tiene il conto di M7 (TD-043) e non riscrive la misura di v8.

| Criterio del livello 4 | Stato dopo M7 | Cosa resta (owner) |
|---|---|---|
| SLO definiti + dashboard | 3 SLO in [SLO.md](../SLO.md); misura settimanale automatica nel *job summary* (`.github/workflows/slo-report.yml`: SLO 2 e 3 dal cloud, SLO 1 con una sola sonda `curl`); pilastro 7 in [OBSERVABILITY](../OBSERVABILITY.md) | Monitor esterno continuo di Pages: [LOCAL_ACTIONS](../../LOCAL_ACTIONS.md) sezione I. SLO 2 era al 90,3% il 2026-12-08 (sotto il 95%: esce dalla finestra il 2027-01-05) |
| DR/backup + restore drill <= 90 gg | [DR_BACKUP_PLAN](../DR_BACKUP_PLAN.md) compilato (Pages, mirror, npm) | **Esecuzione del drill** (rollback Pages da tag, mirror con clone di prova): LOCAL_ACTIONS sezione I; senza una data nel "Registro dei drill" il criterio resta a 0 |
| Post-mortem sull'ultimo P1/P2 | [post-mortem PR impilate](../../runbooks/post-mortem-2026-12-07-pr-impilate.md) | Nessuna azione |
| Pre-mortem >= 3 scenari per modulo (pilastro 1) | 15 scenari in [docs/premortem/](../premortem/README.md): motore/export (5), import (5), relay (5) | Revisione trimestrale |

Pilastro 7: da **Aperto** a **Ok con riserva** (logging e redazione documentati, report a consenso solo progettato, nessun monitor continuo). Livello 4 assegnabile **dopo** l'esito di LOCAL_ACTIONS I: il grezzo sale a 9/10 (SLO + dashboard e post-mortem passano a 1; DR + drill resta a 0 perche il drill non e stato eseguito) e, per la regola usata sopra (i tre criteri sintetici del livello 4 tutti a 1), il livello resta 3 fino al drill. Residui di rilevazione: TD-XXX.

**Brownfield Area A (confini)**

| Confine | Contratto | Test (eseguiti) |
|---|---|---|
| UI -> motore (`AsciiWebGLEngine.updateConfig`) | `StudioConfig` tipizzato | 77+ test di caratterizzazione su WebGL finto; golden E2E (solo CI) |
| Import (file `.glyph`, `#preset`, autosave, galleria, Copilot, relay) -> `mergeStudioConfig` / `sanitizeStudioConfigPatch` / `normalizeTimeline` | ADR-005, validazione al confine | `config_import_paths.characterization` (45), `project_codec_untrusted`, E2E `untrusted-timeline`; GitNexus: `parseGlyphProject` **CRITICAL, 17 simboli, 15 processi** |
| Pagina -> automazione (`window.__GLYPHART__`, `postMessage`) | 18 metodi allowlist, API 5.6.0 | `ai_and_mcp`, `api_same_tick_*`, E2E `security` |
| Agente -> relay WS -> tab | token, Origin, Host, limiti (ADR-004) | `security_relay` (20), E2E `security` |
| Agente -> MCP stdio (`server.mjs`) | 12 tool, 4 risorse | `check:docs` confronta schema e guida |
| Browser storage (localStorage, IndexedDB autosave + galleria) | chiavi versionate | unit su adattatore in memoria; **IndexedDB solo E2E** (TD-038) |
| Sito terzo -> `@glyphart/player` | web component, budget 30 kB | 1 import in `studio.test.ts`, **fuori dalla copertura** |

Exit criteria Area A soddisfatti (baseline, tier INCREMENTAL, ledger). Il confine piu fragile resta l'import: 5 ingressi in un solo punto (`mergeStudioConfig`, CRITICAL secondo GitNexus).

**DoD delle ultime PR (campione di 5)**

| PR | Tier dichiarato | check | test | ADR | GitNexus | Threat model / rollback | Revisione umana | Note |
|---|---|:---:|:---:|:---:|:---:|:---:|:---:|---|
| #34 i18n | CRITICO | si | si | ADR-014 | si | si / si | **no** (casella vuota, 0 review, unita in 24 min) | Tocca `App.tsx` (copertura 49%) senza giustificazione per la soglia 80% |
| #33 galleria | STANDARD | si | si | ADR-013 (titolo dice 012) | si | si / - | n.a. | Adattatore IndexedDB senza unit (debito dichiarato) |
| #32 a11y | STANDARD | si | si | ADR-012 | si | - | n.a. | Completa |
| #31 slice | CRITICO | si | si | ADR-008 | si | si / si | **no** (0 review, 19 min) | Completa per il resto |
| #29 alpha | CRITICO | si | si | ADR-011 (titolo e corpo dicono 010) | si | si / si | **no** (0 review, 48 min) | Golden rigenerati e confrontati 9/9 |

Esito: **DoD rispettata nella forma per STANDARD; per CRITICO manca sempre la revisione umana**, che il framework richiede ("nessun rischio non mitigato senza approvazione umana") e che il template stesso elenca. Il merge da parte dell'owner non lascia traccia di revisione.

---

## 5. Evidenza dei test (comandi eseguiti)

| Comando | Esito | Numeri chiave |
|---|:---:|---|
| `npm ci` | ok | — |
| `npm run check` | **verde** | typecheck ok; lint `--max-warnings=0` ok; **62 file / 766 test**; build ok; `check:bundle` PASS |
| Build (raw / gzip) | ok | iniziale: `index` 531,27 (140,19), `vendor-react` 218,36 (67,31), `vendor-icons` 33,27 (10,73), `logger` 1,59, runtime 0,59 = **785,09 / 219,43**; CSS **160,79**. Lazy: `vendor-3d` 897,02, `vendor-media` 274,67, `vendor-flow` 247,78, Draco wasm 192,42 (uno), Paint 74,41, `ThreeModelRenderer` 59,19, Node Graph 55,40, `it` 43,59, `en` 41,37, Copilot 39,71, GLSL Lab 25,36, Asset 23,60, Galleria 22,53, `data.en` 18,10, Template 17,51, `vendor-gif` 8,91 |
| `npx vitest run src --coverage` | verde | righe **69,02%**, statement 68,35%, branch 63,20%, funzioni 67,65% (soglie 63,2 / 62,7 / 59,4 / 62,1 rispettate) |
| `npm run check:docs` | ok | 48 file Markdown, 18 metodi RPC, 12 tool MCP, 4 risorse |
| `npm run check:i18n` | ok | 0 stringhe italiane fuori catalogo |
| `PLAYWRIGHT_PORT=4370 npm run test:e2e` | **161 passati, 9 falliti** (170) | 9 = golden locali (sotto), 12,6 min |
| `GOLDEN_LOCAL_TOLERANT=1 PLAYWRIGHT_PORT=4370 npm run test:e2e` | **170 passati / 170** | 11,8 min; le 9 scene golden divergenti diventano annotazioni (modalita solo locale, ignorata in CI) |
| `npm audit --omit=dev` / `npm audit` | ok | **0 / 0** |
| `npm run build:player` | **PASS** | mjs 33,79 kB / **10,29 gzip**; cjs 30,31 / **9,81 gzip** |
| `npm pack --dry-run` player / mcp-bridge | ok | 6 file 25,9 kB (80,0 estratto) / 7 file 56,5 kB (199,7 estratto) |
| `npm view @glyphart/*` | **404** | non pubblicati |
| ESLint `complexity` su `src` | misurato | 58 funzioni > 15, **35 > 20**; motore max 18, `renderStep` 16, `captureAsciiFrame` 9, `App` 46 |
| GitNexus `analyze --index-only` | ok | 7.101 nodi, 17.995 archi, 229 cluster, 533 flussi (v7: 5.120 / 13.195 / 439) |
| `gh api` (sola lettura) | ok | CI, CodeQL e Deploy Pages **verdi su `cb89686`** (HEAD di `main`) e su `c95709f`; 0 PR aperte; 33 branch; 0 release, 0 tag; rulesets `[]`; private vulnerability reporting `enabled`; branch protection, alert Dependabot, secret scanning, environments: **403** |

**E2E per spec (locale, Chromium diverso dalla CI)**

| Spec | Test | Esito |
|---|:---:|---|
| `smoke` | 4 | passati |
| `accessibility` | 21 | passati |
| `a11y/axe` (21 IT + 5 EN) | 26 | passati, baseline vuota |
| `a11y/keyboard`, `a11y/semantics`, `a11y/preferences` | 15 + 14 + 10 | passati |
| `security` | 4 | passati |
| `pwa`, `idle-pause` | 3 + 2 | passati |
| `lazy-3d`, `lazy-media`, `context-loss` | 4 + 4 + 2 | passati |
| `transparent-export`, `untrusted-timeline`, `i18n` | 5 + 2 + 5 | passati |
| `golden/exports` | 7 | passati |
| `sections/*` (9 spec: autosave+mobile, builder 3D, galleria, GLSL, Node Graph, Paint, studio controls, template+palette+copilot, timeline) | 32 | passati (Node Graph non piu flaky) |
| `golden/engine-frames` | 10 | **1 passato (guardia catalogo 9x5), 9 falliti**: tutte le 9 scene divergono dalla baseline CI; differenza miniatura soprattutto `halftone` (7,3-43,1), poi `atkinson` (10,4-17,8), `ascii` (6,9-15,1), `pixel` (6,1-7,8), `braille_dots` (7,0-9,2); soglia 6 |

Con `GOLDEN_LOCAL_TOLERANT=1` la stessa suite passa **170/170**: le scene golden si eseguono tutte (nessuna eccezione, ogni scena disegna in ogni stile) e le differenze dalla baseline CI restano registrate come annotazioni. Questo prova che il fallimento locale e solo di confronto pixel, non di esecuzione.

> [!WARNING]
> Come in v7, **questo audit non puo confermare in locale i pixel del motore**: le baseline golden vengono dal Chromium della CI. La differenza dalla v7 e che ora ogni scena e un test indipendente (9 fallimenti visibili invece di 1 + 8 non eseguiti) e che le PR che toccano il motore hanno confrontato i golden rigenerati su base e branch (es. #29: 9/9 identici). La prova vincolante resta la CI su `main`, verde su `cb89686` (golden compresi).

---

## 6. Posizione competitiva

Base: tabella competitor di [`03`](./03-competitive-plan-v4.md) e funzioni verificate nel codice in questa sessione (nessuna ricerca web: le colonne dei competitor sono quelle del report 03 e possono essere superate). Moebius e "ASCII Studio for Framer" non erano nella tabella 03: le righe sono indicative.

| Competitor | Cosa avevano in piu (report 03) | Stato GlyphArt v8 | Cambiato da v7 |
|---|---|---|---|
| Unicorn Studio | layer con blend, trigger scroll/hover, GLSL live, 130+ template remixabili, MCP | 5 layer, GLSL Lab, 60 template, galleria con **remix**, MCP 12 tool, player con `scrollReactive`/`hoverBoost` | **si**: remix, alpha |
| ASCII Motion | Paint multi-layer, ANSI 24 bit, sequenza PNG ZIP, MCP live | tutto presente; Paint da tastiera; PNG ZIP **anche trasparente** | **si**: alpha, a11y |
| ASCII Magic / Bitgrain | stili halftone/dither/pixel, font custom | 5 stili + upload `.ttf/.otf/.woff/.woff2` (gia presente) | no |
| REXPaint / Playscii, Moebius | FG+BG per cella, box drawing, formati `.xp`/`.ans` | FG+BG e box drawing presenti; export `.ans`/`.sh`; **nessun import `.ans`/`.xp`** | no |
| textmode.js / p5.asciify | libreria npm leggera, live code | player 10 kB gzip **ma non pubblicato**; GLSL live, niente live-code JS | no |
| ASCII Studio for Framer | componente pronto in un site builder | nessuna integrazione Framer/Webflow; web component non su npm | no |
| (trasversale) | lingue, accessibilita, offline | **EN/IT**, axe 26 scenari, tastiera, PWA offline | **si** |

Lettura: sul **prodotto** GlyphArt copre ora quasi tutte le righe (alpha, remix, i18n e a11y chiudono i gap del report 03). Il distacco e sulla **distribuzione**: i concorrenti si installano (`npm i`, plugin Framer) o si condividono online, GlyphArt no. Il prossimo vantaggio competitivo non e una funzione di render ma la pubblicazione e la condivisione.

---

## 7. Cosa resta solo all'owner

Da [`LOCAL_ACTIONS.md`](../../LOCAL_ACTIONS.md), con quanto verificato oggi:

| Voce | Stato verificato il 2026-12-08 | Impatto sul voto |
|---|---|---|
| 0. Cancellare i branch uniti + "Automatically delete head branches" | **Non fatto**: 32 branch oltre `main`; `delete_branch_on_merge: false` | Governance |
| 1-5. Org npm `glyphart`, token, environment `npm`, bootstrap, Trusted Publisher | **Non fatto**: `npm view` 404 su entrambi; environment non verificabile (403) | **Distribuzione +2,0 (+0,12)** |
| 6. Prima release da tag | **Non fatto**: 0 release, 0 tag | Distribuzione, CI/CD |
| 7. Secret scanning, push protection, private vulnerability reporting, branch protection, Discussions | **Parziale**: private vulnerability reporting **attivo**; rulesets `[]`; Discussions **off**; il resto 403 | Governance, Sicurezza |
| 8. Dominio | Non verificabile da qui (proxy); default gia su GitHub Pages (TD-015 chiuso) | — |
| A. Relay con Claude Desktop | Non verificabile | Sicurezza (prova reale) |
| B-C. Webcam, microfono, MIDI, FPS su GPU reale | Non verificabile (TD-016) | Funzionalita, Performance |
| F. Check richiesti per `Supply chain` e `Secret scan` | Non verificabile (403); nessun ruleset | CI/CD, Governance |
| G. NVDA e TalkBack | Non spuntata | **Accessibilita +0,8** |
| H. Prova EN/IT e rilettura | Non spuntata | Documentazione |

Solo le voci 1-6 valgono circa **+0,15** sul totale; con 0, 7, F e G si arriva a circa **+0,25** senza scrivere codice.

---

## 8. Piano v9

Costruito con il framework: ogni voce ha tier (DoD), raggio d'impatto misurato con GitNexus (`impact`, fan-in/fan-out da `cypher`) e criterio di accettazione verificabile da comando. Ordine = guadagno stimato x rischio residuo. Guadagno = delta sul totale pesato se il criterio e soddisfatto.

**Mappa dei punti caldi (GitNexus, 2026-12-08)**

| Simbolo | Impattati (upstream, prof. 3) | Rischio | Processi |
|---|:---:|:---:|---|
| `AsciiWebGLEngine.renderStep` | 12 | CRITICAL | 6: export GIF, MP4, PNG ZIP, WebM alpha, ANSI, `stepFrame` |
| `mergeStudioConfig` | 17 | CRITICAL | 9: apertura file, condivisione, drop, galleria (duplica, rinomina), export |
| `parseGlyphProject` | 17 | CRITICAL | 15 |
| `sanitizeStudioConfigPatch` | 18 | CRITICAL | 6 (7 moduli) |
| `normalizeTimeline` | 9 | CRITICAL | 8 |
| `AsciiWebGLEngine.updateConfig` | 23 | CRITICAL | 8 |
| `updateConfig` di `App` (facciata) | non indicizzato (closure in `App`); 69 occorrenze in `App.tsx` | — | — |
| `ThreeModelRenderer` | 9 | LOW | 0 (caricato con `import()`) |
| `AsciiPaintStudio` | 1 | LOW | 0 (dopo la divisione) |
| `live-relay.mjs` `startLiveRelay` / `isOriginAllowed` | 3 / 5 | LOW | 0 / 2 |

Fan-out per file: **`App.tsx` 35**, `AsciiPaintStudio.tsx` 14, `AsciiWebGLEngine.ts` 13, `appStores.ts` 12, `GalleryModal.tsx` 11. Fan-in: `i18n.ts` 43, `logger.ts` 28, `createStore.ts` 21. Cluster con coesione piu bassa: **Gallery 0,56**, Paint 0,66, Components 0,68 (i cluster di stato e motore sono > 0,86).

### 8.1 Miglioramenti (qualita e debito)

| # | Voce | Tier | Raggio d'impatto (GitNexus) | Criterio di accettazione | Guadagno |
|:-:|---|:---:|---|---|:---:|
| M1 | **Pubblicare `@glyphart/player` e `@glyphart/mcp-bridge` + prima release** (LOCAL_ACTIONS 1-6; poi tag `player-v6.0.0`, SBOM allegato alla release) | CRITICO (release) | Solo `packages/*` e workflow; nessun simbolo di `src` | `npm view` restituisce `6.0.0` con provenance; 1 release con SBOM; badge npm nel README | **+0,14** (Distribuzione 5,5 -> 7,5; CI/CD +0,2) |
| M2 | **`App` fase 4**: handler di import/export, media, MIDI, galleria estratti in hook per dominio; `App` legge il config per selettori (sblocca il subscribe diretto del motore, ADR-008) | CRITICO | `App.tsx` fan-out 35; tocca i processi di `mergeStudioConfig` (17, CRITICAL) e i 6 processi di export di `renderStep`; prima: snapshot di caratterizzazione invariati | `App.tsx` < 900 righe, CC di `App` <= 20, fan-out <= 15, nessun `useState` nuovo; snapshot `config_import_paths` e motore invariati; `detect-changes` senza simboli del motore | **+0,17** (Architettura 6,0 -> 7,5; Qualita +0,2) |
| M3 | **Governance verificabile**: ruleset su `main` con check richiesti (CI, E2E, supply-chain, gitleaks), auto-delete branch, review registrata per ogni PR CRITICO (review GitHub dell'owner o di un secondo agente con checklist), template PR allineato alla DoD STANDARD del framework (test strategy, coverage >= 80% o motivazione, pre-mortem), post-mortem delle PR impilate | LIGHT (docs) + owner | Nessun codice | `GET /rulesets` non vuoto; PR CRITICO con >= 1 review; 0 branch uniti rimasti; `runbooks/post-mortem-*.md` | **+0,11** (Governance 6,0 -> 8,0; Sicurezza +0,2) |
| M4 | **Test dove la copertura e bassa**: `WebcamVisionEngine` (1,2% -> 60%, `estimatePose` puro), `AudioReactiveEngine` (24,9% -> 70% con `AnalyserNode` finto), `ThreeModelRenderer` (40,7% -> 65%), `broadcastExporter` (50,6% -> 75%), adattatore IndexedDB (`fake-indexeddb`: dipendenza dev, licenza + CVE + nota ADR-013), player nel perimetro di copertura; golden riproducibili in locale (container Playwright con lo stesso Chromium della CI) | STANDARD | Moduli foglia: `ThreeModelRenderer` LOW (9), motori audio/webcam isolati | Copertura righe >= 75%, branch motore >= 60%; soglie vitest alzate; `npm run test:e2e` locale con 0 golden falliti nel container | **+0,12** (Test 7,5 -> 8,5) |
| M5 | **Complessita fuori dai ratchet**: dividere `ExportModal` (62), planner del Copilot (61, 41), `LeftSidebar` (50), `sanitizeNodeGraphSnapshot` (43), `exportOfflineMp4` (43); `NodeGraphEditor.tsx` (2.983 righe) in moduli come Paint; ratchet ESLint globale `complexity: 30`, poi 25 | STANDARD (CRITICO per `exportOfflineMp4`: export) | `exportOfflineMp4` sta nei processi di export; `sanitizeNodeGraphSnapshot` nell'import (difesa) | 0 funzioni > 30; ratchet globale in `eslint.config.js`; snapshot invariati | **+0,08** (Qualita 8,3 -> 9,0; Architettura +0,3) |
| M6 | **Recuperare il budget iniziale**: entry 531 -> <= 480 kB (lazy per palette comandi, modali di template/asset, descrizione scena), CSS -> < 140 kB (lightningcss con target moderno), budget riabbassato con il 5% di margine, Lighthouse bloccante con soglie tarate (TD-021); tabella FPS su GPU reale (LOCAL C) | STANDARD | Entry e App (fan-out 35); nessun simbolo del motore | `check:bundle` con JS iniziale <= 740 kB e margine >= 5%; job Lighthouse senza `continue-on-error` | **+0,06** (Performance 7,8 -> 8,6) |
| M7 | **Maturita livello 4**: 3 SLO (Pages raggiungibile, CI verde su `main` >= 95% dei run a 30 gg, budget bundle), `DR_BACKUP_PLAN` (ripristino Pages da tag, export della galleria), drill di rollback Pages datato, post-mortem (M3), pre-mortem >= 3 scenari per motore/import/relay | LIGHT | Nessun codice | Scorecard 9/10, livello 4 assegnabile; pilastro 7 da "aperto" a "ok con riserva" | **+0,05** (Governance, Affidabilita, Documentazione) |
| M8 | **Sicurezza residua**: `connect-src` senza `https:` generico (elenco dei domini dei modelli), Trusted Types in report-only, revisione esterna del relay, dichiarazione di idempotenza del relay, verifica owner di secret scanning e push protection | CRITICO | `isOriginAllowed` 5 impattati, `startLiveRelay` 3; CSP in `index.html` (superficie pubblica: PR separata) | E2E `security` verde con CSP piu stretta; nota di revisione in `SECURITY.md`; threat model aggiornato | **+0,09** (Sicurezza 8,2 -> 8,8) |
| M9 | **Accessibilita residua**: NVDA/TalkBack (LOCAL G), orbita camera 3D da tastiera, toast d'errore dell'import assertivo | STANDARD | `ThreeModelRenderer` LOW; toast store | Esiti G tutti OK; nuovo test tastiera per l'orbita | **+0,06** (Accessibilita 7,8 -> 8,6) |
| M10 | **Documentazione allineata**: sezione reversibilita nei 14 ADR, `AI_AGENT_GUIDE` con API 5.6.0 e `{ transparent: true }` (TD-037), titoli/indici con ADR giusti, audit 01-05 marcati come storici | LIGHT | Superficie pubblica `docs/AI_AGENT_GUIDE.md`: PR dedicata | `check:docs` esteso alla versione API; 14/14 ADR con reversibilita | **+0,04** (Documentazione 8,0 -> 8,6) |

### 8.2 Nuove implementazioni per essere leader (prodotto)

| # | Voce | Tier | Raggio d'impatto | Criterio di accettazione | Guadagno |
|:-:|---|:---:|---|---|:---:|
| N1 | **Embed pronto per i site builder**: `<glyph-player>` + wrapper React + snippet Framer/Webflow, preset da URL, trigger scroll/hover documentati (dipende da M1) | STANDARD | Solo `packages/player` (fuori dal grafo di `src`) | Pacchetto su npm, pagina demo, test del player nel perimetro di copertura, budget 30 kB | +0,08 (Distribuzione, Funzionalita) |
| N2 | **Galleria condivisa** senza backend proprio: pubblicazione di un lavoro come link (`#preset` compresso) o come `.glyph` in una galleria pubblica su GitHub (PR verso un repo di galleria), import con lo stesso confine non fidato | CRITICO (input non fidato) | Passa da `parseGlyphProject` (17, CRITICAL) e `mergeStudioConfig` (17, CRITICAL); cluster Gallery a coesione 0,56: consolidarlo prima | Remix di un lavoro altrui da URL in E2E; threat model 3.4.1 aggiornato; nessuna regressione nei 45 snapshot d'import | +0,08 (Distribuzione, Funzionalita) |
| N3 | **Import `.ans` / `.xp` (REXPaint) / `.txt` in Paint** per l'interoperabilita con REXPaint, Moebius e terminali | STANDARD | Moduli puri di `src/components/paint/` (cluster Paint) | Round-trip `.ans` export -> import identico; file ostili rifiutati con tetti | +0,04 (Funzionalita) |
| N4 | **Export trasparenti e video dall'API di automazione/MCP** (`exportWebmAlpha`, `exportPngSequence`) e CLI di render headless verso MP4 | CRITICO (export + superficie MCP) | `renderStep` (12, CRITICAL, 6 processi) e `dispatchRpcMethod`; superficie pubblica `server.mjs` | Nuovi metodi in allowlist, test `ai_and_mcp`, golden export verdi in CI | +0,04 (Funzionalita, AI) |
| N5 | **Prestazioni come funzione**: stimatore di costo per scena/stile (ms/frame, come il "performance estimator" di Unicorn Studio) e pausa automatica fuori schermo nel player | STANDARD | Telemetria (slice dedicata) e player | Valore mostrato nell'HUD; test sulla stima | +0,03 (Performance, Funzionalita) |

### 8.3 Ordine consigliato

1. **M1 e M3** subito e in parallelo: sono quasi solo azioni dell'owner, valgono +0,25 e sbloccano N1.
2. **M4** prima di **M2** (prima la rete di test, poi il refactor CRITICO di `App`), poi **M5**.
3. **M6**, **M8**, **M9**, **M7**, **M10**.
4. Prodotto: **N1** (dopo M1), **N2** (dopo M2 e il consolidamento del cluster Gallery), poi N3-N5.

Stima realistica: con M1-M5 circa **8,4 / 10**; con tutto il piano 8.1 circa **8,7**. Le voci N aggiungono soprattutto su Funzionalita e Distribuzione, gia vicine al tetto la prima e bloccata da M1 la seconda.

---

## 9. Debito nuovo registrato

Aggiunte a `TECHNICAL_DEBT_LEDGER.md`: **TD-040** (JS iniziale al 99,4% del budget, entry risalita a 531 kB), **TD-041** (governance: PR CRITICO senza revisione registrata, nessun ruleset, branch non cancellati, template PR piu corto della DoD del framework, numeri ADR sbagliati nei titoli), **TD-042** (`NodeGraphEditor.tsx` e altri file oltre 1.500 righe e 35 funzioni con CC > 20 fuori dai ratchet), **TD-043** (maturita livello 4: nessun SLO, DR/drill, post-mortem, pre-mortem). Aggiornati con le misure di oggi: **TD-001** (`App.tsx` 2.353 righe, CC 46, fan-out 35), **TD-003**, **TD-005** (copertura 69,0%), **TD-022**, **TD-025** (private vulnerability reporting verificato attivo, rulesets vuoti).

---

*Vedi anche l'[indice degli audit](./README.md), l'audit [v7](./06-audit-confirm-v7.md), il [ledger](../../TECHNICAL_DEBT_LEDGER.md) e [LOCAL_ACTIONS.md](../../LOCAL_ACTIONS.md).*
