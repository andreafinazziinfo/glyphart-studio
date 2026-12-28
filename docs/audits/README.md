# Storico Audit, Voti & Master Plan — GlyphArt Studio

Questa cartella conserva lo **storico cronologico completo** di tutti gli audit tecnici (con i voti settore per settore) e dei master plan che hanno guidato l'evoluzione di **GlyphArt Studio** dalla v1.0 iniziale fino alla v6.0, seguiti dagli audit reali a 12 settori pesati (2026-12-06, v7, v8).

---

> [!IMPORTANT]
> **I report 01-05 sono storici.** Sono stati scritti prima dell'audit con evidenza eseguita (v7, v8): i voti sono **auto-valutazioni** (fino a 9,47 / 10 nella tabella sotto, contro 5,84 nell'audit reale del 2026-12-06), parlano di "GlyphForge" e non vanno usati per decidere. Si leggono per la storia delle idee; lo stato attuale e solo in [`08-audit-finale-v9.md`](./08-audit-finale-v9.md) (e nel [ledger](../../TECHNICAL_DEBT_LEDGER.md)).

---

## Indice Cronologico dei Report

| # | Report | Fase / Versione | Contenuto Principale |
| :---: | :--- | :--- | :--- |
| **01** *(storico)* | **[`01-implementation-plan-v1.md`](./01-implementation-plan-v1.md)** | **v1.0 – v2.0** | Architettura iniziale WebGL ASCII, prima roadmap Studio 3D, scene procedurali ed export base |
| **02** *(storico)* | **[`02-hub-audit-and-plan-v3.md`](./02-hub-audit-and-plan-v3.md)** | **v2.0 → v3.0** | Primo audit completo su 8 macro-settori (media **7.1 / 10**) e piano di evoluzione v3.0 |
| **03** *(storico)* | **[`03-competitive-plan-v4.md`](./03-competitive-plan-v4.md)** | **v3.0 → v4.0** | Analisi competitiva vs Unicorn Studio, ASCII Motion, Cables.gl, REXPaint e piano v4.0 (Paint Pro, GLSL Lab, Node Graph) |
| **04** *(storico)* | **[`04-audit-and-plan-v5.md`](./04-audit-and-plan-v5.md)** | **v4.0 → v5.0 / v5.5** | Audit severo riga-per-riga su 10 settori tecnici (media **5.8 / 10** → target **9.6 / 10**) + piano 5× N-Layer, 16 Sculture 3D, 60 Template, Audio FFT, `.glyph` |
| **05** *(storico)* | **[`05-audit-and-plan-v6.md`](./05-audit-and-plan-v6.md)** | **v5.5 → v6.0 (AI-Native)** | Audit su 11 settori (incluso controllo autonomo AI/MCP: media **8.77 / 10** → target **9.73 / 10**) e piano 4 Sprint v6.0 |
| **06** | **[`06-audit-confirm-v7.md`](./06-audit-confirm-v7.md)** | **Dopo PR #1–#11 (2026-12-07)** | Audit di conferma basato su comandi eseguiti, 12 settori pesati: **6,9 / 10** (precedente reale 5,8; stima 7,7 non confermata), Engineering Gate, maturity, top 10 gap |
| **07** | **[`07-audit-finale-v8.md`](./07-audit-finale-v8.md)** | **Dopo PR #12–#34 (2026-12-08)** | Audit finale con evidenza eseguita, stessi 12 settori e pesi: **7,75 / 10** (v7 6,90; iniziale 5,84), Engineering Gate, maturity (livello 3), DoD delle ultime PR, posizione competitiva, **Piano v9** (miglioramenti M1-M10 e nuove implementazioni N1-N5) |
| **08** | **[`08-audit-finale-v9.md`](./08-audit-finale-v9.md)** | **Dopo PR #36–#54 (2026-12-14)** | Audit finale con evidenza eseguita, stessi 12 settori e pesi: **8,42 / 10** (v8 7,75), mappa del Piano v9, maturita (livello 3), rischi residui, lettere owner A-Y, **Piano v10** (Q1-Q12 qualita, F1-F8 prodotto) |
| **09** | **[`09-piano-bundle.md`](./09-piano-bundle.md)** | **Piano bundle (2026-12-28)** | Misura del JS iniziale (668,23 kB raw / 199,24 kB gzip, margine gzip 0,88%), primi 15 contributori, 3 interventi STANDARD misurati (A+B+C: 182,25 kB gzip, margine 9,3%) e valutazione "alzare il budget" (TD-040) |

---

## Evoluzione Completa dei Voti (v2.0 → v4.0 → v5.5 → v5.5+AI → v6.0)

> Nel passaggio da **v2.0** (8 macro-settori) a **v4.0** (10 settori tecnici) i criteri di valutazione sono stati inaspriti con un audit severo riga-per-riga rispetto a software commerciali (*After Effects, Blender, TouchDesigner, Unicorn Studio, ASCII Motion*). Dalla **v5.5+AI** è stato aggiunto l'11° settore dedicato al controllo AI-native (`MCP`, Live WS Relay, Copilot, CLI).

