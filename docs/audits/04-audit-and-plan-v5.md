# Audit Professionale v4.0 & Master Plan v5.0 ("Ultimate Studio — Road to 9.6+")

> [!WARNING]
> **Documento storico.** Scritto prima degli audit con evidenza eseguita ([v7](./06-audit-confirm-v7.md), [v8](./07-audit-finale-v8.md)): i voti sono auto-valutazioni non confrontabili, il prodotto si chiama ancora "GlyphForge" / "Plety" (legacy, ADR-006) e i numeri (tool MCP, test, righe) non sono quelli attuali. Si legge per la storia delle idee; lo stato attuale e in [`07-audit-finale-v8.md`](./07-audit-finale-v8.md), nel [ledger](../../TECHNICAL_DEBT_LEDGER.md) e in [LOCAL_ACTIONS.md](../../LOCAL_ACTIONS.md). Indice: [README](./README.md).

> [!IMPORTANT]
> Questo audit è stato eseguito **ispezionando riga per riga tutti i ~14.000 LOC** dell'Hub v4.0 (Engine WebGL, 3D Three.js/VRM, Audio FFT, Exporters, Node Graph, Paint Pro, GLSL Lab, Timeline, 3D Builder, Template Gallery, CI & Test). I voti sotto sono **volutamente severi** rispetto a standard commerciali top di gamma (*After Effects, Blender, Unicorn Studio, TouchDesigner, ASCII Motion*).

---

## 1. Stato del Piano Precedente (`competitive_plan_v4.md`): Cosa è Fatto vs Cosa Rimane

| Sprint v4.0 | Stato | Dettaglio Onesto |
| :--- | :---: | :--- |
| **Sprint A** — Multi-Layer, 5 Stili GPU, Font Custom | **90% Fatto** | Tutto funzionante in GPU, ma con 2 limiti emersi dall'audit: max 2 layer (Base + 1 Overlay), bug collisione `mediaTex` tra `model_3d` e `media_upload`, e "Atkinson" usa Bayer 4×4 invece di error-diffusion reale. |
| **Sprint B** — GLSL Lab, Paint Pro, 24 Template | **85% Fatto** | Funzionano bene, ma: cambiare tab smonta Paint e Node Graph (perdita dati!), GLSL Lab manca di syntax highlighting e `u_audio`, Paint esporta solo 1 frame (non animazioni multi-frame), i 24 template usano preview `<pre>` statiche. |
| **Sprint C** — ANSI 24-Bit, PNG ZIP, `<glyph-embed>`, HUD | **85% Fatto** | `.ans`, `.sh`, `.zip` PKZIP puro e `<glyph-embed>` funzionano e sono testati, ma: gli export offline **ignorano la Timeline**, manca l'**audio muxing** su MP4/WebM, `codeExporter.ts` droppa `customShader`/`overlay`/`model_3d`, e l'SVG ignora Halftone/Pixel/Braille. |
| **Sprint D** — NPM Runtime (`@glyphforge/player`) & MCP Bridge | **0% (Da fare)** | Non ancora avviato — incluso nello Sprint 6 del nuovo piano v5.0. |

---

## 2. Audit Onesto Settore per Settore (v4.0 Reale → Target v5.0)

