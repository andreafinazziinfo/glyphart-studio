# ADR-017: Stili GPU oltre ASCII e FBO 4K su richiesta

**Stato**: Accettato
**Data**: 2026-12-14
**Contesto**: Fino a oggi il master pass WebGL (`ASCII_POST_FRAG`) supportava 5 stili basati su griglia di celle (`ascii`, `halftone`, `pixel`, `atkinson`, `braille_dots`) con target offscreen (`sceneFBO`, `overlayFBO`, `compositeFBOs`, `trailFBOs`) ridimensionati a `0.75x` del canvas e limitati a `1280px` per lato. Per abilitare un output GPU pulito a piena risoluzione (`native`) e 5 nuovi stili fotografici/grafici (`crt_vhs`, `liquid_glass`, `contour_ink`, `risograph`, `stipple_dither`), oltre all'export deterministico fino a 4K (`3840x2160`) senza degradare il framerate live degli stili ASCII o aumentare il numero di programmi WebGL, serve una strategia di estensione del master pass e di allocazione dinamica degli FBO.

---

## Scelta effettuata

1. **Master pass unico esteso via `uRenderStyle` (`5..10`), zero nuovi programmi e zero nuovi uniform.** Le helper e i rami GLSL dei 6 nuovi stili vivono in `src/engine/shaders/stylizeStyles.ts` (GLSL ES 1.00 puro, WebGL1-safe) e vengono composti in `ASCII_POST_FRAG` riutilizzando esclusivamente gli uniform gia esistenti (`u_sceneTex`, `u_bloomTex`, `u_resolution`, `u_cell`, `u_time`, `u_colorMode`, `u_c0..u_c3`, `u_contrast`, `u_brightness`, `u_glow`, `u_bloom`, `u_rgbSplit`, `u_glitch`, `u_edgeThreshold`, `u_invert`, `u_ansiBg`, `u_scanlines`, `u_vignette`). Il guard di early-out per luminanza bassa viene ristretto a `uRenderStyle <= 3` cosi gli stili `4..10` non subiscono artefatti da media per cella.
2. **Contratto trasparente preservato (ADR-011).** Tutti i 6 nuovi stili convergono verso `finalCol` prima di scanlines, vignetta e dell'unica istruzione `gl_FragColor = vec4(finalCol, 1.0);`, lasciando intatti i 3 marker esatti di `deriveTransparentMasterShader(ASCII_POST_FRAG)`. Gli stili grafici a tratti/punti (`contour_ink`, `risograph`, `stipple_dither`) scrivono la copertura in `glyphMask`, mentre `native`, `crt_vhs` e `liquid_glass` usano `glyphMask = 0.0` per alpha guidato dalla luce.
3. **Allocazione dinamica degli FBO scena (`computeSceneFboSize` / `allocateSceneFBOs`).** In live con stili a celle (`0..4` e stili stilizzati non-native) i 6 target scena restano identici a prima (`clamp(floor(dim * 0.75), 256, 1280)`). Quando `renderStyle === 'native'` oppure durante un export dimensionato (`exportSizeActive === true`), gli FBO salgono a piena risoluzione del canvas fino a `maxTextureSize` (letto da `gl.MAX_TEXTURE_SIZE` con cap a `4096`). Il passaggio da/verso `native` in `updateConfig` rialloca i target on-demand senza toccare `bloomFBOs` ne `fluidFBOs`.
4. **API `withExportSize(targetW, targetH, fn)` sul motore.** Clampa le dimensioni a `[64, maxTextureSize]`, ridimensiona canvas e FBO scena a piena risoluzione, scala `dpr` in modo proporzionale (`prevDpr * (w / max(1, prevW))`) per mantenere invariata la densita della griglia ASCII anche in 4K, supporta callback sincrone e asincrone e garantisce il ripristino completo (canvas, `dpr`, FBO, flag) in `finally` anche su eccezione o Promise rifiutata.

## Alternative scartate

- **Un programma WebGL separato per ciascuno dei 6 nuovi stili.** Raddoppierebbe i programmi compilati all'avvio e al context-restore, introdurrebbe una matrice di varianti trasparenti (ADR-011) e duplicherebbe la logica comune di split-view, grading, bloom, scanlines e vignetta.
- **Alzare permanentemente gli FBO scena a risoluzione piena (fino a 4K) per tutti gli stili.** Moltiplicherebbe VRAM e fill-rate sui 6 FBO scena/composite/trails anche per gli stili ASCII campionati a celle larghe, penalizzando GPU integrate e modificando il comportamento caratterizzato in `AsciiWebGLEngine.characterization.test.ts`.
- **Ridimensionare in 4K lato CPU tramite Canvas 2D durante l'export.** Un upscale raster 2D sfoca glifi, contorni `contour_ink`, punti `stipple_dither` e fosfori `crt_vhs`; solo il rendering GPU diretto alla risoluzione di destinazione tramite `withExportSize` produce nitidezza 4K reale.

## Conseguenze e trade-off

- **Pro**: zero nuovi programmi WebGL, zero nuovi FBO permanenti, impatto minimo sul bundle iniziale (< 3 kB gzip), compatibilita completa con WebGL1, export trasparente (ADR-011) e codice esportato standalone (`codeExporter.ts`).
- **Contro**: il fragment shader `ASCII_POST_FRAG` e piu lungo; su GPU mobile molto datate la dimensione del sorgente puo aumentare leggermente il tempo di prima compilazione (una tantum all'init). Il cambio live verso `native` provoca una singola riallocazione degli FBO scena (azzera lo storico trails per un frame).
- **Limite hardware**: i dispositivi con `GL_MAX_TEXTURE_SIZE < 4096` (es. vecchi mobili a 2048) vengono clampati automaticamente da `maxTextureSize` senza errori WebGL.

## Criterio di falsificazione

La scelta va rivista se: (a) il tempo di compilazione di `ASCII_POST_FRAG` supera 150 ms su dispositivi target o genera errori di compilazione/link su WebGL1/ANGLE; (b) il budget del bundle iniziale (`npm run check:bundle`) non regge ulteriori stili nel master pass (in tal caso conviene separare shader lazy per stile); (c) `withExportSize` causa context-loss ricorrenti in 4K su GPU con poca VRAM (servirebbe un fallback automatico a 2K o FBO RGBA8 durante l'export 4K).

## Reversibilita

Si annulla rimuovendo `src/engine/shaders/stylizeStyles.ts` e le relative inclusioni in `shaders.ts`, ripristinando `uRenderStyle != 4` e i 5 ID in `RenderStyleId`, `RENDER_STYLE_IDS`, `RENDER_STYLES`, `RENDER_STYLE_INDEX`, `STYLE_MS_PER_MP`, `RENDER_STYLE_NUM` e i selettori UI/i18n, e rimuovendo `withExportSize` e il ramo `fullRes` in `AsciiWebGLEngine.ts`. I progetti `.glyph` o `#preset=` salvati con uno dei 6 nuovi `renderStyle` ricadono in modo sicuro sul default `ascii` grazie alla validazione schema di `configValidation.ts` senza rompere il caricamento. Costo: basso (circa mezza giornata con aggiornamento test e snapshot).
