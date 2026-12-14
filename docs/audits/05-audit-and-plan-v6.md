# Audit Professionale v5.5 (Storico Completo) & Master Plan v6.0 — "AI-Native & Category Dominance 9.8+"

> [!WARNING]
> **Documento storico.** Scritto prima degli audit con evidenza eseguita ([v7](./06-audit-confirm-v7.md), [v8](./07-audit-finale-v8.md)): i voti sono auto-valutazioni non confrontabili, il prodotto si chiama ancora "GlyphForge" / "Plety" (legacy, ADR-006) e i numeri (tool MCP, test, righe) non sono quelli attuali. Si legge per la storia delle idee; lo stato attuale e in [`07-audit-finale-v8.md`](./07-audit-finale-v8.md), nel [ledger](../../TECHNICAL_DEBT_LEDGER.md) e in [LOCAL_ACTIONS.md](../../LOCAL_ACTIONS.md). Indice: [README](./README.md).

> [!IMPORTANT]
> Questo audit aggiorna lo storico completo dei report precedenti salvati nella conversazione ([hub_audit_and_plan_v3.md](./02-hub-audit-and-plan-v3.md), [competitive_plan_v4.md](./03-competitive-plan-v4.md), [audit_and_plan_v5.md](./04-audit-and-plan-v5.md)) con una verifica **severa e basata sul codice sorgente reale** della versione **v5.5** (`GlyphForge ASCII Hub`), includendo il nuovo 11° settore dedicato al **controllo autonomo tramite AI / MCP / Browser Automation API**.

---

## 1. Storico Evoluzione dei Voti (v2.0 → v4.0 → v5.5 → v5.5+AI → Target v6.0)

> [!NOTE]
> Nel passaggio da v2.0 (8 macro-settori) a v4.0 (10 settori tecnici) i criteri di valutazione sono stati inaspriti con audit riga-per-riga rispetto a software commerciali (*After Effects, Blender, TouchDesigner, Unicorn Studio, ASCII Motion*). La colonna **v5.5+AI** include il pacchetto AI Automation (`window.__GLYPHFORGE__`, `postMessage` RPC, 10 tool MCP, manuali e CI aggiornata) completato in questo turno.

| # | Settore | v2.0 (Base) | v4.0 (Audit Severo) | v5.5 (Pre-AI) | **v5.5 + AI / CI / Docs** | Target v6.0 | Delta vs v4.0 |
| :--- | :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **1** | **Core GPU Engine & Multi-Style (WebGL2 HDR, 5x N-Layer)** | 8.5 | 7.2 | 9.1 | **9.1 / 10** | **9.8 / 10** | `+1.9` |
| **2** | **3D Studio, 16 Sculture, SVG→3D, CC0 GLB, VRM & Gizmo** | 7.0 | 6.2 | 8.9 | **8.9 / 10** | **9.7 / 10** | `+2.7` |
| **3** | **Audio FFT 2048, Auto-BPM, WebMIDI & Webcam Vision/MoCap** | 7.4 | 4.5 | 8.4 | **8.4 / 10** | **9.6 / 10** | `+3.9` |
| **4** | **Visual Node Graph (Modulare LFO/Math/Audio/GLSL)** | 5.5 | 5.0 | 8.3 | **8.3 / 10** | **9.6 / 10** | `+3.3` |
| **5** | **ASCII Paint Pro Animator (Multi-Frame, Resize, Marquee)** | — | 6.4 | 8.8 | **8.8 / 10** | **9.7 / 10** | `+2.4` |
| **6** | **Live GLSL / Shadertoy Lab (`@slider`, `u_audio`, HL)** | — | 5.5 | 8.6 | **8.6 / 10** | **9.7 / 10** | `+3.1` |
| **7** | **Multi-Track Timeline & Motion (Drag KF, Bézier, Baked)** | 5.8 | 5.2 | 8.3 | **8.3 / 10** | **9.7 / 10** | `+3.1` |
| **8** | **Broadcast (MP4+Audio, GIF, ZIP), ANSI 24-bit & Code Export** | 8.0 | 6.6 | 8.9 | **8.9 / 10** | **9.8 / 10** | `+2.3` |
| **9** | **App Shell, UX Mobile, 60 Template Live, `.glyph` & Manuali** | 7.8 | 6.1 | 8.9 | **9.2 / 10** | **9.8 / 10** | `+3.1` |
| **10** | **Architettura, Code-Splitting, `@glyphforge/player`, CI & E2E** | — | 4.8 | 8.4 | **8.9 / 10** | **9.7 / 10** | `+4.1` |
| **11** | **AI-Native Control (MCP 10 Tool, `window.__GLYPHFORGE__`, `llms.txt`)** | — | — | 5.6 | **9.1 / 10** | **9.9 / 10** | *Nuovo* |
| — | **MEDIA COMPARABILE (Settori 1–10)** | *7.1* | **5.8 / 10** | **8.66 / 10** | **8.74 / 10** | **9.71 / 10** | **`+2.94`** |
| — | **MEDIA GLOBALE COMPLETA (Tutti gli 11 Settori)** | — | — | **8.38 / 10** | **8.77 / 10** | **9.73 / 10** | — |

