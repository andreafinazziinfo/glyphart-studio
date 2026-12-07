# Audit di conferma v7 — GlyphArt Studio dopo le PR #1–#11

> [!IMPORTANT]
> Questo audit e **basato su comandi eseguiti** su `main` (commit `180650c`, 2026-12-07), non sui documenti. Confronta lo stato attuale con l'audit reale del 2026-12-06 (**5,8 / 10**) e con la stima di **~7,7** scritta in `NEXT_SESSION.md` dopo il merge delle PR #1–#11. I voti sono **ricalcolati con gli stessi 12 settori e gli stessi pesi** del report precedente. Un settore sale solo se c'e una prova.
>
> **Risultato: 6,9 / 10.** Il miglioramento e reale (+1,1 rispetto a 5,8), ma la stima di 7,7 **non e confermata**: l'architettura non e migliorata (anzi, `App.tsx` e cresciuto), il motore di render resta quasi privo di test unitari, e nulla e ancora pubblicato su npm.

Tier: **LIGHT** (solo documentazione). Repo: `andreafinazziinfo/glyphart-studio`. Framework di riferimento: Operational Engineering Framework (sola lettura).

---

## 1. Sintesi

| | Voto |
|---|---|
| Audit reale precedente (2026-12-06) | **5,8 / 10** (somma pesata esatta: 5,84) |
| Stima dopo PR #1–#11 (`NEXT_SESSION.md`) | ~7,7 / 10 |
| **Questo audit (2026-12-07)** | **6,9 / 10** (somma pesata esatta: 6,90) |
| Differenza vs audit precedente | **+1,06** |
| Differenza vs stima | **-0,8** (stima ottimista) |

Dove sono arrivati i punti (contributo al totale pesato):

| Settore | Contributo al guadagno |
|---|---|
| Sicurezza (+1,8 x 15%) | +0,27 |
| Test (+2,0 x 12%) | +0,24 |
| Governance (+4,0 x 4%) | +0,16 |
| Accessibilita (+3,0 x 7%) | +0,21 |
| Distribuzione (+1,0 x 6%) | +0,06 |
| Documentazione (+0,5 x 6%) | +0,03 |
| Altri (Funzionalita, Qualita, CI/CD, Affidabilita) | +0,11 |
| Architettura (-0,2 x 10%) | -0,02 |

Cosa tiene il voto sotto 7,7: **Architettura 3,8** (peso 10%, nessun refactor fatto), **Distribuzione 5,0** (pacchetti `npm pack` ok ma 404 sul registro), **Test 6,0** (copertura 43,9% ma motore ~0,5% in unit), **Accessibilita 6,5** (0 violazioni axe, ma solo 7 viste e nessuna prova con screen reader).

---

## 2. Tabella dei voti (12 settori)

