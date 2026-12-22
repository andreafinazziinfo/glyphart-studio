# ADR-XXX: Render headless da riga di comando con un browser vero, fuori dai pacchetti pubblicati

**Stato**: Accettato (WebM alpha e sequenza PNG verificati in locale e nella E2E; MP4 con Chrome vero da verificare in CI, LOCAL_ACTIONS AE)
**Data**: 2026-12-21
**Contesto**: Piano v10 F6 (`docs/audits/08-audit-finale-v9.md` §8.2, TD-056): `glyphart render scene.glyph -o out.mp4` senza Studio aperta, riproducibile in CI, riusando i metodi `exportMp4` / `exportWebmAlpha` dell'API 5.7.0 (ADR-016). Vincoli del task: `renderStep` (CRITICO) e `createTimelineBakedStep` (ALTO) non si toccano; `@glyphart/mcp-bridge` resta a **zero dipendenze di runtime** e i percorsi esistenti di `cli-render.mjs` (ANSI/SVG/HTML/URL/JSON) restano identici; il relay non si avvia e non si modifica; la Studio si apre solo da loopback e il `.glyph` passa dall'import della Studio.

## Scelta effettuata

### 1. Uno script del repository, non un nuovo eseguibile del pacchetto

- `scripts/glyphart-render.mjs` (comando `npm run render -- scene.glyph -o out.webm`, sottocomando `render` facoltativo) con i moduli `scripts/headless-render/core.mjs` (regole pure: argomenti, loopback, rete, decodifica ZIP/PNG, hash) e `server.mjs` (server statico).
- **Playwright si carica con `import()` solo all'avvio del render** (`playwright`, poi `playwright-core`, poi `@playwright/test`): se manca, uscita 3 con il comando per installarlo. Nel repository e gia una devDependency; nessun `package.json` di `packages/*` cambia, `check-package-deps.mjs` resta verde.
- `cli-render.mjs` **non cambia**: nessun percorso nuovo, stessi test.

### 2. La Studio vera, servita in locale, e il suo import

