# ADR-019: Wallpaper Studio ed export Wallpaper Engine / Lively (.zip), PNG 4K e loop MP4 9:16

**Stato**: Accettato
**Data**: 2026-12-14
**Contesto**: GlyphArt Studio supportava quattro proporzioni del viewport (`full`, `16:9`, `1:1`, `9:16`) e l'export video/codice solo alla risoluzione corrente del canvas. Per consentire la creazione di sfondi desktop 4K/Ultrawide e mobile (lockscreen smartphone) con importazione diretta in Wallpaper Engine (Steam/Windows) e Lively Wallpaper (open-source/Windows), senza gonfiare il bundle JS iniziale ne rompere lo schema dei file `.glyph` o le snapshot di `codeExporter.ts`, serve un'architettura dedicata per proporzioni estese, guida safe-area e pacchetti `.zip` caricati su richiesta.

---

## Scelta effettuata

1. **Estensione conservativa di `AspectRatioId` e selettore in `SceneTab`.** Aggiunte tre proporzioni (`21:9` Ultrawide, `32:9` Super Ultrawide, `9:19.5` Phone Lockscreen) a `AspectRatioId` e `ASPECT_RATIO_IDS` (`4:3` resta deliberatamente non valido per coerenza con la suite di hardening). Le 4 pill rapide di `StudioHeader` restano invariate; il selettore completo "Wallpaper & Canvas Frame" vive in `SceneTab` ed e accessibile su ogni larghezza schermo.
2. **Overlay Lockscreen Safe-Area puramente DOM in `uiStore`.** Il flag `showLockscreenGuide` (default `false`) risiede esclusivamente in `src/state/uiStore.ts` e non entra mai in `StudioConfig` (impatto zero su `.glyph`, `#preset=` e automazione). `LockscreenSafeAreaOverlay` renderizza guide traslucide `pointer-events-none` / `aria-hidden="true"` come fratello DOM del `<canvas>` (zona orologio ~28% e azioni/home-bar ~16% in verticale; taskbar/dock in orizzontale), garantendo che non venga mai inciso negli export PNG, GIF o MP4.
3. **Exporter wallpaper 100% lazy (`src/utils/wallpaperExporter.ts`) con hook opt-in in `generateHtmlExport`.** I preset di risoluzione vivono in un modulo leggero senza dipendenze (`src/utils/wallpaperPresets.ts`), mentre `wallpaperExporter.ts` viene caricato solo tramite `import()` dinamico al clic utente (zero impatto sul chunk iniziale). `generateHtmlExport(cfg)` mantiene un output byte-identico in assenza di opzioni; quando `wallpaperExporter.ts` passa `options.wallpaperScript`, vengono iniettati `wpAudio` e il bridge runtime (`window.wallpaperPropertyListener` + `wallpaperRegisterAudioListener` per Wallpaper Engine; `window.livelyPropertyListener` + `livelyAudioListener` per Lively) con clamping numerico finito (`speed` [0..4], `bloom` [0..2], `scale` [0.25..4], `intensity` [0..2]) e validazione colore (`#rrggbb` o triplette normalizzate [0..1]). I pacchetti `.zip` usano `buildUncompressedZip` con nomi file hardcoded (`index.html`, `project.json`, `preview.png` oppure `index.html`, `LivelyInfo.json`, `LivelyProperties.json`, `thumbnail.png`) contro il path traversal (zip-slip).
4. **Riuso di `engine.withExportSize` (ADR-017) sotto il lock unico di `useExportActions`.** Gli export statici 4K/Ultrawide (`3840x2160`, `3440x1440`, `5120x1440`, `1080x1920`, `2160x3840`, `1290x2796`) e il loop MP4 verticale `1080x1920` (con `seamlessLoop: true` temporaneo e ripristino config in `finally`) riutilizzano `engine.withExportSize` dentro il lock singolo `bakingRef` di `useExportActions`, garantendo clamp automatico a `GL_MAX_TEXTURE_SIZE` (cap 4096) e ripristino completo degli FBO.

## Alternative scartate

- **Salvare `showLockscreenGuide` dentro `StudioConfig` / `.glyph`.** Inquinerebbe i progetti salvati, le snapshot di `configValidation` e i link `#preset=` con un puro aiuto visivo di composizione che non altera il rendering GPU.
- **Integrare `wallpaperExporter.ts` staticamente dentro `ExportModal.tsx` o `useExportActions.ts` oppure usare una libreria ZIP esterna (`jszip`).** Un import statico appesantirebbe inutilmente i chunk principali e della modale; una dipendenza ZIP esterna introdurrebbe superficie di supply-chain e peso bundle quando `buildUncompressedZip` (PKZIP STORE con CRC-32 IEEE 802.3) esiste gia in `src/utils/ansiAndZipExporter.ts` a zero dipendenze.
- **Incorporare asset binari `.glb` o video caricati dall'utente dentro `index.html` in base64 per Wallpaper Engine/Lively.** Farebbe esplodere la memoria del browser e genererebbe pacchetti da decine di MB spesso rifiutati dai runtime CEF; per le scene `model_3d` e `media_upload` la UI mostra un avviso esplicito che indirizza verso il Loop MP4 9:16 o MP4 H.264.

## Conseguenze e trade-off

- **Pro**: zero dipendenze npm aggiunte, zero impatto sul bundle iniziale (`wallpaperExporter.ts` lazy + `ExportModal` lazy), output `generateHtmlExport(cfg)` byte-identico, compatibilita nativa con Wallpaper Engine e Lively Wallpaper inclusi controlli live e audio FFT, export 4K GPU reale e guide lockscreen mai stampate nei media.
- **Contro**: le risoluzioni superiori a `GL_MAX_TEXTURE_SIZE` (es. `5120x1440` su GPU con cap a `4096`) vengono clampate in sicurezza dal motore (`withExportSize`) anziche generare un'immagine oltre il limite hardware della GPU; gli archivi `.zip` sono STORE (non compressi), trascurabile per ~80 kB di HTML+JSON+PNG.

## Criterio di falsificazione

La scelta va rivista se: (a) Wallpaper Engine o Lively Wallpaper modificano lo schema di `project.json` / `LivelyInfo.json` / `LivelyProperties.json` rompendo l'importazione dei `.zip`; (b) gli utenti richiedono export wallpaper interattivi anche per scene `model_3d` con modelli GLB piccoli (in tal caso andrebbe progettato un bundle multi-file con limite di dimensione dedicato); (c) il clamp a `4096px` su monitor `32:9` (`5120x1440`) diventa un vincolo frequente e giustifica un tiling offscreen multi-pass.

## Reversibilita

Si annulla rimuovendo `src/utils/wallpaperExporter.ts`, `src/utils/wallpaperPresets.ts`, `src/components/export/WallpaperTab.tsx`, `LockscreenSafeAreaOverlay` in `ViewportOverlays.tsx`, il flag `showLockscreenGuide` in `uiStore.ts`, il tab `wallpaper` in `ExportModal`/`ExportTabList`, i 3 handler in `useExportActions.ts` e il parametro opzionale `options` in `generateHtmlExport`. I progetti `.glyph` o `#preset=` con `aspectRatio` impostato a `21:9`, `32:9` o `9:19.5` ricadrebbero in modo sicuro sul default `full` tramite `configValidation.ts` senza interrompere il caricamento. Costo: basso (circa mezza giornata con aggiornamento test e snapshot).