| # | Settore | v2.0 | v4.0 (Audit Severo) | v5.5 (Pre-AI) | v5.5 + AI / CI | **v6.0 (Stato Attuale)** |
| :---: | :--- | :---: | :---: | :---: | :---: | :---: |
| **1** | **Core GPU Engine & Multi-Style (WebGL2 HDR, 5× N-Layer)** | 8.5 | 7.2 | 9.1 | 9.1 | **9.6 / 10** |
| **2** | **3D Studio, 16 Sculture, SVG→3D, CC0 GLB, VRM & Gizmo** | 7.0 | 6.2 | 8.9 | 8.9 | **9.4 / 10** |
| **3** | **Audio FFT 2048, Auto-BPM, WebMIDI & Webcam MoCap** | 7.4 | 4.5 | 8.4 | 8.4 | **9.3 / 10** |
| **4** | **Visual Node Graph (Modulare LFO + Live Meters)** | 5.5 | 5.0 | 8.3 | 8.3 | **9.4 / 10** |
| **5** | **ASCII Paint Pro Animator (Multi-Layer, Onion-Skin, Box-Draw)** | — | 6.4 | 8.8 | 8.8 | **9.4 / 10** |
| **6** | **Live GLSL / Shadertoy Lab (0ms `@slider`, `u_audio`)** | — | 5.5 | 8.6 | 8.6 | **9.5 / 10** |
| **7** | **Multi-Track Independent Timeline & Cubic Bézier** | 5.8 | 5.2 | 8.3 | 8.3 | **9.3 / 10** |
| **8** | **Broadcast Export (MP4+Audio+FFT, GIF, ZIP, ANSI, ~10 KB Player)** | 8.0 | 6.6 | 8.9 | 8.9 | **9.6 / 10** |
| **9** | **App Shell, 60 Template Live, `.glyph`, Autosave IDB & Docs** | 7.8 | 6.1 | 8.9 | 9.2 | **9.5 / 10** |
| **10** | **Architettura, Code-Splitting, CI Node 22/24 & Playwright E2E** | — | 4.8 | 8.4 | 8.9 | **9.5 / 10** |
| **11** | **AI-Native Control (12 MCP Tools, Live WS Relay, Copilot, CLI)** | — | — | 5.6 | 9.1 | **9.7 / 10** |
| — | **MEDIA COMPARABILE (Settori 1–10)** | *7.1* | **5.80 / 10** | **8.66 / 10** | **8.74 / 10** | **9.45 / 10** |
| — | **MEDIA GLOBALE COMPLETA (Tutti gli 11 Settori)** | — | — | **8.38 / 10** | **8.77 / 10** | **9.47 / 10** |

> [!WARNING]
> Le colonne v5.5 e v6.0 sono **auto-valutazioni** su settori di funzionalita e non sono confrontabili con l'audit reale a 12 settori pesati (5,84 il 2026-12-06, 6,90 il 2026-12-07 in [`06`](./06-audit-confirm-v7.md), **7,75 il 2026-12-08** in [`07`](./07-audit-finale-v8.md)). Il nome "GlyphForge" nei report 01-05 e legacy (ADR-006).

---

## Audit reali a 12 settori pesati (confrontabili)

| Settore | Peso | 2026-12-06 | v7 (2026-12-07) | v8 (2026-12-08) | **v9 (2026-12-14)** |
| :--- | :---: | :---: | :---: | :---: | :---: |
| Sicurezza | 15% | 6,0 | 7,8 | **8,2** | **8,6** |
| Funzionalita | 14% | 8,5 | 8,7 | **9,0** | **9,3** |
| Test | 12% | 4,0 | 6,0 | **7,5** | **8,7** |
| Architettura | 10% | 4,0 | 3,8 | **6,0** | **8,0** |
| Qualita del codice | 8% | 7,5 | 8,0 | **8,3** | **8,8** |
| Accessibilita | 7% | 3,5 | 6,5 | **7,8** | **8,1** |
| Performance | 7% | 7,0 | 7,0 | **7,8** | **8,5** |
| CI/CD e supply chain | 6% | 7,0 | 7,5 | **8,4** | **8,7** |
| Documentazione | 6% | 6,5 | 7,0 | **8,0** | **8,7** |
| Distribuzione | 6% | 4,0 | 5,0 | **5,5** | **5,8** |
| Affidabilita | 5% | 8,5 | 8,7 | **9,0** | **9,0** |
| Governance | 4% | 1,5 | 5,5 | **6,0** | **7,0** |
| **Totale pesato** | 100% | **5,84** | **6,90** | **7,75** | **8,42** |

---

*Vedi anche il [README principale](../../README.md), il [Manuale Utente (IT)](../USER_MANUAL.md) e la [Guida AI Agent & MCP](../AI_AGENT_GUIDE.md).*
