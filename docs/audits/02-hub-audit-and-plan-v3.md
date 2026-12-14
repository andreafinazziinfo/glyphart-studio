# Audit Professionale & Master Plan v3.0 — Plety ASCII Hub ("Road to 9.5+")

> [!WARNING]
> **Documento storico.** Scritto prima degli audit con evidenza eseguita ([v7](./06-audit-confirm-v7.md), [v8](./07-audit-finale-v8.md)): i voti sono auto-valutazioni non confrontabili, il prodotto si chiama ancora "GlyphForge" / "Plety" (legacy, ADR-006) e i numeri (tool MCP, test, righe) non sono quelli attuali. Si legge per la storia delle idee; lo stato attuale e in [`07-audit-finale-v8.md`](./07-audit-finale-v8.md), nel [ledger](../../TECHNICAL_DEBT_LEDGER.md) e in [LOCAL_ACTIONS.md](../../LOCAL_ACTIONS.md). Indice: [README](./README.md).

---

## 1. Stato del Piano Precedente: Cosa è Fatto vs Cosa Manca

### Completato (in Hub 2.0)
- **Motore WebGL multi-pass GPU (`FBO -> ASCII -> Post-FX`)** con supersampling 2×2 e atlante 8×8 a **64 livelli Full ASCII** (lettere `A-Z/a-z`, numeri `0-9`, tutti i simboli, blocchi, Braille, custom).
- **Sobel Edge Detection direzionale (`| - / \`)** stile Acerola + **Bayer Dithering 4×4**.
- **9 Sorgenti attive:** *Humanoid 3D SDF*, *Liquid Ribbons 3D*, *3D Studio Three.js (`.glb`/`.gltf`/`.obj`)*, *SDF Torus*, *Fluid Swirl GPU*, *Curl Aurora*, *Topographic Ridge*, *Kinetic Text*, *Video/Foto/Webcam*.
- **Audio-Reactive FFT** base (Microfono live + file MP3/WAV).
- **Preset salvati (`localStorage`)** + **Morph Loop A ↔ B** semplice.
- **Export Center:** React `.jsx`, HTML standalone, WebM (`MediaRecorder`), PNG, SVG vettoriale, `.txt`, JSON.

### Ancora mancante o parziale rispetto a uno Studio Pro
1. **Creazione autonoma (No-Code):** oggi modifichi scene già programmate, ma **non puoi costruire una nuova animazione da zero** (nè assemblando oggetti/pose 3D, nè combinando nodi di effetti, nè disegnando frame-by-frame).
2. **3D Studio non presente nell'anteprima HTML leggera:** il caricamento `.glb`/`.gltf`/`.obj` (Three.js) è nel progetto Vite principale, ma mancano luci editabili, camera keyframe, pose/animazioni pronte (VRM/Mixamo) e gizmo 3D.
3. **Export Video di qualità broadcast:** `MediaRecorder` produce solo `.webm` e può perdere frame se la GPU è sotto carico; mancano **MP4 H.264 frame-accurate** (via WebCodecs) e **GIF animata**.
4. **Effetti Speciali avanzati:** il Glow attuale è un singolo layer additivo (non un vero **Unreal Multi-Pass Bloom**); mancano **Chromatic Aberration, Glitch/Datamosh, Motion Trails (Afterimage), Optical Flow, Particelle 3D e Depth Fog**.
5. **Timeline vera:** il Morph A ↔ B interpola solo 2 stati con una sinusoide fissa; manca una **timeline multi-traccia con keyframe illimitati e curve di easing Bézier**.

---

## 2. Audit Onesto & Voti Professionali (Hub 2.0 → Obiettivo 9.5+)

Valutazione severa rispetto a standard di produzione (*After Effects, Blender, Cables.gl, Unicorn Studio, ASCII Motion*):

| Settore | Voto Attuale | Target v3.0 | Diagnosi Onesta (Punti Forti vs Limiti Reali) |
| :--- | :---: | :---: | :--- |
| **1. Motore ASCII & Qualità Visiva** | **8.5 / 10** | **9.7 / 10** | **Pro:** 64 livelli POT, supersampling 2×2, Sobel direzionale, 60 FPS.<br>**Limiti:** manca scelta font custom (es. *JetBrains Mono, IBM Plex, UrsaFont*), aspect-ratio font configurabile, background-per-cella (ANSI dual-color fg+bg) e anti-flicker temporale. |
| **2. Creazione Autonoma No-Code (Senza AI)** | **5.5 / 10** | **9.6 / 10** | **Pro:** ottimi controlli parametrici sulle 9 scene.<br>**Limiti:** è il vero collo di bottiglia. Non puoi combinare layer multipli, collegare nodi visivi, scolpire forme 3D/umanoidi in UI o disegnare frame ASCII a mano. |
| **3. 3D Studio & Umanoidi** | **7.0 / 10** | **9.6 / 10** | **Pro:** Humanoid SDF 3D + Three.js GLB/OBJ + orbita 360°.<br>**Limiti:** mancano **gizmo di trasformazione (sposta/ruota/scala)**, **Scene Graph** multi-oggetto, **luci spostabili**, **camera FOV/zoom**, supporto **avatar `.vrm` + pack animazioni umane (Mixamo / Mesh2Motion)** e selettore clip animate. |
| **4. Effetti Speciali (VFX & Post-FX)** | **6.8 / 10** | **9.6 / 10** | **Pro:** Glow, CRT Scanlines, Vignetta, Dithering.<br>**Limiti:** Glow è singolo-pass; mancano **Multi-Pass Unreal Bloom**, **Motion Trails/Afterimage**, **Chromatic Aberration**, **ASCII Glitch/Pixel-Sort**, **Matrix Rain Overlay**, **Particle System 3D**, **Depth Fog** e **FX Stack riordinabile**. |
| **5. Timeline & Motion Design** | **5.8 / 10** | **9.5 / 10** | **Pro:** Morph A↔B fluido.<br>**Limiti:** solo 2 keyframe, niente scrubber temporale, niente curve Bézier (ease-in/out/spring), nessuna traccia per rotazione camera o cambi colore sincronizzati. |
| **6. Media, Audio-Reactivity & Live** | **7.4 / 10** | **9.5 / 10** | **Pro:** Video/Foto/Webcam + Mic/MP3 FFT.<br>**Limiti:** manca scrubbing video (play/pause/trim), manca **Audio Routing Matrix** (decidere *quale* banda audio controlla *quale* parametro: es. Bassi → Glow, Medi → Scala, Alti → Glitch), manca rimozione sfondo webcam (segmentazione silhouette umana live!). |
| **7. Export Center (Prod & Social)** | **8.0 / 10** | **9.7 / 10** | **Pro:** React `.jsx`, HTML, WebM, PNG, SVG, `.txt`, JSON.<br>**Limiti:** WebM dipende dal framerate live (non offline frame-by-frame); mancano **MP4 H.264/AV1 (Mediabunny/WebCodecs)**, **GIF animata**, **export 4K offline** e **Code Export fedele anche per composizioni custom**. |
| **8. UX / UI, Performance & Codice** | **7.8 / 10** | **9.6 / 10** | **Pro:** dark studio pulito, Zen Mode, Split-View, build veloce.<br>**Limiti:** mancano **Undo / Redo (Ctrl+Z)**, scorciatoie da tastiera complete, layout mobile/tablet ottimizzato, code-splitting Three.js (chunk attuale ~1 MB), e sistema di Layer/Compositing. |
| **MEDIA GLOBALE** | **7.1 / 10** | **9.6 / 10** | **Eccellente prototipo avanzato**, ma per diventare l'Hub definitivo senza AI servono i 4 pilastri creativi sotto. |

---

## 3. Come Creare Qualsiasi Animazione SENZA AI: I 4 Pilastri + Librerie & Repo

Per renderti **100% indipendente dall'AI**, l'Hub deve passare da *"selettore di preset"* a **vero strumento di authoring visuale** basato su 4 modalità creative integrate nello stesso motore ASCII:

### Pilastro A — 3D Scene Builder & Humanoid Rig Studio (No-Code 3D)
Invece di scrivere codice per fare un umanoide, un volto o un logo 3D:
- **Scene Graph & Gizmo 3D:** aggiungi blocchi (`Sfera`, `Capsula`, `Toro`, `Testo 3D`, `Particelle`, `Modello .GLB/.VRM`, `Luci`) e li muovi/ruoti/scali col mouse tramite `TransformControls` di Three.js.
- **Umanoidi pronti e animabili con 1 click:**
  - **`@pixiv/three-vrm`** ([GitHub](https://github.com/pixiv/three-vrm)) — standard open per avatar umanoidi 3D con ossa facciali, espressioni e fisica capelli/abiti.
  - **`vrm-mixamo-retargeter`** ([GitHub](https://github.com/saori-eth/vrm-mixamo-retargeter)) + **`Mesh2Motion`** ([Sito CC0](https://mesh2motion.org/)) — permette di applicare centinaia di animazioni umane pronte (*camminata, corsa, levitazione, danza, idle, arti marziali*) a qualsiasi umanoide 3D senza toccare codice!
  - **Pose Slider integrato:** ruota testa, braccia, busto, mani e inquadratura camera direttamente da slider o gizmo.

### Pilastro B — Visual Node & Layer Composer (Stile Cables.gl / Blender / TouchDesigner)
Colleghi blocchi visivamente per inventare **infiniti effetti originali**:
- **Librerie open-source migliori:**
  - **`@xyflow/react` (React Flow)** ([Awesome Node UIs](https://github.com/xyflow/awesome-node-based-uis)) — standard moderno React/TypeScript per editor a nodi pulitissimi e fluidi.
  - **`litegraph.js`** ([GitHub](https://github.com/jagenjo/litegraph.js)) — motore grafico a nodi stile Unreal Blueprint/ComfyUI.
  - **`cables.gl`** ([Sito](https://cables.gl/)) & **`hydra-synth`** ([GitHub](https://github.com/hydra-synth/hydra-synth)) — ispirazione architetturale per collegare sorgenti (`Noise`, `Wave`, `3D`, `Webcam`) → trasformatori (`Kaleidoscope`, `Twist`, `Displace`, `Feedback`) → output (`ASCII Shader`).
- Ogni nodo genera automaticamente un frammento della pipeline WebGL in tempo reale!

### Pilastro C — Timeline Multi-Traccia con Curve Bézier (Stile After Effects)
Per animare qualsiasi movimento, colore, zoom o trasformazione nel tempo con precisione cinematografica:
- **Librerie di riferimento:**
  - **`Theatre.js`** (`@theatre/core` + `@theatre/studio`, [GitHub](https://github.com/theatre-js/theatre) · [Sito](https://www.theatrejs.com/)) — il miglior motore motion-design visuale open-source per Three.js e WebGL, oppure una **Timeline Canvas custom leggera** integrata nello stile nero/azzurro/viola dell'Hub.
- Supporta: playhead trascinabile, keyframe multipli su qualsiasi parametro (Camera, Luci, Colori, Dimensione ASCII, Glow, Glitch), curve di easing (*Linear, Ease In/Out, Elastic, Spring, Custom Bézier*) e **Loop perfetto** per social/hero web.

### Pilastro D — ASCII Paint & Frame-by-Frame Animator + Live Shader Lab
- **ASCII Paint & Frame Animator** (ispirato a **`ASCII Motion`**, [GitHub](https://github.com/cameronfoxly/Ascii-Motion)): disegna a mano caratteri, linee, cerchi, riempimenti e scie su più layer con **onion-skinning** (vedi il frame precedente in trasparenza) per animazioni 2D artigianali o scritte animate.
- **Live GLSL / Expression Lab (opzionale per power-user):** editor shader integrato con hot-reload istantaneo per chi vuole anche incollare shader da *Shadertoy* e trasformarli subito in ASCII!

### Librerie Pro per VFX & Export Broadcast
| Funzione | Libreria / Repo | Perché porta il settore a 9.5+ |
| :--- | :--- | :--- |
| **MP4 H.264 / AV1 frame-accurate** | **`mediabunny`** ([GitHub](https://github.com/Vanilagy/mediabunny) · [Sito](https://mediabunny.dev/)) | Zero dipendenze, usa WebCodecs nativi del browser: renderizza ogni singolo frame **offline a 60 FPS perfetti** (anche in 4K!) senza mai perdere un fotogramma, con audio sincronizzato! |
| **Canvas Video Recorder** | **`dmnsgn/canvas-record`** ([GitHub](https://github.com/dmnsgn/canvas-record)) | Wrapper pronto per WebCodecs + Mediabunny + GIF. |
| **Post-Processing VFX** | **`pmndrs/postprocessing`** ([GitHub](https://github.com/pmndrs/postprocessing)) | Pipeline multi-pass ottimizzata: Unreal Bloom, Chromatic Aberration, Glitch, God Rays, Depth of Field. |
| **GIF Animate veloci** | **`gifenc`** / **`modern-gif`** | Esportazione GIF leggera e nitida per social/README. |
| **Webcam Silhouette Umana** | **MediaPipe Selfie Segmentation** | Isola la *tua* figura umana reale dalla webcam su sfondo nero puro e ti trasforma in un **umanoide ASCII live** senza bisogno di green screen! |

---

## 4. Catalogo Effetti Speciali (VFX Pack 9.5+) da Aggiungere all'Hub

Per rendere l'Hub uno studio di effetti speciali completo, introdurremo un **FX Stack modulare (accendi/spegni + riordina gli effetti)**:

1. **True Multi-Pass Unreal Bloom:** estrazione alte luci + blur piramidale a 4 livelli → aloni setosi e cinematografici attorno ai riflessi bianchi/azzurri/viola.
2. **Motion Trails / Afterimage (FBO Feedback):** scie luminose persistenti che seguono il movimento dell'umanoide, delle onde o del mouse.
3. **Chromatic Aberration (RGB Split) & Lens Warp:** separazione ottica blu/viola/ciano sui bordi o sui picchi dei bassi audio.
4. **ASCII Glitch / Datamosh / Row Tear:** corruzione controllata di righe, caratteri casuali temporanei, shift orizzontali e pixel-sorting.
5. **Optical Flow & Directional Velocity Glyphs:** i caratteri si inclinano/orientano dinamicamente seguendo la direzione reale del movimento nella scena.
6. **GPU 3D Particle Field Overlay:** 5.000+ particelle luminose (polvere cosmica, scintille, pioggia Matrix o orbite attorno all'umanoide) che interagiscono con mouse e audio prima del pass ASCII.
7. **Depth-of-Field & Atmospheric Z-Fog (per 3D):** profondità reale — gli elementi lontani si dissolvono in caratteri leggeri (`.`, `:`), i primi piani esplodono in caratteri pieni (`#`, `W`, `@`).
8. **ANSI Dual-Color & Custom Font Engine:** colore separato per **testo** e **sfondo della cella** + caricamento font `.ttf`/`.woff2` personalizzati (es. *IBM Plex Mono, JetBrains Mono, Fira Code, Retro VGA*).

---

## 5. Architettura & Master Plan v3.0 (Roadmap per Portare Tutto a 9.5+)

```mermaid
flowchart TB
    subgraph Authoring["1. Modalita Creative No-Code (Senza AI)"]
        A1["3D Scene Builder & Humanoid Rig\n(Three.js + VRM/GLB + Transform Gizmo + Pose)"]
        A2["Visual Node Graph & FX Patcher\n(React Flow -> Compilatore Pipeline WebGL)"]
        A3["ASCII Paint & Frame Editor\n(Pennelli, Layer, Onion-Skinning)"]
        A4["Media & Live Human Silhouette\n(Video Scrub, Webcam Segmentation, Audio Matrix)"]
    end

    subgraph Motion["2. Motion & Audio Engine"]
        M1["Multi-Track Keyframe Timeline\n(Curve Bezier, Camera Path, Loop Perfetto)"]
        M2["Audio FFT Routing Matrix\n(Bassi / Medi / Alti -> Qualsiasi Parametro)"]
        M3["Undo / Redo Stack\n(History Completa + Preset Cloud-Free URL)"]
    end

    subgraph Render["3. Pipeline GPU 9.5+"]
        R1["Compositor Multi-Layer FBO\n(Blend Modes: Add, Screen, Mask, Alpha)"]
        R2["VFX Stack Riordinabile\n(Unreal Bloom, Trails, RGB Split, Glitch, Particles)"]
        R3["ASCII Engine HD\n(64-Char Atlas, Custom Font, Sobel Edge, ANSI Dual-Color)"]
    end

    subgraph Export["4. Broadcast Export Center"]
        X1["Offline MP4 H.264 / WebM 60fps 4K\n(Mediabunny + WebCodecs Frame-Accurate)"]
        X2["GIF Animata + SVG Vettoriale + PNG + TXT"]
        X3["React / HTML Embed Autonomo\n(Fedele al 100% alla scena creata)"]
    end

    Authoring --> R1
    Motion --> Authoring
    Motion --> Render
    R1 --> R2 --> R3 --> Export
```

### Piano Operativo in 5 Sprint (Ordine di Massima Resa)

| Sprint | Obiettivo | Settori portati a 9.5+ | Deliverable Chiave |
| :--- | :--- | :--- | :--- |
| **Sprint 1 — Pro VFX Stack & ASCII Engine HD** | Elevare al massimo la qualità visiva su tutte le scene esistenti | **Motore ASCII (9.7)** · **VFX (9.6)** | Multi-Pass Unreal Bloom, Motion Trails/Afterimage FBO, Chromatic Aberration, ASCII Glitch/Row-Tear, GPU Particle Overlay, ANSI Dual-Color, Font selector + Temporal Anti-Flicker + Undo/Redo (`Ctrl+Z`). |
| **Sprint 2 — 3D Humanoid & Scene Builder No-Code** | Creare e posare umanoidi e scene 3D liberamente senza AI | **3D Studio & Umanoidi (9.6)** | Editor 3D visuale Three.js con **Scene Graph** (aggiungi/elimina forme, luci, particelle, modelli `.glb`/`.vrm`), **Transform Gizmo** (sposta/ruota/scala), supporto **`@pixiv/three-vrm`**, selettore clip animate + **Pose Controls** (testa, braccia, torso, camera) + Depth Fog. |
| **Sprint 3 — Visual Node Composer & Multi-Layer** | Creare nuovi effetti e animazioni originali collegando blocchi visivi | **Autonomia No-Code (9.6)** | Editor visuale a nodi/layer (`@xyflow/react`) per combinare sorgenti (`Ribbons`, `Noise`, `3D`, `Video`, `Text`) con modificatori (`Wave Warp`, `Kaleidoscope`, `Twist`, `Mirror`, `Blend`) e inviarli al motore ASCII + Audio Routing Matrix (collega Bassi/Medi/Alti a qualsiasi parametro). |
| **Sprint 4 — Multi-Track Timeline & ASCII Paint** | Controllo temporale stile After Effects + disegno manuale frame-by-frame | **Timeline (9.5)** · **Media/Live (9.5)** | Timeline multi-traccia con keyframe illimitati, curve di easing Bézier e scrubber; controlli playback/trim per video caricati; modalità **ASCII Paint** con pennelli, layer e onion-skinning. |
| **Sprint 5 — Broadcast Export & Polish Finale** | Esportazione 4K/MP4/GIF perfetta + ottimizzazione UX & bundle | **Export (9.7)** · **UX/Perf (9.6)** | Integrazione **`mediabunny` (WebCodecs MP4 H.264 offline frame-accurate)** + export **GIF animata** + code-splitting lazy per Three.js/Node Editor + condivisione preset via URL hash + layout mobile/tablet rifinito. |

---

### Come vuoi procedere?
1. Approva il piano (**Proceed**) per partire subito dallo **Sprint 1 (VFX Stack Pro + ASCII Engine HD + Undo/Redo)** e poi **Sprint 2 (3D Humanoid Pose & Scene Builder No-Code)** — oppure dimmi se preferisci invertire e partire direttamente dallo **Sprint 2 (Umanoide 3D personalizzabile con pose, luci e VRM/GLB)**!
2. Vuoi che l'Hub rimanga **100% client-side nel browser** (zero server, massima privacy e velocità) come nel piano sopra?
