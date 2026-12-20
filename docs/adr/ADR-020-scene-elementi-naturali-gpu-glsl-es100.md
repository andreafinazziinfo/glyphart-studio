# ADR-020: Scene GPU di elementi naturali (`fire_embers`, `water_caustics`, `wind_flow`) in GLSL ES 1.00

**Stato**: Accettato
**Data**: 2026-12-15
**Contesto**: Il catalogo scene di GlyphArt Studio (`SCENE_FRAG`, 9 sorgenti `u_scene` `0..8`) copriva 3D/umanoide, SDF, nastri sinusoidali, fluido ping-pong, plasma aurora, curve topografiche, testo cinetico e media upload, ma mancava di elementi naturali procedurali puri pronti sia per gli stili ASCII/Braille/Halftone sia per il rendering `native` 4K (ADR-017) e il Wallpaper Studio (ADR-019). Aggiungere fuoco, acqua e vento come shader procedurali WebGL1-safe richiede di non introdurre nuovi programmi WebGL, nuovi FBO permanenti o nuovi uniform, e di non alterare di un singolo pixel le 9 scene esistenti gia coperte dai golden frame.

---

## Scelta effettuata

1. **Modulo GLSL dedicato `src/engine/shaders/naturalScenes.ts` (GLSL ES 1.00 puro, WebGL1-safe) composto in `SCENE_FRAG`.** Speculare a `src/engine/shaders/stylizeStyles.ts` (ADR-017), esporta `NATURAL_SCENE_HELPERS` e `NATURAL_SCENE_BRANCHES` riutilizzando esclusivamente `rot2(float)`, `hash21(vec2)` e gli uniform gia presenti in `SCENE_FRAG` (`u_resolution`, `u_time`, `u_mouse`, `u_orbit`, `u_audio`, `u_intensity`, `u_scale`): **0 nuovi uniform, 0 nuovi FBO, 0 nuovi programmi WebGL** e **0 complessita ciclomatica aggiunta** a `AsciiWebGLEngine` (solo 3 nuove chiavi `9..11` in `SCENE_INDEX`).
2. **Tre scene procedurali fisicamente ispirate e ricche gia a `t = 0.0`:**
   - `fire_embers` (`u_scene == 9`): fiamme volumetriche domain-warped FBM a 4 ottave (`natNoise` / `natFbm`), curva termica analitica da corpo nero (brace cremisi → arancio incandescente → nucleo bianco-caldo), scintille ascendenti con deflessione dal vento (`u_mouse.x`, `u_orbit.x`) e flare sui bassi (`u_audio.x`).
   - `water_caustics` (`u_scene == 10`): caustiche subacquee Voronoi a doppio strato animate con interferenza d'onda stile Gerstner, perturbazione analitica della normale superficiale, riflessi Fresnel/speculari del cielo e increspature interattive da `u_mouse` e medi audio (`u_audio.y`).
   - `wind_flow` (`u_scene == 11`): campo vettoriale aerodinamico 2D a curl-noise analitico (`natCurl`) con avvezione multi-step, nastri serici stratificati, pulviscolo luminoso, accelerazione delle raffiche da alti/bassi audio (`u_audio.z`, `u_audio.x`) e scia vorticosa attorno a `u_mouse`.
   - Micro-dithering `natDither` (`1/255`) integrato in `natTone` per azzerare il banding 8-bit in modalita `native` 4K.
3. **Dispatch esplicito `u_scene == 8` prima di `9..11` in `SCENE_FRAG`.** Il ramo finale `else` di `SCENE_FRAG` viene reso esplicito con `else if (u_scene == 8) col = renderTexturedSource(uv, u_time, false);`, seguito da `NATURAL_SCENE_BRANCHES` (`9..11`) e dal fallback `else`. Le scene `0..8` restano bit-identiche.
4. **Propagazione completa nel dominio senza nuove dipendenze.** Aggiornati `SceneId` (`src/types/studio.ts`), `SCENE_INDEX` (`AsciiWebGLEngine.ts`), `SCENES` (`src/data/presets.ts`, categoria `'Fluid & Sim'`), `SCENE_IDS` (`configValidation.ts`), `SCENE_MS_PER_MP` (`costEstimator.ts`), `SCENE_NUM` (`codeExporter.ts`) e `src/i18n/messages/data.en.ts`. Tutte e 3 le scene funzionano anche come layer del compositore N-Layer e negli export standalone HTML/Wallpaper senza attivare `fluidProg` ne `ThreeModelRenderer`.

