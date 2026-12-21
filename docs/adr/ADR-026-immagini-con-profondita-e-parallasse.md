# ADR-026: Immagini con profondità e parallasse lato CPU, senza toccare motore e shader

**Stato**: Accettato (parti 1-4 implementate; stima ML e uso della profondità nello stile `edge` rimandati)
**Data**: 2026-12-21
**Contesto**: Piano v10 F7 (`docs/audits/08-audit-finale-v9.md` §8.2): ASCII da un'immagine con mappa di profondità e parallasse (Unicorn Studio offre profondità 3D e relight sulle immagini). Oggi `media_upload` campiona la foto come texture piatta. Vincoli del task: **nessuna nuova dipendenza**, `renderStep`, i pass shader esistenti e i default sono CRITICI (ferma e segnala), `mergeStudioConfig` non si tocca, golden e snapshot di caratterizzazione devono restare identici, funzionamento anche senza WebGL2/GPU, stima ML solo opzionale e lazy.

## Scelta effettuata

### 1. Il warp sta fuori dal motore: una copia di lavoro sulla CPU, caricata come texture media

- Moduli in `src/depth/` (`types`, `depthMap`, `parallax`, `depthSession`, `presenter`, `loadDepthImage`, `domRasterizer`): **tutti puri tranne `domRasterizer.ts`**, l'unico a toccare un canvas. Niente orologio, DOM o `Math.random` nei calcoli.
- **Chunk separato**: la matematica dei pixel (`depthCompute`: euristica, ricampionamento, warp) si carica con `import()` al primo uso (`DepthSession.ensureCompute`, anche prima di un export con parallasse); nell'entry restano solo stato, pannello e funzioni dell'offset. Se il chunk non si scarica (stale chunk, offline) l'immagine resta piatta e il pannello lo dice.
- Una `DepthSession` tiene la **copia RGBA di lavoro** dell'immagine (lato lungo ≤ 768 px), il piano di profondità (8 bit, 0 = lontano, 255 = vicino) e la superficie di uscita. È **pigra**: caricare un'immagine non rasterizza nulla finché la parallasse non serve, quindi chi non la usa non paga né CPU né memoria.
- `warpParallax` campiona la copia a `p + offset · (profondità − 0,5) · maxShift` (bilineare, bordi clampati): i pixel vicini e lontani vanno in versi opposti, la profondità media è il piano di messa a fuoco. Lo spostamento massimo è **`0,05 × larghezza × intensità / 2` per asse** (2,5 % a intensità 1): piccolo e limitato per costruzione.
- Il risultato arriva al motore con la **stessa chiamata di un caricamento media** (`setMediaElement(canvas, w, h)`, con la texture ricaricata solo quando l'offset quantizzato cambia, 1/48). `renderStep`, gli shader, `EngineGLResources` e i default **non cambiano**: tutti gli stili (anche `edge`) vedono semplicemente un'immagine già spostata.

### 2. Profondità: mappa dell'utente oppure euristica integrata

- **Mappa dell'utente**: immagine in scala di grigi (luminanza = profondità, bianco = vicino), **stesse proporzioni** della foto entro il 3 % (qualsiasi risoluzione, ricampionata in bilineare). Proporzioni diverse, file non immagine o > 16 MiB: rifiutati con un avviso nel pannello, **mai un'eccezione**, lo stato precedente resta. Una nuova foto scarta la mappa della precedente. «Inverti» scambia vicino e lontano (le convenzioni delle mappe differiscono).
- **Euristica** (`heuristicDepth`, senza modello): 55 % luminanza sfocata + 30 % rampa verticale (in basso = vicino) + 15 % intensità dei bordi (Sobel sfocato), poi normalizzata a 0..255. Deterministica. È dichiaratamente grezza: va bene per un soggetto chiaro in primo piano, poco su scene piatte o con cielo luminoso.

### 3. Config opzionale, assente dai default

`depthParallax` (0..1, 0 = spento), `depthMotion` (`sway` | `pointer`), `depthInvert`. **Non** stanno in `DEFAULT_CONFIG`: template, file `.glyph`, `#preset` e snapshot di import restano byte per byte uguali, `mergeStudioConfig` non è toccato. `configValidation` ha solo tre righe di tabella (intervallo, booleano, lista bianca). Attiva solo con `scene === 'media_upload'` e intensità > 0. Immagine e mappa **non** entrano nel `.glyph` (come ogni altro media).

### 4. Movimento, movimento ridotto, export, stato

- **Anteprima**: `useDepthParallax` (montato in `EngineHost`, silenzioso senza `depthParallax`): `sway` è una Lissajous dell'orologio (6 s in orizzontale, 9 s in verticale al 35 %), `pointer` segue il puntatore con smorzamento. Con `prefers-reduced-motion` l'immagine **resta piatta** (nessun fotogramma di parallasse). Il primo fotogramma è sincrono: nessun fotogramma piatto quando si muove un cursore.
- **Export**: `createTimelineBakedStep` (7° parametro opzionale `depthSession`, nessuna chiamata se la funzione è spenta) usa lo **stesso `presentDepthFrame`** con l'orologio dell'export, quindi MP4, GIF, PNG ZIP, WebM alfa, ANSI e wallpaper danno fotogrammi identici fra due esecuzioni (E2E). Gli export ignorano il movimento ridotto e usano la posizione centrale con `pointer` (non riproducibile). Durante l'export la sessione è **bloccata** (`lockForExport`) e il ciclo dal vivo non tocca il motore; al `restore()` rimette l'originale e il ciclo ripresenta (contatore `epoch`).
- **Stato**: nuova slice `depth` (`src/state/depthStore.ts`, ADR-008): `revision`, `hasSource`, `kind` (`none | heuristic | map`), `mapLabel`, `notice`. I dati pixel stanno nella sessione, non nello store. `App.tsx` non cambia (nessun `useState`). `useMediaActions` registra la sorgente solo per le immagini ferme (`sourceLoaded`) e la azzera su ogni altro cambio di media (`stopMediaStreams`).
- **UI**: `DepthPanel` sotto il pannello media (it/en), passato da `StudioLeftSidebar` con la prop opzionale `depth`: lo snapshot di caratterizzazione di `LeftSidebar` (che non la passa) resta identico.
- **Senza GPU / senza canvas 2D**: la parte CPU non dipende da WebGL. Se `getContext('2d')` o la lettura dei pixel falliscono, il ciclo si ferma una volta, l'immagine resta quella piatta e il pannello mostra l'avviso «questo browser non può leggere i pixel».

### Contratto di ingresso della profondità (per i follow-up)

`DepthPlane = { width, height, data: Uint8Array }` con 0 = lontano e 255 = vicino, row-major. Qualunque sorgente (mappa, euristica, futuro modello) produce un `DepthPlane` della dimensione della copia di lavoro; la sessione lo ricampiona se serve (`resamplePlane`). Il punto di innesto di una stima ML è un `DepthEstimator = (img: RgbaImage) => Promise<DepthPlane>`.

## Rimandato

- **Stima ML opzionale** (es. Depth Anything V2 Small con ONNX Runtime Web/WASM): **non aggiunta**. Richiede una dipendenza (`@huggingface/transformers` o `onnxruntime-web`) e il download del modello (decine di MB) da un host che il sandbox del proxy blocca; licenza e CVE vanno verificate dall'owner prima (regola del repo, vedi LOCAL_ACTIONS AB). Forma prevista: `import()` in un chunk separato (budget del bundle iniziale invariato), stima su richiesta («Stima con modello»), `DepthEstimator` sopra, ripiego silenzioso sull'euristica se il modello non si scarica (offline, CSP `connect-src`, memoria) con avviso nel pannello. La CSP andrà aperta in modo mirato all'host del modello (ADR-021) e il service worker non deve metterlo in cache senza limite.
- **`edge` che legge la profondità** (TD-064 (3)): servirebbe una texture o un uniform in più in `ASCII_POST_FRAG` e nel binding di `renderStep` (CRITICO, «ferma e segnala»). Oggi `edge` lavora sulla luminanza della scena già spostata dal warp; non usa il piano di profondità direttamente.
- API/MCP per caricare una mappa, supporto in `@glyphart/player`, inpainting dei bordi scoperti: righe nel ledger (TD-067).

## Alternative scartate

- **Warp nello shader** (`renderTexturedSource` + una seconda texture): è il percorso più economico a runtime, ma modifica un pass esistente e il binding delle texture (golden, snapshot dello shader, player), contro il vincolo del task.
- **Modello ML come predefinito**: nuova dipendenza, download di decine di MB, non funziona offline e dal sandbox; l'euristica copre il caso «funziona senza modello».
- **Mappa come campo di config** (data URL): gonfia `.glyph` e `#preset` e allarga la superficie di import non fidato; come per i media, la mappa resta in memoria.
- **Rielaborare la foto a piena risoluzione**: 8 MP per fotogramma sulla CPU non regge; la copia a 768 px basta per celle ASCII (cella ≥ 4 px su ≤ 1280 px = ≤ 320 colonne).

## Trade-off

- La texture usata con la parallasse è a ≤ 768 px, non la foto originale: con celle molto piccole (2-3 px) su un canvas grande il dettaglio è inferiore rispetto a prima. Si ripristina l'originale a piena risoluzione appena la parallasse si spegne.
- ~3-8 ms di CPU per fotogramma a 768 × 432 (warp bilineare in JS) e un `texImage2D` solo quando l'offset quantizzato cambia (al massimo ~48 valori distinti per periodo).
- Il warp non fa inpainting: ai bordi si ripete il pixel di bordo e con profondità molto discontinua si vedono bordi «tirati».
- `pointer` non è riproducibile negli export (usa il centro).

## Criterio di falsificazione

Da rivedere se: (a) un export di un progetto **senza** `depthParallax` cambia di un byte (golden, ANSI, snapshot); (b) il costo CPU del warp supera ~12 ms a 768 × 432 su un portatile medio (misura in LOCAL_ACTIONS P) e va spostato in un worker o a risoluzione minore; (c) gli utenti chiedono la profondità dentro lo shader (relight, `edge` guidato dalla profondità): allora serve una PR CRITICA su `renderStep`.

## Reversibilita

- **Come si annulla**: `git revert` della PR. Si tolgono `src/depth/`, `useDepthParallax`, `depthStore`, `DepthPanel`, il 7° parametro di `createTimelineBakedStep`, le 3 righe di `configValidation` e le chiavi i18n `left.depth.*`. I file con `depthParallax` restano caricabili: i campi sconosciuti vengono scartati dalla validazione e l'immagine torna piatta.
- **Costo**: **basso**. Nessuna modifica a `renderStep`, shader, default o formato `.glyph`.
- **Dati e formati**: campi opzionali e additivi; un `.glyph` senza di essi non cambia, uno con essi si apre in una versione senza parallasse come immagine piatta.

## Collegamenti

- [Indice ADR](./README.md) · [ADR-008](./ADR-008-store-esterni-per-slice-dello-stato-di-app.md) · [ADR-016](./ADR-016-export-video-dall-api-e-segnale-di-pronto.md) · [ADR-023](./ADR-023-animazioni-di-comparsa-del-testo.md) · [ADR-024](./ADR-024-stile-edge-export-griglia-json-e-contratto-renderer-per-cella.md) · [Audit v9](../audits/08-audit-finale-v9.md) §8.2 F7
