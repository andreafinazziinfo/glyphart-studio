# Technical Debt Ledger

Registro dei compromessi architetturali e dell'attrito di collaborazione/tooling di GlyphArt Studio. Formato del framework Operational Engineering.
**Seed**: audit del 2026-12-06 (tier ASSESSMENT) · **Ultima revisione**: 2026-12-07 · **Revisione periodica**: ogni 30 giorni o a inizio sprint.
**Owner** = Andrea (@andreafinazziinfo); area = parte del codice interessata.

| ID | Categoria | Descrizione | Impatto | Trigger revisione | Owner | Data |
|----|-----------|-------------|---------|-------------------|-------|------|
| TD-001 | Architetturale | **`App.tsx` god component**: una funzione di ~2.150 righe, ~125 hook, nessuno store; `updateConfig` ha 27 chiamanti. Area: `src/App.tsx` | Alto | Prima di qualsiasi nuova feature che aggiunge stato globale; ogni PR su `App.tsx` richiede GitNexus impact | Andrea | 2026-12-06 |
| TD-002 | Architetturale | **`AsciiPaintStudio` monolitico**: 3.983 righe, un componente da 2.613 righe, 82 hook. Area: `src/components/` | Medio | Prima di aggiungere strumenti Paint o di correggere TD-008 | Andrea | 2026-12-06 |
| TD-003 | Architetturale | **Complessita ciclomatica**: 36 funzioni con CC >= 21; peggiori `renderStep` (89, CRITICO: tutti gli export e il baking) e `captureAsciiFrame` (85). Area: `src/engine/` | Alto | Prima di toccare `renderStep`; obiettivo: nessuna funzione > 40 dopo la prima estrazione | Andrea | 2026-12-06 |
| TD-005 | Architetturale | **Copertura test 8,5%**: motore e UI quasi non testati (il test-suite copre shader, ZIP CRC-32, asset, MCP stdio). Area: `src/engine/`, `src/components/` | Alto | Prima di rifattorizzare TD-001/TD-003: servono test di caratterizzazione (golden frame, round-trip `.glyph`) | Andrea | 2026-12-06 |
| TD-006 | Architetturale | **Nessuna gestione del context-loss WebGL** in `ThreeModelRenderer`: perdita del contesto = canvas nero senza recupero. Area: `src/engine/ThreeModelRenderer.ts` | Medio | Alla prima segnalazione di canvas nero o prima di un bump di three.js | Andrea | 2026-12-06 |
| TD-014 | Architetturale | **i18n**: UI in italiano, documentazione tecnica in inglese, nessun sistema di traduzione. Area: trasversale | Basso | Se arrivano utenti non italiani o contributori; decisione di lingua della UI | Andrea | 2026-12-06 |
| TD-016 | Collaborazione/Tooling | **Test su GPU reale, webcam, microfono e MIDI mai eseguiti**: le sessioni cloud usano WebGL software (SwiftShader) e non hanno periferiche | Medio | Dopo il merge del PR sicurezza; azione locale n. 9 in LOCAL_ACTIONS | Andrea | 2026-12-06 |
| TD-017 | Collaborazione/Tooling | **GitNexus (PolyForm Noncommercial)** non e utilizzabile in CI ne da terzi: l'analisi d'impatto dipende da un indice locale per sessione (`.gitnexus/` fuori da git) | Basso | Se il progetto diventa commerciale o riceve contributori esterni: sostituire con alternativa a licenza permissiva | Andrea | 2026-12-06 |
| TD-020 | Architetturale | **CSS iniziale 155 kB** (obiettivo < 120 kB non raggiunto in sicurezza): sono tutte utility Tailwind realmente usate; ~47 kB sono i fallback `@supports (color-mix)` che Tailwind v4 emette per ogni colore con opacita. Area: `src/index.css`, build | Basso | Se si adotta un minificatore CSS con target moderno (lightningcss diretto) o si riducono le varianti di opacita nei componenti | Andrea | 2026-12-07 |
| TD-021 | Collaborazione/Tooling | **Nessun Lighthouse CI**: le metriche web (LCP, TBT) non sono misurate in CI; il guard di dimensione (`scripts/check-bundle-budget.mjs`) copre solo i byte. `@lhci/cli` e pesante (Chrome + dipendenze) e non e pinnabile a SHA come action | Basso | Se il budget in byte non basta a intercettare regressioni di avvio, oppure quando esiste un'action Lighthouse con licenza permissiva e SHA pinnato | Andrea | 2026-12-07 |

## Chiusi

