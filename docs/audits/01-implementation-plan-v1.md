# Piano Progetto: Plety ASCII Animation Hub

> [!WARNING]
> **Documento storico.** Scritto prima degli audit con evidenza eseguita ([v7](./06-audit-confirm-v7.md), [v8](./07-audit-finale-v8.md)): i voti sono auto-valutazioni non confrontabili, il prodotto si chiama ancora "GlyphForge" / "Plety" (legacy, ADR-006) e i numeri (tool MCP, test, righe) non sono quelli attuali. Si legge per la storia delle idee; lo stato attuale e in [`07-audit-finale-v8.md`](./07-audit-finale-v8.md), nel [ledger](../../TECHNICAL_DEBT_LEDGER.md) e in [LOCAL_ACTIONS.md](../../LOCAL_ACTIONS.md). Indice: [README](./README.md).

Un hub web completo e GPU-accelerato per creare, personalizzare, animare ed esportare **qualsiasi tipo di animazione ASCII** (onde sinusoidali 3D, fluidi interattivi, shader procedurali, modelli 3D, video, immagini e audio-reactive) con qualità cinematografica a 60 FPS.

---

## 1. Ricerca & Fonti di Ispirazione (Repo, Siti e Librerie)

Di seguito i migliori progetti open-source e siti di riferimento individuati, raggruppati per tecnologia e contributo utile al nostro Hub:

