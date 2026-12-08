# ADR-010: Struttura di ASCII Paint: moduli puri, hook per responsabilita e pannelli presentazionali

**Stato**: Accettato
**Data**: 2026-12-07
**Contesto**: `AsciiPaintStudio.tsx` era un file da 4.025 righe con un solo componente da 2.882 righe, 87 chiamate a hook e complessita ciclomatica 74 (TD-002, TD-003). Algoritmi (rasterizzazione, flood fill, box drawing, compositing, codec degli snapshot, export) e stato (frame, livelli, cronologia, strumento, input) vivevano nella stessa chiusura: nessuna parte era testabile da sola. Paint e un chunk caricato su richiesta e montato una sola volta da `App` (`PanelErrorBoundary` + `Suspense`); la sua interfaccia pubblica sono le props e i tipi `AsciiPaintSnapshot` / `AsciiPaintRestoredSnapshot`.

---

## Scelta effettuata

1. **Prima la rete di sicurezza**: 46 test di caratterizzazione (`src/__tests__/AsciiPaintStudio.characterization.test.tsx`) scritti sul codice invariato, solo tramite il contratto pubblico (getter dello snapshot, cioe `exportGlyphProject().paint`, `onSnapshotChange`, `onContentChange`, byte di ogni download, log delle chiamate al contesto 2D). Copertura del file 98,7% righe. Mai aggiornati durante il refactor.
2. **Moduli puri** in `src/components/paint/` (nessun React): `shapes`, `floodFill`, `boxDraw`, `grid`, `layerOps`, `history`, `keyboard`, `snapshot`, `exporters`, `starterFrame`, `canvasRender` (compositor 2D e vista dell'editor, una funzione per overlay), `exportCanvas` (GIF, spritesheet, canvas per la GPU). 34 test unitari.
3. **Hook per responsabilita**, chiamati in ordine fisso dal componente: `usePaintDocument` (frame, livelli, selezione, solo, fps, riproduzione, cursore testo, contratto dello snapshot, ripristino) con `usePaintHistory`; `useBrushSettings` / `useViewSettings`; `usePaintCanvas` (render + rAF) e `usePlaybackLoop`; `usePaintPointer`; `usePaintKeyboard`; `useLayerActions` / `useFrameActions`; `usePaintExports`. I ref che servono a 60 fps (frame correnti, griglia di lavoro, anteprima, hover) restano ref, raggruppati in oggetti stabili.
4. **Pannelli presentazionali** con il JSX spostato tale e quale: `PaintToolbar`, `PaintExportBar`, `PaintColorBar`, `PaintCanvasView` (con HUD), `PaintLayersPanel`, `PaintTimelineDock`. Il DOM prodotto e identico al vecchio componente (verificato su 15 stati con un test di parita temporaneo).
5. **Ratchet**: regola ESLint `complexity: 21` su `AsciiPaintStudio.tsx` e `src/components/paint/**` (massimo raggiunto: `generateAnsi24Bit`).

## Alternative scartate

- **Store esterno per Paint (pattern ADR-008)**: utile in `App` perche molti figli leggevano lo stesso stato e ogni cambio ri-renderizzava tutto. In Paint lo stato e privato di un solo albero, montato una volta; uno store avrebbe cambiato i tempi di aggiornamento (lane sync, vedi il trade-off di ADR-008) senza ridurre i render. Rivalutabile se un altro workspace deve leggere lo stato di Paint dal vivo.
- **`useReducer` unico**: un reducer con ~30 azioni avrebbe solo spostato la complessita (lo `switch` supera il ratchet) e cambiato l'ordine degli aggiornamenti rispetto ai `setState` attuali, che i test fissano.
- **Riscrivere il renderer su un canvas per livello o su WebGL**: cambio di comportamento (pixel, prestazioni), fuori dallo scopo di un refactor.

## Trade-off

- Il chunk lazy `AsciiPaintStudio` cresce da 63,9 a 73,1 kB (gzip 17,6 -> 21,5 kB): i nomi delle proprieta degli oggetti restituiti dagli hook non vengono abbreviati dal minificatore. Il carico iniziale non cambia (entry 496,6 kB invariato). Debito registrato (TD-035).
- I pannelli ricevono gli oggetti degli hook come props: si ri-renderizzano a ogni render di Paint, come prima (nessuna memoizzazione aggiunta, nessun cambio di comportamento).
- Gli hook si passano oggetti (`doc`, `brush`, `view`): accoppiamento esplicito ma meno props da elencare.

## Criterio di falsificazione

Rivedere se: una nuova funzione di Paint richiede di alzare il ratchet di complessita, **oppure** un hook supera ~300 righe o deve leggere lo stato di un altro hook tramite ref per funzionare, **oppure** un altro workspace deve osservare lo stato di Paint dal vivo (allora valutare uno store per slice come in ADR-008).

## Reversibilita

- **Come si annulla**: `git revert` della PR del refactor (`refactor/paint-studio-split`) riporta il file unico da 4.025 righe; comportamento e DOM sono identici perche fissati da 46 test di caratterizzazione. Piu realistico: unire di nuovo un singolo hook o pannello se la divisione si rivela scomoda.
- **Costo**: **medio-alto** per il ritorno completo (e inutile: il file monolitico violava `complexity` 74), **basso** per un singolo hook. Il ratchet ESLint `complexity: 21` andrebbe tolto o alzato.
- **Dati e formati**: nessuno. Il contratto con il resto (`AsciiPaintSnapshot` nel `.glyph`, props del componente) e invariato dal refactor.
- **Prova**: `AsciiPaintStudio.characterization.test.tsx` senza `-u`, E2E `sections/paint`.

## Collegamenti

- [Indice ADR](./README.md) · [ADR-008](./ADR-008-store-esterni-per-slice-dello-stato-di-app.md) · [TECHNICAL_DEBT_LEDGER.md](../../TECHNICAL_DEBT_LEDGER.md) (TD-002, TD-003, TD-035)