---

## 2. Diagnosi Onesta Settore per Settore (Cosa Eccelle vs Bug/Gap Reali Residui)

### Punti di Forza Confermati nel Codice v5.5+AI
- **Motore GPU WebGL2 HDR (`RGBA16F`)** in [AsciiWebGLEngine.ts](../../src/engine/AsciiWebGLEngine.ts): 5 layer compositi ping-pong (`compositeFBOs[0..1]`), caching completo delle uniform locations, isolamento `threeTex`/`mediaTex`, recovery `webglcontextlost`, Seamless Loop matematico e 5 stili GPU nativi (*ASCII, Braille, Halftone, Pixel, Edge*).
- **Libreria Asset & Template senza pari sul mercato**: 16 sculture 3D procedurali animate offline ([ProceduralSculptures.ts](../../src/engine/ProceduralSculptures.ts)), estrusore **SVG → 3D** con 16 icone pronte, 12 modelli CC0 Khronos `.glb` ([assetLibrary.ts](../../src/data/assetLibrary.ts)) e **60 template** con anteprima live ([templates.ts](../../src/data/templates.ts)).
- **Controllo AI completo (Appena implementato)**:
  - Browser Automation API [aiAutomationApi.ts](../../src/utils/aiAutomationApi.ts) montata in [App.tsx](../../src/App.tsx) con 18 metodi (`window.__GLYPHFORGE__`) + bridge `postMessage` sicuro con allowlist (zero `eval`).
  - Server MCP [server.mjs](../../packages/mcp-bridge/server.mjs) potenziato da 4 a **10 tool** + **4 MCP resources** (generazione `.glyph` multi-layer/3D/timeline/GLSL, banner ANSI 24-bit, ispezione progetti, catalogo completo).
  - Documentazione per umani ([USER_MANUAL.md](../../docs/USER_MANUAL.md)), per AI ([AI_AGENT_GUIDE.md](../../docs/AI_AGENT_GUIDE.md)) e discovery standard [llms.txt](../../public/llms.txt).
  - CI GitHub Actions potenziata ([ci.yml](../../.github/workflows/ci.yml) e [deploy-pages.yml](../../.github/workflows/deploy-pages.yml)) con matrice Node 20/22, strict typecheck di `@glyphforge/player`, budget bundle `< 750 kB`, build single-file e job `e2e-webgl` con Playwright + Chromium SwiftShader.

### Bug & Limiti Reali Scoperti dall'Audit (Cosa Impedisce Ancora il 9.7+)

