# Analisi Competitor & Piano Market-Leader v4.0 — Diventare il #1 nell'ASCII & Textmode Studio

> [!WARNING]
> **Documento storico.** Scritto prima degli audit con evidenza eseguita ([v7](./06-audit-confirm-v7.md), [v8](./07-audit-finale-v8.md)): i voti sono auto-valutazioni non confrontabili, il prodotto si chiama ancora "GlyphForge" / "Plety" (legacy, ADR-006) e i numeri (tool MCP, test, righe) non sono quelli attuali. Si legge per la storia delle idee; lo stato attuale e in [`07-audit-finale-v8.md`](./07-audit-finale-v8.md), nel [ledger](../../TECHNICAL_DEBT_LEDGER.md) e in [LOCAL_ACTIONS.md](../../LOCAL_ACTIONS.md). Indice: [README](./README.md).

---

## 1. Benchmark Competitor Reale (Chi domina oggi e cosa ha in più)

Abbiamo analizzato i 6 principali player nel mondo WebGL, ASCII Motion e Textmode creativo:

| Competitor | Modello / Stack | Cosa ha che noi **non abbiamo ancora** | Dove **noi li battiamo già oggi (Hub 3.0)** |
| :--- | :--- | :--- | :--- |
| **[Unicorn Studio](https://www.unicorn.studio/)** | SaaS Closed-Source ($14/mo) · WebGL2 | • **Canvas spaziale a Layer** (sovrapporre Testo + 3D + Video + Effetti con *Blend Modes* e *Maschere*)<br>• **Trigger interattivi** (*Scroll, Hover, Appear*) + **Runtime Variables** per sviluppatori<br>• **Live Custom GLSL Editor** integrato<br>• **130+ Template remixabili** + **Performance Estimator** (draw call / ms / auto-pause offscreen)<br>• **Server MCP** per controllo da agenti AI | Noi siamo **100% Open-Source & Client-Side**, abbiamo **64-ASCII + Sobel Edge**, **3D Humanoid VRM/GLB + Pose**, **ASCII Paint**, **Audio FFT Matrix** e **MP4/GIF offline** gratis. |
| **[ASCII Motion](https://ascii-motion.com/)** | Open-Source Browser Studio | • **Multi-Layer ASCII Paint** con visibilità, *Solo (S)*, ordine layer e **Transform Keyframe per layer**<br>• **Export ANSI 24-bit per Terminale** (`.ans` / escape codes eseguibili in `bash`/`zsh`)<br>• **Export Image Sequence (ZIP di PNG)** per After Effects / DaVinci<br>• **MCP live-sync** per editing via AI | Loro non hanno **3D Raymarching**, **Three.js VRM/GLB**, **Fluid GPU**, **Node Graph**, **Unreal Bloom Multi-Pass** né **Audio FFT Routing**. |
| **[ASCII Magic](https://www.ascii-magic.com/) / [Bitgrain](https://bitgrain.app/)** | Web Tool Freemium | • **Modalità Stile Multiplo** oltre l'ASCII: **Halftone Dots, Pixel Art, Voxel, Mosaic, Atkinson / Floyd-Steinberg Dithering**<br>• **Upload Font `.ttf`/`.woff2` custom** drag-and-drop | Noi abbiamo animazioni 3D/Fluid 60 FPS, Node Graph, Timeline Bézier, Pose Umanoide e Export React/HTML autonomo. |
| **[Cables.gl](https://cables.gl/)** | Visual Node WebGL | • **Libreria nodi espandibile** (operatori matematici, LFO, audio, shader custom) con esportazione `.zip` ultra-leggera solo dei nodi usati | Cables è complesso per i designer e non ha né ASCII HD né Paint né 3D Humanoid pronti. |
| **[REXPaint](https://www.gridsagegames.com/rexpaint/) / [Playscii](https://jp.itch.io/playscii)** | Desktop ASCII/ANSI | • **Colorazione separata Testo + Sfondo per ogni singola cella** nel Paint<br>• **Smart Box-Drawing Brush** (disegna automaticamente angoli `┌ ─ ┐ │ └ ┘` con un tratto) | Loro sono tool desktop 2D senza GPU VFX, 3D o Video/Web export moderno. |
| **[textmode.js](https://code.textmode.art/) / [play.core](https://github.com/ertdfgcvb/play.core)** | Librerie Creative Coding | • **Live Code Playground** integrato (scrivi 10 righe di JS/GLSL e vedi l'animazione in tempo reale)<br>• **Pacchetto NPM leggero** riusabile in qualsiasi app | Noi siamo un vero Studio No-Code completo con Timeline, 3D Builder, Node Graph e Broadcast Export. |

---

## 2. Il Nostro "Unfair Advantage" (Come diventare il #1 assoluto)

Nessun prodotto sul mercato oggi unisce:
1. **La potenza 3D + VFX + Layer di Unicorn Studio**,
2. **La precisione artigianale ASCII/ANSI di ASCII Motion & REXPaint**,
3. **La libertà modulare di Cables.gl**,
4. **La totale gratuità Open-Source, 100% Client-Side e Zero Lock-In**!

---

## 3. Piano Implementazioni v4.0 ("Category Leader Pack")

```mermaid
flowchart LR
    subgraph S1["Sprint A: Compositor & Stili"]
        A1["Multi-Layer Stack\n(Add, Screen, Mask, Opacity)"]
        A2["Multi-Style Engine\n(ASCII, Halftone, Pixel, Atkinson)"]
        A3["Upload Font .TTF / .WOFF2"]
    end

    subgraph S2["Sprint B: Pro Authoring"]
        B1["Live GLSL / Shadertoy Lab\n(Hot-Reload + Error Line)"]
        B2["ASCII Paint Pro\n(Multi-Layer, FG+BG, Box-Draw)"]
        B3["24+ Remixable Templates\n(Hero, Humanoid, Cyber, Retro)"]
    end

    subgraph S3["Sprint C: Web & Terminal Pro"]
        C1["Export ANSI 24-Bit (.ans / .sh)\n+ PNG Sequence ZIP"]
        C2["Scroll / Hover Embed Triggers\n+ Runtime Variables (<glyph-embed>)"]
        C3["GPU Telemetry HUD\n(Draw Calls, Frame ms, Auto-Pause)"]
    end

    subgraph S4["Sprint D: Ecosystem & AI"]
        D1["NPM Runtime Package\n(~30KB gzipped WebGL player)"]
        D2["Optional Local MCP Bridge\n(Sync con Cursor / Claude / Antigravity)"]
    end

    S1 --> S2 --> S3 --> S4
```

### Dettaglio Operativo dei 4 Nuovi Sprint (v4.0)

#### Sprint A — Multi-Layer Compositor, Multi-Style Engine & Custom Fonts
- **Layer Stack Compositor (stile Figma / Unicorn Studio):** sovrapponi 2–3 sorgenti contemporaneamente (es. *Humanoid 3D* sopra *Liquid Ribbons* + *Kinetic Text* in primo piano) con **Opacity**, **Blend Modes** (`Normal`, `Add`, `Screen`, `Difference`, `Mask`) e visibilità/solo per layer.
- **Multi-Style Renderer (stile ASCII Magic):** aggiungi al pass finale la scelta tra **ASCII HD 64**, **Halftone Dots** (retino tipografico circolare), **Pixel / Mosaic**, **Braille Matrix** e **Atkinson / Floyd-Steinberg Error-Diffusion Dithering**.
- **Custom Font Loader (`FontFace` API):** trascina qualsiasi file `.ttf`, `.otf` o `.woff2` (es. *JetBrains Mono, IBM Plex, VGA DOS, UrsaFont*) per ricostruire all'istante l'atlante GPU `512×1024`.

#### Sprint B — Live GLSL Lab, ASCII Paint Multi-Layer & Template Gallery
- **Live GLSL / Shadertoy Editor:** quarta modalità workspace (`GLSL Lab`) con editor live, compilazione istantanea, diagnostica riga d'errore e wrapper compatibile con gli shader di *Shadertoy* (`iTime`, `iResolution`, `iMouse`) filtrati subito dal motore ASCII!
- **ASCII Paint Pro (stile ASCII Motion + REXPaint):** aggiungi **Multi-Layer nel Paint** (visibilità, Solo, reorder), colore **FG + BG separato per cella**, e **Smart Box-Drawing Brush** (`┌─┐│└┘`) per disegnare interfacce e frame sci-fi in secondi.
- **Galleria 24+ Template Remixabili:** modal "Templates" con anteprime organizzate per caso d'uso (*SaaS Hero*, *Cyber Humanoid*, *Audio Visualizer*, *Retro CRT Terminal*, *Product 3D Showcase*, *Typography Loop*).

#### Sprint C — Export Terminale ANSI 24-Bit, PNG Sequence ZIP & Web Embed Pro
- **ANSI 24-Bit TrueColor Export (`.ans` & script `.sh` eseguibile):** esporta frame o animazioni riproducibili direttamente nel terminale Linux/macOS (`cat animation.ans` o `bash play.sh`) con codici escape RGB `\x1b[38;2;R;G;Bm`!
- **PNG Frame Sequence (`.zip`):** esporta fotogrammi numerati (`frame_0001.png`...) pronti per *After Effects*, *Premiere* e *DaVinci Resolve*.
- **Scroll / Hover Triggers & `<glyph-embed>`:** negli export React/HTML, aggiungi `IntersectionObserver` **auto-pause quando fuori schermo** (risparmio batteria/GPU come Unicorn Studio) + prop `scrollReactive` e `hoverBoost`!
- **GPU Performance Telemetry HUD:** mostra FPS, frame time (`ms`), numero di pass GPU, risoluzione FBO e memoria stimata.

#### Sprint D — Ecosistema Open-Source (NPM Runtime & MCP Bridge)
- **Pacchetto NPM leggero (`@glyphforge/react` / `<glyph-canvas>`):** runtime isolato ~30KB gzipped che carica un preset JSON/URL in qualsiasi sito Next.js, Framer o Webflow.
- **Local MCP Bridge (opzionale per sviluppatori):** espone strumenti MCP per leggere/modificare parametri, generare animazioni da agenti AI e sincronizzare live lo studio aperto nel browser.

---

## 4. Scelta del Nome per il tuo Profilo GitHub

Ecco i **6 migliori nomi** valutati per impatto su GitHub, posizionamento open-source e facilità di memorizzazione:

| Nome Consigliato | Repo GitHub | Perché sceglierlo |
| :--- | :--- | :--- |
| **1. `GlyphForge`** *(Top Choice)* | `tuo-user/glyphforge` | Forte, professionale, memorabile come *Blender / Figma / Foundry*. Copre ASCII, 3D, Braille, Halftone e Font custom (non limita solo all'ASCII classico). |
| **2. `ASCIIForge`** | `tuo-user/asciiforge` | Massimo punteggio SEO nelle ricerche GitHub ("ascii"). Chi cerca tool ASCII lo trova immediatamente. |
| **3. `LumaGlyph`** | `tuo-user/lumaglyph` | Evoca luce, bloom liquido e glifi. Perfetto se vuoi puntare sull'estetica cinematografica/luxury (stile Apple/Stripe). |
| **4. `TextmodeStudio`** | `tuo-user/textmode-studio` | Chiarissimo, autorevole, posizionato direttamente accanto a *Unicorn Studio* e *ASCII Motion*. |
| **5. `PletyStudio`** | `tuo-user/plety-studio` | Continuità totale se vuoi legarlo al brand *Plety* del progetto iniziale. |
| **6. `VortexASCII`** | `tuo-user/vortex-ascii` | Molto impattante per la parte onde 3D, fluido e VFX. |

> [!TIP]
> Il repository locale è già stato preparato con il nome `glyphforge-ascii-hub` (facilmente rinominabile in 5 secondi in qualsiasi nome tu scelga tra questi prima del `git push`).
