# ADR-030: Metodi API/MCP per la griglia di celle e per la mappa di profondità (API 5.8.0)

**Stato**: Proposto (accettato con il merge)
**Data**: 2026-12-22
**Contesto**: ADR-024 ha consegnato l'export JSON della griglia (`glyphart-cell-grid` v1) e ADR-026 la mappa di profondità per la parallasse, entrambi **solo dalla UI**: i metodi API/MCP erano rimandati perché allargano la superficie pubblica (ADR-016: allowlist in quattro file, relay CRITICO, bump di versione, snapshot, documenti). Restavano aperti in TD-064 (1) e TD-067 (3). Chi chiama (postMessage, relay, client MCP, Copilot) non è fidato: può chiedere un rendering lungo o mandare un'immagine costruita per bloccare la tab. Vincoli: `renderStep` non si tocca, nessuna dipendenza, nessun nuovo accesso alla rete.

---

## Scelta effettuata

1. **Tre metodi additivi, API 5.8.0** (25 -> 28): `captureCellGridJson(options?)` (`read`), `setDepthMap(image | null)` (`idempotent`), `getDepthStatus()` (`read`). I 25 metodi esistenti non cambiano. Le tre copie dell'allowlist (Studio, relay, `server.mjs`) ora hanno un test di uguaglianza.
2. **Validazione in un modulo puro** (`src/utils/automationGridDepth.ts`), chiamato dalla facciata dell'API: vale quindi per ogni via, anche per gli script nella pagina.
3. **Griglia.** Senza argomenti: il fotogramma a schermo, stessa chiamata dell'Export Center. Con `{ frame, fps? }`: fotogramma N (da 0) della timeline tramite `runBaked`, la pipeline degli export offline, che dà lock, baking e ripristino già collaudati. Limiti degli export (600 fotogrammi, 20 s, 1-60 fps) più 25 s di tempo reale, sotto i 30 s del relay. Opzioni sconosciute rifiutate; JSON oltre 1 Mi caratteri rifiutato (la griglia reale, 140x80, è circa 250 kB).
4. **Mappa di profondità: solo PNG in base64** (o data URL `image/png`), al massimo 700 KiB e 2048 px per lato. Lunghezza, alfabeto, firma, IHDR (uno solo, per primo) e lista dei chunk sono controllati **prima** del decoder del browser. Le dimensioni dichiarate fermano le bombe nei pixel; una **lista di chunk ammessi** (IHDR, PLTE, tRNS, IDAT, IEND, numeri di lunghezza fissa come `gAMA` e `pHYs`, `tEXt` non compresso, al massimo 4 KiB di metadati) ferma quelle nei chunk compressi (`iCCP`, `zTXt`, `iTXt`). Niente URL, SVG, APNG, `eXIf` o byte dopo IEND. Un PNG con profilo colore va quindi risalvato senza: l'errore dice quale chunk è rifiutato. 700 KiB in base64 stanno nel corpo HTTP da 1 MB del relay, che resta invariato; una mappa a 8 bit a 768 px (la copia di lavoro di ADR-026) è al massimo circa 576 KiB anche senza compressione.
5. **Applicazione sicura** (`src/app/automationDepth.ts`): decodifica con `createImageBitmap` (Chromium segnala `load` anche per un PNG con i dati corrotti, e la mappa risulterebbe vuota senza errori), proporzioni confrontate prima di decodificare, una decodifica alla volta (`[DEPTH_BUSY]`), scadenza di 8 s, nuovo controllo del lock di export e della revisione dello stato **dopo** la decodifica. Il limite in pixel è ricontrollato sull'immagine decodificata, e la bitmap viene chiusa appena letta, sostituita o tolta. Un rifiuto non lascia avvisi nel pannello; una mappa applicata compare come «Mappa di profondità: API», così l'utente vede da dove viene.
6. **Lettura**: `getDepthStatus` dà impostazioni, dimensioni dell'immagine e limiti, **mai il nome del file** dell'utente. Intensità e movimento restano campi di `setConfig`.
7. **MCP: due strumenti** (14 -> 16). `live_studio_capture_cells` scrive un file (regola di ADR-016: niente dati voluminosi nel contesto del modello), nella cartella di `live_studio_export` e con gli stessi controlli, dopo aver ricostruito il documento dai soli campi noti. `live_studio_depth_map` (`set` / `clear` / `status`) accetta solo base64.