| # | Settore | Voto Reale v4.0 | Target v5.0 | Punti Forti Reali (v4.0) | Bug Critici & Limiti Scoperti nel Codice |
| :--- | :--- | :---: | :---: | :--- | :--- |
| **1** | **Core GPU Engine & Multi-Style** | **7.2 / 10** | **9.7 / 10** | Pipeline multi-pass pulita (Fluid, Composite, Trails, Bloom 9-tap, 5 stili), `renderDeterministicFrame`, hot-swap GLSL atomico, FontFace loader. | • Solo WebGL1 8-bit `RGBA8` (bloom/trails saturano a `1.0` con banding)<br>• ~50 `gl.getUniformLocation()` non cachati ogni frame<br>• **Bug collisione `mediaTex`** tra `model_3d` e `media_upload` in 2-layer<br>• Nessun recovery su `webglcontextlost`<br>• Max 2 layer fissi, nessun **Seamless Loop** matematico<br>• Bitmap atlas `64×128` senza MSDF/mipmap (sfoca a celle grandi/piccole). |
| **2** | **3D Studio, Humanoid & Rig** | **6.2 / 10** | **9.6 / 10** | Carica `.vrm`/`.glb`/`.gltf`/`.obj`, auto-centering `Box3`, 5 pose VRM reali + `AnimationMixer` crossfade + 6 primitive 3D. | • **Manca `DRACOLoader` / `MeshoptDecoder`** (i `.glb` di Blender/Sketchfab falliscono)<br>• **Manca HDRI / `RoomEnvironment` IBL** (i metalli PBR riflettono nero!)<br>• **Slider Rotazione & Scala non uniforme assenti** in UI (nonostante esistano nel tipo `SceneObject3D`!)<br>• Leak VRAM texture su ricaricamenti `.glb`/`.obj`<br>• Manca **Testo 3D estruso**, **Gizmo `TransformControls`**, **VRM Expressions/Lip-Sync** e **MediaPipe Pose Tracking**. |
| **3** | **Audio-Reactivity & Live VJ** | **4.5 / 10** | **9.6 / 10** | Web Audio zero-dipendenze (Mic + MP3/WAV) collegato a 6 target VFX. | • **Bug calibrazione FFT (`fftSize = 256`)**: a 48kHz ogni bin è 187.5 Hz → "Bassi" coprono `0–1.875 Hz` (voci incluse!) e "Alti" partono da `9 kHz` (quasi muti)<br>• Smoothing dipendente dagli Hz del monitor (non usa `dt`)<br>• **Nessun BPM / Beat Detector**, nessun **WebMIDI**, nessun controllo play/pause/seek/volume per MP3<br>• Non sincronizzabile con gli export video offline. |
| **4** | **Visual Node Graph** | **5.0 / 10** | **9.5 / 10** | UI `@xyflow/react` curata con cavi luminosi, MiniMap, 4 ricette e bypass-on-disconnect reale. | • **Facciata fissa a 6 nodi** (`deletable: false`): impossibile aggiungere nodi (`LFO`, `Math`, `Audio Band`, `Noise`, `GLSL`, `Layer Blend`)<br>• Riordinare `VFX → Geometry` non cambia l'ordine reale dei pass GPU<br>• **Stato cancellato al cambio tab** (unmount)<br>• Manca live signal preview / meter audio sui nodi e controlli v4.0 (`renderStyle`, `fontId`). |
| **5** | **ASCII Paint Pro** | **6.4 / 10** | **9.7 / 10** | Canvas 60fps, Smart Box-Draw 4-bit (singolo/doppio), Multi-Layer con Solo `S`, colori FG+BG separati, Onion-Skinning, export `.ans` 24-bit. | • **Bug critico perdita dati**: cambiare tab — *persino cliccando "Invia al Motore GPU"* — smonta il componente e cancella tutto il disegno!<br>• **Zero export animazioni multi-frame** (solo 1 frame, niente GIF/MP4/Spritesheet/`.sh` multi-frame)<br>• Griglia fissa `60×30` (non ridimensionabile), niente Zoom/Pan, niente selezione Marquee/Copia/Incolla, Undo azzerato al cambio frame. |
| **6** | **Live GLSL / Shadertoy Lab** | **5.5 / 10** | **9.5 / 10** | Wrapper Shadertoy reale con mapping preciso della riga d'errore, 5 starter, auto-compile debounced e split-screen live. | • `<textarea>` monocromatico senza **syntax highlighting** né autocomplete<br>• Espone solo `iTime/iResolution/iMouse`: **mancano `u_audio`, `iFrame`, `iChannel0` (media/webcam) e Buffer feedback**<br>• Mancano **auto-slider `@uniform`** (es. `// @slider speed 0..5`)<br>• **Bottone "Format / Reset" pericoloso**: un doppio click sovrascrive silenziosamente il codice! |
| **7** | **Multi-Track Timeline & Motion** | **5.2 / 10** | **9.6 / 10** | Dock collassabile elegante, scrubbing fluido, gradient bar palette live, 4 easing. | • **Non è realmente multi-traccia**: tutte le 4 corsie condividono lo stesso array di keyframe monolitici<br>• **Keyframe non trascinabili** sulla timeline<br>• **Ignorata dagli export offline** (MP4/GIF/ZIP esportano una scena statica!)<br>• Manca **Curve Bézier Graph**, **traccia Waveform Audio**, e keyframing per **Pose Umanoide, Layer 2 Overlay e Oggetti 3D**. |
| **8** | **Broadcast, Terminal & Code Export** | **6.6 / 10** | **9.8 / 10** | Matrice rarissima: MP4 H.264 offline, GIF, PNG Sequence `.zip` pure-TS, ANSI 24-bit `.ans`/`.sh`, `<glyph-embed>`, React, HTML, URL hash. | • **Zero Audio Muxing** su MP4 e WebM<br>• **`codeExporter.ts` incompleto**: droppa silenziosamente `customShader`, `overlay` Multi-Layer, `customFontName`, `model_3d` e ha un leak WebGL nel cleanup React<br>• **SVG Export rotto per Multi-Style**: ignora Halftone (cerchi), Pixel (rettangoli), Braille e tutti i VFX<br>• Export `.sh` blocca il main thread fino a 180 frame sincroni; nessuna scelta risoluzione/bitrate/sfondo trasparente. |
| **9** | **App Shell, UX, Templates & Persistenza** | **6.1 / 10** | **9.6 / 10** | Canvas WebGL persistente, Telemetry HUD, 24 template ricercabili, Undo/Redo base, Zen Mode, Split-View. | • **Bug collisione tasti**: digitare `h` nel Text tool di Paint attiva Zen Mode; `Ctrl+Z` in Paint annulla anche lo Studio in background!<br>• **Nessun formato progetto `.glyph`** (salva solo `StudioConfig`, perdendo Timeline, 3D, Paint e Nodi)<br>• Manca **Command Palette (`Cmd+K`)**, **Drag & Drop globale**, drawer responsive per tablet/mobile e preview live nei 24 template. |
| **10** | **Architettura, Performance, Test & CI** | **4.8 / 10** | **9.6 / 10** | TS 5.9 strict, Vite 8, ESLint 0 warning, GitHub Actions CI + Pages deploy, 19 test Vitest. | • **Bundle monolitico**: `Three.js` + `VRM` importati staticamente (`~1.5 MB` main chunk, `2.0 MB` singlefile)<br>• **0% copertura runtime** su Engine, 3D, Audio, Broadcast Exporter e React UI<br>• Nessuna compilazione GLSL reale in CI, nessun test **Playwright E2E** con WebGL headless, nessun controllo budget bundle. |
| — | **MEDIA GLOBALE REALE** | **5.8 / 10** | **9.6 / 10** | **Ampiezza di funzionalità unica sul mercato (già superiore ai competitor per feature count).** | **Colmare questi gap architetturali e aggiungere le 5 feature killer v5.0 lo trasforma nel #1 assoluto indiscusso.** |

