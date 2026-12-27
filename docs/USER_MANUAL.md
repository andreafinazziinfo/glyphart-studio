# Manuale Utente — GlyphArt Studio v6.0

> English edition: [USER_MANUAL.en.md](./USER_MANUAL.en.md). Indice di tutta la documentazione: [docs/README.md](./README.md).

Benvenuto nel manuale completo di **GlyphArt Studio v6.0**, lo studio creativo **100% client-side** con accelerazione GPU (**WebGL2 HDR** con fallback automatico WebGL1) per creare animazioni **ASCII HD 64, Halftone, Pixel, Atkinson e Braille**, sculture 3D con Draco locale, ombre morbide e Gizmo XYZ per asse, grafi visuali modulari con meter live, animazioni ASCII frame-by-frame con onion-skin bicolore, shader GLSL con `@slider` uniform live a 0 ms, Timeline a tracce indipendenti con curve Cubic Bézier trascinabili, autosave anti-crash IndexedDB, pannello opzionale **AI Copilot & Live MCP Relay**, ed export broadcast con **FFT Audio Offline sincronizzato**.

> **Nota sulla privacy e sulle prestazioni:** Tutto il rendering 3D, l'analisi audio FFT 2048, la computer vision della webcam, l'autosave IndexedDB e la codifica MP4/GIF/ZIP avvengono **interamente in locale sul tuo dispositivo**. Nessun tuo file viene caricato su server esterni e non c'è telemetria. Le uniche chiamate di rete avvengono solo su tua azione: il download di un modello dal catalogo `.glb` remoto (o da un URL che inserisci) e l'AI Copilot BYOK opzionale (endpoint OpenAI-compatibile o Ollama locale), che invia il prompt solo quando premi invio. Il motore Copilot offline non richiede API key né rete.

---

## Indice