## Alternative scartate

- **`live_studio_depth_map` con un percorso di file**: molto più comodo per un modello, ma un prompt ostile potrebbe far leggere al server MCP file locali e mandarli alla tab. Se servirà, andrà limitato a una cartella dichiarata nell'ambiente, con una revisione dedicata.
- **URL remoto per la mappa**: aprirebbe `connect-src` / `img-src` e permetterebbe richieste comandate da fuori.
- **JPEG e WebP**: più decoder raggiungibili e intestazioni più complesse da controllare; la compressione con perdita rovina la profondità.
- **Alzare il corpo HTTP del relay**: indebolisce una difesa esistente per un caso che non ne ha bisogno.
- **Fotogramma N come export asincrono (id, stato, chunk)**: molto più codice per un risultato di 250 kB che sta in una risposta.
- **Dimensioni della griglia scelte dal chiamante**: il JSON non sarebbe più quello dell'Export Center e il costo dipenderebbe da chi chiama.

## Trade-off

- Il fotogramma N costa N+1 rendering: su GPU lente un N alto finisce in `[EXPORT_TIMEOUT]`. Nel frattempo la viewport è ferma e la UI non lo mostra (il banner di TD-057 copre solo gli export), al massimo per circa 25 s.
- **I 25 s non sono un limite rigido**: la scadenza è controllata solo nel ciclo dei fotogrammi. Caricamento degli asset, decodifica dell'audio e un singolo fotogramma lento non sono coperti; se uno non finisce mai il lock resta preso fino al ricaricamento della tab, come per gli export.
- Se il relay scade prima (default 10 s) la tab **resta occupata** fino al suo limite: anteprima ferma, modifiche ed export con `[EXPORT_BUSY]`, `cancelExport` senza effetto. Lo strumento MCP usa 30 s. Un annullamento collegato al relay è rimandato (TD-073).
- Il fotogramma N è **riproducibile come gli export** ([ADR-029](./ADR-029-sessione-di-export-isolata-dall-anteprima.md), TD-071 chiuso): parte dallo stato iniziale fisso (tempo 0, scie vuote, puntatore al centro) e non da ciò che mostra l'anteprima. Restano le eccezioni di TD-072: microfono, webcam e video caricati, e catture o modifiche fatte durante il rendering.
- La foto si carica ancora solo dalla UI: senza immagine `setDepthMap` risponde `[DEPTH_NO_SOURCE]`.

## Criterio di falsificazione

Da rivedere se: (a) il JSON senza argomenti differisce da quello dell'Export Center o `chars` da `captureTxt` (E2E `api-grid-depth.spec.ts`); (b) i client MCP reali non riescono a passare la mappa in base64 e chiedono un percorso; (c) più di qualche richiesta reale del fotogramma N supera i 25 s; (d) due richieste uguali del fotogramma N danno JSON diversi fuori dalle eccezioni di TD-072; (e) una revisione trova un modo per far partire una richiesta di rete o una decodifica oltre 2048 px da questi metodi.

## Reversibilita

`git revert` della PR: spariscono i 3 metodi dalle allowlist, i 2 strumenti MCP, `automationGridDepth.ts`, `automationDepth.ts` e `cellGridFrame` in `useExportActions`; la versione torna 5.7.0 e chi usa i metodi nuovi riceve `Method "..." is not allowed.`. Nessun formato di file, dato salvato o default cambia. Costo: basso (meno di mezza giornata).

## Collegamenti

- [Indice ADR](./README.md) · [ADR-016](./ADR-016-export-video-dall-api-e-segnale-di-pronto.md) · [ADR-024](./ADR-024-stile-edge-export-griglia-json-e-contratto-renderer-per-cella.md) · [ADR-026](./ADR-026-immagini-con-profondita-e-parallasse.md) · [Threat model](../security/THREAT_MODEL.md) §3.5.3
