# ADR-013: Galleria locale con remix (IndexedDB)

**Stato**: Accettato
**Data**: 2026-12-08
**Contesto**: Fase 3 del piano ("galleria con remix"). L'utente vuole conservare piu lavori, ripartire da un lavoro altrui o dai template integrati e sapere da dove arriva un progetto. L'app e local-first: nessun backend, nessun account. Esiste gia un autosave (un solo slot, IndexedDB `glyphart_autosave_v1`) e la galleria dei 60 template (`TemplateGalleryModal`).

---

## Scelta effettuata

1. **Archivio**: IndexedDB `glyphart_gallery_v1` con due object store, `works` (metadati + miniatura, letti dalla griglia) e `projects` (il `.glyph` serializzato, letto solo su richiesta). Nessuna dipendenza nuova: un piccolo adattatore dietro l'interfaccia `GalleryStorage` (`src/gallery/galleryStorage.ts`), piu un adattatore in memoria per i test e con limite di quota simulabile (`fake-indexeddb` non e una devDependency).
2. **Servizio** (`galleryService.ts`): salva, elenca, carica, rinomina, duplica, elimina. Ogni lettura passa da `parseGlyphProject` (quindi `mergeStudioConfig`, `normalizeTimeline`, `normalizeSceneObjects`): i dati su disco non sono piu fidati di un file importato. Limiti: 60 lavori, 8 MB a progetto, 80 caratteri di nome, 200.000 caratteri di miniatura; quota e IndexedDB assente diventano errori italiani (`GalleryError`) mostrati nel dialogo e come toast.
3. **Formato `.glyph` retrocompatibile** (estende ADR-005 senza cambiare `version`): campo opzionale `remixOf: { source: 'template' | 'gallery' | 'file', id, name }`. `parseGlyphProject` lo valida (`normalizeRemixOf`) e lo scarta se malformato; i file senza il campo restano identici; i lettori vecchi ignorano la chiave sconosciuta. `buildCurrentGlyphProject` lo scrive solo se presente.
4. **Stato** (ADR-008): nuova slice `gallery` in `src/state/galleryStore.ts` (`open`, `remixOf`), nessun nuovo `useState` in `App.tsx`. `remixOf` e l'attribuzione del progetto *corrente*: `handleLoadGlyphRaw` la imposta da qualunque `.glyph` caricato (file, autosave, relay, galleria) e la azzera se il file non ne ha, cosi il salvataggio successivo la propaga.
5. **Remix** = caricare una copia come nuovo progetto senza titolo attraverso lo stesso percorso di import (`onLoadProject` = `handleLoadGlyphRaw`), con `remixOf` che punta all'originale. Salvare crea sempre un lavoro nuovo (nessun "aggiorna" in questa PR).
6. **Miniature**: dei lavori dell'utente, un PNG ridotto a 320x180 dal `capturePNG` del motore (ripiego JPEG se supera il tetto). Dei lavori "in evidenza" (i template), un disegno 2D statico (accenti + firma ASCII) generato in modo pigro quando la card entra nella vista e messo in cache: non tocca il motore, quindi sfogliare la galleria non puo alterare il progetto aperto.
7. **Condivisione**: lo stesso `#preset=` dell'Export Center (`encodeConfigToHash`, tetto `MAX_PRESET_HASH_CHARS`); contiene solo la configurazione.
8. **Chunk lazy**: `GalleryModal`, servizio, archivio e miniature stanno in un chunk separato (~22 kB), caricato alla prima apertura; nel bundle iniziale restano la slice, il pulsante in testata e `normalizeRemixOf` (+3,3 kB raw).
9. **Nessun metodo nuovo** in `window.__GLYPHART__` / postMessage / MCP: la galleria non e esposta all'automazione (superficie pubblica invariata, nessun aggiornamento di `docs/AI_AGENT_GUIDE.md`).

## Alternative scartate

