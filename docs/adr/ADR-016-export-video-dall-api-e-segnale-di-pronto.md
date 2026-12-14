# ADR-016: Export video dall'API di automazione (chunk base64, un export alla volta) e segnale di pronto

**Stato**: Accettato
**Data**: 2026-12-13
**Contesto**: Piano v9 N4 (docs/audits/07-audit-finale-v8.md §8) e TD-051. Gli export video e a sequenza (MP4, WebM con alpha, PNG Seq .ZIP) esistevano solo nell'Export Center: un agente MCP o uno script poteva catturare un singolo frame (`capturePng`) ma non un clip. L'API e il bridge `postMessage` sono pubblici (iframe, relay su loopback, Copilot), quindi un export avviato da fuori deve essere limitato: puo costare minuti di GPU/CPU e decine di MB. In piu, da #46 l'API viene installata qualche ms dopo il mount (chunk su richiesta) senza un segnale di pronto: chi chiama subito perde la chiamata (TD-051).

---

## Scelta effettuata

1. **Stessa pipeline dell'Export Center, senza fork.** In `useExportActions` gli handler MP4, WebM alpha e PNG ZIP diventano "render" (restituiscono `{ blob, fileName }`) + download; l'API usa i render (`exports.render`), l'Export Center render + `downloadBlob`. Baking della timeline, bande audio offline, `renderDeterministicFrame` -> `renderStep` e ripristino dello stato sono gli stessi; il motore non cambia.
2. **Runner con limiti lato tab** (`src/utils/automationExport.ts`, nel chunk dell'API): opzioni validate (0,5-20 s, fps intero 1-60, massimo 600 frame), un export alla volta (`[EXPORT_BUSY]`), timeout ~170 s con `AbortController` piu una scadenza che libera lo stato anche se l'encoder ignora il segnale, risultato massimo 32 MiB, un solo risultato tenuto in memoria (liberato dal export successivo, da `releaseExport` o dopo 10 minuti). Un lock in `runBaked` impedisce che un export dall'Export Center e uno dall'API si mescolino sul motore.
3. **Binario a pezzi, non in un messaggio.** L'export restituisce solo metadati (`exportId`, `bytes`, `chunkCount`, `blobUrl`...); i byte si leggono con `readExportChunk(exportId, i)`: 4 MiB grezzi (~5,6 MB base64) per chiamata, sotto il limite di 16 MB per frame del relay, che resta invariato. Il `blobUrl` serve solo a chi sta nella stessa origine.
4. **Semantica sul relay.** Gli export sono `non-idempotent` (ogni chiamata renderizza di nuovo e genera un nuovo `exportId`): con `requestId` un export finito viene rigiocato senza secondo render, uno andato in timeout resta `outcomeUnknown` (verificare con `getExportStatus`). Timeout dedicato di 180 s per i tre metodi di export (gli altri restano a 30 s) e `cancelExport` best effort al timeout.
5. **MCP: file su disco, non byte nel contesto.** Il nuovo strumento `live_studio_export` legge tutti i chunk e scrive il file (0600, nome deciso dal server, cartella solo da `GLYPHART_EXPORT_DIR` o temp), restituendo il percorso.
6. **Segnale di pronto nel bundle principale** (`src/app/automationReady.ts`, chiamato da `main.tsx`): Promise `window.__GLYPHART_READY__`, evento DOM `glyphart:ready`, messaggio `glyphart:ready` a parent/opener solo verso le origini ammesse, buffer (max 32) delle `glyphart:call` arrivate prima dell'installazione.

## Alternative scartate

- **Restituire il file intero in base64 nella risposta.** Semplice, ma un MP4 di qualche MB in base64 supera presto il limite del frame WebSocket (16 MB) e finirebbe nel contesto del modello via `live_studio_call`. Alzare il limite del relay indebolisce una difesa esistente.
- **Frame binari WebSocket o un endpoint HTTP di download sul relay.** Piu efficiente, ma cambia il protocollo del relay (superficie CRITICA per la sicurezza) e richiede che il browser faccia upload verso il relay: piu codice nel relay zero-dipendenze, nuova revisione di sicurezza. I chunk JSON riusano il protocollo e i controlli esistenti.
- **Job asincrono puro (start -> poll -> read) senza attesa.** Evita timeout lunghi sul relay, ma obbliga ogni client a un ciclo di polling anche per clip di 2 s. Si tiene la chiamata bloccante (con timeout lungo) e `getExportStatus` per il polling facoltativo.
- **Accodare gli export invece di rifiutarli.** Una coda nascosta rende imprevedibili tempi e memoria; un errore `[EXPORT_BUSY]` esplicito e piu semplice da gestire per chi chiama.
- **Caricare l'API in modo sincrono (annullare #46) per evitare il segnale di pronto.** Riporterebbe ~70 kB nel bundle iniziale (budget M6).

## Trade-off

- Il trasferimento base64 costa +33% di byte e una chiamata per 4 MiB: accettabile per clip limitati a 32 MiB su loopback.
- Mentre un export API gira la viewport e ferma e la UI non lo mostra (TD-057); un export dall'Export Center nello stesso momento fallisce con un messaggio chiaro invece di corrompere i frame.
- Un chiamante ammesso puo tenere occupata la tab con export consecutivi (come poteva gia con altre chiamate costose).
- Il buffer delle chiamate precoci trattiene fino a 32 `MessageEvent` finche l'API non arriva.

## Criterio di falsificazione

La scelta va rivista se: (a) servono clip oltre 32 MiB o 600 frame in modo ricorrente (allora conviene un canale binario o un endpoint di download dedicato); (b) i client MCP chiedono export in parallelo su piu tab; (c) l'E2E `api-exports.spec.ts` o i golden degli export divergono tra Export Center e API (segno che la pipeline si e biforcata).

## Reversibilita

Si annulla togliendo i 7 metodi dalle allowlist (`aiAutomationApi.ts`, `live-relay.mjs`, `server.mjs`, `actionExecutor.ts`), lo strumento `live_studio_export` e `automationExport.ts`; la divisione render/download in `useExportActions` puo restare (comportamento dell'Export Center identico). Il segnale di pronto e additivo: rimuoverlo riporta TD-051. Nessun formato di file o dato persistente cambia; la versione dell'API tornerebbe 5.6.0 e i client che usano i nuovi metodi riceverebbero `Method "..." is not allowed.`. Costo: basso (circa mezza giornata con test e documentazione).
