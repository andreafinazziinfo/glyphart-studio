# ADR-XXX: Stile GPU `edge`, export JSON della griglia di celle e contratto del renderer per cella

**Stato**: Accettato (parti 1-2 implementate; parte 3 solo contratto)
**Data**: 2026-12-20
**Contesto**: Piano v10 F3 (`docs/audits/08-audit-finale-v9.md` §8.2). Tutti gli stili esistenti mappano la **luminanza** su un glifo o su un tratto; l'unico rilevamento di bordi dell'ASCII HD e un'opzione (`edgeDetection`) che sostituisce alcuni glifi, e `contour_ink` (ADR-017) e un effetto a inchiostro con isolinee, non un renderer a soli bordi. p5.asciify offre renderer *brightness* ed *edge*, un renderer personalizzato per cella e un export `.json`. Servono: (1) uno stile a soli bordi senza toccare i pixel degli altri, (2) un export dati della griglia con andata e ritorno verificabile, (3) una decisione sull'estensione per cella nel GLSL Lab.

---

## Scelta effettuata

### 1. Stile `edge` (`uRenderStyle == 11`), stesso schema di ADR-017 e ADR-020

- Modulo `src/engine/shaders/edgeStyle.ts` (GLSL ES 1.00, WebGL1-safe, **nessun ciclo**, 8 campioni Sobel a passo di cella) accodato ai rami di `STYLIZE_STYLE_BRANCHES` in `ASCII_POST_FRAG` con un solo `${EDGE_STYLE_BRANCHES}`. **0 nuovi programmi, 0 FBO, 0 uniform**: riusa `u_edgeAtlas` (gia legato a ogni frame), `u_edgeThreshold` e `sampleLum`.
- Il ramo scrive solo `glyphMask`, `charColor`, `cellBg`, `bgGlow` e lascia `useDirectFinal = false`: la composizione finale, scanlines, vignetta e le 3 istruzioni che `deriveTransparentMasterShader` cerca (ADR-011) restano le stesse, quindi l'export trasparente funziona senza modifiche.
- **Segnale**: Sobel sulla **luminanza della scena** (non c'e una texture di profondita: la "profondita" del titolo del piano non e implementata, vedi Limiti). Copertura = `smoothstep(0.6..1.4 x soglia)`, direzione del glifo (`| - / \`) come nell'ASCII HD, colore dalla palette in base alla forza del bordo.
- Propagazione: `RenderStyleId`, `RENDER_STYLE_IDS` (validazione: un `.glyph` con `edge` si carica, uno senza non cambia), `RENDER_STYLE_INDEX`, `RENDER_STYLES`, `STYLE_MS_PER_MP` (1.05), `RENDER_STYLE_NUM` (`codeExporter`), selettori (Inspector, Node Graph, Template Gallery) e i18n it/en. **Nessun default cambia**, `mergeStudioConfig` non e toccato (stile selezionabile, mai predefinito).
- **Prova di non regressione**: 5 scene x 11 stili esistenti (55 PNG + 55 griglie ANSI) catturati con `UPDATE_GOLDEN`-style su `origin/main` e sul branch sono **byte-identici** (`cmp`), e le 9 baseline `e2e/golden/baselines/*.json` rigenerate su entrambi sono identiche. Cambiano solo gli snapshot che **elencano gli stili o incorporano il sorgente dello shader** (vedi PR).

### 2. Export JSON della griglia (`exportCellGridJson`)

- Funzioni pure in `src/utils/cellGridJson.ts` e `buildAsciiCellGrid` in `asciiFrameCapture.ts`; metodo del motore `captureCellGridJson()` (nessuna modifica a `renderStep`); `captureAsciiFrame` ora condivide con esso un solo costruttore dell'input (`buildAsciiCaptureInput`), output invariato.
- Formato `glyphart-cell-grid` v1, a colonne e row-major: `cols`, `rows`, `renderStyle`, `configHash` (`fnv1a32:` sul JSON canonico a chiavi ordinate), `chars` (una stringa per riga, `cols` code point), `fg` e `bg` (`rows*cols` colori `#rrggbb`). I glifi seguono **esattamente** le regole del TXT, quindi `chars.join('\n')` e identico al `.txt` (test unitari su 4 configurazioni piu glifi multi code point, e E2E che scarica `.txt` e `.json` dall'Export Center).
- Colori: stessi dell'SVG ASCII (testo `0.32 + 0.92 x luminanza modellata`, sfondo `0.28 x` solo con `ansiBg`; celle vuote nere).
- Parser rigoroso `parseCellGridJson` (mai eccezioni, dimensioni <= 400, lunghezze e formati verificati) per i consumatori e per il test di andata e ritorno.
- **UI**: scheda "Griglia di celle (.json)" nella scheda Media dell'Export Center (it/en), mostrata solo se l'host passa `onDownloadCellGridJson`.
- **API: rimandata** (follow-up). Un nuovo metodo cambia la superficie pubblica (ADR-016): allowlist in `aiAutomationApi.ts`, `live-relay.mjs` (relay CRITICO per sicurezza), `server.mjs`, `actionExecutor.ts`, bump di versione, 3 snapshot di caratterizzazione RPC/Copilot e `llms.txt`. Troppo per un PR di stile; il metodo previsto e `captureCellGridJson(): string | null`, in sola lettura e idempotente come `captureTxt`.

### 3. Estensione per cella nel GLSL Lab (solo contratto, non implementata)

Contratto proposto, da realizzare in un PR dedicato (CRITICO: tocca `compileCustomShader`/`glslGuard` e il master pass):

- Hook GLSL opzionale dello shader utente: `vec4 glyphartCell(vec2 cell, vec2 grid, float lum, vec3 rgb, out float glyph, out vec3 fg)` valutato **una volta per cella** (non per pixel); `glyph` e un indice 0..63 nell'atlante attivo, `fg` il colore del testo, il valore di ritorno lo sfondo (`a` = 0 per trasparente).
- Vincoli: stessi del guard (ADR-018): niente `#extension`, cicli a limite costante, nessun nuovo uniform oltre agli attuali; nessun campionamento di texture fuori da `u_sceneTex`/`u_edgeAtlas`; compilato come ramo dedicato dello **stesso** programma (`uRenderStyle == 12`, "custom cell") per non moltiplicare i programmi.
- Il formato JSON di §2 e gia il suo contratto di uscita: un renderer per cella deve produrre gli stessi `chars/fg/bg`, cosi TXT/JSON/SVG restano coerenti.
- Non implementato perche non e piccolo ne sicuro (shader non fidato che pilota il master pass, F2/ADR-018 non e ancora unito).

## Alternative scartate

- **Un programma WebGL dedicato a `edge`**: raddoppia compilazione e variante trasparente (stessa motivazione di ADR-017).
- **Estendere `contour_ink`**: cambierebbe pixel esistenti (golden) per un risultato diverso (a tratti, non a glifi).
- **Sobel su una texture di profondita**: serve un nuovo FBO/pass e una stima della profondita (F7); fuori portata e contro "0 FBO".
- **JSON come lista di oggetti `{ch,fg,bg}`**: ~3x piu grande a parita di informazione; il formato a colonne e piu semplice da validare.
- **Rifare `buildAsciiFrameText` sopra `buildAsciiCellGrid`**: un solo codice, ma riscrive un percorso bloccato byte per byte dagli snapshot; si preferisce la prova di uguaglianza nei test.

## Conseguenze e trade-off

- **Pro**: stile nuovo a costo marginale (< 1.1 kB di sorgente shader), zero nuovi programmi/FBO/uniform, export dati verificabile, niente cambi a default o import.
- **Contro / limiti**: (a) i serializzatori CPU (`.txt`, `.svg`, `.json`) mappano la luminanza per **ogni** stile (comportamento preesistente): per `edge` il `.txt`/`.json` mostrano la rampa di luminanza, non i bordi (TD-XXX); (b) la "profondita" non c'e; (c) con bloom alto l'alone riempie l'immagine come negli altri stili; (d) il catalogo stili di MCP/CLI (`server.mjs`, `cli-render.mjs`) elenca ancora i 5 stili storici e non i 6 di ADR-017 ne `edge` (TD-XXX).

## Criterio di falsificazione

Da rivedere se: (a) la compilazione di `ASCII_POST_FRAG` supera 150 ms o fallisce su WebGL1/ANGLE (criterio di ADR-017); (b) `edge` risulta illeggibile con risoluzione cella molto bassa (< 6 px) su GPU reali (LOCAL_ACTIONS); (c) un consumatore del JSON chiede i bordi veri nei dati, non la rampa (allora serve un Sobel CPU nel serializzatore).

## Reversibilita

Si annulla eliminando `edgeStyle.ts` e il suo `${EDGE_STYLE_BRANCHES}` in `shaders.ts`, `'edge'` da `RenderStyleId`, `RENDER_STYLE_IDS`, `RENDER_STYLE_INDEX`, `RENDER_STYLES`, `STYLE_MS_PER_MP`, `RENDER_STYLE_NUM`, dai selettori e da `data.en.ts`. I `.glyph` e i `#preset=` con `renderStyle: "edge"` ricadono su `ascii` grazie alla validazione schema. L'export JSON si toglie rimuovendo `cellGridJson.ts`, `buildAsciiCellGrid`, `captureCellGridJson` e la scheda in `InstantExports`. Costo: basso (meno di mezza giornata, con rigenerazione degli snapshot elencati nella PR).