---

## 3. Cosa Manca Ancora per Essere il Più Completo al Mondo? (Le 5 Feature Killer v5.0)

Oltre a correggere **tutti i bug critici** emersi dall'audit, ecco le **5 funzionalità di frontiera** (100% client-side nel browser!) che nessuno studio ASCII/Textmode oggi possiede insieme:

1. **WebGL2 HDR (`RGBA16F`) + N-Layer Stack (fino a 5 Layer) + Seamless Loop Engine:**
   - Bloom e Trails senza banding (float HDR), `webglcontextlost` recovery automatico, caching di tutte le uniform locations e **modalità Seamless Loop** (`loopDuration`) per esportare GIF/MP4/Web perfetti senza stacchi!
2. **MediaPipe AI Vision Client-Side (Zero Server, Wasm + GPU):**
   - **Webcam Human Silhouette:** rimuove automaticamente lo sfondo dalla tua webcam senza green screen → diventi un umanoide ASCII/Halftone/Braille in tempo reale!
   - **Webcam Full-Body & Head MoCap:** 33 punti corpo + rotazione testa che pilotano dal vivo lo scheletro del tuo avatar 3D/VRM!
3. **Live VJ & Music Performance Deck (WebMIDI + BPM Auto-Beat + Audio Muxing):**
   - Calibrazione FFT professionale (`fftSize = 2048` su bande logaritmiche reali `20–250 Hz` / `250–2kHz` / `2k–16kHz`), **Auto-BPM & Beat Trigger**, **MIDI Learn 1-click** per controller fisici (Launchpad/APC/tastiere), controlli player audio completi e **Audio Muxing reale** negli export MP4/WebM + FFT offline deterministico!