- **localStorage**: ~5 MB di tetto per origine, sincrono, nessuna separazione metadati/payload: un solo lavoro con Paint lo riempirebbe.
- **Un solo object store con i progetti interi**: l'elenco leggerebbe fino a 480 MB per disegnare la griglia.
- **Miniature "live" dei template con il motore** (applicare ogni template, catturare, ripristinare): altererebbe il progetto aperto e costerebbe un render WebGL per card; il disegno 2D statico basta come anteprima.
- **Aggiungere `fake-indexeddb`** per testare l'adattatore reale: dipendenza nuova solo per i test; la copertura dell'adattatore IndexedDB resta agli E2E (vedi TD-038).
- **`remixOf` fuori dal `.glyph`** (solo nel record della galleria): l'attribuzione si perderebbe a ogni export/import.

## Trade-off

- I dati vivono solo nel browser: cancellare i dati del sito o la pressione di spazio li elimina; l'export `.glyph` per lavoro e il backup.
- Il link di condivisione porta l'aspetto, non timeline/3D/Paint/nodi.
- L'adattatore IndexedDB non ha test unitari (solo E2E). *(Superato il 2026-12-08, vedi nota sotto.)*

## Criterio di falsificazione

Se gli utenti perdono lavori per eviction del browser in modo ricorrente, chiedere `navigator.storage.persist()` e/o aggiungere un backup completo (ZIP). Se il limite di 60 lavori o 8 MB e troppo stretto nei dati reali, alzarlo con una stima di quota (`navigator.storage.estimate()`).

## Reversibilita

- **Come si annulla**: la galleria e un chunk lazy (~22 kB) piu la slice `gallery`, il pulsante in testata e `normalizeRemixOf`. Rimuoverli e basso; il punto delicato e il dato.
- **Costo**: codice **basso-medio** (`src/gallery/`, `src/components/gallery/`, E2E `sections/gallery`). Dati: i lavori vivono solo nell'IndexedDB `glyphart_gallery_v1` del browser dell'utente e **non c'e backup**: prima di rimuovere la funzione serve una versione che offra l'export di ogni lavoro (`.glyph`) e poi cancelli il database, altrimenti i dati restano orfani (non nocivi, ma invisibili) o, peggio, vengono persi.
- **Dati e formati**: `remixOf` e un campo opzionale del `.glyph` senza cambio di `version`: i lettori vecchi lo ignorano e `parseGlyphProject` lo scarta se malformato; quindi il formato non va ritirato. Nessun metodo dell'API di automazione da deprecare (la galleria non e esposta).
- **Prova**: E2E `sections/gallery`, snapshot di import invariati.

## Nota 2026-12-08 (Piano v9 M4): `fake-indexeddb` come devDependency

L'alternativa "Aggiungere `fake-indexeddb`" scartata sopra e stata riconsiderata: copertura di `galleryStorage.ts` 43% e di `autosaveDb.ts` 39%, e la logica di sanitizzazione dei record (`sanitizeMeta`, limiti di dimensione, quota) vive proprio nell'adattatore reale. Decisione: `fake-indexeddb` 6.x e **solo devDependency** (mai nel bundle ne in CI come passo a parte). Verifiche: licenza Apache-2.0 (compatibile con il progetto MIT, non ridistribuita), nessuna dipendenza transitiva, `npm audit` a 0 vulnerabilita. Un test di contratto (`src/__tests__/gallery_storage_contract.test.ts`) esegue le stesse asserzioni sull'adattatore in memoria e su `createIndexedDbStorage`, piu casi ostili (record corrotti, payload oltre il limite, quota, `indexedDB` assente o che lancia); `autosave_db.test.ts` copre l'autosave (IndexedDB, fallback `localStorage`, dati legacy GlyphForge). Copertura dopo la nota: `galleryStorage.ts` 98%, `autosaveDb.ts` 94%. L'E2E della galleria resta per il cablaggio con un IndexedDB vero.
