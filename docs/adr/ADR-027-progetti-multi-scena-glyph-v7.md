# ADR-027: Progetti multi-scena (`.glyph` v7) con variabili di progetto e pubblicazione per scena

**Stato**: Accettato (formato, migrazione, import/export, autosave, UI minima e pubblicazione per scena implementati; riproduzione ed export della sequenza aggiunti dopo da [ADR-XXX](./ADR-XXX-riproduzione-ed-export-della-sequenza.md), che cambia anche la lettura delle transizioni di tipo sconosciuto)
**Data**: 2026-12-21
**Contesto**: Piano v10 F4 (`docs/audits/08-audit-finale-v9.md` §8): più scene in un `.glyph`, transizioni sulla timeline, variabili condivise (Unicorn Studio: multi-scene, project variables). Tier CRITICO: il formato `.glyph` e l'import passano da `mergeStudioConfig` (5 ingressi), `parseGlyphProject` e `normalizeTimeline`. Vincoli del task: default invariati, i 45 snapshot di `config_import_paths` invariati, i file esistenti si importano byte per byte come oggi, `renderStep`, shader e `packages/mcp-bridge/*.mjs` non si toccano, un file v7 aperto da uno Studio vecchio deve fallire in modo sicuro e con un messaggio chiaro.

**Nota sui numeri di versione.** Il piano chiama "v5/v6" i file scritti dagli Studio 5.x e 6.x: hanno tutti `"format": "glyphart-project"` e `"version": "5.0"` (formato di ADR-005). Il nuovo formato è **v7** (`"version": "7.0"`); il numero 6 del formato non è mai stato scritto e resta inutilizzato, per non confonderlo con la versione dell'app (6.0.0).

## Scelta effettuata

### 1. Un identificatore di formato nuovo: `glyphart-multiscene`

```json
{
  "format": "glyphart-multiscene",
  "version": "7.0",
  "name": "...", "savedAt": 0,
  "activeScene": 0,
  "variables": [ { "name": "accent", "type": "color", "value": "#ff00aa" },
                 { "name": "glow2",  "type": "number", "value": { "ref": "glow1" } } ],
  "scenes": [ { "id": "scene_...", "name": "Intro",
                "config": { }, "timeline": { "duration": 8, "keyframes": [] }, "sceneObjects": [],
                "bindings": { "colors.1": "accent", "bloom": "glow2" },
                "transition": { "kind": "fade", "duration": 1 } } ],
  "paint": null, "nodeGraph": null, "remixOf": { }
}
```

- Ogni scena contiene esattamente ciò che un file v5 contiene per la sua unica scena (`config`, `timeline`, `sceneObjects`), più `bindings` e `transition`. Paint Pro, Node Graph e `remixOf` restano a livello di progetto, come in v5.
- **Perché un `format` diverso e non solo `version: "7.0"`**: tutti i lettori scritti prima di v7 (Studio ≤ 6.x, `@glyphart/mcp-bridge` `server.mjs` e `cli-render.mjs`) **non leggono `version`**: con lo stesso `format` aprirebbero in silenzio una parte del progetto (o un progetto vuoto). Con un `format` nuovo e senza chiavi `scene`/`colors`/`cellSize` al primo livello, tutti cadono nel ramo "formato non riconosciuto":
  - **Studio ≤ 6.x**: toast di errore «Formato non riconosciuto: carica un file .glyph v5.0 oppure un preset StudioConfig JSON.» Nessuno store viene scritto: il progetto aperto resta com'è.
  - **`mcp-bridge` / `cli-render`**: errore «Unrecognized .glyph file: expected format="glyphart-project" ...», nessun render.
  - **`@glyphart/player`**: la CLI `encode` esce con errore («could not read a preset from the input»); a runtime `parsePreset` non lancia mai per contratto e restituisce `{}`: il player mostra il suo aspetto predefinito **senza messaggio** (nessuna apertura parziale, ma nemmeno un avviso; TD-068 (3)).
  - **Studio ≥ v7 con un file di formato più recente** (`version` maggiore > 7): errore «Questo progetto usa il formato .glyph v8.0, più recente di questo Studio: aggiorna GlyphArt Studio per aprirlo.» (`codec.newerVersion`), nessuno store scritto.
- **Chi scrive v7**: solo «Salva .glyph» e l'autosave, e **solo** quando il progetto ha più di una scena o almeno una variabile (`toSavableProject`). Un progetto a scena singola senza variabili si salva in v5 identico a prima di F4. `exportGlyphProject` dell'API di automazione (e quindi MCP) **non cambia**: restituisce la scena aperta in v5 (superficie pubblica invariata, `docs/AI_AGENT_GUIDE.md` non toccata).