### A. Motori ASCII / Textmode & Creative Coding
| Progetto | Link | Cosa prendere come ispirazione |
| :--- | :--- | :--- |
| **textmode.js** | [GitHub](https://github.com/humanbydefinition/textmode.js/) · [Sito](https://code.textmode.art/) | Successore moderno di `p5.asciify`, framework-agnostic, costruito su **WebGL2 + instanced rendering + multiple render targets**. Ottimo riferimento per la gestione di griglie reattive e font textmode. |
| **play.core (ertdfgcvb)** | [GitHub](https://github.com/ertdfgcvb/play.core) | Il celebre *ASCII Playground* di Andreas Gysin: riferimento storico per animazioni matematiche pure su griglia ASCII (onde, plasma, SDF, particelle, morfismi). |
| **p5.asciify / Edge-Detection** | [p5.asciify](https://github.com/humanbydefinition/p5.asciify) · [Edge Renderer](https://github.com/humanbydefinition/p5js-edge-detection-ascii-renderer) | Pipeline multi-pass ispirata alla tecnica di **Acerola** (*"I Tried Turning Games Into Text"*): combina **mappatura di luminanza** + **Sobel edge detection direzionale** (`\|`, `-`, `/`, `\`) per contorni nitidissimi. |
| **ASCIIGround** | [GitHub](https://github.com/Eoic/asciiground/) | Libreria JS con doppio renderer Canvas 2D / WebGL e parametri configurabili per noise, velocità e charset. |
| **Gossamer** | [GitHub](https://github.com/AutumnsGrove/Gossamer) | Effetti ambient ASCII e texture dinamiche leggere per il web. |

### B. WebGL 3D, Three.js / React Three Fiber & Fluid Dynamics
| Progetto | Link | Cosa prendere come ispirazione |
| :--- | :--- | :--- |
| **emilwidlund/ASCII** | [GitHub](https://github.com/emilwidlund/ASCII) | Post-processing shader ASCII su GPU per Three.js e `@react-three/postprocessing` (ideale per convertire qualsiasi scena 3D). |
| **webgl-ascii-hero** | [GitHub](https://github.com/egorshest/webgl-ascii-hero) | Boilerplate Next.js + R3F per modelli 3D GLTF in ASCII con CRT scanlines, vignette, glow e reattività al mouse. |
| **isladjan/ascii** | [GitHub](https://github.com/isladjan/ascii) | Shader GLSL pulito per post-processing ASCII in Three.js. |
| **WebGL Fluid Simulation + Offscreen Canvas** | [Dobryakov Fluid](https://webgpu.com/showcase/webgl-fluid-simulation-by-pavel-dobryakov/) · [Offscreen Canvas ASCII](https://offscreencanvas.com/issues/webgl-ascii/) | Combinazione di **simulazione fluida Navier-Stokes su GPU** (advection, vorticity, pressure ping-pong FBO) filtrata in tempo reale dal pass ASCII. |
| **LYGIA Shader Library** | [p5js / LYGIA](https://p5js.org/libraries/) | Funzioni GLSL modulari riutilizzabili (Simplex/Perlin noise, SDF 3D, lighting, color grading). |

### C. Studio Browser, Video-to-ASCII & Export
| Progetto | Link | Cosa prendere come ispirazione |
| :--- | :--- | :--- |
| **ASCII Motion** | [Sito](https://ascii-motion.com/) · [GitHub](https://github.com/cameronfoxly/Ascii-Motion) | UX di riferimento per uno studio ASCII completo nel browser (palette, strumenti di editing, effetti e timeline). |
| **ASCII GPU Studio** | [GitHub](https://github.com/luca-saggese/ascii_gpu_studio) | Conversione video → ASCII con anteprima WebGL in tempo reale ed export portabili. |
| **art_to_ascii** | [GitHub](https://github.com/tarunkumar-sys/art_to_ascii) | Architettura React + WebGL + `OffscreenCanvas` + Web Workers per immagini, video e webcam ad alte prestazioni. |
| **video2ascii** | [GitHub](https://github.com/elijah0528/video2ascii) | Componente React WebGL con **audio-reactivity**, scie luminose del mouse e ripple al click. |
| **video-to-ascii (Recorder)** | [GitHub](https://github.com/Ashurai84/video-to-ascii) | Conversione e registrazione video 100% locale nel browser con preservazione dell'audio sincronizzato. |

---

## 2. Architettura Tecnica dell'Hub

Il principio chiave è disaccoppiare completamente **cosa viene animato** (Sorgenti) da **come viene trasformato in ASCII** (Motore GPU Multi-Pass) e da **come viene esportato** (Export Center).

```mermaid
flowchart LR
    subgraph Sources["1. Sorgenti / Generatori"]
        S1["Shader Procedurali GLSL\n(Onde 3D, SDF, Noise, Plasma)"]
        S2["Simulazione Fluida GPU\n(Navier-Stokes Interattiva)"]
        S3["Modelli 3D\n(GLB / GLTF / Testo 3D)"]
        S4["Media & Live\n(Video, Immagini, Webcam, Audio FFT)"]
    end

    subgraph FBO["2. Render Target Unificato"]
        T1["Offscreen Texture FBO\n(RGBA 60 FPS)"]
    end

    subgraph Engine["3. Motore ASCII Multi-Pass GPU"]
        P1["Pass A: Supersampling 2x2\n+ Luminanza / Contrasto"]
        P2["Pass B: Sobel Edge Detection\n(Contorni direzionali | - / \\)"]
        P3["Pass C: Glyph Atlas 1024x128\n+ Palette Mapping + Dithering"]
        P4["Pass D: Post-FX\n(Liquid Glow, CRT, Vignette)"]
    end

    subgraph Export["4. Export Center"]
        E1["Codice React / HTML\nSingle-File Zero-Dipendenze"]
        E2["Video WebM / MP4 60fps\n& GIF"]
        E3["PNG / SVG Vettoriale\n/ .TXT / Preset JSON"]
    end

    S1 --> T1
    S2 --> T1
    S3 --> T1
    S4 --> T1
    T1 --> P1 --> P2 --> P3 --> P4
    P4 --> E1
    P4 --> E2
    P4 --> E3
```

### Stack Tecnologico Consigliato
- **Frontend & UI:** React 19 + TypeScript + Vite + Tailwind CSS (layout studio dark `bg-black` ultra-pulito, responsive).
- **Rendering Core:** Engine WebGL2 (con fallback WebGL1) custom a pipeline FBO ping-pong; **Three.js** caricato in lazy-load solo per il modulo Modelli 3D (GLB/GLTF) così l'app rimane leggerissima.
- **State Management:** Zustand (stato sincronizzato istantaneamente con gli uniform WebGL senza re-render pesanti di React durante il loop a 60 FPS, più serializzazione diretta in URL/JSON).
- **Audio & Recording:** Web Audio API (`AnalyserNode` FFT) per audio-reactivity + `canvas.captureStream(60)` / `MediaRecorder` (WebM/MP4) per esportare video fluidi 100% lato client.

---

## 3. Catalogo delle Animazioni & Moduli dell'Hub

### Libreria Generatori Built-in (Categoria per Categoria)
1. **Liquid Sinusoidal Ribbons (Hero Signature):** il nostro shader 3D a 4 nastri sinusoidali piegati con riflessi Fresnel e luci speculari (ispirato alla tua foto di riferimento), con controllo su numero nastri, ampiezza, frequenza, torsione e inclinazione.
2. **3D Raymarched Sculptures (SDF):** Torus Knot liquido, Metaballs organiche, Sfera topografica, Tunnel geometrico infinito — con rotazione drag & illuminazione dual-tone.
3. **Navier-Stokes Fluid ASCII:** simulazione fluida interattiva al passaggio del mouse/touch (vorticità, dissipazione, splat colorati convertiti live in ASCII).
4. **Noise, Aurora & Flow Fields:** Simplex/Curl noise, onde topografiche, particelle orbitali, pioggia digitale / matrix evoluta.
5. **3D Kinetic Typography:** inserisci qualsiasi parola o logo SVG e anima distorsioni ondulatorie, rotazioni 3D e shader ASCII in tempo reale.
6. **Media-to-ASCII Studio:** drag & drop di **Immagini**, **Video MP4/WebM** o **Webcam** con conversione GPU istantanea.
7. **Audio-Reactive Mode:** collega microfono o traccia audio per modulare ampiezza delle onde, glow e densità dei caratteri a tempo di musica.

### Motore ASCII & Stile (Inspector Destro)
- **Modalità Rendering:**
  - *Luminance Smooth* (morbida, ideale per seta/onde liquide)
  - *Hybrid Edge + Fill (stile Acerola)* (contorni direzionali `/ \ | -` + riempimento densità, ideale per 3D e video)
  - *Dithered ASCII* (Bayer ordered dithering per look editoriale/retro hi-tech)
- **Character Sets:** `Detailed`, `Classic`, `Tech`, `Blocks (░▒▓█)`, `Braille`, `Minimal`, più **input libero** per scrivere la propria stringa di caratteri personalizzata.
- **Palette & Color Grading:**
  - Preset pronti: **Plety Cosmic** *(Bianco, Blu, Azzurro, Viola)*, **Molten Glass** *(come la foto originale: Bianco, Ambra, Arancio, Blu notte)*, **Ice Chrome**, **Ultraviolet Neon**, **Monochrome Terminal**, **Original Source Color**.
  - Editor a 4 stop di colore completamente personalizzabili + slider Contrasto, Gamma, Saturazione e Bg Color.
- **Post-Processing:** Liquid Glow / Bloom, CRT Scanlines, Aberrazione Cromatica, Vignetta, Interazione Mouse (Parallax / Attrazione / Ripple).

### Interfaccia Studio (UX)
- **Sidebar Sinistra (Collapsible):** galleria visuale dei preset e sorgenti con anteprima rapida.
- **Viewport Centrale:** schermo intero su nero puro con selettore aspect ratio (`Free`, `16:9`, `1:1`, `9:16`), **Split-View Before/After** (slider trascinabile per confrontare la scena 3D/video originale con l'output ASCII), contatore FPS e tasto `[H]` *Zen Mode*.
- **Inspector Destro:** tab compatti (`Scena`, `ASCII`, `Colori`, `FX`).
- **Export Modal:**
  - **Esporta React (.jsx)** o **HTML Standalone (.html)** pronto all'uso con tutti i parametri e colori già inclusi!
  - **Registra Video (WebM/MP4)** con durata/loop personalizzabile.
  - **Scarica PNG / SVG vettoriale / TXT** e **Copia Link Preset**.

---

## 4. Roadmap di Sviluppo a Fasi

> [!TIP]
> Sviluppare per fasi ci permette di avere subito un Hub utilizzabile e bellissimo già dalla **Fase 1**, per poi aggiungere Fluid, Media, 3D e Video Export senza mai rompere la fluidità a 60 FPS.

### Fase 1 — Core Studio & Generatori Procedurali (MVP Completo)
- Scaffolding progetto Vite + React + TypeScript + Tailwind CSS (root del repository).
- Architettura motore WebGL multi-pass (`Source FBO -> ASCII Pass -> Post-FX`).
- Implementazione **5 generatori procedurali GPU**:
  1. *Liquid Sinusoidal Ribbons* (versione potenziata del nostro shader)
  2. *3D Raymarched Torus & Metaballs*
  3. *Curl Flow / Aurora Waves*
  4. *Topographic Plasma*
  5. *Kinetic Text-to-ASCII*
- Supporto **Edge Detection Sobel** attivabile + **Glyph Atlas dinamico** (preset + stringa custom) + **Palette Editor a 4 colori**.
- UI Studio completa (Sidebar preset, Viewport con Split-View & Zen Mode, Inspector 4 tab) + **Export codice React / HTML single-file** e **Export PNG / JSON Preset**.

### Fase 2 — Media Studio (Video / Immagini / Webcam) & Simulazione Fluida
- Modulo drag & drop **Immagini e Video** con playback controls (play/pause, loop, scrub) e streaming **Webcam**.
- Modulo **Navier-Stokes Fluid Simulation** su GPU con FBO ping-pong interattivo.
- Modulo **Audio-Reactive** (Web Audio API FFT da file audio o microfono).

### Fase 3 — 3D Model Viewer (GLB/GLTF) & Video/SVG Export
- Integrazione modulo **Three.js** per caricare qualsiasi modello `.glb`/`.gltf` con OrbitControls e luci personalizzabili, collegato allo stesso ASCII post-processing shader.
- **Export Video 60 FPS** (`MediaRecorder` con timer di registrazione) + **Export SVG vettoriale** + **Export `.txt`**.

### Fase 4 — Timeline Keyframes & Galleria Preset
- Salvataggio preset personali in `localStorage` + import/export JSON.
- Mini timeline per creare transizioni fluide (morphing tra parametri/colori) pronte per essere registrate in loop perfetto.

---

## 5. Verifica & Qualità
- **Performance:** 60 FPS stabili su desktop e fluidità su mobile con DPR clamping (`<= 2`) e supersampling adattivo.
- **Compatibilità GPU:** zero funzioni GLSL non sicure (`pow` con basi clampate, texture Power-Of-Two `1024x128`) per garantire compatibilità WebGL1/WebGL2 su Chrome, Safari, Firefox e mobile.
- **Export Verification:** ogni componente React/HTML esportato dall'Hub deve funzionare stand-alone senza dipendenze esterne.

---

### Prossimi Passi — Dimmi come vuoi procedere
1. Vuoi partire subito con la **Fase 1** costruendo il progetto completo `ascii-hub` (React + Vite + Tailwind + WebGL) e un'anteprima interattiva?
2. C'è qualche **tipo di animazione specifica** (es. *Fluid Simulation*, *Video-to-ASCII*, *Modelli 3D GLB*, *Testo 3D*) che vuoi portare in priorità già nella Fase 1?