1. [Panoramica dell'Interfaccia, Drag & Drop Globale, AI Copilot & Autosave IndexedDB](#1-panoramica-dellinterfaccia-drag--drop-globale-ai-copilot--autosave-indexeddb)
2. [I 4 Workspace Creativi](#2-i-4-workspace-creativi)
3. [Motore GPU, 12 Stili di Rendering, N-Layer Stack 5× e Seamless Loop](#3-motore-gpu-12-stili-di-rendering-n-layer-stack-5-e-seamless-loop)
4. [Creare Animali, Oggetti, Personaggi e Loghi 3D (Libreria Asset `[A]`)](#4-creare-animali-oggetti-personaggi-e-loghi-3d-libreria-asset-a)
5. [Galleria 60 Template con Anteprime Live `[T]`](#5-galleria-60-template-con-anteprime-live-t)
6. [Audio FFT 2048, Auto-BPM, WebMIDI Live VJ & Webcam Silhouette / 3D MoCap](#6-audio-fft-2048-auto-bpm-webmidi-live-vj--webcam-silhouette--3d-mocap)
7. [Timeline a Tracce Indipendenti, Curve Cubic Bézier & Preset](#7-timeline-a-tracce-indipendenti-curve-cubic-bézier--preset)
8. [Export Center & Formato Progetto `.glyph`](#8-export-center--formato-progetto-glyph)
9. [Tabella Completa Scorciatoie da Tastiera & Troubleshooting Rapido](#9-tabella-completa-scorciatoie-da-tastiera--troubleshooting-rapido)
10. [Accessibilità (tastiera, screen reader, movimento ridotto, alto contrasto)](#10-accessibilità-tastiera-screen-reader-movimento-ridotto-alto-contrasto)

---

## 1. Panoramica dell'Interfaccia, Drag & Drop Globale, AI Copilot & Autosave IndexedDB

### Struttura dello Studio
L'interfaccia di **GlyphArt Studio** è organizzata in 5 aree ergonomiche:

- **Top Toolbar (Barra superiore):**
  - Selettore dei **4 Workspace** (`3D Studio`, `Node Graph`, `Paint Pro`, `GLSL Lab`).
  - Accesso rapido a **Libreria Asset 3D (`[A]`)**, **60 Template (`[T]`)**, **Command Palette (`Cmd/Ctrl + K`)** e pannello opzionale **AI Copilot**.
  - Controlli **Undo / Redo**, **Zen Mode (`[H]`)**, salvataggio rapido progetto **`.glyph` (`Cmd/Ctrl + S`)** e pulsante **Export Center (`Cmd/Ctrl + E`)**.
- **Left Sidebar (Pannello Sinistro — Sorgenti & Input):**
  - Selezione delle **12 Scene GPU**, **3D Scene Builder** (pose, primitive, VRM/GLB), upload Media/Video/Webcam (Silhouette & 3D MoCap), **Audio FFT 2048 / Auto-BPM** e **WebMIDI Live VJ**.
- **Viewport Centrale 60 FPS:**
  - Canvas GPU interattivo: trascina per orbitare la telecamera 3D a 360°, doppio clic per resettare l'orbita.
  - HUD di telemetria in basso a sinistra (FPS, ms/frame, passaggi GPU, risoluzione, stima VRAM, **stima del costo per frame** con fascia LEGGERA / MEDIA / PESANTE e la voce che pesa di piu; se gli FPS reali scendono molto sotto la stima compare "piu lento della stima") e selettore **Gizmo 3D visuale per asse (X/Y/Z)** in alto quando sono presenti oggetti 3D personalizzati.
  - Modalità **Split-View Prima/Dopo** per confrontare in diretta la scena originale e il rendering ASCII/VFX.
- **Right Inspector (Pannello Destro — 4 Schede, più Progetto):**
  - **Scene:** velocità, intensità, scala, testo cinetico, **Seamless Loop Armonico**, **N-Layer Stack 5×** e modificatori UV no-code.
  - **ASCII / Stile:** i 12 Stili GPU, dimensione cella, 8 rampe + rampa personalizzata, 4 font + **font custom `.ttf/.otf/.woff/.woff2`**, Sobel Edge, Bayer Dithering, Inverti, ANSI Dual-Color BG, Temporal Anti-Flicker.
  - **Color:** Palette a 4 stop (6 preset + picker personalizzati), modalità `Palette` vs `Colore Sorgente`, contrasto, luminosità.
  - **FX:** Glow, **Unreal Bloom**, **Motion Trails**, **RGB Split**, **ASCII Glitch**, **Particelle 3D GPU**, CRT Scanlines, Vignette e routing audio.
  - **Progetto:** scheda aggiuntiva per i progetti multi-scena (vedi [Progetti multi-scena e variabili](#progetti-multi-scena-e-variabili-ispettore--progetto-formato-glyph-v7)).
  - *Suggerimento Pro:* Fai **doppio clic sul nome di qualsiasi slider** nell'Inspector per ripristinarlo al valore predefinito (`↺ 2×`).
- **Timeline a Tracce Indipendenti (Pannello Inferiore):**
  - Timeline espandibile con tracce indipendenti (`Camera`, `Motion`, `VFX`, `Palette`), keyframe trascinabili, editor di curve **Cubic Bézier**, spettro audio e libreria preset locali.

### Drag & Drop Globale
Puoi trascinare un file **ovunque** sopra la finestra dell'applicazione; GlyphArt Studio riconosce automaticamente il formato e lo carica nella modalità corretta:

| Estensioni supportate | Comportamento automatico |
| :--- | :--- |
| `.glyph`, `.json` | Ripristina l'intero progetto (configurazione, N-Layer, oggetti 3D, Timeline, Paint Pro, Node Graph) oppure un preset JSON legacy |
| `.svg` | Estrude immediatamente il tracciato vettoriale in un **oggetto 3D (`svg3d`)** nella scena `3D Builder (VRM/GLB)` |
| `.glb`, `.gltf`, `.vrm`, `.obj` | Carica il modello 3D con decoder DRACO locale & Meshopt, PBR IBL, ombre morbide e clip animate / VRM Lip-Sync |
| `.ttf`, `.otf`, `.woff`, `.woff2` | Registra il font personalizzato e rigenera in diretta l'atlante glifi 64-livelli |
| `.mp3`, `.wav`, `.ogg`, `.flac`, `.m4a` | Attiva il motore **Audio FFT 2048** e avvia la riproduzione della traccia audio (con baking FFT offline negli export) |
| `.png`, `.jpg`, `.jpeg`, `.webp`, `.gif`, `.mp4`, `.webm` | Imposta la scena su `Video / Foto / Cam` e converte il media in ASCII/Halftone/Braille in tempo reale |

### Command Palette (`Cmd/Ctrl + K`)
Premi **`Cmd + K`** (macOS) o **`Ctrl + K`** (Windows/Linux) in qualsiasi momento — anche da Paint Pro o GLSL Lab — per cercare con le frecce e attivare istantaneamente qualsiasi comando: cambio workspace, apertura Libreria Asset, Galleria 60 Template, Export Center, salvataggio `.glyph`, switch tra stili di rendering, scene, Zen Mode e azioni rapide.

### Lingua dell'interfaccia (italiano / inglese)
L'interfaccia è disponibile in **italiano** e **inglese**. Al primo avvio la lingua segue il browser (browser in italiano → italiano, tutti gli altri → inglese). Per cambiarla:
- usa il selettore **Lingua** nella barra superiore (icona con le lettere, a destra accanto a Esporta);
- su schermi stretti apri il menu **Altre azioni** (`…`) e scegli **Passa all'inglese (English)**;
- oppure apri la **Command Palette** e cerca `lingua` / `language`.

La scelta è salvata nel browser e viene ricordata ai caricamenti successivi; cambia anche la lingua del documento per gli screen reader e il formato di numeri e date. Progetti `.glyph`, export e API di automazione non dipendono dalla lingua. Il Copilot offline capisce comandi in italiano e in inglese in entrambe le lingue. I nomi già salvati (livelli di Paint, lavori della galleria) restano nella lingua in cui sono stati creati.

### Pannello Opzionale `AI Copilot` & Live MCP Relay
Clicca il pulsante **`AI Copilot`** nella toolbar superiore per aprire il cassetto AI completamente opzionale (chiuso di default, zero telemetria):
- **Motore Offline Zero-Key (IT/EN):** scrivi richieste in linguaggio naturale (es. *"lupo 3D stile braille con bloom alto e loop 6s"*) per configurare scene, sculture, palette e VFX istantaneamente senza alcuna API key.
- **Modalità BYOK / Ollama Locale:** collega facoltativamente un endpoint OpenAI-compatibile (locale come Ollama/LM Studio oppure la tua API key, tenuta solo in memoria e mai salvata: va reinserita dopo ogni ricaricamento) per regia creativa assistita. Le azioni restituite dal modello sono filtrate dall'allowlist di 28 metodi di `window.__GLYPHART__`.
- **Connessione 1-Click al Live MCP Relay (`ws://127.0.0.1:4179`):** avvia `npm run mcp:relay` dal terminale, incolla il token stampato e connetti, per permettere ad agenti esterni (**Claude Desktop, Cursor, Windsurf, Antigravity**) di guidare dal vivo questa scheda browser tramite `@glyphart/mcp-bridge`. Gli agenti possono anche chiedere export video (MP4, WebM con alpha, sequenza PNG) con lo strumento `live_studio_export`: la viewport si ferma durante l'export, un export alla volta. Vedi il [riferimento dell'API di automazione](./AUTOMATION_API.md).

### Autosave Anti-Crash IndexedDB
GlyphArt Studio salva automaticamente in locale su **IndexedDB** uno snapshot periodico della sessione corrente (`StudioConfig`, oggetti 3D, keyframe della Timeline, frame di Paint Pro e Node Graph). In caso di chiusura accidentale del browser, crash della scheda o riavvio del sistema, al successivo caricamento compare un banner di **ripristino in 1 clic** per recuperare l'ultimo lavoro senza perdere modifiche.

---

## 2. I 4 Workspace Creativi

Puoi passare rapidamente da un workspace all'altro tramite la barra superiore oppure con i tasti **`1`**, **`2`**, **`3`**, **`4`** (attivi in modalità Studio e Node Graph).

### 2.1 3D Studio (`[1]`)
È il cuore operativo di **GlyphArt Studio**. Combina le **12 Scene GPU** con il compositore N-Layer e il 3D Scene Builder:

| ID Scena | Nome | Descrizione |
| :--- | :--- | :--- |
| `humanoid_3d` | **Humanoid 3D ASCII** | Figura umanoide SDF raymarched con 5 pose, anelli orbitali e rotazione 360° |
| `model_3d` | **3D Builder (VRM/GLB)** | Motore Three.js con 16 sculture offline, `SVG → 3D`, primitive, `.vrm`/`.glb`/`.gltf`/`.obj` e PBR IBL |
| `ribbons` | **Liquid Ribbons 3D** | Nastri sinusoidali 3D con riflessi Fresnel e luci speculari |
| `sdf_torus` | **Raymarched SDF 3D** | Scultura Torus Knot & Metaballs in raymarching volumetrico |
| `fluid_swirl` | **Fluid Swirl GPU** | Simulazione fluida interattiva ping-pong FBO reattiva al cursore e all'audio |
| `curl_aurora` | **Curl Aurora Plasma** | Plasma domain-warped FBM con bande sinuose stile aurora boreale |
| `topo_waves` | **Topographic Ridge** | Curve di livello 3D animate con creste luminose ad alto contrasto |
| `kinetic_text` | **Kinetic Text ASCII** | Trasforma qualsiasi parola o brand in un'onda tipografica ASCII animata |
| `media_upload` | **Video / Foto / Cam** | Conversione GPU in tempo reale per immagini, video (con barra di scrub) o Webcam live |
| `fire_embers` | **Fire & Embers** | Fiamme FBM domain-warped con gradiente corpo nero, scintille ascendenti e vento reattivo |
| `water_caustics` | **Water & Caustics** | Caustiche subacquee Voronoi animate con riflessi Fresnel e onde interattive |
| `wind_flow` | **Wind Flow-Field** | Campo vettoriale curl-noise con nastri fluidi, scia vorticosa e pulviscolo luminoso |

### 2.2 Visual Node Graph + Nodi LFO (`[2]`)
Un editor a nodi visuale basato su `@xyflow/react` affiancato all'anteprima live a 60 FPS:

1. **Pipeline Principale a 6 Stadi:**
   `Source` → `Geometry Warp` → `Audio FFT Router` → `Pro VFX Stack` → `ASCII Engine HD` → `Color & Output`.
2. **Bypass Istantaneo:** Clicca l'interruttore di alimentazione su *Geometry Warp*, *Audio FFT Router* o *Pro VFX Stack* (oppure scollega i cavi) per disattivare e riattivare lo stadio dal vivo.
3. **Nodi LFO Modulari (fino a 3 contemporanei):**
   - Aggiungi fino a **3 oscillatori LFO** indipendenti per animare automaticamente qualsiasi parametro senza usare keyframe.
   - **4 Forme d'onda:** `Sine`, `Triangle`, `Saw`, `Square`.
   - **Controlli:** Frequenza (`Hz`), Ampiezza (`Amp`), interruttore `Enabled` e selettore **Target** tra 7 parametri: `Bloom`, `Glitch`, `RGB Split`, `Wave Warp`, `Scale`, `Intensity`, `Kaleidoscope`.
   - Lo stato di nodi, posizioni e collegamenti viene salvato automaticamente nel file progetto `.glyph`.

### 2.3 ASCII Paint Pro Animator (`[3]`)
Un vero studio di animazione ASCII multi-frame e **multi-layer** con anteprima in tempo reale:

- **Preset Griglia & Zoom:** Scegli tra `40×20`, `60×30` (default), `80×24` e `100×40` (i progetti possono arrivare a `120×60`); zoom viewport da `75%` a `150%`.
- **Multi-Layer per ogni Frame:** Crea, riordina, rinomina, nascondi/mostra e regola l'opacità dei livelli di disegno all'interno di ciascun fotogramma.
- **Colore Doppio FG + BG:** Dipingi sia il colore del carattere (**Foreground**) sia il colore di sfondo della singola cella (**Background**, oppure trasparente) usando la palette dello studio o colori liberi.
- **9 Strumenti con Scorciatoie Dedicate:**
  - **`B` Brush** (Pennello caratteri)
  - **`X` Smart Box-Draw:** disegna automaticamente cornici, griglie, incroci e diagrammi HUD collegando i caratteri adiacenti con una bitmask a 4 direzioni in stile **Single (`┌─┐│└┘├┤┬┴┼`)** o **Double (`╔═╗║╚╝╠╣╦╩╬`)**!
  - **`L` Line**, **`R` Rect**, **`C` Circle**, **`G` Flood Fill**, **`I` Color/Char Picker**, **`T` Text** (scrittura diretta da tastiera sul canvas), **`E` Eraser**.
- **Animazione Frame-by-Frame:** Aggiungi/duplica/copia-incolla/riordina frame, attiva **Onion-Skinning bicolore (Prev/Next)** e **Symmetry X**, scegli la velocità tra `4`, `8`, `12` e `24 FPS`.
- **Esportazione Diretta & Bridge GPU:**
  - Esporta direttamente in **Animated GIF**, **PNG Spritesheet orizzontale** (`glyphart_paint_spritesheet.png`), **ANSI 24-bit `.ans`** (`glyphart_paint.ans`), **Script Terminale Animato `.sh`** (`glyphart_paint_anim.sh`) o testo puro `.txt`.
  - **Importa** (pulsante *Importa* o trascinando il file sul canvas): **`.ans`** (ANSI art, UTF-8 o CP437, colori 16/256/TrueColor, larghezza da SAUCE), **`.xp`** (REXPaint, livelli mantenuti, sfondo magenta 255,0,255 = trasparente) e **`.txt`**. Il disegno diventa un **nuovo frame** dopo quello attivo; la griglia si ingrandisce se serve. Limiti: file 2 MiB, max 120x60 celle, 9 livelli, 1 MiB dopo la decompressione. I file fuori limite o corrotti vengono rifiutati con un messaggio. Il formato `.ans` esportato da Paint si reimporta identico.
  - Premi **"Invia al Motore GPU"** per trasferire la tua animazione disegnata a mano nella scena GPU e applicarvi *Unreal Bloom*, *Motion Trails*, *Wave Warp*, *CRT Scanlines* o *Halftone*!

### 2.4 Live GLSL Lab Pro (`[4]`)
Scrivi o incolla shader procedurali compatibili con **Shadertoy** (`void mainImage(out vec4 fragColor, in vec2 fragCoord)`) e filtrali in tempo reale attraverso l'intera pipeline ASCII/VFX:

- **Syntax Highlighting & Diagnostica Esatta:** Evidenziazione differenziata per keyword, tipi, uniform, built-in e commenti; in caso di errore di compilazione WebGL1, la riga esatta viene mappata ed evidenziata nel codice.
- **Auto-Slider Uniform Live a 0 ms (`#define ... // @slider`):**
  Scrivi una direttiva `#define` seguita dal tag `// @slider min max` e l'editor la promuove automaticamente a `uniform float` WebGL generando uno slider interattivo nel pannello live:
  ```glsl
  #define RING_FREQ 18.0 // @slider 4.0 40.0
  #define GLOW_POW  3.0  // @slider 1.0 6.0
  ```
  Muovendo lo slider, l'uniform GPU si aggiorna istantaneamente a 60 FPS senza ricompilare lo shader!
- **Uniform Disponibili & Chip Rapidi:** Clicca i pulsanti in alto per inserire `iTime`, `iResolution.xy`, `iMouse.xy`, `u_audio` (`vec3(bass, mid, treble)`), `iFrame`, `vUv` e snippet helper pronti (`+ UV Centrate`, `+ Rot 2D`, `+ Glow Ring`, `+ Mouse Offset`, `+ Neon Mix`).
- **5 Shader Starter Integrati:** *Plasma Rings*, *Cyber Tunnel Warp*, *Black Hole Accretion*, *DNA Helix Field*, *Matrix Digital Rain*.
- Premi **`Ctrl + Enter`** (o `Cmd + Enter`) per forzare la compilazione immediata; `Tab` inserisce 2 spazi.

---

## 3. Motore GPU, 12 Stili di Rendering, N-Layer Stack 5× e Seamless Loop

### I 12 Stili di Rendering GPU (`Inspector → ASCII`)
1. **ASCII HD 64 (`ascii`):** Atlante GPU 8×8 POT da 64 livelli di luminanza. Include **8 rampe integrate** (*Full ASCII 64*, *Dettagliato 16*, *Lettere & Numeri*, *Solo Simboli*, *Binary / Hex*, *Tech / Code*, *Blocchi Shade `░▒▓█`*, *Braille HD*) + **Rampa Personalizzata** (scrivi qualsiasi stringa di caratteri dal più scuro al più chiaro).
   - **Sobel Edge Detection direzionale (stile Acerola):** rileva i bordi 3D e disegna glifi orientati (`|`, `-`, `/`, `\`) lungo le silhouette.
   - **ANSI Dual-Color BG:** colora anche lo sfondo di ciascuna cella carattere come un terminale 24-bit.
   - **4 Font di sistema + Font Custom:** scegli tra *Modern Mono*, *Tech Condensed*, *Bold Geometric*, *Editorial Serif*, oppure carica un qualsiasi file **`.ttf`, `.otf`, `.woff`, `.woff2`** (o trascinalo sul viewport) per renderizzare la griglia ASCII col tuo font brand!
2. **Halftone Dots (`halftone`):** Retino circolare tipografico stile stampa CMYK / poster neon.
3. **Pixel / Mosaic (`pixel`):** Tassellatura pixel-art 8-bit ad alto impatto con micro-bevel su ogni tile.
4. **Atkinson Dither (`atkinson`):** Storico algoritmo di dithering ad alto contrasto stile Macintosh 1984.
5. **Braille Matrix (`braille_dots`):** Matrice sub-cella `2×4` a punti Braille per dettagli ultra-fini.
6. **Edge Lines (`edge`):** disegna **solo i bordi**: un filtro Sobel sulla luminanza della scena sceglie un glifo direzionale (`|`, `-`, `/`, `\`) nelle celle dove c'è un contorno e lascia vuote le altre. La sensibilità è lo slider *Soglia Contorni* (`edgeThreshold`); colore e sfondo ANSI seguono la palette. È uno stile in più: non cambia nessun file esistente. 
7. **Native GPU (`native`):** uscita GPU pulita a piena risoluzione, senza griglia di glifi. Nell'export a risoluzione dimensionata (fino a 4K) i target della scena salgono alla risoluzione piena ([ADR-017](./adr/ADR-017-stili-gpu-oltre-ascii-e-fbo-4k-su-richiesta.md)).
8. **CRT / VHS (`crt_vhs`):** fosfori RGB a griglia, curvatura a barilotto e tracking VHS.
9. **Liquid Glass (`liquid_glass`):** rifrazione lenticolare con dispersione cromatica e riflessi.
10. **Contour Ink (`contour_ink`):** contorni Sobel e curve di livello a inchiostro.
11. **Risograph (`risograph`):** stampa duotone a grana stocastica con fuori registro.
12. **Stipple Dither (`stipple_dither`):** punteggiatura organica blue-noise e retino Bayer.

### N-Layer Compositor Stack 5× con Solo (`S`)
Nella scheda **`Inspector → Scene`**, puoi sovrapporre fino a **5 livelli indipendenti** sopra la scena principale:
- Clicca **`+ Aggiungi Layer`** (fino a 5 layer).
- Per ogni layer scegli: **Scena sorgente** (es. `curl_aurora`, `kinetic_text`, `topo_waves`, `ribbons`), **Opacità (`0–100%`)**, **Scala**, **Velocità** e **Modalità di Fusione**:
  - `Normal` · `Add (Glow)` · `Screen` · `Difference` · `Luma Mask`
- Usa l'icona occhio per abilitare/disabilitare il layer, le frecce per riordinare la pila, e il pulsante **`S` (Solo)** per isolare istantaneamente un singolo layer e controllarne la resa senza alterare lo stato degli altri.

### Seamless Loop Armonico
Attiva **Seamless Loop** nella scheda `Scene` e imposta la durata (`2s – 16s`): il motore sincronizza la fase temporale su un ciclo matematicamente chiuso, eliminando qualsiasi scatto o salto tra l'ultimo e il primo fotogramma nei tuoi export **GIF**, **MP4** e `<glyph-embed>`.

### Animazione di comparsa del testo (`Kinetic Text`)
Con la scena `kinetic_text` il riquadro **Testo Animato** ha un menu **Animazione di comparsa** con 13 preset: **Macchina da scrivere**, **Macchina da scrivere con cursore**, **Scramble**, **Decodifica**, **Rimescolamento**, **Onda**, **Cascata**, **Scorrimento**, **Pioggia**, **Dissolvenza per glifo**, **Neon che si accende**, **Zoom pop** e **Glitch**. Scelto un preset compaiono **Durata** (`0,2–10 s`), **Seme** (stesso seme = stessa animazione, sempre) e **Ripeti** (ricomincia dopo una pausa di 1 s sul testo finale). Alla fine il testo resta quello che hai scritto.
- Vale anche per il testo usato in un **layer** della scena `kinetic_text`.
- **Export**: MP4, GIF, sequenza PNG, WebM con alfa, ANSI e wallpaper partono dall'inizio dell'animazione al primo fotogramma e usano lo stesso calcolo dell'anteprima, quindi due export della stessa configurazione danno fotogrammi identici. Gli export ignorano di proposito "Riduci movimento": non devono dipendere dal computer che li produce.
- **Movimento ridotto**: con "Riduci movimento" attivo nel sistema l'anteprima mostra subito il testo finale, senza animazione.
- Senza preset (il valore di default) il testo è statico, come prima. Il campo è opzionale nei file `.glyph` (`kineticReveal`, `kineticRevealDuration`, `kineticRevealSeed`, `kineticRevealLoop`). L'embed `@glyphart/player` non supporta ancora questa animazione (vedi ledger).

### Immagini con profondità e parallasse (`Video / Foto / Cam`)
Con la scena `media_upload` e **un'immagine** caricata (non video, webcam o frame Paint) compare il riquadro **Profondità dell'immagine**. Porta **Intensità parallasse** oltre 0: le parti vicine e quelle lontane si spostano in modo diverso, di poco (al massimo il 2,5 % della larghezza), e l'ASCII segue.
- **Mappa di profondità**: *Carica mappa di profondità* accetta un'immagine in scala di grigi con le **stesse proporzioni** della foto (bianco = vicino; qualsiasi risoluzione). Se le proporzioni non coincidono viene rifiutata con un avviso. *Inverti profondità* scambia vicino e lontano, utile se la tua mappa usa la convenzione opposta.
- **Senza mappa** si usa una stima integrata (luminanza, posizione nel fotogramma e bordi). È un'euristica semplice, non un modello: funziona bene su foto con un soggetto chiaro in primo piano, meno su scene piatte. Un modello di stima vero (opzionale) è descritto in ADR-026 e nel ledger.
- **Movimento**: *Oscillazione lenta* (orologio) o *Segue il puntatore*. Con "Riduci movimento" attivo l'immagine resta piatta.
- **Export**: MP4, GIF, PNG, WebM con alfa, ANSI e wallpaper usano lo stesso calcolo con l'orologio dell'export, quindi due export identici danno fotogrammi identici (con *Segue il puntatore* l'export usa la posizione centrale).
- Il campo è opzionale nei file `.glyph` (`depthParallax`, `depthMotion`, `depthInvert`); l'immagine e la mappa **non** vengono salvate nel file, come per ogni altro media: dopo la riapertura ricaricale. L'embed `@glyphart/player` non supporta ancora la parallasse (vedi ledger).

### Modificatori UV No-Code & Stack Pro VFX
- **Geometria UV (`Scene`):** `Wave Warp`, `Kaleidoscope (2..12×)`, `Twist (-2..+2)`, `Mirror X` e `Mirror Y` — applicabili a qualunque scena, modello 3D, video o shader GLSL.
- **Pro VFX Multi-Pass (`FX`):**
  - **Unreal Bloom:** doppio passaggio Gaussiano separabile (orizzontale + verticale) su FBO HDR.
  - **Motion Trails & Temporal Anti-Flicker:** scie luminose ping-pong e smorzamento dello sfarfallio sui glifi.
  - **RGB Split (Aberrazione Cromatica)**, **ASCII Glitch (Row-Tear)**, **GPU 3D Particle Field**, **4×4 Bayer Dithering**, **CRT Scanlines** e **Vignette**.

---

## 4. Creare Animali, Oggetti, Personaggi e Loghi 3D (Libreria Asset `[A]`)

Premi **`A`** (o clicca **Asset 3D** nella toolbar) per aprire la **Libreria Asset 3D**, divisa in 3 schede immediate:

### Scheda 1 — 16 Sculture 3D Procedurali Offline (Zero Download)
Tutte le 16 sculture sono generate proceduralmente in Three.js, animate a 60 FPS e disponibili anche offline:

| Categoria | Sculture Incluse |
| :--- | :--- |
| **Animali (5)** | **Lupo Low-Poly** (`wolf_lowpoly`), **Farfalla Alata** (`butterfly_wings`), **Medusa Bioluminescente** (`jellyfish_bio`), **Squalo Meccanico** (`shark_mech`), **Drago Orientale** (`dragon_coil`) |
| **Sci-Fi (5)** | **Umanoide Cyber** (`cyber_humanoid`), **Teschio Cyber** (`cyber_skull`), **Razzo Spaziale** (`space_rocket`), **Occhio Bionico** (`cyber_eye`), **Drone Meccanico** (`mech_drone`) |
| **Natura (3)** | **Albero Bonsai** (`bonsai_tree`), **Pianeta Saturno** (`saturn_planet`), **Cristallo Fluttuante** (`floating_crystal`) |
| **Arte & Simboli (3)** | **Busto Classico** (`ancient_bust`), **Cuore Pulsante** (`pulsing_heart`), **Doppia Elica DNA** (`dna_helix`) |

### Scheda 2 — Convertitore `SVG → 3D Estruso` (Loghi, Icone & Emblemi)
Trasforma qualsiasi grafica vettoriale piatta in una mesh 3D rotante con bisellatura e luci PBR:
- **16 Icone Vettoriali Pronte:** *Lupo, Aquila, Drago, Farfalla, Teschio, Fulmine, Stella, Cuore, Corona, Razzo, Gatto, Civetta, Cristallo, Chitarra, Scudo, Atomo*.
- **Carica il tuo Logo `.svg`:** Clicca **Carica file `.svg`**, trascina un `.svg` sul viewport oppure incolla direttamente il codice `<svg>...</svg>` nel pannello.
- Una volta aggiunto alla scena, regola **Profondità di estrusione**, **Roughness**, **Metalness**, **Wireframe**, **Colore Emissivo** e **Auto-Spin** nel 3D Scene Builder.

### Scheda 3 — 12 Modelli `.glb`/`.gltf` Online + URL & Fonti Esterne
- **12 Modelli Khronos pronti in 1 clic** (inclusi modelli riggati con animazioni scheletriche):
  - *Animali:* `Fox (Animated)`, `Duck`, `Barramundi Fish`, `Suzanne`
  - *Personaggi:* `BrainStem (Animated)`, `CesiumMan (Animated)`
  - *Sci-Fi:* `Damaged Helmet`, `FlightHelmet`
  - *Oggetti:* `Avocado`, `Lantern`, `WaterBottle`, `BoomBox`
- **Licenze:** ogni voce del catalogo mostra la propria licenza. La maggior parte è CC0, ma non tutte (ad esempio Damaged Helmet è CC BY-NC e Duck è sotto licenza SCEA): verificala prima di un uso commerciale.
- **Caricamento da URL Remoto:** Incolla qualsiasi link diretto HTTPS verso un file `.glb`, `.gltf`, `.vrm` o `.obj` (con supporto CORS).
- **Siti CC0 consigliati (link diretti nella modale):** **Quaternius (CC0)**, **Kenney Assets (CC0)**, **Poly Haven (CC0)** e **Three D Scans** — scarica un `.glb` e trascinalo direttamente su **GlyphArt Studio**!

### 3D Scene Builder & Gizmo 3D Per Asse (X/Y/Z)
Quando selezioni la scena **`3D Builder (VRM/GLB)`** (`model_3d`), nella sidebar sinistra appare il pannello **3D Scene Builder**:
- **Motore PBR & VRM Pro:**
  - **PBR Environment (`RoomEnvironment` IBL + ACES Filmic + `PCFShadowMap` con `shadow.radius`):** riflessi metallici realistici ad alta gamma dinamica e ombre morbide in tempo reale.
  - **Decoder DRACO Locale & Meshopt:** carica modelli `.glb` compressi 100% offline senza dipendere da CDN esterni.
  - **Selettore Clip Animate:** cambia animazione (es. *Survey / Walk / Run* sulla volpe o sugli avatar riggati).
  - **VRM Audio Lip-Sync + Auto-Blink:** con avatar `.vrm` (`@pixiv/three-vrm`), la bocca si muove automaticamente al ritmo del microfono o della traccia audio, con battito naturale delle palpebre.
- **Pose Umanoide & Primitive:** 5 pose rapide (`Idle`, `Levitate`, `T-Pose`, `Wave`, `Meditate`), slider ossa (`Head Yaw`, `Arms Raise`, `Torso Twist`, `Camera FOV`, `Light Angle`, `Depth Fog`) e spawner per 7 primitive (`Sphere`, `Capsule`, `Torus`, `Box`, `Octahedron`, `Ring`, `Testo 3D`) + `SVG 3D`.
- **Gizmo 3D Per Asse nel Viewport:**
  Quando aggiungi almeno un oggetto 3D personalizzato (primitiva, Testo 3D o SVG 3D), in alto al centro del viewport compare la barra del **Gizmo 3D** con assi raycastati **X (rosso) / Y (verde) / Z (blu)**:
  - **`Orbit`** — ruota la telecamera attorno alla scena.
  - **`Move` (`translate`)** — trascina l'oggetto selezionato lungo il singolo asse o nello spazio 3D.
  - **`Rotate` (`rotate`)** — ruota l'oggetto direttamente col mouse sul viewport.
  - **`Scale` (`scale`)** — ridimensiona l'oggetto interattivamente.

---

## 5. Galleria 60 Template con Anteprime Live `[T]`

Premi **`T`** (o clicca **Template** nella barra superiore) per aprire la galleria con **60 configurazioni professionali**, ciascuna dotata di **anteprima animata live** per valutare stile, palette e movimento prima ancora di cliccare:

| Categoria | Numero Template | Ideale per |
| :--- | :---: | :--- |
| **SaaS Hero** | 8 | Sfondi hero moderni, grid editoriali, monolith e aurora |
| **Cyber Humanoid** | 8 | Avatar 3D, ologrammi AI, glitch sentinel, noir dither |
| **Animali & Natura** | 8 | Lupo alfa, farfalla neon, medusa abissale, drago, bonsai |
| **Oggetti & Sci-Fi** | 8 | Teschio cyber, Saturno orbitale, DNA, razzo, drone, cristallo |
| **Audio & VFX** | 7 | Caleidoscopi club, warp tunnel GLSL, buco nero, rave audio-reattivi |
| **Retro CRT** | 7 | Macintosh 1984 Atkinson, Matrix mainframe, VT100 ambra, C64 Braille |
| **3D Showcase** | 7 | Busto classico vaporwave, torus cromato, stage VRM/GLB |
| **Typography** | 7 | Brand wave cinetici, poster editoriali, titoli glitch 404 |

Usa la **barra di ricerca** o i **filtri per categoria** e clicca su una card per applicare immediatamente scena, stile, palette, N-Layer e VFX.

### 5.1 Galleria personale con remix `[G]`

Premi **`G`** (pulsante **Galleria** nella barra superiore, o Command Palette → "Apri Galleria") per aprire la galleria locale. I lavori restano **solo su questo dispositivo** (IndexedDB del browser): nulla viene inviato in rete.

- **I miei lavori → "Salva nella galleria"**: salva il progetto corrente (scena, timeline, oggetti 3D, Paint, nodi) con una miniatura del viewport. Ogni salvataggio crea un lavoro nuovo (max 60 lavori, max 8 MB l'uno). Se lo spazio del browser e esaurito compare un messaggio: elimina qualche lavoro o esporta i `.glyph` che non ti servono.
- **In evidenza**: i 60 template integrati, con miniatura statica generata solo quando la card entra nella vista. **Apri** applica il template al progetto corrente (come la galleria `T`); **Remix** carica una copia come nuovo progetto senza titolo.
- **Remix**: carica il lavoro come **nuovo progetto senza titolo** e ne conserva l'origine (`remixOf` nel file `.glyph`: sorgente, id e nome dell'originale). Quando poi salvi, il nome proposto e "Remix di ...", e la card mostra "Remix di ...".
- **Azioni per ogni lavoro**: Apri, Remix, Duplica, Rinomina, Elimina (con conferma), Esporta `.glyph`, Copia link.
- **Copia link**: usa lo stesso link `#preset=` dell'Export Center, quindi contiene **solo l'aspetto** (configurazione), non timeline, oggetti 3D, Paint e nodi: per quelli esporta il `.glyph`. Se il progetto e troppo grande per un link (64 KB) viene proposto il file.
- **Tastiera**: `Tab` scorre i pulsanti; sul pulsante **Apri** di una card le **frecce**, `Home` e `Fine` passano alla card successiva/precedente. `Esc` chiude e riporta il focus sul pulsante Galleria.

I file `.glyph` salvati prima della galleria si aprono come sempre: `remixOf` e un campo opzionale.

#### 5.1.1 Galleria della community (pubblicare e remixare lavori altrui)

La scheda **Community** mostra i lavori pubblicati nel repository pubblico della galleria su GitHub (`andreafinazziinfo/glyphart-gallery`) e approvati dal proprietario. Non c'e un server dello Studio: la galleria e un insieme di file statici su GitHub.

- **Nessuna rete finche non apri la scheda**: la galleria locale resta offline; l'elenco viene scaricato solo quando clicchi **Community** (pulsante **Riprova** in caso di errore). Se il repository non esiste ancora compare "La galleria della community non e ancora disponibile".
- **Apri / Remix**: il lavoro viene scaricato (max 2 MB, 10 secondi) e aperto come qualsiasi file non fidato: validato come un `.glyph`, con gli stessi limiti e la stessa pulizia. **Uno shader GLSL personalizzato non viene mai attivato**: compare il banner "Shader GLSL dal link non attivato" e lo attivi tu solo se ti fidi. **Remix** conserva l'origine (`remixOf`) come per i lavori locali.
- **Sorgente**: apre su GitHub il file `.glyph` del lavoro, per vedere cosa contiene prima di aprirlo.
- **Pubblica** (in alto, per il progetto corrente, o sulla card di un tuo lavoro): scegli il nome e premi **Apri su GitHub**. Si apre la pagina "nuovo file" del repository della galleria con il `.glyph` gia compilato: con il tuo account GitHub confermi il commit e GitHub crea un fork e una **pull request**; il proprietario la rivede e la pubblica. Se il lavoro e troppo grande per un link (piu di ~8 KB), il `.glyph` viene scaricato e si apre la pagina di caricamento: trascinaci il file. Lo Studio non chiede e non conserva token o password.
- **Attenzione**: quello che pubblichi diventa pubblico (scena, timeline, 3D, Paint, nodi e shader). Pubblica solo lavori di cui hai i diritti.
- **Copia link #preset** nel dialogo di pubblicazione: alternativa senza GitHub, solo l'aspetto (max 64 KB, come "Copia link").

Formato del repository e moderazione: [docs/GALLERY.md](./GALLERY.md).

---

## 6. Audio FFT 2048, Auto-BPM, WebMIDI Live VJ & Webcam Silhouette / 3D MoCap

Tutti gli ingressi live si gestiscono dalla **Left Sidebar**:

### 6.1 Audio FFT 2048 & Auto-BPM
1. Scegli la sorgente: **Microfono Live** oppure carica un file audio (**MP3 / WAV / OGG / FLAC** — puoi anche trascinarlo sulla finestra).
2. Il motore esegue una **FFT a 2048 punti** (1024 bin calibrati sulla frequenza di campionamento) divisa in 3 bande logaritmiche:
   - **Bass:** `20 – 250 Hz`
   - **Mid:** `250 – 2.000 Hz`
   - **Treble:** `2.000 – 16.000 Hz`
3. **Auto-BPM & Tap-Tempo:** Un rilevatore di onset basato sul flusso spettrale (finestra refrattaria `240 ms`) calcola automaticamente il tempo tra **`60` e `190 BPM`** con impulso beat visivo. Puoi anche sincronizzarlo manualmente con il pulsante **Tap-Tempo**.
4. **Matrice di Routing Audio (`Inspector → FX`):** Indirizza indipendentemente `Bass`, `Mid` e `Treble` verso uno qualsiasi dei 6 target (`Intensity`, `Bloom`, `Glitch`, `RGB Split`, `Scale`, `Kaleidoscope`) e regola il **Gain**.
5. **Audio Offline negli Export:** Quando carichi un file audio, il motore estrae in modo deterministico le bande FFT 2048 per ogni singolo fotogramma durante l'export **MP4** e **GIF** e muxa la traccia audio direttamente nell'MP4!

### 6.2 WebMIDI Live VJ
Collega qualsiasi controller USB-MIDI (es. Akai APC, Novation LaunchControl, Korg nanoKONTROL, tastiere MIDI) in browser compatibili (Chrome / Edge / Brave):
1. Clicca **Connetti WebMIDI** nella sidebar sinistra (supporta anche hot-plug USB).
2. Scegli uno degli **11 parametri mappabili**: *Unreal Bloom, ASCII Glitch, RGB Split, Motion Trails, Ampiezza, Velocità, Scala/Zoom, Dimensione Glifi, Wave Warp, Caleidoscopio, Opacità Layer 2*.
3. Premi **MIDI Learn** e muovi un potenziometro/fader (**Control Change CC**) oppure premi un pad/tasto (**Note On** con risposta alla velocity): il mapping viene salvato istantaneamente e controlla il parametro a latenza zero.

### 6.3 Webcam Silhouette & 3D MoCap
Seleziona la scena **`Video / Foto / Cam`** (o attiva la Webcam dalla sidebar sinistra) e scegli tra 3 modalità:
- **`Off` (Webcam Diretta):** Converte l'intera inquadratura webcam in ASCII / Halftone / Braille live.
- **`Silhouette` (Scontorno Adattivo):** Isola la tua sagoma dallo sfondo senza green screen! Premi **Ricalibra Sfondo** lasciando libera l'inquadratura per 10 frame e regola lo slider **Sensibilità**.
- **`MoCap 3D` (Pose Tracking):** Traccia in tempo reale testa, torso e braccia usando un filtro adattivo **One-Euro** (movimenti fluidi e privi di tremolio) e trasferisce `headYaw`, `armsRaise` e `torsoTwist` direttamente all'**Umanoide 3D** o al tuo **avatar `.vrm`**!

---

## 7. Timeline a Tracce Indipendenti, Curve Cubic Bézier & Preset

La barra inferiore ospita la **Timeline a Tracce Indipendenti** con editor visuale di curve **Cubic Bézier** per coreografare trasformazioni nel tempo con precisione cinematografica:

1. **Durata:** Scegli tra `4s`, `8s`, `12s`, `16s`, `24s` e `30s`.
2. **Tracce Indipendenti (`trackMask`) & Keyframe (`+ Keyframe`):** Posiziona la testina su un istante temporale, scegli quali tracce includere nel keyframe (oppure tutte insieme) e salvalo. Le 4 tracce indipendenti sono:
   - **Camera (`camera`):** `orbitYaw`, `orbitPitch`
   - **Motion / Scena (`motion`):** `speed`, `intensity`, `scale`, `cellSize`, `waveWarp`, `kaleidoscope`
   - **Pro VFX (`vfx`):** `bloom`, `trails`, `glitch`, `rgbSplit`
   - **Palette 4-Stop (`palette`):** interpolazione fluida di tutti e 4 i colori hex!
3. **Trascinamento & Duplicazione:** Trascina i diamanti dei keyframe lungo la barra temporale per cambiare il timing, oppure duplicali con un clic.
4. **Curve Cubic Bézier Trascinabili + 4 Preset Easing:** Seleziona un keyframe per aprire l'editor SVG interattivo delle maniglie **`cubic-bezier(x1, y1, x2, y2)`** oppure scegli rapidamente tra **`Linear`**, **`Ease In/Out`**, **`Elastic`** e **`Spring`**.
5. **Baking Deterministico negli Export:** Quando la timeline contiene 2 o più keyframe, l'Export Center esegue automaticamente il **baking frame-by-frame** di tutte le tracce (insieme all'**Offline Audio FFT**) durante l'esportazione **MP4 H.264**, **GIF**, **PNG Sequence ZIP** e **ANSI `.sh`**.
6. **Preset Locali & Autosave IndexedDB:** Salva configurazioni preferite con nome personalizzato nella tab **Preset** della timeline (`localStorage`); intanto l'**Autosave IndexedDB** protegge automaticamente timeline, oggetti 3D e progetto da eventuali chiusure improvvise.

---

## 8. Export Center & Formato Progetto `.glyph`

Premi **`Cmd/Ctrl + E`** (o clicca **Export**) per aprire il **Broadcast Export Center**, organizzato in 7 schede (`MP4 / GIF / ZIP / PNG`, `Wallpaper`, `ANSI 24-Bit`, `<glyph-embed>`, `React`, `HTML`, `Progetto .glyph / JSON`):

### 8.1 MP4 / GIF / ZIP / PNG / SVG / TXT (`Media`)
- **Offline MP4 H.264/AVC (`mediabunny` + WebCodecs):** Rendering deterministico frame-accurate (zero frame persi, fino a 60 FPS) con **Timeline Baking**, **Offline Audio FFT Baking** e **Audio Muxing AAC/Opus** automatico se hai caricato un file audio.
- **Animated GIF (`gifenc`):** Esportazione GIF ottimizzata; attiva prima **Seamless Loop** per un ciclo infinito perfetto.
- **PNG Sequence `.zip`:** Genera un archivio PKZIP standard (CRC-32) contenente ogni fotogramma PNG numerato — pronto per importazione immediata in **After Effects**, **DaVinci Resolve**, **Premiere Pro** o **Blender**.
- **Live WebM 60 FPS:** Registratore in tempo reale del viewport (include audio live) utile anche sui browser che non supportano WebCodecs H.264.
- **Snapshot Singoli:** **HD PNG**, **SVG Vettoriale Multi-Style** (mantiene fedelmente ASCII, Halftone, Pixel, Atkinson o Braille in vettoriale; con gli altri stili l'SVG usa i glifi ASCII), e **Testo puro `.txt`**. Accanto al `.txt` c'è **Griglia di celle (`.json`)**: per ogni cella glifo, colore del testo e colore di sfondo, più dimensione della griglia, stile e hash della configurazione (formato `glyphart-cell-grid` v1; le righe di `chars` unite da `\n` sono identiche al `.txt`). Disponibile anche via API (`captureCellGridJson`, API 5.8.0) e via MCP (`live_studio_capture_cells`): vedi il [riferimento dell'API di automazione](./AUTOMATION_API.md).
- **Da riga di comando:** `npm run render -- scene.glyph -o out.webm` rende un `.glyph` in WebM con alfa, MP4 o ZIP di PNG senza aprire lo Studio (per script e CI): vedi [HEADLESS_RENDER.md](./HEADLESS_RENDER.md).
- **Export ripetibili:** gli export animati partono sempre dall'inizio dell'animazione, con la tua inquadratura e senza le scie dell'anteprima: due export uguali danno gli stessi fotogrammi. Al termine l'anteprima riprende da dov'era (solo una dissolvenza tra clip 3D ancora in corso, al massimo 0,25 s, risulta già conclusa). Fanno eccezione microfono, webcam e video caricati, che scorrono dal vivo, e la registrazione WebM dal vivo, che cattura l'anteprima in tempo reale.
- **Sfondo trasparente:** spunta la casella per esportare con lo sfondo trasparente (alpha 0), da sovrapporre a video, slide o pagine web. Vale per **PNG**, **PNG Sequence `.zip`**, **SVG** (senza sfondo; i rettangoli di sfondo cella ANSI restano), **WebM con alpha** (VP9/VP8, pulsante visibile solo con l'opzione attiva e disabilitato con spiegazione se il browser non codifica l'alpha) e **GIF** (trasparenza a 1 bit). L'**MP4 H.264** non ha un canale alpha e viene disabilitato. I glifi restano pieni (anche quelli scuri); alone del bloom e glow diventano semitrasparenti; sul nero il risultato e identico all'export normale. Durante l'export trasparente il viewport non si aggiorna (riparte alla fine). Dettagli in [ADR-011](./adr/ADR-011-export-con-sfondo-trasparente.md).

### 8.1b Wallpaper (`Wallpaper`)
- **Wallpaper Engine (`.zip`)** e **Lively Wallpaper (`.zip`)** per Windows: pacchetti pronti da importare con `index.html`, file di progetto e anteprima. Se la scena usa asset 3D o media esterni il pacchetto HTML non li incorpora: per la massima fedeltà usa l'MP4.
- **PNG statico 4K / Ultrawide:** render GPU nativo alla risoluzione scelta (*Desktop 4K* 3840×2160, *Ultrawide QHD* 3440×1440, *Super Ultrawide* 5120×1440, *Mobile FHD*, *Mobile 4K*, *Phone Lockscreen* 1290×2796).
- **MP4 mobile 9:16 in loop perfetto:** video verticale 1080×1920 con Seamless Loop armonico, per wallpaper animati Android / iOS e Reels. Dettagli in [ADR-019](./adr/ADR-019-wallpaper-studio-e-export-wallpaper-engine-lively.md).

### 8.2 Terminale ANSI 24-Bit TrueColor (`Terminal`)
- Scegli risoluzione griglia (`Cols × Rows`, default `100×40`), inclusione sfondo celle (**BG Dual-Color**), durata e FPS.
- **`.ans` (Singolo Frame):** File ANSI 24-bit TrueColor pronto per `cat file.ans` in qualsiasi terminale moderno (iTerm2, Ghostty, Kitty, Alacritty, WezTerm, Windows Terminal).
- **`.sh` (Animazione Eseguibile):** Script POSIX/Bash autonomo (`chmod +x anim.sh && ./anim.sh`) che nasconde il cursore, riproduce i frame 24-bit in loop fluido e ripristina pulitamente il terminale con `Ctrl+C`.

### 8.3 Web Embed Pro (`<glyph-embed>`, React `.jsx`, HTML Standalone)
Tutte le 3 schede generano codice **pronto per la produzione senza dipendenze esterne** (con supporto completo a 5 layer GPU), con i 3 trigger **Web Embed Pro** configurabili:
- **`Auto-Pause Offscreen`:** sospende il loop WebGL tramite `IntersectionObserver` quando il componente esce dallo schermo (zero consumo CPU/batteria).
- **`Scroll-Reactive`:** accoppia lo scorrimento della pagina alla fase e all'orbita 3D della scena.
- **`Hover Boost`:** amplifica velocità, intensità e bloom al passaggio del mouse.
- Per siti React, Next.js, Framer, Webflow, Wix o WordPress puoi anche usare il pacchetto compilato leggero **`@glyphart/player`** (`~11 kB` gzip, ESM + CJS + `.d.ts`): web component `<glyph-player>`, wrapper React (`@glyphart/player/react`), componente Framer e build `<script>` classico. Il link `#preset=` copiato dall'Export Center si incolla nell'attributo `preset` del player. Guida passo per passo: [Embed in your site](./EMBED.md); riferimento del pacchetto: [`packages/player/README.md`](../packages/player/README.md). Il pacchetto non e ancora pubblicato su npm: finche non lo e, segui la strada "subito" della guida.

### 8.4 Progetto Completo `.glyph` & Link Condivisibile (`JSON / .glyph`)
- **Salva `.glyph` (`Cmd/Ctrl + S`):** Esporta un singolo file JSON strutturato (`format: "glyphart-project"`, `version: "5.0"` — schema retrocompatibile letto da `projectCodec.ts`) contenente:
  - Intera configurazione `StudioConfig` (scena, stile, palette, VFX, shader GLSL, N-Layer Stack, scultura 3D attiva)
  - Tutti gli oggetti 3D personalizzati (primitive, Testo 3D, `SVG → 3D`)
  - Tutti i keyframe, le maschere traccia, le curve Cubic Bézier e la durata della **Timeline**
  - Tutti i frame e i layer di **ASCII Paint Pro**
  - Nodi, collegamenti e oscillatori LFO del **Visual Node Graph**
- **Carica `.glyph` / `.json`:** Dal tab JSON oppure trascinando il file `.glyph` ovunque nella finestra.
- **Copia Link Condivisibile (`#preset=...`):** Codifica la configurazione nell'hash URL per condividere una scena istantaneamente via link.
- **Attribuzione remix (`remixOf`, opzionale):** i progetti nati da un remix dalla [Galleria](#51-galleria-personale-con-remix-g) portano `{ source: "template" | "gallery" | "file", id, name }`. I file senza questo campo restano validi; i lettori piu vecchi lo ignorano.

#### Progetti multi-scena e variabili (`Ispettore → Progetto`, formato `.glyph` v7)
- **Scene**: «Aggiungi scena» crea una copia della scena aperta; ogni scena ha la sua configurazione, la sua timeline e i suoi oggetti 3D. Clicca una scena per aprirla: le modifiche di quella che lasci restano salvate nel progetto. Paint Pro e Node Graph sono condivisi da tutto il progetto. Cambiando scena la cronologia annulla/ripeti riparte da zero.
- **Riordinare le scene**: ogni scena ha i pulsanti freccia «Sposta su» / «Sposta giu», oppure premi `Alt + Freccia su` / `Alt + Freccia giu` mentre il focus è sul nome della scena. L'ordine nell'elenco è l'ordine della sequenza; la scena aperta resta aperta e ogni scena si porta dietro la propria transizione verso la successiva (quella dell'ultima scena non ha effetto). Il riordino non entra nella cronologia annulla/ripeti. Un messaggio vocale annuncia la nuova posizione.
- **Transizioni**: per ogni scena scegli come si passa alla successiva (*Taglio netto* o *Dissolvenza* da 0 a 10 s); la striscia «Sequenza» mostra la durata totale e le dissolvenze. Durante una dissolvenza la scena in arrivo resta ferma sul suo primo fotogramma, poi parte.
- **Riprodurre la sequenza**: «Riproduci la sequenza» mostra tutte le scene una dopo l'altra nell'anteprima, una volta sola. Qualsiasi modifica la ferma e l'anteprima torna alla scena aperta.
- **Esportare la sequenza**: `Esporta` → `MP4 / GIF / ZIP / PNG` → casella «Intera sequenza», poi MP4, GIF, WebM con alfa (con «Sfondo trasparente») o ZIP di PNG. Il file ha le proporzioni della scena aperta. Limiti: 10 minuti e 18.000 fotogrammi in MP4, 9.000 in WebM, 1.800 in GIF e ZIP. Un modello 3D caricato da file compare in tutte le scene 3D. Gli slider del GLSL Lab mossi ma non scritti nel codice valgono solo per la scena aperta. ANSI, wallpaper e API esportano solo la scena aperta.
- **Variabili di progetto**: numeri, colori o testi condivisi da tutte le scene (nome: lettere, cifre e `_`, max 32). In ogni scena puoi collegare una variabile a **più campi** dello stesso tipo (per esempio `bloom` e `glow`): scegli «Aggiungi un campo...» sotto la variabile e usa la **X** accanto al campo per scollegarlo. Un campo segue una sola variabile: se lo colleghi a un'altra, passa a quella (la voce dell'elenco lo indica). Cambiando il valore cambiano tutti i campi collegati di ogni scena che li usa.
- **Pubblicare una scena**: l'icona di download accanto a una scena salva solo quella scena come `.glyph` classico (v5, variabili già applicate), apribile da qualunque versione dello Studio e dalla CLI. Anche la **Galleria** salva solo la scena aperta (come `.glyph` v5): la finestra «Salva nella galleria» lo avvisa quando il progetto ha più scene. Per conservare tutto il progetto usa «Salva progetto .glyph».
- **Formato**: finché il progetto ha una sola scena e nessuna variabile, «Salva .glyph» scrive il classico v5 di sempre. Con più scene o una variabile scrive `format: "glyphart-multiscene"`, `version: "7.0"`. Uno Studio precedente rifiuta questo file con «Formato non riconosciuto» senza toccare il progetto aperto: per condividerlo con chi ha una versione vecchia, esporta le scene una per una.

---

## 9. Tabella Completa Scorciatoie da Tastiera & Troubleshooting Rapido

### Scorciatoie da Tastiera

| Scorciatoia | Contesto | Azione |
| :--- | :--- | :--- |
| **`Cmd / Ctrl + K`** | Ovunque | Apri / Chiudi **Command Palette** |
| **`Cmd / Ctrl + S`** | Ovunque | Salva file progetto completo **`.glyph`** |
| **`Cmd / Ctrl + E`** | Ovunque | Apri **Broadcast Export Center** |
| **`1`** / **`2`** / **`3`** / **`4`** | Studio & Nodes | Cambia Workspace (`1` 3D Studio, `2` Node Graph, `3` Paint Pro, `4` GLSL Lab) |
| **`A`** | Studio & Nodes | Apri / Chiudi **Libreria Asset 3D** |
| **`T`** | Studio & Nodes | Apri / Chiudi **Galleria 60 Template Live** |
| **`G`** | Studio & Nodes | Apri / Chiudi la **Galleria** personale (salva, remix, condividi) |
| **`H`** | Studio & Nodes | Attiva / Disattiva **Zen Mode** (canvas a tutto schermo) |
| **`Space`** | 3D Studio | Play / Pausa animazione |
| **`Cmd / Ctrl + Z`** | Studio / Paint | Annulla (Undo) |
| **`Cmd / Ctrl + Shift + Z`** o **`Ctrl + Y`** | Studio / Paint | Ripeti (Redo) |
| **`Alt + Freccia su / giu`** | Ispettore → Progetto, su una scena | Sposta la scena nella sequenza |
| **`Trascina Canvas`** | 3D Studio | Orbita telecamera 3D a 360° (o muovi Gizmo 3D per asse se attivo) |
| **`Doppio Clic Canvas`** | 3D Studio | Ripristina orbita telecamera 3D |
| **`Doppio Clic Etichetta Slider`** | Right Inspector | Ripristina lo slider al valore di default |
| **`B`** / **`X`** / **`L`** / **`R`** / **`C`** / **`G`** / **`I`** / **`T`** / **`E`** | Paint Pro | Seleziona strumento (Brush, Smart Box, Line, Rect, Circle, Fill, Picker, Text, Eraser) |
| **`Ctrl / Cmd + Enter`** | GLSL Lab | Compila e aggiorna lo shader immediatamente |
| **`Tab`** | GLSL Lab | Inserisce 2 spazi di indentazione |
| **`Esc`** | Modali | Chiude la finestra attiva (Template, Asset, Command Palette, Export) |

> **Nota intelligente:** Quando sei in **Paint Pro (`3`)** o **GLSL Lab (`4`)**, oppure stai scrivendo in un campo di testo, le scorciatoie a lettera singola dello Studio vengono automaticamente sospese per non interferire mai con il disegno o la scrittura di codice.

---

### Troubleshooting Rapido

| Problema | Causa comune | Soluzione rapida |
| :--- | :--- | :--- |
| **Export MP4 offline non disponibile** | Il browser corrente non espone `VideoEncoder` WebCodecs H.264/AVC (es. Firefox o contesto HTTP non sicuro). | Usa Chrome / Edge / Safari aggiornati su `https://` o `localhost`, oppure usa il registratore **WebM Live 60 FPS** o **GIF / PNG Sequence ZIP**. |
| **Modello `.glb` da URL esterno bloccato** | Il server remoto non invia header `Access-Control-Allow-Origin` (CORS). | Scarica il file `.glb` sul computer e trascinalo direttamente nel viewport (Drag & Drop locale). |
| **WebMIDI non rilevato** | WebMIDI richiede un browser Chromium (`Chrome`, `Edge`, `Brave`) e una pagina servita in HTTPS o `localhost`. | Verifica il permesso MIDI nell'icona lucchetto della barra indirizzi e ricollega il controller USB. |
| **Errore di compilazione in GLSL Lab** | Sintassi GLSL ES 3.00 (es. `texture()`, `uint`, `while`, `round()`) invece di WebGL1 GLSL ES 1.00. | Usa `texture2D()`, cicli `for` con limiti costanti, `max(x, 0.0)` dentro `pow()`, e assicurati di avere `void mainImage(out vec4 fragColor, in vec2 fragCoord)`. |
| **Silhouette Webcam imprecisa** | Lo sfondo si è spostato o la luce ambientale è cambiata. | Premi **Ricalibra Sfondo** nella sidebar sinistra allontanandoti per un istante dall'inquadratura e regola lo slider **Sensibilità**. |
| **FPS bassi con 5 Layer + Bloom + 4K** | Alto numero di passaggi FBO su GPU integrata o batteria. | Aumenta leggermente `Cell Size` (es. `10–12px`), disattiva i layer inutilizzati o usa il pulsante **Solo (`S`)** durante il lavoro. |
| **Contesto WebGL perso (`contextlost`)** | Sleep del sistema o driver GPU riavviato. | Il motore principale e il renderer 3D (three.js) ripristinano il contesto da soli. Durante la perdita il 3D resta in pausa (l'anteprima mostra l'ultimo frame valido) e gli export, il bake della timeline e le catture falliscono con l'errore `3D context lost: cannot render the 3D scene.` invece di produrre frame neri: dopo il ripristino (il motore attende fino a 3 s) riprova l'export. Se il 3D non torna (stato `failed`), ricarica la pagina e ripristina il banner di autosave, oppure salva prima con `Cmd/Ctrl + S`. |

---

## 10. Accessibilità (tastiera, screen reader, movimento ridotto, alto contrasto)

GlyphArt Studio si può usare **solo con la tastiera** e con uno screen reader. Verifiche automatiche in CI: axe-core su 21 viste e stati (baseline vuota), test E2E "solo tastiera" dei flussi principali, snapshot ARIA e preferenze di sistema. Le prove con NVDA e TalkBack reali sono ancora da fare (voce G di `LOCAL_ACTIONS.md`).

### Tastiera

| Dove | Come |
| :--- | :--- |
| Tutta l'app | `Tab` / `Maiusc + Tab` si muovono tra i controlli; il primo `Tab` mostra "Vai al contenuto principale". Gli anelli di focus sono sempre visibili. |
| Finestre (Template, Asset, Copilot, Command Palette, Export) | Il focus resta dentro la finestra, `Esc` la chiude e il focus torna al pulsante che l'ha aperta. |
| Schede (Ispettore, Export Center, Copilot) | Una sola tappa con `Tab`; `←` / `→` cambiano scheda, `Home` / `End` vanno alla prima / ultima. |
| Command Palette | Scrivi, `↑` / `↓` scorrono i risultati (il lettore legge quello attivo), `Invio` esegue. |
| Slider | `←` / `→` (o `↑` / `↓`) cambiano il valore; il lettore dice anche l'unità (es. "8px"). |
| Timeline | `Tab` sul marker di un keyframe: `Invio` lo seleziona, `←` / `→` lo spostano di 0,1 s (`Maiusc`: 1 s), `Canc` lo elimina. Il pulsante "Aggiungi keyframe" lo crea al tempo corrente. |
| Builder 3D | Seleziona l'oggetto dall'elenco con `Invio`; Pos / Rot / Scala sono slider con tastiera. |
| Paint Pro | La barra "Strumenti di disegno" è una sola tappa (`←` / `→` cambiano strumento, oppure le lettere `B X L R C G I T E`). Il canvas si raggiunge con `Tab`: **frecce** muovono il cursore (`Maiusc`: 5 celle), **`Spazio` o `Invio`** abbassano la penna (inizia il tratto, o ancora della forma) e la rialzano (conferma), `Esc` rialza la penna. Fill, Picker e Text agiscono subito su `Spazio` / `Invio`; con il cursore di testo attivo si digita direttamente. `Ctrl + Z` annulla l'intero tratto. |

### Screen reader

- Pulsanti a due stati (pannelli, stili, simmetria, griglia, zoom, mute...) espongono "premuto / non premuto"; le schede espongono "selezionata".
- **Orbita 3D da tastiera**: con `Tab` il focus arriva al canvas (anello azzurro visibile; il lettore legge nome, descrizione e le istruzioni). **Frecce** orbitano la camera (`Maiusc`: passi tripli), **`+` / `-`** oppure **`Pag su` / `Pag giù`** fanno zoom (stesso valore dello slider "Scala / Zoom 3D"), **`Home`** ripristina vista e zoom. Ogni azione viene annunciata (rotazione, inclinazione, zoom). I tasti agiscono solo con il canvas a fuoco, mai nei campi di testo, nella palette comandi o con `Ctrl` / `Alt`. Con "Riduci movimento" la vista cambia di colpo, senza l'inerzia dell'animazione.
- **Canvas 3D**: ha una descrizione sempre aggiornata (scena, stile, palette, effetti, stato dell'animazione). Il pulsante **"Descrivi la scena"** (compare col focus da tastiera, subito dopo il viewport) apre una regione con la descrizione e il **fotogramma corrente come testo ASCII** (la stessa cattura dell'export `.TXT`).
- **Annunci**: i messaggi informativi sono cortesi (`status`), gli errori (webcam, modello 3D, SVG, font, encoder, compilazione GLSL, export, import di un progetto o di un formato non supportato) sono immediati (`alert`). L'export annuncia avvio, 25 / 50 / 75 %, completamento o annullamento e mantiene il focus nella finestra.
- Lingua del documento: `lang="it"`, definita in un solo punto (`src/i18n/locale.ts`).

### Movimento ridotto e alto contrasto

- Con "Riduci movimento" attivo nel sistema operativo le animazioni dell'interfaccia sono azzerate e **il canvas parte in pausa**; resta sotto il tuo controllo (`Spazio` o il pulsante Riproduci lo avviano).
- In modalità **Contrasto elevato di Windows** (colori forzati) controlli, bordi, anello di focus, stati premuto / selezionato, slider e finestre usano i colori di sistema; le palette colore mantengono i loro colori.

### Limiti noti

- Il gizmo 3D per asse (sposta / ruota / scala di un oggetto) resta a puntatore: oggetti e pose sono regolabili con gli slider.
- Il testo ASCII del fotogramma è una descrizione "grezza": per uno screen reader il riassunto in prosa è più utile del fotogramma.
- Nessuna prova con screen reader reali è stata ancora eseguita.