### 2. Import: v5 passa invariato, v7 riusa gli stessi validatori

- Nuovo ingresso `parseGlyphDocument` (`src/utils/multiSceneCodec.ts`), usato **solo** da `loadGlyphRaw` (file, drag & drop, API/relay `loadGlyphProject`, autosave). Se il testo non contiene l'identificatore v7 viene passato **così com'è** a `parseGlyphProject`: stesso risultato, stessi errori (test che confronta i due su 8 ingressi, e i 45 snapshot invariati). Il `#preset` URL e Copilot non passano di qui e non cambiano.
- Una scena v7 passa da `mergeStudioConfig`, `normalizeTimeline` e `normalizeSceneObjects` come un file v5: **nessuna strada nuova** perché un valore arrivi al motore. `parseGlyphProject` ha un solo ramo in più: un file v7 dato a chi si aspetta un progetto v5 (galleria, community) riceve «Progetto multi-scena (.glyph v7): aprilo nello Studio ...» invece di «formato non riconosciuto».
- **Limiti su input non fidato** (oltre a `MAX_GLYPH_BYTES` = 16 MiB, controllato prima di `JSON.parse`): ≤ 32 scene (≤ 1.000 voci grezze esaminate), ≤ 64 variabili (≤ 1.000 voci esaminate), ≤ 64 collegamenti per scena, nomi di variabile `^[A-Za-z_][A-Za-z0-9_]*$` ≤ 32 caratteri, numeri limitati a ±1e6, testo pulito e ≤ 200 caratteri, colori solo hex, transizioni `cut`/`fade` con durata 0-10 s, id di scena `[A-Za-z0-9_.:-]` unici (altrimenti rigenerati), `activeScene` riportato nell'intervallo. Ogni riparazione è contata nel toast («N elementi corretti o ignorati»).
- **Variabili**: valore letterale o riferimento `{ "ref": "altra" }` allo stesso tipo. `resolveVariables` segue le catene con un insieme dei visitati e una profondità massima di 16: riferimento sconosciuto, di tipo diverso, ciclo (anche su sé stesso) o catena troppo lunga lasciano la variabile **non risolta** (segnalata nel pannello), senza eccezioni. I collegamenti (`bindings`) accettano solo campi di una lista bianca (`BINDABLE_FIELDS`: 17 numerici, `kineticText`, `colors.0..3`) e una variabile esistente del tipo giusto; il valore passa da `sanitizeStudioConfigPatch` (stessi intervalli di ogni altro import).

### 3. Stato e UI

- Nuova slice `projectScenes` (`src/state/projectScenesStore.ts`, ADR-008): `scenes`, `activeIndex`, `variables`. La scena aperta vive nelle slice di sempre (config, timeline, oggetti 3D); `scenes[activeIndex]` è il suo ultimo snapshot, aggiornato al cambio di scena, al salvataggio e all'export. Lista vuota = progetto a scena singola (lo stato prima di F4). `App.tsx`: nessun `useState`, solo il cablaggio.
- Cambio di scena = stessa sequenza di scritture e chiamate al motore dell'apertura di un `.glyph` (`applySceneToStudio`: stop playback, `updateConfig`, durata, keyframe, oggetti 3D, compilazione dello shader). Come per l'import, il cambio entra nella cronologia undo.
- Scheda **Progetto** dell'Ispettore (prop opzionale `projectPanel` di `RightInspector`, componente caricato su richiesta): elenco delle scene (apri, esporta, elimina), aggiungi scena (copia di quella aperta), nome e transizione verso la successiva, striscia della sequenza con le dissolvenze, variabili (aggiungi, valore, campo collegato nella scena aperta, elimina). Lo snapshot di caratterizzazione di `RightInspector` (che non passa la prop) è identico.
- **Pubblicazione per scena**: «Esporta la scena come .glyph» scrive un progetto **v5** con le variabili già applicate: leggibile da ogni lettore (`@glyphart/player`, `cli-render`, galleria, Studio vecchi).
- **Transizioni**: nel formato (`transition` della scena uscente) e nel modello puro `src/utils/sceneSequence.ts` (`buildSequence`/`sampleSequence`: scena, tempo locale e peso della dissolvenza a un istante; la dissolvenza è limitata a metà della scena più corta così due transizioni non si sovrappongono). La UI le imposta e le disegna; **riprodurle e esportarle** (anteprima della sequenza, MP4 della sequenza con dissolvenza resa) è rimandato: TD-068.