| Priorità | File / Modulo | Problema Reale Rilevato nel Codice | Impatto |
| :---: | :--- | :--- | :--- |
| **P0** | [AudioReactiveEngine.ts](../../src/engine/AudioReactiveEngine.ts#L667) + [App.tsx](../../src/App.tsx) | `extractOfflineAudioBands()` esiste ed è pronto, ma **non è ancora collegato** a `createTimelineBakedStep` negli export offline MP4/GIF: l'audio viene muxato nell'MP4, ma i visual reattivi all'audio restano statici nel render offline! | Settore 3 & 8 |
| **P0** | [codeExporter.ts](../../src/utils/codeExporter.ts) | Esporta solo il vecchio `cfg.overlay` a 2 layer (ignora lo stack 5x `cfg.layers[]`), chiama `gl.getUniformLocation()` ad ogni frame nel codice generato e mantiene riferimenti legacy `"Plety"`. | Settore 8 |
| **P1** | [AsciiWebGLEngine.ts](../../src/engine/AsciiWebGLEngine.ts) | Allocazione FBO morta `this.compositeFBO` (sostituita da `compositeFBOs[0..1]`), `setPausedOffscreen()` non collegato a `visibilitychange` + skip di `renderStep()`, e `captureAsciiFrame('svg')` omette trails/bloom/edge/font custom. | Settore 1 & 8 |
| **P1** | [GlslLabEditor.tsx](../../src/components/GlslLabEditor.tsx) | Muovere un `@slider` **ricompila lo shader GLSL** (con sostituzione regex) invece di aggiornare una `uniform float` live in WebGL → stutter durante lo scrubbing. | Settore 6 |
| **P1** | [ThreeModelRenderer.ts](../../src/engine/ThreeModelRenderer.ts) | `DRACOLoader` punta a CDN esterno (`gstatic`) nonostante i file WASM siano già emessi in `dist/assets/`; il Gizmo 3D non ha raycast per asse singolo (X/Y/Z); `PCFSoftShadowMap` non ancora attivo sulle luci. | Settore 2 |
| **P1** | [AsciiPaintStudio.tsx](../../src/components/AsciiPaintStudio.tsx) + [projectCodec.ts](../../src/utils/projectCodec.ts) | `normalizePaintSnapshot()` scarta `cols`/`rows` personalizzati in salvataggio `.glyph`; nessuna **autosave IndexedDB** anti-crash del browser. | Settore 5 & 9 |
| **P2** | [MultiTrackTimeline.tsx](../../src/components/MultiTrackTimeline.tsx) | I keyframe delle 4 corsie (Camera, Motion, VFX, Palette) restano ancora accoppiati in un unico array `TimelineKeyframe[]` e l'editor Bézier ha preset fissi anziché maniglie `(x1, y1, x2, y2)` trascinabili. | Settore 7 |
| **P2** | [packages/player/index.ts](../../packages/player/index.ts) + [App.tsx](../../src/App.tsx) | `@glyphforge/player` esporta `.ts` grezzo senza build distribuibile ESM/CJS/d.ts; `App.tsx` supera le 2.400 righe e beneficia di estrazione in custom hook modulari. | Settore 10 |

---

## 3. Come Diventare il Leader #1 Indiscusso (Cosa Nessun Competitor Ha)

Per portare **tutti gli 11 settori stabilmente tra 9.6 e 9.9/10** e staccare definitivamente *Unicorn Studio, ASCII Motion, Cables.gl, TouchDesigner Web e REXPaint*, la **v6.0** introduce 4 vantaggi competitivi impossibili da replicare in tempi brevi:

1. **Controllo AI Live Two-Way (WebSocket / BroadcastChannel MCP Bridge + Headless CLI Renderer):**
   - Oggi l'MCP genera `.glyph` / URL / ANSI offline e `window.__GLYPHFORGE__` controlla il tab via Playwright/console. Con un **canale WebSocket locale opzionale** (abilitabile con 1 click in UI), Cursor, Claude Code o Antigravity possono **guidare in diretta la tua finestra aperta dell'Hub** (modificare parametri, scrivere GLSL, aggiungere sculture 3D, fare screenshot PNG/SVG e renderizzare video!).
   - In più, una **CLI headless** (`npx glyphforge render project.glyph --mp4 out.mp4`) permette a pipeline CI e agenti AI di renderizzare animazioni batch da terminale.
2. **In-App Optional AI Copilot (100% Client-Side BYOK / WebGPU Local LLM):**
   - Pannello opzionale (spento di default, zero dipendenze obbligatorie) dove l'utente può collegare una propria API key o un modello locale (Ollama / WebLLM) e scrivere *"crea un drago olografico cyberpunk con bloom viola e 3 keyframe rotanti"* → il Copilot chiama direttamente `window.__GLYPHFORGE__`!
3. **Zero Compromessi sulla Fedeltà (Offline Audio-Reactive + Multi-Layer CodeExporter + Live GLSL Uniforms):**
   - Ogni export (MP4 con FFT offline sincronizzato, React/HTML 5-layer fedele, SVG con font custom/edge) produce esattamente ciò che si vede sul canvas live.
4. **Authoring Professionale v2 (Timeline a Tracce Indipendenti + Bézier Handle + Gizmo Raycast XYZ + IndexedDB Autosave + `@glyphforge/player` Dist):**
   - Chiude gli ultimi gap rispetto agli standard desktop (*After Effects / Blender*) restando 100% browser client-side.

---

## 4. Master Plan v6.0 — 4 Sprint Mirati (da 8.77 → 9.73 / 10)

```mermaid
flowchart TB
    subgraph S1["Sprint 1 — Quick-Win Bug & Fidelity Fixes (v5.6)"]
        B1["Wire extractOfflineAudioBands()\nin MP4 / GIF / ZIP Offline Exports"]
        B2["Upgrade codeExporter.ts\n(5-Layer Stack, Uniform Cache, Clean Branding)"]
        B3["Engine Cleanup: Remove Dead FBO,\nvisibilitychange Offscreen Pause, SVG Font/Edge"]
        B4["Fix Paint cols/rows in .glyph\n+ IndexedDB Crash Autosave"]
    end

    subgraph S2["Sprint 2 — Pro Authoring v2 (v5.8)"]
        P1["GLSL @slider Live WebGL Uniforms\n(Zero Recompile Scrubbing at 60 FPS)"]
        P2["3D Gizmo Per-Axis Raycast (X/Y/Z)\n+ Local Draco WASM + Real Shadow Maps"]
        P3["True Independent Timeline Tracks\n+ Interactive Cubic Bezier Curve Handles"]
        P4["Modular Node Graph Live Meters\n+ Paint Onion-Skin Color & Frame Copy/Paste"]
    end

    subgraph S3["Sprint 3 — AI-Native Live Dominance (v6.0)"]
        A1["Two-Way Live MCP WebSocket Relay\n(IDE Agent Controls Open Hub Tab Live)"]
        A2["Optional In-App AI Copilot Drawer\n(BYOK / Ollama / Local LLM -> __GLYPHFORGE__)"]
        A3["Headless CLI Batch Renderer\n(render .glyph -> MP4 / GIF / PNG / ANSI)"]
    end

    subgraph S4["Sprint 4 — Ecosystem & Architecture Polish (v6.0 Final)"]
        E1["Compiled @glyphforge/player Package\n(tsup ESM + CJS + .d.ts + <30kB Budget)"]
        E2["Refactor App.tsx into Modular Hooks\n(useTimeline, useExports, useAiBridge, useMedia)"]
        E3["Expanded Playwright WebGL E2E Suite\n(Verify __GLYPHFORGE__, 5-Layer, GLSL, 3D)"]
    end

    S1 --> S2 --> S3 --> S4
```

### Impatto Previsto per Sprint

| Sprint | Obiettivo Principale | Settori Portati a 9.6–9.9 | Stima Complessità |
| :--- | :--- | :--- | :---: |
| **Sprint 1** | **Fidelity & Bug Zero:** Offline FFT audio sync, CodeExporter 5-layer, offscreen pause, fix `.glyph` Paint cols/rows, IndexedDB autosave | GPU (**9.6**), Audio (**9.3**), Exporters (**9.6**), Paint (**9.3**) | Media (1 wave di sub-agent) |
| **Sprint 2** | **Authoring Pro v2:** Live GLSL `@slider` uniforms, 3D Gizmo XYZ raycast + Draco locale + ombre, Timeline indipendente con curve Bézier trascinabili | 3D (**9.7**), GLSL (**9.7**), Timeline (**9.7**), Nodes (**9.6**) | Medio-Alta (2–3 sub-agent in parallelo) |
| **Sprint 3** | **AI-Native Live Dominance:** Live MCP WebSocket two-way relay, AI Copilot opzionale BYOK/Ollama, CLI Batch Renderer | AI Control (**9.9**), Exporters (**9.8**) | Media (2 sub-agent in parallelo) |
| **Sprint 4** | **Packaging & Architettura 9.7+:** Build `@glyphforge/player` npm-ready, refactor modulare `App.tsx`, suite E2E WebGL completa | Architettura/CI (**9.7**), App Shell (**9.8**) | Media (2 sub-agent in parallelo) |

---

### Decisione Richiesta
Conferma se vuoi approvare questo **Master Plan v6.0** (`Proceed`) e da quale Sprint preferisci partire (consiglio **Sprint 1** per chiudere subito tutti i P0/P1 e superare la soglia **9.2+** di media globale, seguito da **Sprint 2 + 3** in parallelo).
