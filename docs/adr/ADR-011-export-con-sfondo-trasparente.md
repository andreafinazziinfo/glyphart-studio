# ADR-011: Export con sfondo trasparente (alpha)

**Stato**: Accettato
**Data**: 2026-12-07
**Contesto**: Fase 3 del piano ("export con trasparenza"). I concorrenti esportano l'arte ASCII con lo sfondo trasparente, da sovrapporre in video editor, siti e slide. Il motore disegna il pass master (`ASCII_POST_FRAG`) direttamente sul canvas visibile, creato con `alpha: false`: il framebuffer di default non ha un canale alpha, quindi nessun export poteva averlo. Il pass master e il punto da cui passano tutti gli export (`renderStep`, punto caldo CRITICO): con l'opzione spenta l'output deve restare identico byte per byte.

---

## Scelta effettuata

1. **Opt-in, separato dal live.** L'opzione "Sfondo trasparente" (Export Center) e `{ transparent: true }` (API) attivano un percorso a parte; il canvas visibile, il loop live e gli export opachi non cambiano (stesso programma, stesse chiamate GL: snapshot di caratterizzazione invariati).
2. **Shader derivato, non duplicato.** `ASCII_POST_ALPHA_FRAG = deriveTransparentMasterShader(ASCII_POST_FRAG)` (`src/engine/shaders.ts`) applica tre sostituzioni esatte al sorgente opaco: una funzione `glyphartLightAlpha`, l'uscita "solo alone" e l'uscita finale. Se il sorgente opaco cambia e una sostituzione non trova esattamente un'occorrenza, il modulo fallisce subito (test dedicato). GLSL ES 1.00, nessuna funzione WebGL2.
3. **Modello dell'alpha (premoltiplicato).**
   - pixel del glifo: alpha = copertura del glifo (`glyphMask`: maschera dell'atlante, punto halftone, tassello pixel/Atkinson, punto Braille), bordi anti-aliasing compresi; un glifo scuro resta opaco;
   - tutto quello che il pass opaco aggiunge sopra il nero (alone del bloom, glow, sfondo cella ANSI) e "luce": alpha = max(r, g, b) del colore premoltiplicato;
   - alpha = max(copertura, luce), rgb = il colore opaco: rgb <= alpha (premoltiplicato valido) e **composto sul nero il risultato e identico al frame opaco**. Scanline e vignetta scuriscono il colore ma non l'alpha (come nell'opaco: il glifo resta, piu scuro).
   - split view (lato sorgente e divisore) resta opaca: e uno strumento di anteprima.
4. **Target RGBA8 e readback.** Il pass master in modalita trasparente scrive in un FBO RGBA8 (`createByteFBO`, mai float, supportato anche in WebGL1); `readPixels` UNSIGNED_BYTE, poi `premultipliedBottomUpToStraight` (`src/engine/alphaReadback.ts`) gira le righe e de-premoltiplica in un canvas 2D (`prepareTransparentExport()`), da cui leggono gli exporter. Programma e FBO sono creati alla prima richiesta, rilasciati in `dispose` e azzerati al context restore.
5. **Formati.**
   - PNG singolo (`capturePNG({ transparent })`) e PNG Seq .ZIP: alpha a 8 bit.
   - SVG: niente `style="background:..."` sulla radice; i rettangoli di sfondo per cella (`ansiBg`) restano, fanno parte dell'opera.
   - WebM: nuovo `exportOfflineWebmAlpha` (mediabunny `CanvasSource` con `alpha: 'keep'`, `WebMOutputFormat`), VP9 con ripiego su VP8. mediabunny codifica il piano alpha da se, con un secondo encoder dello stesso codec, e lo salva come `BlockAdditions` WebM (`AlphaMode = 1`): funziona anche dove WebCodecs non supporta `alpha: 'keep'` in modo nativo (Chromium oggi). Il pulsante "WebM con alpha" appare solo con l'opzione attiva e si abilita dopo una verifica nativa di VP9/VP8 (`VideoEncoder.isConfigSupported`, senza scaricare il chunk); se non e supportato resta disabilitato con la spiegazione visibile. Solo video: l'audio resta nel percorso MP4.
   - GIF: trasparenza a 1 bit; quantizzazione a 127 colori + 1 indice trasparente riservato, pixel con alpha < 50% su quell'indice, smaltimento "ripristina sfondo" tra i frame (gifenc).
   - MP4/H.264: nessun canale alpha, pulsante disabilitato con spiegazione.
   - TXT e ANSI: nessuno sfondo da togliere.