## Alternative scartate

- **Stesso `format`, `version: "7.0"` e campi di primo livello = scena 1**: compatibile in avanti "a metà": uno Studio vecchio apre la scena 1 senza avvisi e, se l'utente salva, le altre scene sono perse. Viola il requisito "fallire in modo sicuro con un messaggio chiaro".
- **Stesso `format` e solo `scenes`, senza `config` al primo livello**: uno Studio vecchio applica i default e una timeline vuota con il toast «Progetto caricato»: perdita silenziosa.
- **Scrivere sempre v7** (anche per una scena): ogni progetto salvato diventerebbe illeggibile per `@glyphart/player`, `cli-render` e `mcp-bridge` (superfici pubbliche che il task vieta di toccare) e per tutti gli Studio installati. Scrivere il formato più vecchio che contiene il progetto non costa nulla.
- **Variabili come espressioni** (`"bloom": "=glow * 2"`): più potenti, ma un interprete di espressioni su input non fidato è una superficie d'attacco e di DoS molto più grande; i riferimenti semplici coprono il caso "un valore condiviso".
- **Transizioni rese nello shader** (mix di due render target): richiede un pass nuovo e il binding di `renderStep`, vietati dal task; rimandato a una PR CRITICA dedicata (TD-068).

## Trade-off

- Il formato ha due identificatori (`glyphart-project` per v5, `glyphart-multiscene` per v7): chi scrive un lettore esterno deve conoscerli entrambi. In cambio nessun lettore vecchio fraintende un file nuovo.
- La scena aperta e il suo snapshot possono divergere finché non si cambia scena o si salva: chi legge `projectScenes` direttamente deve passare da `currentScenes()` (`src/app/projectScenes.ts`).
- L'API di automazione e MCP vedono solo la scena aperta (export v5); caricare un v7 dall'API funziona (`loadGlyphProject`), ma non ci sono metodi per elencare o cambiare scena (TD-068).
- Bundle iniziale: +12,0 kB raw / +4,0 kB gzip (codec, slice, hook, testi); il pannello (8,2 kB) è un chunk a parte.

## Criterio di falsificazione

Da rivedere se: (a) uno qualsiasi dei 45 snapshot di `config_import_paths` o dei golden cambia per un file v5 (allora la delega a `parseGlyphProject` non è più trasparente); (b) un file v7 viene aperto "a metà" da un lettore senza errore (vuol dire che qualcuno ha iniziato a leggere `glyphart-multiscene` senza capirlo: va aggiunto il controllo della versione in quel lettore); (c) gli utenti chiedono la sequenza riprodotta o esportata con le transizioni: è TD-068, PR CRITICA su export; (d) servono variabili calcolate (espressioni): nuovo ADR, con un parser limitato e test di fuzzing.

## Reversibilita

- **Come si annulla**: `git revert` della PR. Si tolgono `multiSceneCodec`, `projectVariables`, `sceneSequence`, la slice `projectScenes`, `src/app/projectScenes.ts`, `useProjectScenesActions`, `ProjectTab`, la prop `projectPanel`, le chiavi i18n `scenes.*`/`vars.*` e il ramo `glyphart-multiscene` di `parseGlyphProject` e di `autosaveDb`.
- **Costo**: **basso** per il codice, **medio per i dati**: i file `.glyph` v7 salvati nel frattempo non si aprono più (errore «formato non riconosciuto», nessun danno allo stato). Prima del revert, aprire ogni progetto multi-scena e usare «Esporta la scena come .glyph» per ogni scena: i file v5 ottenuti restano leggibili ovunque. Un autosave v7 viene ignorato da uno Studio senza F4 (validazione fallita), non corrompe nulla.
- **Dati e formati**: v5 non cambia in nessuna direzione; v7 è additivo e isolato dal suo identificatore.

## Collegamenti

- [Indice ADR](./README.md) · [ADR-005](./ADR-005-formato-glyph-v5-e-codifica-preset-url.md) · [ADR-008](./ADR-008-store-esterni-per-slice-dello-stato-di-app.md) · [ADR-013](./ADR-013-galleria-locale-con-remix.md) · [ADR-016](./ADR-016-export-video-dall-api-e-segnale-di-pronto.md) · [Audit v9](../audits/08-audit-finale-v9.md) §8 F4 · [Threat model](../security/THREAT_MODEL.md) · [Pre-mortem import](../premortem/import-paths.md)
