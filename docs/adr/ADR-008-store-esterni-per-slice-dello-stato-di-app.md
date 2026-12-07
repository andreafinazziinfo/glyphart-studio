# ADR-008: Store esterni per slice al posto dei `useState` di `App.tsx`

**Stato**: Accettato (passo 1 di 2)
**Data**: 2026-12-07
**Contesto**: `App` era una funzione di 2.548 righe con 52 `useState` e 133 chiamate a hook base, nessuno store (TD-001). Ogni nuovo stato finiva in `App`, ogni cambiamento (anche un toast o l'apertura di un modale) faceva ri-renderizzare tutto l'albero, e i componenti figli ricevevano decine di prop e setter. `updateConfig` ha 29 chiamanti diretti (47 simboli impattati, GitNexus) e `mergeStudioConfig` alimenta 5 percorsi di import: sono i punti piu rischiosi e non vanno toccati insieme al resto.

---

## Scelta effettuata

1. **Primitiva minima, senza dipendenze** (`src/state/createStore.ts`): `createStore(initial)` con `getState` / `setState(patch | updater)` / `subscribe`; lo stato e un oggetto immutabile, quindi e direttamente lo snapshot per `useSyncExternalStore`. Un patch con tutti i campi `Object.is`-uguali non notifica (come il bail-out di `useState`). `useStore(store, selector?)` e un hook su `useSyncExternalStore`; `fieldSetter(store, key)` produce un setter con la stessa firma di un setter `useState` (valore o updater), cosi la migrazione e 1:1.
2. **Store per istanza, non singleton di modulo** (`src/state/appStores.ts`): `App` crea i suoi store una volta (`useState(createAppStores)`) e li espone con `AppStoresContext`. Ogni mount parte da stato pulito come prima (test che montano `App` piu volte, HMR); i figli leggono lo store con `useAppStores()` invece di ricevere prop.
3. **Slice estratte in questo PR** (una per commit, nessun cambio di comportamento):
   - **a. UI** (`uiStore.ts`): workspace e montaggio pigro di Node Graph/Paint, pannelli, zen, HUD telemetria, gizmo, overlay drag&drop, visibilita dei modali (template, asset, command palette, copilot, export). La barra superiore e gli overlay del viewport sono spostati tali e quali in `StudioHeader` e `ViewportOverlays`.
   - **b. Toast** (`toastStore.ts`): `showToast` resta la stessa funzione (ora stabile), il banner e `ToastViewport`, che si abbona da solo: un toast non ri-renderizza piu `App`.
   - **c. Export / registrazione live** (`exportStore.ts`): stato `recording` / `recordSeconds`, `MediaRecorder` e timer. Il progresso degli export offline (MP4, GIF, ZIP, ANSI) resta locale a `ExportModal`, l'unico componente che lo mostra: spostarlo non porterebbe nulla.
4. **`updateConfig` resta la facciata**: firma e comportamento invariati (cronologia undo con soglia 350 ms e 30 passi), nessun chiamante cambia. `config`, cronologia, timeline, media/audio/MIDI restano in `App` in questo PR.

### Piano per il passo 2 (config, PR separata, tier CRITICO)

- Slice `config` con `config`, `historyPast`, `historyFuture`, `pendingShaderCode`; `updateConfig`, `undo`, `redo` diventano azioni dello store, e `App` espone ancora `updateConfig` con la stessa firma (facciata) per i 29 chiamanti. `configRef` sparisce (lo store e sempre aggiornato, `getState()`).
- L'effetto `engine.updateConfig(config)` diventa un `subscribe` diretto dello store al motore (nessun render React nel mezzo).
- I 5 ingressi di `mergeStudioConfig` (file `.glyph`, `#preset`, MCP/relay, Copilot, autosave) restano invariati e vengono coperti prima da test di caratterizzazione sul percorso import -> store -> motore.
- Poi, in ordine di rischio crescente: telemetria (`fps`/`telemetry`, aggiornate dal motore a ogni frame: oggi ri-renderizzano `App`), media/webcam, audio, MIDI, timeline.

## Alternative scartate

- **Zustand / Jotai / Redux Toolkit**: risolvono lo stesso problema ma aggiungono una dipendenza (licenza, CVE, bundle, ADR) per circa 60 righe di codice che React 19 offre gia con `useSyncExternalStore`. Zustand resta l'opzione naturale se servissero middleware (persist, devtools).
- **`useReducer` + Context unico**: un solo contesto con tutto lo stato fa ri-renderizzare ogni consumatore a ogni cambiamento; non permette selettori e non riduce l'accoppiamento.
- **Singleton di modulo** (`export const uiStore = createStore(...)`): piu semplice da importare, ma lo stato sopravvive tra mount (test, HMR) e la larghezza iniziale della finestra verrebbe letta all'import invece che al mount: cambio di comportamento.
- **Estrarre lo stato in custom hook** (`useUiState()` con `useState` dentro): riduce le righe di `App` ma lo stato resta nel suo ciclo di render; i figli continuano a dipendere da prop.

## Trade-off

- Gli aggiornamenti di uno store esterno vengono resi da React in modo sincrono (lane sync), mentre i `useState` rimasti in `App` usano la lane di default fuori dagli handler: in un flusso asincrono che aggiorna entrambi (es. caricamento `.glyph` con Paint: `setPaintMounted(true)` + `setPaintRestored(...)`) ci puo essere un render intermedio in cui il workspace e montato e lo snapshot arriva al render successivo. Il componente gestisce gia lo snapshot come prop che cambia (versione), e i test di round-trip passano; il passo 2 elimina il caso spostando anche quello stato.
- `App` si abbona ancora all'intera slice UI (un cambio UI ri-renderizza `App`, come prima). Restringere con selettori e un'ottimizzazione successiva, non un requisito.
- I setter degli store sono stabili ma il linter non lo sa: compaiono nelle liste di dipendenze degli hook (innocuo).
- Nessuna pulizia del registratore all'unmount di `App`: era cosi anche prima (comportamento invariato); `dispose()` esiste per quando servira.

## Criterio di falsificazione

Rivedere se: serve persistenza o devtools dello stato (valutare Zustand con ADR), **oppure** il passo 2 richiede piu di ~100 righe aggiuntive di infrastruttura nella primitiva, **oppure** compare un bug di stato incoerente (tearing) attribuibile alla convivenza store esterni / `useState`.

## Collegamenti

- [Indice ADR](./README.md) · [TECHNICAL_DEBT_LEDGER.md](../../TECHNICAL_DEBT_LEDGER.md) (TD-001, TD-003) · [Audit v7](../audits/06-audit-confirm-v7.md)
