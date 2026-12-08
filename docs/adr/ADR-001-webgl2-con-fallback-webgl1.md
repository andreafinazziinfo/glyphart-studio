# ADR-001: Rendering WebGL2 con fallback WebGL1

**Stato**: Accettato (retroattivo)
**Data**: 2026-12-06 (decisione presa durante lo sviluppo di v6.0, documentata a posteriori)
**Contesto**: Lo studio deve produrre ASCII/halftone/braille in tempo reale con piu passate (HDR, bloom, VFX) interamente lato client, e funzionare anche su GPU/browser vecchi o in ambienti senza GPU (CI con SwiftShader).

---

## Scelta effettuata

Motore `AsciiWebGLEngine` su **WebGL2** con pipeline multi-pass e texture HDR. Gli shader restano scritti in **GLSL ES 1.00 (WebGL1-safe)** cosi lo stesso codice gira anche sul contesto WebGL1 di fallback. Atlanti glifi a dimensioni potenza di due.

## Alternative scartate

- **WebGPU**: copertura browser ancora disomogenea e nessun fallback software in CI; riscrittura completa degli shader (WGSL).
- **Canvas 2D / calcolo su CPU**: troppo lento per HDR multi-pass e per export video in tempo reale.
- **Solo WebGL2 con GLSL ES 3.00**: shader piu comodi ma niente fallback e nessun test WebGL1 possibile.

## Trade-off

- Gli shader sono limitati al sottoinsieme GLSL ES 1.00 (niente `texelFetch`, loop a bound costante, regole sul `pow`).
- Due code path nel motore (`renderStep` ha complessita ciclomatica 89, vedi ledger TD-003).
- I test E2E in CI usano SwiftShader: non dicono nulla sulle prestazioni su GPU reale (azione locale in [LOCAL_ACTIONS.md](../../LOCAL_ACTIONS.md)).

## Criterio di falsificazione

Rivedere se: (a) WebGPU copre > 95% dei browser target **e** esiste un runner CI con WebGPU; (b) il fallback WebGL1 serve a < 1% delle sessioni (se mai misurato); (c) un effetto richiede feature non esprimibili in GLSL ES 1.00 in modo accettabile.

## Reversibilita

- **Come si annulla**: due strade distinte. (a) *Togliere il fallback WebGL1*: eliminare il ramo `getContext('webgl')` in `AsciiWebGLEngine` e la regola "GLSL ES 1.00" resterebbe valida (gli shader gia scritti continuano a girare su WebGL2). (b) *Passare a WebGPU*: riscrivere i pass in WGSL e il motore, mantenendo `renderStep` come contratto degli export.
- **Costo**: (a) basso (un ramo, un test di compatibilita); (b) **alto** (tutti gli shader di `src/engine/shaders.ts`, FBO HDR, atlanti, golden e snapshot di caratterizzazione da rigenerare).
- **Dati e formati**: nessuno. `.glyph` e `#preset` descrivono la configurazione, non l'API grafica; i file esportati non cambiano.
- **Prova che l'annullamento e riuscito**: snapshot `AsciiWebGLEngine.characterization*` e golden frame in CI invariati.

## Collegamenti

- [Indice ADR](./README.md) · [TECHNICAL_DEBT_LEDGER.md](../../TECHNICAL_DEBT_LEDGER.md) · [AGENTS.md](../../AGENTS.md)
- Test sicurezza shader: `src/__tests__/` (suite GLSL WebGL1)