6. **API di automazione 5.6.0**: `capturePng(options?)` e `captureSvg(options?)` accettano `{ transparent: true }` (anche via `postMessage` e relay come primo argomento). Qualsiasi altro valore e ignorato: senza opzione il comportamento e quello di prima. Allowlist invariata (18 metodi).

## Alternative scartate

- **Canvas con `alpha: true`**: cambierebbe la composizione della pagina e il comportamento live per tutti, e i frame opachi non sarebbero piu identici.
- **Uniform `u_transparent` nello shader esistente**: cambia il sorgente e la sequenza di uniform del pass opaco (snapshot e golden da rigenerare) e lascia uno stato residuo nel programma dopo un export trasparente.
- **Chroma key sul nero dopo il readback**: i glifi scuri e le palette che usano il nero diventerebbero trasparenti; la copertura del glifo si perde.
- **Alpha solo dalla luminanza (max canale) anche per i glifi**: semplice e fedele sul nero, ma un glifo di colore scuro diventerebbe semitrasparente su sfondi chiari.

## Trade-off

- Durante un export trasparente il canvas visibile non si aggiorna (il pass master va nel target RGBA8); riparte alla fine. La barra di avanzamento resta.
- Un readback per frame (`readPixels` + `putImageData`): piu lento dell'export opaco su risoluzioni alte; accettabile per export offline.
- I colori de-premoltiplicati di pixel quasi trasparenti hanno meno precisione (8 bit); la GIF a 1 bit mostra i bordi del glow come pixel pieni.
- `vendor-media` cresce di poco (`WebMOutputFormat`), resta caricato su richiesta (ADR-009).
- I pixel effettivi dello shader alpha sono verificati solo dall'E2E (SwiftShader); i test unitari verificano cosa il motore chiede alla GPU (TD-023).

## Criterio di falsificazione

Rivedere se gli utenti trovano l'alone di bloom troppo opaco o troppo debole sugli sfondi chiari (cambiare la funzione di luce, es. luminanza invece del massimo), se serve la trasparenza anche nel registratore live, o se un browser comune non supporta VP8/VP9 con alpha (valutare APNG o WebM con alpha in software).

## Reversibilita

- **Come si annulla**: la funzione e opt-in e separata dal percorso opaco, quindi si toglie senza toccare l'output di sempre: `ASCII_POST_ALPHA_FRAG` (`shaders.ts`), programma e FBO RGBA8 e `prepareTransparentExport()` nel motore, `alphaReadback.ts`, `exportOfflineWebmAlpha`, le opzioni di GIF/SVG/PNG e il toggle "Sfondo trasparente" in `ExportModal`.
- **Costo**: **medio** (un modulo per formato e i test `AsciiWebGLEngine.alpha`, `transparent-export`). Il punto delicato e l'API 5.6.0: `capturePng/captureSvg({ transparent })` e un'aggiunta pubblica. Rimuoverla e un cambio incompatibile: prima si dichiara deprecata e si ignora l'argomento (che e gia il comportamento per valori diversi da `true`).
- **Dati e formati**: nessuno. `transparent` non e nel `.glyph` ne in `StudioConfig`: e un'opzione di esportazione. I file gia esportati restano validi.
- **Prova**: snapshot di caratterizzazione del motore e golden degli export invariati (l'ADR garantisce byte identici con l'opzione spenta).

## Collegamenti

- [Indice ADR](./README.md) · [ADR-001](./ADR-001-webgl2-con-fallback-webgl1.md) · [ADR-003](./ADR-003-mediabunny-mpl2-per-mp4-webcodecs.md) · [ADR-009](./ADR-009-encoder-export-caricati-su-richiesta.md) · [Automation API](../AUTOMATION_API.md) · [TECHNICAL_DEBT_LEDGER.md](../../TECHNICAL_DEBT_LEDGER.md)