4. **Pro Authoring Unificato (`.glyph` Project + `Cmd+K` + Vero Node Graph + Vera Timeline Bézier + True Paint Animation):**
   - Formato progetto `.glyph` che salva *tutto* (Scene, Layer, Timeline, 3D Objects, Paint Frames/Layers, Node Graph, GLSL), Command Palette `Cmd+K`, zero perdita dati al cambio tab, **Node Graph realmente modulare** (aggiungi nodi `LFO`, `Math`, `Audio Band`, `GLSL`, `Layer Blend`), **Timeline con tracce indipendenti, keyframe trascinabili, editor curve Bézier e waveform audio**, **GLSL Lab con syntax highlighting e `@uniform` auto-slider**, e **Paint Pro con export GIF/MP4/Spritesheet, griglia ridimensionabile, Zoom/Pan e Marquee**.
5. **Ecosistema Open-Source & Qualità Industriale (Sprint D + E2E):**
   - Lazy-loading completo di Three.js/VRM (riduce il bundle iniziale del **~60%**), **SVG Vettoriale fedele a tutti i 5 stili** (cerchi Halftone, rect Pixel, punti Braille, `<tspan>` raggruppati), **`codeExporter.ts` 100% fedele** (supporta Custom GLSL, Multi-Layer e zero leak GL), pacchetto NPM leggero **`@glyphforge/player` (~30KB)**, **Local MCP Bridge opzionale** e suite di test **Playwright E2E WebGL + Vitest coverage**.

---

## 4. Master Plan v5.0 ("Ultimate Studio") — 6 Sprint

```mermaid
flowchart TB
    subgraph S1["Sprint 1: Stabilita, Persistenza & Core Fixes"]
        F1["Zero Data Loss su Tab Switch\n(Lift Paint & Nodes State)"]
        F2["Formato Progetto .glyph Completo\n+ Unified Undo + Cmd+K Palette"]
        F3["Fix Shortcut Collisions\n+ Timeline Baked in Offline Export"]
        F4["Fix mediaTex Bug, Uniform Cache\n& WebGL2 HDR RGBA16F + Context Recovery"]
    end

    subgraph S2["Sprint 2: Audio Pro, VJ & MediaPipe MoCap"]
        A1["FFT 2048 Log-Bands + dt-Smoothing\n+ Auto-BPM / Beat Detector"]
        A2["WebMIDI Controller + MIDI Learn\n+ Audio Player Transport & Waveform"]
        A3["MediaPipe Selfie Segmentation\n+ Live Webcam 3D/VRM Pose MoCap"]
    end

    subgraph S3["Sprint 3: 3D Studio Pro & N-Layer Seamless Engine"]
        D1["DRACOLoader + RoomEnvironment PBR IBL\n+ Fix GLB Texture Leak"]
        D2["Rotation/Non-Uniform Scale UI\n+ 3D Extruded Text + Transform Gizmo"]
        D3["N-Layer Stack (fino a 5 Layer)\n+ Seamless Loop Math + VRM Lip-Sync"]
    end

    subgraph S4["Sprint 4: True Authoring (Nodes, Timeline, GLSL, Paint)"]
        U1["Node Graph Modulare\n(Add Node: LFO, Math, Audio, GLSL, Blend)"]
        U2["Timeline Multi-Traccia Vera\n(Drag KF, Bezier Graph, Pose/Overlay/3D)"]
        U3["GLSL Lab Pro\n(Syntax Highlight, @uniform Sliders, u_audio)"]
        U4["Paint Pro Animator\n(Multi-Frame GIF/MP4/Spritesheet, Resize, Marquee)"]
    end

    subgraph S5["Sprint 5: Broadcast & Code Export 10/10"]
        E1["Audio Muxing reale in MP4/WebM\n+ Offline FFT Sync + Alpha/Resolution"]
        E2["SVG Vettoriale Multi-Style\n(Halftone Circles, Pixel Rects, Braille)"]
        E3["codeExporter 100% Fedele\n(GLSL + Multi-Layer + Zero GL Leak)"]
        E4["Async Non-Blocking .sh\n+ Live Template Previews & Mobile Drawers"]
    end

    subgraph S6["Sprint 6: Performance, E2E CI & Ecosystem (Sprint D)"]
        P1["Lazy Code-Splitting Three.js / VRM\n(-60% Initial Bundle Size)"]
        P2["Playwright E2E WebGL + Real GLSL Compile CI\n+ ZIP Round-Trip & Engine Unit Tests"]
        P3["NPM Runtime @glyphforge/player (~30KB)\n+ Optional Local MCP Bridge"]
    end

    S1 --> S2 --> S3
    S1 --> S4 --> S5 --> S6
    S2 --> S5
    S3 --> S5
```

