# Architecture Decision Records

ADR retroattivi (2026-12-06) scritti in fase ASSESSMENT del framework. Formato: contesto, scelta, alternative scartate (>= 2), trade-off, criterio di falsificazione. Ogni ADR ha una sezione **Reversibilita** (come si annulla, costo, impatto su dati e formati; richiesta dal framework, `POST_MORTEM_TEMPLATE`): `npm run check:docs` fallisce se manca. Nuove decisioni: copia un file esistente e numera in sequenza.

> **Numeri nei titoli delle PR.** I titoli delle PR #29 ("... - ADR-010") e #33 ("... (ADR-012)") citano numeri sbagliati e non si possono piu cambiare: l'export trasparente e **ADR-011**, la galleria e **ADR-013**. Fanno fede i file in questa cartella; `check:docs` verifica che ogni `ADR-NNN` citato nei Markdown esista.

| ADR | Titolo |
|-----|--------|
| [ADR-001](./ADR-001-webgl2-con-fallback-webgl1.md) | Rendering WebGL2 con fallback WebGL1 |
| [ADR-002](./ADR-002-three-js-e-pixiv-three-vrm.md) | three.js e @pixiv/three-vrm per il 3D Builder |
| [ADR-003](./ADR-003-mediabunny-mpl2-per-mp4-webcodecs.md) | mediabunny (MPL-2.0) per export MP4 con WebCodecs |
| [ADR-004](./ADR-004-bridge-mcp-zero-dipendenze-e-relay-websocket-loopback.md) | Bridge MCP senza dipendenze e relay WebSocket su loopback |
| [ADR-005](./ADR-005-formato-glyph-v5-e-codifica-preset-url.md) | Formato `.glyph` v5 e codifica `#preset` |
| [ADR-006](./ADR-006-rinomina-glyphforge-plety-in-glyphart.md) | Rinomina GlyphForge / Plety in GlyphArt |
| [ADR-007](./ADR-007-lazy-loading-3d-e-decoder-draco-unico.md) | Chunk 3D su richiesta e decoder Draco unico |
| [ADR-008](./ADR-008-store-esterni-per-slice-dello-stato-di-app.md) | Store esterni per slice al posto dei `useState` di `App.tsx` |
| [ADR-009](./ADR-009-encoder-export-caricati-su-richiesta.md) | Encoder degli export (mediabunny, gifenc) caricati su richiesta |
| [ADR-010](./ADR-010-struttura-di-ascii-paint-hook-e-pannelli.md) | Struttura di ASCII Paint: moduli puri, hook e pannelli |
| [ADR-011](./ADR-011-export-con-sfondo-trasparente.md) | Export con sfondo trasparente (alpha) |
| [ADR-012](./ADR-012-accessibilita-tastiera-screen-reader-e-lingua.md) | Accessibilita: tastiera, screen reader, preferenze di sistema e lingua da un'unica fonte |
| [ADR-013](./ADR-013-galleria-locale-con-remix.md) | Galleria locale con remix (IndexedDB) |
| [ADR-014](./ADR-014-interfaccia-multilingua-catalogo-tipizzato.md) | Interfaccia in inglese e italiano con un catalogo di messaggi tipizzato fatto in casa |
| [ADR-015](./ADR-015-galleria-community-su-github-senza-backend.md) | Galleria della community su GitHub, senza backend (Piano v9 N2) |
| [ADR-016](./ADR-016-export-video-dall-api-e-segnale-di-pronto.md) | Export video dall'API di automazione (chunk base64, un export alla volta) e segnale di pronto |
| [ADR-017](./ADR-017-stili-gpu-oltre-ascii-e-fbo-4k-su-richiesta.md) | Stili GPU oltre ASCII e FBO 4K su richiesta |
| [ADR-018](./ADR-018-guard-glsl-e-tool-mcp-live-shader.md) | Guard statico GLSL e tool MCP `live_studio_set_shader` con diagnostica di compilazione |
| [ADR-019](./ADR-019-wallpaper-studio-e-export-wallpaper-engine-lively.md) | Wallpaper Studio ed export Wallpaper Engine / Lively (.zip), PNG 4K e loop MP4 9:16 |
| [ADR-020](./ADR-020-scene-elementi-naturali-gpu-glsl-es100.md) | Scene GPU di elementi naturali (`fire_embers`, `water_caustics`, `wind_flow`) in GLSL ES 1.00 |
| [ADR-021](./ADR-021-csp-senza-unsafe-inline-e-trusted-types-applicati.md) | CSP senza `'unsafe-inline'` (`style-src 'self'`) e Trusted Types applicati dal `<meta>` (Piano v10 Q9) |
| [ADR-022](./ADR-022-divisione-dei-file-grandi-per-spostamento-puro.md) | File oltre le 1.500 righe divisi solo per spostamento puro; classe base `EngineGLResources` del motore (Piano v10 Q7) |
| [ADR-024](./ADR-024-stile-edge-export-griglia-json-e-contratto-renderer-per-cella.md) | Stile GPU `edge`, export JSON della griglia di celle e contratto del renderer per cella (Piano v10 F3) |
| [ADR-023](./ADR-023-animazioni-di-comparsa-del-testo.md) | Animazioni di comparsa del testo: moduli puri, campo di config opzionale, texture pilotata da fuori dal motore (Piano v10 F5) |
| [ADR-025](./ADR-025-codice-condiviso-tra-studio-e-player.md) | Codice condiviso tra Studio e `@glyphart/player`: scene naturali e animazioni di testo (TD-061, TD-063) |
| [ADR-026](./ADR-026-immagini-con-profondita-e-parallasse.md) | Immagini con profondità e parallasse lato CPU, senza toccare motore e shader (Piano v10 F7) |
| [ADR-027](./ADR-027-progetti-multi-scena-glyph-v7.md) | Progetti multi-scena (`.glyph` v7, identificatore `glyphart-multiscene`) con variabili di progetto e pubblicazione per scena (Piano v10 F4) |
| [ADR-028](./ADR-028-render-headless-da-riga-di-comando.md) | Render headless da riga di comando con un browser vero, fuori dai pacchetti pubblicati (Piano v10 F6) |
| [ADR-029](./ADR-029-sessione-di-export-isolata-dall-anteprima.md) | Sessione di export isolata dall'anteprima: export riproducibili e anteprima ripristinata (TD-071) |
| [ADR-030](./ADR-030-metodi-api-griglia-di-celle-e-mappa-di-profondita.md) | Metodi API/MCP per la griglia di celle e per la mappa di profondità (API 5.8.0) |
| [ADR-XXX](./ADR-XXX-riproduzione-ed-export-della-sequenza.md) | Riproduzione ed export della sequenza multi-scena: una sessione di export per scena, dissolvenza su canvas 2D (TD-068) |
