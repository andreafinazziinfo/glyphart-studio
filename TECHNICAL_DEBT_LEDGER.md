# Technical Debt Ledger

Registro dei compromessi architetturali e dell'attrito di collaborazione/tooling di GlyphArt Studio. Formato del framework Operational Engineering.
**Seed**: audit del 2026-12-06 (tier ASSESSMENT) · **Ultima revisione**: 2026-12-06 · **Revisione periodica**: ogni 30 giorni o a inizio sprint.
**Owner** = Andrea (@andreafinazziinfo); area = parte del codice interessata.

| ID | Categoria | Descrizione | Impatto | Trigger revisione | Owner | Data |
|----|-----------|-------------|---------|-------------------|-------|------|
| TD-001 | Architetturale | **`App.tsx` god component**: una funzione di ~2.150 righe, ~125 hook, nessuno store; `updateConfig` ha 27 chiamanti. Area: `src/App.tsx` | Alto | Prima di qualsiasi nuova feature che aggiunge stato globale; ogni PR su `App.tsx` richiede GitNexus impact | Andrea | 2026-12-06 |
| TD-002 | Architetturale | **`AsciiPaintStudio` monolitico**: 3.983 righe, un componente da 2.613 righe, 82 hook. Area: `src/components/` | Medio | Prima di aggiungere strumenti Paint o di correggere TD-008 | Andrea | 2026-12-06 |
| TD-003 | Architetturale | **Complessita ciclomatica**: 36 funzioni con CC >= 21; peggiori `renderStep` (89, CRITICO: tutti gli export e il baking) e `captureAsciiFrame` (85). Area: `src/engine/` | Alto | Prima di toccare `renderStep`; obiettivo: nessuna funzione > 40 dopo la prima estrazione | Andrea | 2026-12-06 |
| TD-004 | Architetturale | **Errori ingoiati**: 20 blocchi `catch` vuoti e 9 promise ignorate, nessun logger. Gli errori di export/import spariscono senza traccia. Area: tutta `src/` | Alto | Prima della prossima release; introdurre un logger minimo e una regola ESLint (`no-empty`, `no-floating-promises`) | Andrea | 2026-12-06 |
| TD-005 | Architetturale | **Copertura test 8,5%**: motore e UI quasi non testati (il test-suite copre shader, ZIP CRC-32, asset, MCP stdio). Area: `src/engine/`, `src/components/` | Alto | Prima di rifattorizzare TD-001/TD-003: servono test di caratterizzazione (golden frame, round-trip `.glyph`) | Andrea | 2026-12-06 |
| TD-006 | Architetturale | **Nessuna gestione del context-loss WebGL** in `ThreeModelRenderer`: perdita del contesto = canvas nero senza recupero. Area: `src/engine/ThreeModelRenderer.ts` | Medio | Alla prima segnalazione di canvas nero o prima di un bump di three.js | Andrea | 2026-12-06 |
| TD-007 | Architetturale | **`PCFSoftShadowMap` rimosso da three.js** (`ThreeModelRenderer.ts:503`): il README promette ombre morbide che non ci sono piu. Area: `ThreeModelRenderer` | Basso | Prima della prossima release (correggere codice o README) | Andrea | 2026-12-06 |
| TD-008 | Architetturale | **Autosave incompleto**: `autosaveChangeKey` (`App.tsx:391`) ignora Paint e Node Graph; il lavoro in quelle aree si perde al reload. Area: `src/App.tsx` | Alto | Subito dopo TD-005 (round-trip test); perdita dati utente | Andrea | 2026-12-06 |
| TD-009 | Architetturale | **Errori microfono / file audio silenziosi**: nessun feedback all'utente se il permesso o la decodifica falliscono. Area: audio reactivity | Medio | Con TD-004 (logger + toast d'errore) | Andrea | 2026-12-06 |
| TD-010 | Architetturale | **Header non usabile a 390 px e sovrapposto a 768 px**. Area: header in `src/App.tsx` / CSS | Medio | Prima di dichiarare supporto mobile/tablet; test E2E con viewport 390/768 | Andrea | 2026-12-06 |
| TD-011 | Architetturale | **242 riferimenti legacy GlyphForge/Plety**, inclusi `window.__GLYPHFORGE__`, chiave `localStorage` `plety_ascii_hub_presets_v3` e nomi file esportati `glyphforge_*`. Vedi [ADR-006](./docs/adr/ADR-006-rinomina-glyphforge-plety-in-glyphart.md). Area: trasversale | Medio | Release 7.0 (rimozione alias) o prima migrazione `localStorage` | Andrea | 2026-12-06 |
| TD-012 | Architetturale | **Peso bundle**: `vendor-3d` 897 kB sempre caricato, decoder Draco incluso due volte, CSS 164 kB, HTML single-file 4,65 MB (budget CI chunk principale < 750 kB). Area: build / `vite.config.ts` | Medio | Prima di aggiungere dipendenze pesanti; lazy-load del chunk 3D e dedup Draco | Andrea | 2026-12-06 |
| TD-013 | Architetturale | **Accessibilita**: axe rileva 13 nodi critici e 14 seri nella vista principale; slider senza etichetta, nessun focus trap nei modali, nessun `h1`. Area: `src/components/` | Alto | Prima di una promozione pubblica dell'app; aggiungere axe nei test E2E | Andrea | 2026-12-06 |
| TD-014 | Architetturale | **i18n**: UI in italiano, documentazione tecnica in inglese, nessun sistema di traduzione. Area: trasversale | Basso | Se arrivano utenti non italiani o contributori; decisione di lingua della UI | Andrea | 2026-12-06 |
| TD-015 | Architetturale | **URL di condivisione predefinito `https://glyphart.studio` non risolve**: i link condivisi dal Studio sono rotti finche il dominio non esiste. Area: share/export | Alto | Subito: decisione dominio in [LOCAL_ACTIONS.md](./LOCAL_ACTIONS.md) punto 7 | Andrea | 2026-12-06 |
| TD-016 | Collaborazione/Tooling | **Test su GPU reale, webcam, microfono e MIDI mai eseguiti**: le sessioni cloud usano WebGL software (SwiftShader) e non hanno periferiche | Medio | Dopo il merge del PR sicurezza; azione locale n. 9 in LOCAL_ACTIONS | Andrea | 2026-12-06 |
| TD-017 | Collaborazione/Tooling | **GitNexus (PolyForm Noncommercial)** non e utilizzabile in CI ne da terzi: l'analisi d'impatto dipende da un indice locale per sessione (`.gitnexus/` fuori da git) | Basso | Se il progetto diventa commerciale o riceve contributori esterni: sostituire con alternativa a licenza permissiva | Andrea | 2026-12-06 |

## Regole

- Ogni voce ha un **trigger di revisione** (evento o data).
- Categoria: **Architetturale** | **Collaborazione/Tooling**. Impatto: **Alto** | **Medio** | **Basso**.
- Chiudi una voce spostandola in fondo con data e riferimento al PR; non cancellarla.
- Il PR template chiede di aggiornare questo file se si introduce o scopre debito nuovo.
