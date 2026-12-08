# ADR-008: Store esterni per slice al posto dei `useState` di `App.tsx`

**Stato**: Accettato (passi 1, 2 e 3 attuati: tutto lo stato di progetto e degli input e in slice; restano in `App` 6 stati locali minori, vedi passo 3)
**Data**: 2026-12-07 (passo 3: 2026-12-08)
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

### Passo 2: stato di attuazione (PR4 passo 3, tier CRITICO)

- **Fatto**: slice `config` (`src/state/configStore.ts`) con `config`, `historyPast`, `historyFuture`, `pendingShaderCode`; azioni `update` / `undo` / `redo` / `setConfig` (grezzo, senza cronologia: webcam mocap, MIDI) / `setPendingShaderCode`. Soglia 350 ms e 30 passi ora costanti (`HISTORY_MERGE_MS`, `HISTORY_LIMIT`). `App` espone `updateConfig` con la stessa firma (facciata), nessun chiamante cambiato. Lo store iniziale nasce da `INITIAL_LOAD` (`#preset`), letto una volta al caricamento del modulo come prima.
- **Fatto**: slice `telemetry` (`src/state/telemetryStore.ts`): il motore riceve i setter stabili; si abbonano solo il badge FPS dell'header, `LiveTelemetryHud` e la command palette quando e aperta (selettore condizionale in `App`); `getState()` dell'API legge lo store al momento. Ri-render di `App` durante il playback: 4,0/s -> 0/s.
- **Prima** del refactor: 45 test di caratterizzazione sui 5 ingressi (`config_import_paths.characterization.test.tsx`), mai aggiornati nel PR.
- **Scostamenti dal piano**:
  - `configRef` **non** sparisce: resta lo specchio del config *committed* usato dagli handler per le patch annidate. Sostituirlo con `getState()` cambierebbe il risultato di piu chiamate nello stesso tick (Copilot, relay), come mostra il test "nested merges in ONE tick": e un bug esistente (TD-032) da correggere in una PR dedicata, non dentro un refactor. **Risolto** nella PR `fix/api-same-tick-updates`: `configRef` rimosso, gli handler leggono `getState()` al momento della chiamata (helper `latestConfig`), snapshot aggiornato consapevolmente.
  - L'effetto `engine.updateConfig(config)` **resta** un `useEffect` di `App` (nessun subscribe diretto): `App` deve comunque ri-renderizzare quando cambia il config, e il subscribe diretto cambierebbe il momento in cui il motore riceve il config rispetto al commit React. Da rivalutare quando `App` non leggera piu il config intero.
  - La cronologia usa come base l'ultimo stato dello store invece del config *committed*: differisce solo se nello stesso tick un aggiornamento senza cronologia precede uno con cronologia (prima il passo di undo non includeva il primo).
  - Trade-off gia noto (sopra) ora esteso al config: gli aggiornamenti dello store sono resi in lane sync; fuori dagli handler (rAF della timeline, mocap) il motore puo ricevere il config un frame prima di quanto avveniva con `useState`. Gli export non ne dipendono (il baking chiama il motore direttamente).
- **Prossimi**: `audioLevel` (ogni 3 frame con audio attivo, ancora in `App`), media/webcam, audio, MIDI, timeline (TD-032 chiuso; per timeline e oggetti 3D vedi TD-034). **Attuati nel passo 3** (sotto).

### Passo 3: stato di attuazione (PR `refactor/app-remaining-slices`, tier CRITICO)