### Tabella Riassuntiva dei 6 Sprint & Impatto sui Voti

| Sprint | Focus Principale | Settori portati a 9.5+ | Impatto Immediato per l'Utente |
| :--- | :--- | :--- | :--- |
| **Sprint 1** | **Stabilizzazione, `.glyph`, `Cmd+K`, WebGL2 HDR & Fix Critici** | App Shell (**9.2**), GPU Engine (**9.0**) | Elimina subito **tutti i bug bloccanti** (perdita dati in Paint/Nodi, collisioni `h`/`Ctrl+Z`, timeline ignorata in export, bug `mediaTex`, bloom banding WebGL2 HDR) + aggiunge `Cmd+K` e salvataggio completo `.glyph`. |
| **Sprint 2** | **Audio Pro (FFT 2048 + BPM + WebMIDI) & MediaPipe Webcam MoCap** | Audio/VJ (**9.6**), 3D/Live (**8.5**) | Trasforma l'Hub in un **vero strumento VJ/live**: musica sincronizzata precisa su bassi/medi/alti veri, beat detection, controller MIDI fisici e trasformazione live della tua silhouette/movimenti in umanoide ASCII. |
| **Sprint 3** | **3D Studio Pro (DRACO, PBR IBL, 3D Text, Gizmo) & N-Layer Seamless** | 3D Studio (**9.6**), GPU Engine (**9.7**) | Qualsiasi `.glb` Blender/Sketchfab si apre con riflessi PBR reali, controlli completi Rotazione/Scala/Gizmo, Testo 3D estruso, stack N-Layer e loop matematici perfetti. |
| **Sprint 4** | **Authoring Definitivo (Nodes Modulari, Timeline Bézier, GLSL IDE, Paint Animator)** | Node Graph (**9.5**), Timeline (**9.6**), GLSL (**9.5**), Paint (**9.7**) | Tutti e 4 i workspace raggiungono maturità da software commerciale: LFO/Math nel Node Graph, keyframe trascinabili + curve Bézier, GLSL con evidenziazione e auto-slider, Paint che esporta GIF/MP4/Spritesheet. |
| **Sprint 5** | **Export 10/10 (Audio Muxing, SVG Multi-Style, CodeExporter Completo) & UX** | Exporters (**9.8**), UX/Templates (**9.6**) | MP4/WebM con audio sincronizzato, SVG vettoriale fedele anche a Halftone/Pixel/Braille, export React/HTML/`<glyph-embed>` che supporta anche GLSL custom e Multi-Layer, anteprime live nei template e UI responsive mobile/tablet. |
| **Sprint 6** | **Code-Splitting, Playwright E2E WebGL, NPM `@glyphforge/player` & MCP** | Architettura/CI/Test (**9.6**) | Bundle iniziale tagliato del ~60%, CI con veri test WebGL headless + round-trip ZIP, pacchetto NPM pronto per il mercato e bridge MCP opzionale per agenti AI. |

---

### Prossimo Passo Consigliato
Per massimizzare subito stabilità e qualità percepita, consiglio di eseguire **Sprint 1** per primo (risolve tutti i bug critici scoperti dall'audit + WebGL2 HDR + `.glyph` + `Cmd+K` + Timeline baked negli export), e poi procedere con **Sprint 2 + 3** in parallelo tramite sub-agent!

Dimmi se approvi questo piano (**Proceed**) o se vuoi cambiare priorità a uno degli Sprint.