| ID | Descrizione | Chiuso | Riferimento |
|----|-------------|--------|-------------|
| TD-012 | **Peso bundle**: `vendor-3d` (897 kB) precaricato per tutti, decoder Draco incluso due volte, CSS 164 kB | 2026-12-07 | PR 6 (ADR-007): `ThreeModelRenderer` caricato con `import()` solo per la scena `model_3d` (nessun `modulepreload`, badge di caricamento); plugin Vite `glyphart-draco-single-decoder` (1 wasm + 1 wrapper, via `draco_decoder.js` da 719 kB); `@source` ristretto + `cssTarget` moderno. JS iniziale 992 kB raw / 275 kB gzip invece di 1.945 kB / 521 kB (gzip del reporter Vite); entry 537,9 -> 482,0 kB; guard in CI (`npm run check:bundle`). Residuo: CSS (TD-020) e `vendor-media` ancora precaricato |
| TD-018 | Falsi fallimenti E2E smoke durante il lavoro parallelo di piu agenti | 2026-12-07 | Causa: tutti gli agenti usavano la porta 4173 con `reuseExistingServer`, quindi Playwright testava la build di un altro agente. Corretto con `PLAYWRIGHT_PORT` (PR test). La stessa PR ha reso robusto il test della Command Palette (attesa della chiusura delle modali) e quello del Paint (annulla/ripeti verificati sui dati del progetto, non sui pixel). Su porta isolata la base passa 10/10 |
| TD-004 | Errori ingoiati: 20 `catch` vuoti, 9 promise ignorate, nessun logger | 2026-12-07 | PR logger: `src/utils/logger.ts` (livelli, scope, ring buffer 200 voci, redazione segreti, `window.__GLYPHART__.getLogs()`), nessun `catch` vuoto in `src/`, regole typed `no-floating-promises` / `no-misused-promises` / `only-throw-error` in `eslint.config.js`. Residuo: i fallback audio dell'export MP4 (video-only) sono solo loggati, non mostrati all'utente; `packages/mcp-bridge/*.mjs` fuori perimetro |
| TD-007 | `PCFSoftShadowMap` rimosso da three.js | 2026-12-07 | PR 3: ora `PCFShadowMap` + `shadow.radius`, README allineato |
| TD-008 | Autosave incompleto (Paint e Node Graph) | 2026-12-07 | PR 3: revision counter in `autosaveChangeKey`, test `autosave_scope.test.ts` |
| TD-009 | Errori microfono / audio silenziosi; esteso agli altri errori visibili (export, import file, modello 3D, font, appunti, webcam, registrazione) | 2026-12-07 | PR 3: toast dedicati (`audioFeedback.ts`); PR logger: toast anche per i percorsi sopra, tramite il meccanismo `showToast`/`onNotify` esistente |
| TD-011 | Riferimenti legacy GlyphForge/Plety | 2026-12-07 | PR 3: rinomina completa; restano solo alias di compatibilita (`__GLYPHFORGE__`, `glyphforge:*`, `glyphforge://`, chiavi/format legacy in lettura) da rimuovere in 7.0 (ADR-006) |
| TD-010 | Header non usabile a 390 px e sovrapposto a 768 px | 2026-12-07 | Header responsive: sotto 900 px le azioni secondarie passano nel menu "Altre azioni" (`HeaderOverflowMenu`), switcher workspace a icone da 360 px; test E2E su 360/390/768 in `e2e/accessibility.spec.ts` |
| TD-013 | Accessibilita (13 critici + 14 seri nella vista principale) | 2026-12-07 | Primitiva `ui/Modal` (focus trap, inert, Escape, ripristino focus) in tutti i modali/drawer; etichette `aria-label`/`htmlFor` su slider, select, input, pulsanti solo-icona; landmark (un `main`, `h1`, skip link, `aside`/`nav` etichettati); anello `:focus-visible` anche sui range; `prefers-reduced-motion`; token `glyph-muted` per il contrasto. axe: 0 critici / 0 seri su vista principale, 4 workspace e modali Template/Export/Asset (test E2E). Debito residuo: axe copre solo gli stati renderizzati; pannelli collassati e stati rari vanno verificati a mano |
| TD-015 | URL di condivisione predefinito non risolve | 2026-12-07 | PR 3: default `https://andreafinazziinfo.github.io/glyphart-studio/` (`packages/mcp-bridge/constants.mjs`); dominio custom resta in LOCAL_ACTIONS n. 7 |

## Regole

- Ogni voce ha un **trigger di revisione** (evento o data).
- Categoria: **Architetturale** | **Collaborazione/Tooling**. Impatto: **Alto** | **Medio** | **Basso**.
- Chiudi una voce spostandola in fondo con data e riferimento al PR; non cancellarla.
- Il PR template chiede di aggiornare questo file se si introduce o scopre debito nuovo.