- **Slice nuove** (una per commit, `npm run check` verde dopo ognuna), tutte per istanza in `createAppStores`:
  - `presets` (`presetStore.ts`): preset salvati; caricamento, migrazione dalla chiave legacy e persistenza in `localStorage` dentro la slice (subscribe al posto dell'effetto di `App`; scrittura iniziale mantenuta).
  - `timeline` (`timelineStore.ts`): keyframe, durata, playhead, flag di riproduzione, orbita mostrata; le modifiche ai keyframe (aggiungi con sostituzione entro 0,08 s sulla stessa maschera, sposta, duplica, elimina, easing, tracce, bezier) sono azioni della slice.
  - `scene` (`sceneStore.ts`): oggetti 3D del builder, etichetta del modello, clip e clip attiva; il bersaglio del gizmo (ultimo oggetto) e l'helper `activeSceneObject`; la modalita del gizmo resta in `ui`.
  - `audio` (`audioStore.ts`): modalita, etichetta, livello (spinto dal motore ogni 3 frame), telemetria audio (poll ogni 85 ms).
  - `media` (`mediaStore.ts`): webcam attiva, modalita vision, sensibilita, etichetta media, posizione video (poll ogni 200 ms). Elemento video e `MediaStream` restano ref di `App` (non sono stato).
  - `midi` (`midiStore.ts`): connessione, ingressi, mappature, target del MIDI Learn. Il `MidiEngine` resta un ref.
  - Workspace: era gia in `ui` dal passo 1.
- **Chi si abbona**: i campi ad alta frequenza li leggono solo i componenti che li mostrano. `StudioTimelineDock` (timeline, preset, spettro audio) e `StudioLeftSidebar` (scena, audio, media, MIDI) sono contenitori nuovi; `LeftSidebar` e `MultiTrackTimeline` non cambiano API (prop opzionale `audioLevelStore` aggiunta). La barra del livello audio si abbona da sola (`LiveAudioLevelBar`); `NodeGraphEditor` riceve `audioLevelStore` e aggiorna il suo ref con un subscribe, senza render. `App` legge con selettori solo campi lenti: keyframe, durata, flag di riproduzione, oggetti 3D, modalita audio, flag webcam.
- **TD-034 risolto nello stesso PR**: handler e hook di automazione leggono le slice con `getState()` al momento della chiamata (snapshot `.glyph`, baking degli export, aggiungi keyframe, `setKeyframes` senza durata, `getState`, workspace). 7 test nuovi, tutti rossi sul codice precedente.
- **Numeri** (`App.tsx`, prima = `main` dopo il merge di #27/#29): file 2.394 -> 2.284 righe (funzione `App` 2.220 -> 2.120), **`useState` 30 -> 7** (6 di stato + 1 che conserva gli store), hook base 103 -> 82 (+ `useStore` 7 -> 15). **Ri-render di `App` durante il playback con audio-reattivo attivo: 27/s -> 0/s** (livello ogni 3 frame + poll telemetria audio a 85 ms; nuovo scenario in `app_render_rate.test.tsx`, che ora conta i render di `App` con `useAiBridge`, chiamato una volta per render). Senza audio: 0/s (invariato). Il pannello sinistro con audio attivo si ri-renderizza 11,6/s (solo il poll della telemetria, prima 27/s insieme ad `App`).
- **Snapshot di caratterizzazione invariati** (motore, 5 ingressi di `mergeStudioConfig`): nessun `-u` nel PR.
- **Subscribe diretto del motore allo store del config: valutato e NON fatto.** Esperimento (poi annullato): `engine.updateConfig` chiamato da `stores.config.store.subscribe` al posto dell'effetto. Risultato: **31 test rossi** (30 in `config_import_paths.characterization` + 1 in `App.test`). Due cambi osservabili: (1) **ordine** delle chiamate al motore: il config arriva prima delle chiamate fatte dallo stesso handler dopo `updateConfig` (es. caricamento `.glyph`: `updateConfig` prima di `compileCustomShader` invece che dopo; template: prima di `setBuiltInSculpture`); (2) **numero**: un batch del relay da 8 `setConfig` produce 8 `engine.updateConfig` invece di 1 per commit, e al mount sparisce la spinta iniziale. Nessuno dei due e visibile a schermo oggi (tutto nello stesso task, nessun frame in mezzo), ma il task chiedeva prova di zero cambi e gli snapshot dicono il contrario; inoltre `App` legge ancora il config intero (lo passa a Inspector, Node Graph, Export, HUD), quindi il subscribe non toglierebbe render. Da rivalutare quando `App` non leggera piu il config intero: servira aggiornare consapevolmente gli snapshot dell'ordine delle chiamate.
- **Restano in `App`** (6 `useState`): template attivo, errore di compilazione GLSL, snapshot di ripristino Paint/Node Graph e i due contatori di revisione per l'autosave; piu i ref del motore e dei media. Sono legati agli handler che li impostano e non cambiano ad alta frequenza: estrarli non toglie render.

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

## Reversibilita

- **Come si annulla**: per slice. Ogni slice e nata in un commit separato e `updateConfig` e rimasto la facciata con la stessa firma: una slice si riporta in `useState` rimettendo lo stato in `App` e sostituendo `useStore(...)` con la variabile locale. Il passo 3 ha ridotto `App.tsx` da 30 a 7 `useState`; il ritorno completo vuol dire rifare il percorso al contrario.
- **Costo**: una slice **medio** (hook, `StudioLeftSidebar`/`StudioTimelineDock` che leggono dallo store, test come `app_render_rate`); tutte **alto** e senza vantaggio. Il subscribe diretto del motore e stato provato e **annullato** (31 test rossi): quello e il precedente di una marcia indietro riuscita.
- **Dati e formati**: nessun formato cambia. Gli store sono in memoria e per istanza; l'unica persistenza passa dalla slice dei preset in `localStorage` (`glyphart_presets_v1`) e da autosave/galleria, indipendenti dal meccanismo di stato. La slice `locale` e a livello di modulo (ADR-014).
- **Prova**: snapshot `config_import_paths` e motore invariati, `app_render_rate.test.tsx`.

## Collegamenti

- [Indice ADR](./README.md) · [TECHNICAL_DEBT_LEDGER.md](../../TECHNICAL_DEBT_LEDGER.md) (TD-001, TD-003) · [Audit v7](../audits/06-audit-confirm-v7.md)