| # | Settore | Peso | Voto prec. (2026-12-06) | **Voto ora** | Evidenza (comando / file) |
|---|---|:---:|:---:|:---:|---|
| 1 | Sicurezza | 15% | 6,0 | **7,8** | Relay: token 192 bit, file `0600`, Origin allowlist, controllo `Host` (anti DNS-rebinding), max 4 tab, rate limit 60 msg/s, cap payload, heartbeat (`live-relay.mjs`; 16 test in `security_relay.test.ts` + 6 in `e2e/security.spec.ts`). `postMessage` solo same-origin, origini opaque rifiutate. CSP in `index.html`. `THREAT_MODEL.md` (STRIDE, rischi residui dichiarati), `SECURITY.md`, CodeQL. `npm audit` e `npm audit --omit=dev`: **0 vulnerabilita**. Nessun `eval`/`new Function`/`dangerouslySetInnerHTML` in `src` (fuori test). Cala il voto: CSP solo via `<meta>` (niente `frame-ancestors`), `style-src 'unsafe-inline'`, `connect-src https:` aperto, token in memoria pagina, GLSL da `.glyph` eseguibile, `<glyph-player>` e loader GLB/SVG fuori dal giro di hardening; impostazioni GitHub (branch protection, secret scanning, alert Dependabot) **non verificabili** (API 403). |
| 2 | Funzionalita | 14% | 8,5 | **8,7** | 80 test E2E in 11 spec (smoke, 8 sezioni: paint, timeline, node graph, GLSL, 3D builder, template/palette/copilot, controlli studio, autosave/mobile; golden; export; sicurezza; a11y; PWA). Corretti TD-007, TD-008, TD-009, TD-015 (autosave Paint/Node Graph, avvisi audio, ombre 3D, URL di condivisione). Non verificato su GPU reale, webcam, microfono, MIDI (TD-016). Mancano export con alpha. |
| 3 | Test | 12% | 4,0 | **6,0** | `npm run check`: **25 file, 294 test passati**. Copertura (`vitest --coverage`): **43,92% righe**, 43,34% statement, 41,89% branch, 45,56% funzioni (era 8,5%); soglie "a cricchetto" in CI. Per file: `logger` 95%, `codeExporter` 100%, `projectCodec` 75%, `aiAutomationApi` 66%, `AsciiPaintStudio` 50%, `App.tsx` 34%, **`AsciiWebGLEngine` 0,46%, `ThreeModelRenderer` 0,5%, `AudioReactiveEngine` 9,8%**. Il motore e protetto solo dai golden frame E2E, che in locale non sono verificabili (sez. 5). |
| 4 | Architettura | 10% | 4,0 | **3,8** | Nessun refactor. Misure attuali (GitNexus `cypher` + `grep`): `App` righe 178-2687 = **2.510 righe** (ledger: ~2.150), **53 `useState`** (ledger: 49), 133 chiamate a hook base, 45 `updateConfig(`; `AsciiPaintStudio` righe 1143-4024 = **2.882 righe** (ledger: 2.613), 90 hook (ledger: 82); `renderStep` 431 righe, CC **86**; `captureAsciiFrame` 517 righe, CC **85**; `App` CC 63; Paint CC 74. Nessuno store (`src/store`, `src/state` non esistono). Piccoli passi positivi: primitiva `ui/Modal`, `logger`, 6 chunk lazy. Il debito e cresciuto, non calato. |
| 5 | Qualita del codice | 8% | 7,5 | **8,0** | `tsc --noEmit` e `eslint . --max-warnings=0` verdi; 0 `catch` vuoti in `src` (erano 20); logger con redazione dei segreti (TD-004 chiuso). Resta CC alta nei punti caldi e 12 funzioni con CC > 20 nei 3 file principali. |
| 6 | Accessibilita | 7% | 3,5 | **6,5** | `e2e/a11y/axe.spec.ts`: baseline **vuota su 7 viste** (main, nodi, paint, glsl, export, template, palette); `Modal` con focus trap, `inert`, Escape, ripristino focus; skip link, landmark `main`, `focus-visible`, `prefers-reduced-motion`, token di contrasto; menu "Altre azioni" testato a 360/390/768 px. Limiti: axe copre solo 7 viste; nessuna prova manuale con screen reader; `<html lang="it">` fisso; canvas senza alternativa testuale; navigazione da tastiera di Paint e timeline non verificata. |
| 7 | Performance | 7% | 7,0 | **7,0** | Invariata (PR 6 non fatta). Build: chunk principale `index` 537,88 kB (144,19 gzip) su budget 750; **`vendor-3d` 897,34 kB (227,64 gzip) in `modulepreload` su `dist/index.html`**; CSS 165,85 kB (21,11 gzip); Draco duplicato (2 wasm 192+286 kB, 2 wrapper). Pausa GPU a riposo con test (`idle-pause.spec.ts`). Nessun Lighthouse in CI. |
| 8 | CI/CD e supply chain | 6% | 7,0 | **7,5** | **20/20** `uses:` in 5 workflow pinnati a SHA completo; `permissions` dichiarate; CodeQL; Dependabot (npm x3 + actions, raggruppato); coverage con soglie; E2E in 2 shard; budget player e chunk principale; publish con OIDC + provenance (`release-npm.yml`, `npm-bootstrap.yml`). CI su `main` all'ultimo commit: **verde** (CI, CodeQL, Deploy Pages). Mancano: `npm audit` in CI, scansione segreti/SBOM, Lighthouse; filtro `branches: [main]` che lascia le PR impilate senza CI (incidente #5–#10). |
| 9 | Documentazione | 6% | 6,5 | **7,0** | `SECURITY.md`, `THREAT_MODEL.md`, 6 ADR (tutti con alternative e criterio di falsificazione, nessuno con reversibilita), 3 runbook, ledger, `CHANGELOG.md`, `LOCAL_ACTIONS.md`, `NEXT_SESSION.md`, `AGENTS.md`/`CLAUDE.md`, manuale utente (350 righe) e guida AI. Mancano: documentazione in inglese, galleria. `docs/audits/01..05` contengono auto-valutazioni (fino a 9,47) non confrontabili con questo audit e con nomi legacy GlyphForge. |
| 10 | Distribuzione | 6% | 4,0 | **5,0** | PWA installabile/offline con test (`pwa.spec.ts`), Pages in deploy verde, `@glyphart/player` con `dist` ESM+CJS+d.ts (`build:player`: mjs **10,29 kB gzip**, cjs **9,81 kB gzip**, budget 30 kB: **PASS**), `npm pack --dry-run` ok per entrambi (player: 6 file, 25,1 kB; mcp-bridge: 7 file, 55,9 kB). Ma `npm view @glyphart/player` e `@glyphart/mcp-bridge`: **404, non pubblicati**; nessun tag/release; scope non riservato; nessuna galleria. |
| 11 | Affidabilita | 5% | 8,5 | **8,7** | Errori ora visibili (toast + logger), autosave completo, pausa GPU a riposo, relay con heartbeat ed eviction, server MCP robusto a input ostile (test). Resta TD-006 (nessun recupero del context-loss in `ThreeModelRenderer`) e nessun test su hardware reale. |
| 12 | Governance | 4% | 1,5 | **5,5** | `AGENTS.md`/`CLAUDE.md`, `CODEOWNERS`, template PR con DoD per tier, ledger (18 voci, 9 chiuse), 6 ADR, runbook, issue template, handover, regole per piu agenti. 12 PR tracciate. Non verificabile (403): branch protection, review obbligatorie, check richiesti. Incidente delle PR impilate (#6–#9 unite in branch intermedi) senza post-mortem formale. |

### Totale pesato

| Calcolo | Prima | Ora |
|---|:---:|:---:|
| 6,0x0,15 + 8,5x0,14 + 4,0x0,12 + 4,0x0,10 + 7,5x0,08 + 3,5x0,07 + 7,0x0,07 + 7,0x0,06 + 6,5x0,06 + 4,0x0,06 + 8,5x0,05 + 1,5x0,04 | **5,84** | |
| 7,8x0,15 + 8,7x0,14 + 6,0x0,12 + 3,8x0,10 + 8,0x0,08 + 6,5x0,07 + 7,0x0,07 + 7,5x0,06 + 7,0x0,06 + 5,0x0,06 + 8,7x0,05 + 5,5x0,04 | | **6,90** |

---

## 3. Confronto con gli audit v2..v6

> [!NOTE]
> Gli audit v2, v4, v5.5 e v6.0 usavano settori e criteri diversi (8, 10 e 11 settori di funzionalita; i voti v5.5 e v6.0 sono auto-valutazioni scritte insieme al piano). **Non sono confrontabili** con i 12 settori attuali. L'unico confronto omogeneo e quello con l'audit reale del 2026-12-06.

| Audit | Data / fase | Settori | Media | Natura |
|---|---|:---:|:---:|---|
| v2 (`02`) | v2.0 → v3.0 | 8 | 7,1 | Primo audit, criteri larghi |
| v4 (`03`/`04`) | v4.0 | 10 | 5,80 | Audit severo riga per riga |
| v5.5 (`04`) | pre-AI | 10 / 11 | 8,66 / 8,38 | Auto-valutazione dopo il piano |
| v5.5+AI (`05`) | AI/CI | 11 | 8,77 | Auto-valutazione |
| v6.0 (`README`) | "stato attuale" | 11 | 9,47 | **Auto-valutazione, non basata su esecuzione di comandi** |
| Audit reale | 2026-12-06 | 12 pesati | 5,8 | Evidenza eseguita (sicurezza, test, a11y, governance inclusi) |
| **v7 (questo)** | **2026-12-07** | **12 pesati** | **6,9** | Evidenza eseguita su `main` dopo PR #1–#11 |

Lettura onesta: il 9,47 della v6.0 misurava soprattutto le funzionalita; sui 12 settori pesati (che includono test, sicurezza, governance, distribuzione) il progetto parte da 5,8 e oggi vale 6,9.

---

## 4. Engineering Gate (9 pilastri) e maturita

Riferimento: `1_DESIGN_FRAMEWORK.md` (9 pilastri; bloccanti 2, 7, 8), `DEFINITION_OF_DONE.md`, `FRAMEWORK_MATURITY.md`.

| # | Pilastro | Sev. | App (Studio web) | Relay MCP (tier CRITICO) |
|---|---|:---:|---|---|
| 1 | Pre-mortem | Alta | Parziale: runbook + sezione rischi del threat model, nessun elenco >= 5 scenari per il modulo | **Ok**: threat model STRIDE con scenari e residui |
| 2 | ADR | **Bloccante** | **Ok con riserva**: 6 ADR con alternative e falsificazione; manca reversibilita; React/Vite/Tailwind senza ADR | **Ok**: ADR-004 |
| 3 | Blast radius | Alta | Parziale: chunk lazy, ma `ThreeModelRenderer` senza recupero context-loss (TD-006) | **Ok**: solo loopback, max 4 tab, limiti di risorse |
| 4 | Data lineage | Alta | Parziale: formato `.glyph` versionato (ADR-005), nessun checksum | N/A |
| 5 | Idempotenza | Alta | N/A (client) | N/A / non dichiarata (DoD CRITICO chiede >= 4/6 o debito) |
| 6 | Chaos | Alta | Debole: nessuna fault injection su GPU/rete | Parziale: test di input ostile, flood, peer morti |
| 7 | Circuit breaker e osservabilita | **Bloccante** | **Aperto**: logger locale con ring buffer, nessuna telemetria ne alert (app statica: soglie da adattare) | Parziale: rate limit e cap presenti, nessuna metrica |
| 8 | Sicurezza e segreti | **Bloccante** | **Ok con riserva**: 0 CVE, CodeQL, CSP, nessun segreto; riserve nel voto 1 | **Ok con riserva**: controlli testati; nessuna revisione esterna; impostazioni GitHub non verificabili |
| 9 | Costo e capacita | Media | Ok: Pages gratuito, exit strategy banale | Ok: locale |

**Verdetto Engineering Gate**

- **App: PASS CONDIZIONATO.** Bloccanti 2 e 8 soddisfatti con riserve; **pilastro 7 aperto** (nessuna osservabilita in produzione, accettabile per app statica finche si dichiara). Da chiudere: TD-006, pre-mortem scritto, ADR di stack.
- **Relay: PASS CONDIZIONATO (tier CRITICO).** Threat model, test, rollback e 0 CVE presenti; mancano la dichiarazione esplicita sull'idempotenza, una revisione umana indipendente e la verifica delle impostazioni GitHub. Non e un "FAIL" perche nessun bloccante e violato.

**FRAMEWORK_MATURITY**

| Criterio | Esito |
|---|:---:|
| Brownfield A completata | 1 |
| Ledger attivo, revisionato <= 30 gg | 1 |
| ADR su dipendenze critiche | 1 |
| CI test + lint su ogni PR | 1 (limite: PR impilate senza CI) |
| DoD applicata per tier | 1 |
| Runbook >= 3 | 1 (3 esatti) |
| SLO + dashboard | 0 |
| DR/backup compilato + drill | 0 |
| Threat model sull'ultimo change CRITICO | 1 |
| Post-mortem sull'ultimo P1/P2 | 0 |

Punteggio grezzo **7/10**, che la tabella mapperebbe al livello 4. **Livello assegnato: 3 (Incremental)**, perche il livello 4 richiede SLO, restore drill e post-mortem (tutti a 0) e i tre criteri a 0 sono in gran parte non applicabili a un'app statica: il grezzo e gonfiato. Target per "prod con utenti reali": 3, raggiunto. Per il livello 4: definire 2-3 SLO realistici (es. Pages disponibile, build ok), scrivere il post-mortem delle PR impilate, un drill di rollback Pages.

---

## 5. Evidenza dei test (comandi eseguiti)

| Comando | Esito | Numeri chiave |
|---|:---:|---|
| `npm ci` | ok | 0 vulnerabilita |
| `npm run check` | **verde** | typecheck ok; lint `--max-warnings=0` ok; **25 file / 294 test passati**; build ok in 1,39 s |
| Build: chunk (gzip) | ok | `index` 537,88 kB (144,19); `vendor-3d` 897,34 (227,64); `vendor-flow` 247,77 (85,08); `vendor-media` 249,82 (65,38); `vendor-react` 218,36 (68,16); Paint 63,86 (17,59); CSS 165,85 (21,11); Draco wasm 192,42 + 285,74 (duplicato); warning chunk > 500 kB |
| `npx vitest run src --coverage` | verde | righe **43,92%** (5037/11468), statement 43,34%, branch 41,89%, funzioni 45,56%; soglie CI 43 / 42,5 / 45 / 41 rispettate |
| `PLAYWRIGHT_PORT=4180 npm run test:e2e` | **72 passati, 2 falliti, 8 non eseguiti** (80 totali) | vedi sotto |
| `npm audit --omit=dev` / `npm audit` | ok | **0 / 0** vulnerabilita (root; i sotto-pacchetti non hanno lockfile) |
| `npm run build:player` | **PASS** | `index.mjs` 33,79 kB raw / **10,29 kB gzip**; `index.cjs` 30,31 / **9,81 gzip**; `index.d.ts` 1,59 kB; budget 30 kB gzip |
| `npm pack --dry-run` player | ok | 6 file, 25,1 kB pacchetto, 77,9 kB estratto |
| `npm pack --dry-run` mcp-bridge | ok | 7 file, 55,9 kB pacchetto, 198 kB estratto |
| `npm view @glyphart/player` / `@glyphart/mcp-bridge` | **404** | non pubblicati |
| GitNexus `analyze --index-only` | ok | 5.120 nodi, 13.195 archi, 439 flussi; `impact updateConfig` ambiguo (2 simboli), 47 impattati, rischio HIGH |
| Complessita ciclomatica (ESLint `complexity`) | misurata | `renderStep` 86, `captureAsciiFrame` 85, Paint 74, `App` 63; 12 funzioni > 20 nei 3 file |
| `gh api` (sola lettura) | ok | CI, CodeQL, Deploy Pages: **success** su `180650c`; 1 PR aperta (#12); 11 branch; 0 release, 0 tag; branch protection e alert Dependabot: 403 |

**E2E: esito per spec (locale, Chromium diverso dalla CI)**

| Spec | Esito |
|---|---|
| `smoke.spec.ts` | passato |
| `accessibility.spec.ts`, `a11y/axe.spec.ts` (7 viste) | passati |
| `pwa.spec.ts`, `idle-pause.spec.ts` | passati |
| `security.spec.ts` (relay token/origini, `postMessage`) | passato |
| `golden/exports.spec.ts` | passato |
| `golden/engine-frames.spec.ts` | **falliti** `humanoid_3d`; gli altri 8 scenari **non eseguiti** (suite seriale); rilanciati singolarmente, **tutti con differenza miniatura > 6** (soprattutto stile `halftone`: 11-43). |
| `sections/node-graph.spec.ts` | 1 timeout nella corsa completa (45 s); **ripassato da solo** (42,0 s, margine 3 s): flaky |
| altre 7 spec `sections/*` (paint, timeline, GLSL, 3D builder, template/palette/copilot, studio controls, autosave/mobile) | passate |

> [!WARNING]
> I golden frame locali differiscono dalla baseline perche generati con il Chromium della CI (nota gia nel handover). **Non sono state rigenerate** baseline. Poiche quasi tutti gli scenari divergono (non solo il 3D), questo audit **non puo confermare localmente** la protezione del motore: l'unica prova e la CI su `main`, verde all'ultimo commit. Il test `node-graph` LFO e al limite del timeout sotto carico (TD-022).

---

## 6. Controlli di sicurezza del relay (verificati nel codice)

| Controllo | Dove |
|---|---|
| Bind su `127.0.0.1`, `Host` loopback obbligatorio (403 su DNS-rebinding) | `live-relay.mjs`, test `security_relay.test.ts` |
| Token casuale 192 bit, confronto `timingSafeEqual`, formato validato | `live-relay.mjs` righe 357-363, 73-76 |
| File token `0600`, rimosso alla chiusura; token mai in riga di comando | `defaultTokenFilePath`, test "token file" |
| Origin allowlist (`URL` parse, `null` rifiutato), nessun CORS `*` | `isOriginAllowed`, test HTTP |
| Allowlist di 18 metodi per il pilotaggio live | `ALLOWED_LIVE_METHODS` |
| Limiti: 4 tab, 64 KB pre-hello / 16 MB, 60 msg/s, body 1 MB, ping/pong | test "resource limits" |
| `server.mjs` robusto a JSON-RPC ostile, cap 8 MB | test "hostile stdio input" |

---

## 7. Primi 10 gap ordinati per impatto sul voto

Impatto stimato = guadagno sul totale pesato se il settore raggiunge il voto indicato.

| # | Gap | Settori | Voto atteso | Impatto | Voce del piano |
|:-:|---|---|---|:---:|---|
| 1 | **Refactor architetturale**: store per slice al posto dei 53 `useState` di `App.tsx` (facciata `updateConfig`), `AsciiPaintStudio` diviso, `renderStep`/`captureAsciiFrame` spezzati in pass; **frenare la crescita** (+360 righe in `App`) | Architettura 3,8 → 7,0; Qualita, Test | +0,32 (+0,05) | **PR 4** (TD-001/002/003) |
| 2 | **Test del motore**: `AsciiWebGLEngine` 0,5% e `ThreeModelRenderer` 0,5% in unit; golden frame non riproducibili in locale (stesso Chromium della CI, scena per scena, non seriale); soglia di copertura per modulo; stabilizzare `node-graph` | Test 6,0 → 8,0 | +0,24 | **Nuova voce** (TD-005 aggiornato, TD-022, TD-023); prerequisito di PR 4 |
| 3 | **Pubblicazione npm**: `@glyphart/player` e `mcp-bridge` ancora 404, nessun tag/release | Distribuzione 5,0 → 7,5 | +0,15 | **npm publish** (LOCAL_ACTIONS 1-5) |
| 4 | **Accessibilita residua**: prova con screen reader, tastiera in Paint/timeline, `lang` coerente, alternativa testuale al canvas, axe su piu viste | Accessibilita 6,5 → 8,0 | +0,11 | **Nuova voce** (TD-024) |
| 5 | **Impostazioni GitHub da verificare a mano**: branch protection e check richiesti, secret scanning/push protection, alert Dependabot, private vulnerability reporting | Governance 5,5 → 8,0; Sicurezza | +0,10 (+0,05) | **Nuova voce** (TD-025, LOCAL_ACTIONS) |
| 6 | **Performance bundle**: `vendor-3d` fuori dal `modulepreload` e caricato solo con scene 3D, Draco deduplicato, CSS 166 kB, Lighthouse CI | Performance 7,0 → 8,5 | +0,11 | **PR 6** (TD-012, TD-020, TD-021) |
| 7 | **i18n + documentazione in inglese** (UI italiana fissa, README e manuale solo IT) | Documentazione 7,0 → 8,5; Distribuzione | +0,09 (+0,03) | **i18n TD-014 + docs in inglese** |
| 8 | **Export con trasparenza** (WebM alpha, PNG alpha) | Funzionalita 8,7 → 9,2 | +0,07 | **Alpha exports** |
| 9 | **Rafforzare la CI**: `npm audit` e scansione segreti in CI, SBOM, CI anche sulle PR impilate, Lighthouse | CI/CD 7,5 → 8,5 | +0,06 | **Nuova voce** (TD-026) |
| 10 | **Galleria con remix** (template/preset condivisibili dagli utenti) | Distribuzione, Funzionalita | +0,05 | **Gallery** |

Sotto la soglia dei primi 10: **TD-006** (context-loss `ThreeModelRenderer`, Affidabilita 8,7 → 9,3 = +0,03) e **TD-019** (alias legacy GlyphForge, da rimuovere in 7.0, +0,02 su Qualita). Ordine di lavoro consigliato: **2 → 1** (prima i test di caratterizzazione, poi il refactor), **3 e 5** in parallelo perche sono azioni manuali dell'owner, poi **6**, **4**, **7**.

Stima realistica dopo i punti 1-6: circa **7,9 / 10**; il valore 7,7 della stima precedente richiede di fatto PR 4 e la pubblicazione npm.

---

## 8. Debito nuovo registrato

Aggiunto a `TECHNICAL_DEBT_LEDGER.md` (le voci TD-019..TD-021 sono nella PR #12 in corso, per questo si parte da TD-022): **TD-022** (E2E fragili in locale e golden non riproducibili), **TD-023** (motore senza test unitari), **TD-024** (accessibilita non verificata oltre axe), **TD-025** (impostazioni GitHub non verificabili), **TD-026** (CI senza audit/segreti/SBOM e senza CI sulle PR impilate), **TD-027** (audit storici auto-valutati e non confrontabili). Aggiornati i numeri di **TD-001**, **TD-002**, **TD-003** e **TD-005** con le misure di oggi.

---

*Vedi anche l'[indice degli audit](./README.md), il [ledger](../../TECHNICAL_DEBT_LEDGER.md) e [NEXT_SESSION.md](../../NEXT_SESSION.md).*