- Lo script serve `dist/` (o `--studio-dir`) su **`127.0.0.1`, porta casuale**, solo GET/HEAD, niente elenco cartelle, path traversal rifiutato. `--studio-url` accetta solo `localhost`, `127.0.0.1`, `[::1]` (senza credenziali); un URL remoto esce con codice 1 prima di avviare il browser.
- **Rete, cosa e bloccato**: il browser parte con un proxy morto (`studioOnlyProxy`: `127.0.0.1:1`, dove non ascolta nulla) per ogni indirizzo tranne host e porta della Studio, comprese le altre porte locali (`<-loopback>`). Copre richieste HTTP(S) e WebSocket della pagina e dei Worker, redirect verso un'altra origine e la GET iniziale di una Studio che redirige (E2E). I filtri di Playwright (`route`, `routeWebSocket`) restano per contare i tentativi, ma da soli non bastavano: non vedono i salti dei redirect ne i WebSocket aperti da un Worker. Un `.glyph` che punta a un modello remoto non lo scarica.
- **Rete, cosa non e bloccato**: WebRTC (UDP) non passa da un proxy HTTP, e il browser gira con i permessi dell'utente: non e un sandbox. Rischio basso: `dist/` e codice fidato, il server integrato non fa redirect e un `.glyph` non esegue JavaScript.
- **File**: `-o`, `--frame-hashes` e input devono essere file diversi (symlink e hard link risolti) e le cartelle di output devono esistere; controllato prima di avviare il browser. Il server serve un file solo se il suo percorso reale resta dentro la cartella della Studio.
- Il `.glyph` entra con `window.__GLYPHART__.loadGlyphProject` (`parseGlyphProject` + `mergeStudioConfig`), la stessa validazione del file trascinato; un rifiuto esce con codice 2. Limite di dimensione uguale a `LIMITS.MAX_GLYPH_BYTES` (16 MB), controllato anche prima.
- Il file esce da `exportMp4` / `exportWebmAlpha` / `exportPngSequence` (pipeline dell'Export Center, limiti di ADR-016) e si legge a pezzi base64 con `readExportChunk`, come dal relay. Il relay non e coinvolto.

### 3. Riproducibilita senza toccare il motore

Misura iniziale: due export API della stessa scena nella stessa pagina differivano (sul primo frame fino a circa 300.000 valori di canale RGBA diversi, differenza che si smorzava nei frame successivi). Cause, tutte preesistenti: l'export parte dal **tempo di simulazione live** (`createTimelineBakedStep` salva `getSimTime()`), e i buffer di **scie e smoothing temporale** contengono i frame live disegnati prima. Senza cambiare `renderStep` lo script fissa lo stato di partenza da fuori:

- **pagina nuova per ogni export** (con `--frame-hashes` la sequenza PNG di controllo si rende in un secondo contesto, dallo stesso stato iniziale);
- **la pagina si dichiara nascosta** (`document.hidden = true` con uno script di init): la pausa gia esistente del motore per le schede in background salta ogni frame live; gli export (`trackFps = false`) non la guardano. Quindi tempo di simulazione 0 e buffer vuoti all'inizio dell'export;
- **orologio virtuale in pausa** (`page.clock`) avanzato solo mentre si aspetta l'export, a velocita reale (il timeout di 170 s della Studio resta valido);
- viewport 1280x720, scala 1, `en-US`, UTC, service worker bloccati, stessi flag SwiftShader della E2E.

**Hash dei frame**: SHA-256 dei pixel RGBA (decodificati in Node dal PNG, con larghezza e altezza) di ogni frame della sequenza PNG dello stesso export, con lo stesso modo alpha dell'output (WebM alpha = trasparente). Non si confrontano i byte del contenitore: gli encoder video non sono deterministici (verificato: due WebM con frame identici differiscono dal byte 45). Misurato con lo script finale (1 s a 6 fps, SwiftShader): 7 render dell'esempio e 7 di una scena 3D (`model_3d`, `wolf_lowpoly`, scie 0,4), ogni volta 4 in sequenza e 3 in parallelo sotto carico: un solo hash per scena. Una prima versione senza la pagina nascosta sembrava stabile da sola ma falliva sotto carico: per questo i frame live vanno esclusi del tutto.

### 4. MP4: Chrome vero

La Chromium di Playwright normalmente non ha l'encoder H.264. Lo script controlla `VideoEncoder.isConfigSupported('avc1.42001f')` prima di renderizzare: se manca esce con codice 3 e suggerisce `--channel chrome`. Nel sandbox la Chromium installata (Chrome for Testing) ha H.264, quindi l'MP4 e stato prodotto, ma con un Chrome "vero" su un runner GitHub non e verificato: LOCAL_ACTIONS AE.

### 5. GitHub Action di esempio, solo manuale

`.github/workflows/headless-render.yml`: `workflow_dispatch` soltanto (mai su push o PR, non e un check richiesto), azioni pinnate a SHA, `permissions: contents: read`, input passati solo via `env` e validati (formato, numeri, file dentro la checkout). Rende due volte, confronta gli hash (fallisce se diversi), carica output e hash come artifact. WebM/PNG con la Chromium di Playwright, MP4 con il Google Chrome dell'immagine `ubuntu-latest` (`--channel chrome`).

## Alternative scartate

1. **Nuovo bin in `@glyphart/mcp-bridge`** (`glyphart-render video`): il pacchetto non contiene la build della Studio (andrebbe scaricata o pubblicata insieme, +MB e una superficie remota) e Playwright diventerebbe almeno una peer dependency del pacchetto zero-dipendenze. Possibile in futuro come entry opzionale, se la build della Studio viene pubblicata (vedi Reversibilita).
2. **Reset dello stato nel motore** (azzerare tempo e buffer all'inizio di ogni export): e la correzione giusta per tutti gli export (anche quelli dell'Export Center), ma tocca `createTimelineBakedStep`/`renderStep`, CRITICO e fuori dal perimetro del task. Registrato come TD-XXX.
3. **`vite preview` come server**: dipende dal toolchain di sviluppo, ascolta anche su host diversi se configurato male, e non si avvia dalla sola cartella `dist/`. Il server da 70 righe con soli built-in e piu stretto.
4. **Hash dei byte del WebM/MP4**: instabili tra run con gli stessi frame (encoder).
5. **Puppeteer o CDP diretto**: un'altra dipendenza; Playwright e gia nel lockfile.

## Trade-off

- Il render dura circa il doppio con `--frame-hashes` (due export); senza, una sola pagina.
- Lo script dipende da due comportamenti della Studio non pubblici: la pausa del motore su `document.hidden` e il fatto che l'export parta dal tempo live. Se cambiano, la E2E `e2e/headless-render.spec.ts` lo segnala (hash diversi).
- La rete bloccata impedisce i modelli remoti nei `.glyph`: scelta voluta (riproducibilita e sicurezza).
- La dimensione dell'export segue il canvas (layout a 1280x720 -> 720x624 per la scena di esempio): cambiare il layout della Studio cambia gli hash, come cambierebbe l'output.

## Criterio di falsificazione

La scelta e sbagliata se: (a) due render dello stesso `.glyph` sulla stessa build e stesso browser danno hash diversi in CI (la E2E o il workflow falliscono senza modifiche al codice); (b) un render produce un frame diverso da quello dell'Export Center a parita di stato iniziale; (c) serve una dipendenza di runtime in un pacchetto pubblicato per usarlo; (d) una richiesta HTTP(S) o un WebSocket della pagina o di un Worker arriva a un indirizzo diverso da quello della Studio.

## Reversibilita

Costo basso: la funzione vive in file nuovi (`scripts/glyphart-render.mjs`, `scripts/headless-render/`, `e2e/headless-render.spec.ts`, `examples/headless/`, il workflow manuale) piu la voce `render` di `package.json` e l'include `scripts/**/*.test.mjs` di `vitest.config.ts`. Si annulla cancellandoli; nessun dato, formato `.glyph`, API o pacchetto pubblicato cambia. Se in futuro il reset dello stato entra nel motore (TD-XXX), lo script continua a funzionare (lo stato e gia pulito) e lo stratagemma `document.hidden` si puo togliere.

## Collegamenti

- [ADR-016](./ADR-016-export-video-dall-api-e-segnale-di-pronto.md) (export dall'API), [ADR-011](./ADR-011-export-con-sfondo-trasparente.md) (alpha), [ADR-004](./ADR-004-bridge-mcp-zero-dipendenze-e-relay-websocket-loopback.md) (bridge zero dipendenze).
- Uso: [docs/HEADLESS_RENDER.md](../HEADLESS_RENDER.md). Owner: LOCAL_ACTIONS AE.
