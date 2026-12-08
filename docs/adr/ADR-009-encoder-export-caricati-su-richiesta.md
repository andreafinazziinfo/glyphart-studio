# ADR-009: Encoder degli export (mediabunny, gifenc) caricati su richiesta

**Stato**: Accettato
**Data**: 2026-12-07
**Contesto**: `vendor-media` (mediabunny + gifenc, 250 kB, 65 kB gzip) era importato staticamente da `broadcastExporter.ts`, quindi finiva in `<link rel="modulepreload">` ed era scaricato da ogni visitatore anche se serve solo agli export MP4 e GIF. Stesso problema e stesso schema di [ADR-007](./ADR-007-lazy-loading-3d-e-decoder-draco-unico.md). Licenza di mediabunny: vedi [ADR-003](./ADR-003-mediabunny-mpl2-per-mp4-webcodecs.md) (invariata, il codice resta nel bundle dell'app).

---

## Scelta effettuata

1. `src/utils/exportCodecs.ts`: due `createLazyModule` (`mediabunnyModule`, `gifencModule`) e i loader `loadMediabunny()` / `loadGifenc()`, che avvolgono l'errore di rete in un messaggio per l'utente (`ENCODER_LOAD_ERROR_IT`). Un fallimento non e messo in cache: il click successivo riprova.
2. `exportOfflineMp4` e `exportAnimatedGif` (`broadcastExporter.ts`) fanno `await` del loader dopo la validazione dei parametri e **prima** di qualsiasi `stepFrame`: nessun export parte senza encoder. L'API pubblica del modulo e `App.tsx` sono invariati.
3. `mediabunnyEntry.ts` ri-esporta solo i simboli usati: `import('mediabunny')` diretto disattiverebbe il tree-shaking (chunk 767 kB invece di 241 kB).
4. `gifenc` ha un chunk proprio (`vendor-gif`, 8,9 kB): l'export GIF non scarica mediabunny.
5. `ExportModal` mostra "Caricamento codificatore MP4/GIF..." (via `useSyncExternalStore` sullo stato del modulo) al posto di "Rendering 0%" mentre il chunk scarica; un errore di caricamento compare nel riquadro rosso gia usato dagli altri errori di export.
6. `scripts/check-bundle-budget.mjs`: `vendor-media-*` e `vendor-gif-*` sono `LAZY_ONLY` (falliscono se nel carico iniziale); budget JS iniziale 1050 -> 790 kB raw e 300 -> 222 kB gzip (misura 749,7 / 211,3 + ~5%).

## Alternative scartate

- **`modulePreload.resolveDependencies`**: nasconde il sintomo (vedi ADR-007).
- **Prefetch in idle**: ripristina il costo di banda per chi non esporta; rivalutabile.
- **Toast globale per l'errore di caricamento**: richiederebbe di toccare `App.tsx` (refactor in corso, ADR-008); l'errore e mostrato nel pannello di export, che e aperto quando l'export parte.

## Trade-off

- Il primo export MP4 aspetta ~61 kB gzip (mediabunny) / ~4 kB (gifenc): coperto dall'indicatore e dalla cache del service worker.
- `AsciiPaintStudio` (gia lazy) importa ancora `gifenc` staticamente: finisce nello stesso `vendor-gif`, quindi nessuna duplicazione.
- Il registratore WebM live non usa mediabunny (MediaRecorder), quindi non e interessato.

## Criterio di falsificazione

Rivedere se gli utenti segnalano l'attesa al primo export (aggiungere prefetch su apertura del pannello Esporta), oppure se il budget iniziale viene superato senza ragione funzionale.

## Reversibilita

- **Come si annulla**: in `exportCodecs.ts` sostituire i due `createLazyModule` con import statici di `mediabunnyEntry` e `gifenc` (e togliere il messaggio "Caricamento codificatore" in `ExportModal`).
- **Costo**: **basso**, ma `vendor-media` (~65 kB gzip) e `vendor-gif` tornano nel carico iniziale e `check:bundle` fallisce (`LAZY_ONLY`): serve rialzare il budget.
- **Dati e formati**: nessuno.
- **Prova**: `export_codecs.test.ts`, E2E `lazy-media`, `check:bundle`.

## Collegamenti

- [Indice ADR](./README.md) · [ADR-003](./ADR-003-mediabunny-mpl2-per-mp4-webcodecs.md) · [ADR-007](./ADR-007-lazy-loading-3d-e-decoder-draco-unico.md) · [TECHNICAL_DEBT_LEDGER.md](../../TECHNICAL_DEBT_LEDGER.md)