## Alternative scartate

- **Simulazione fluidodinamica multi-pass dedicata (FBO ping-pong per fuoco/acqua/vento).** Avrebbe introdotto nuovi FBO persistenti (VRAM aggiuntiva), reso i frame dipendenti dallo storico (incompatibile con determinismo a `t = 0.0` e seeking immediato della timeline) e complicato `AsciiWebGLEngine.renderStep`.
- **Tre programmi WebGL separati, uno per ciascun elemento naturale.** Avrebbe aumentato i tempi di inizializzazione/context-restore e introdotto nuove diramazioni nella gestione dei programmi e degli uniform cache di `AsciiWebGLEngine` (violando il ratchet di complessita globale `<= 20` di `eslint.config.js`; `<= 18` e solo il ratchet piu stretto di `AsciiWebGLEngine.ts`).
- **Pre-render di texture video/sprite animate nel repository.** Avrebbe gonfiato il bundle/asset statici, perso la risoluzione infinita in Native 4K e rinunciato a interattivita in tempo reale con cursore, orbita e audio.

## Conseguenze e trade-off

- **Pro**: 0 nuovi programmi WebGL, 0 nuovi FBO, 0 nuovi uniform, budget del modulo compatto (`<= 5.0 kB` raw), compatibilita totale con WebGL1/ANGLE, N-Layer compositor, tutti gli 11 render style (incluso `native` 4K e alpha export ADR-011), timeline deterministica e codice esportato standalone (`codeExporter.ts`).
- **Contro**: `SCENE_FRAG` cresce di ~4.9 kB sorgente; su GPU mobile molto datate la compilazione una tantum all'avvio puo allungarsi di pochi millisecondi. Il Voronoi `3x3` a doppio strato in `water_caustics` e il piu costoso tra le 3 nuove scene (`0.9 ms/MP` stimati in `costEstimator.ts`), comunque inferiore a `sdf_torus` (`1.3`) e `fluid_swirl` (`1.1`).

## Criterio di falsificazione

La scelta va rivista se: (a) la compilazione di `SCENE_FRAG` supera 120 ms su dispositivi target o produce errori di compilazione/link su WebGL1/SwiftShader/ANGLE; (b) il framerate di `water_caustics` o `fire_embers` in `native` 1080p scende sotto i 30 fps su GPU integrate di riferimento (in tal caso conviene ridurre un'ottava o passare a una singola passata Voronoi); (c) l'aggiunta di ulteriori scene procedurali porta il bundle iniziale vicino al ceiling di `npm run check:bundle` (in tal caso conviene caricare le scene extra in shader/programmi lazy).

## Reversibilita

Si annulla eliminando `src/engine/shaders/naturalScenes.ts`, rimuovendo l'import e i rami `9..11` da `src/engine/shaders.ts` (ripristinando `else col = renderTexturedSource(uv, u_time, false);`), e rimuovendo `'fire_embers'`, `'water_caustics'` e `'wind_flow'` da `SceneId`, `SCENE_INDEX`, `SCENES`, `SCENE_IDS`, `SCENE_MS_PER_MP`, `SCENE_NUM` e `data.en.ts`. Dopo un revert, per i progetti `.glyph` o i link `#preset=` salvati con una delle 3 scene: la `scene` di primo livello torna a `humanoid_3d` (`sanitizeStudioConfigPatch` + `mergeStudioConfig` sopra `DEFAULT_CONFIG`), senza errori di caricamento; i **layer** del compositore N-Layer che usano una delle 3 scene vengono **scartati** (`sanitizeLayer` restituisce `null` in `configValidation.ts`) e l'overlay torna alla scena di default dell'overlay. Le patch live (MCP / `setConfig`) mantengono invece la scena corrente finche non sono rivalidate. Costo: basso (meno di mezza giornata con aggiornamento test e snapshot).
