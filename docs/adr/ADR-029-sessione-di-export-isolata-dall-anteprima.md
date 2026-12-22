# ADR-029: Sessione di export isolata dall'anteprima dal vivo

**Stato**: Accettato
**Data**: 2026-12-22
**Contesto**: TD-071 (scoperto con [ADR-028](./ADR-028-render-headless-da-riga-di-comando.md)). Gli export della Studio partivano dal tempo di simulazione dell'anteprima e ereditavano i buffer di scie, smoothing temporale e fluido riempiti dai frame dal vivo: due export uguali dalla stessa scheda davano frame diversi. Tier CRITICO: tutti gli export animati (MP4, GIF, WebM alfa, PNG ZIP, ANSI animato, loop 9:16, API e MCP) passano da `createTimelineBakedStep` e `renderStep`.

## Scelta effettuata

Un nuovo metodo del motore, `AsciiWebGLEngine.beginExportSession()`, chiamato da `createTimelineBakedStep`. Mette da parte lo stato dell'anteprima, prepara quello iniziale dell'export e restituisce la funzione che rimette tutto a posto. `renderStep`, i suoi pass e gli shader **non cambiano**.

| Stato che si accumula tra i frame | All'inizio dell'export | Alla fine |
|---|---|---|
| Tempo di simulazione, contatore dei frame (`iFrame`) | 0 | valore di prima |
| Buffer di scie/smoothing e del fluido (coppie ping-pong) | coppia nuova, pulita | tornano gli stessi buffer, mai toccati |
| Puntatore smussato | centro (0,5; 0,5) | posizione dal vivo, compresi i movimenti fatti durante l'export |
| Orbita | l'inquadratura scelta dall'utente, gia assestata | orbita dal vivo, compresi i gesti fatti durante l'export (mouse e tastiera, anche con «riduci movimento») |
| Livelli audio senza bande offline | silenzio (un microfono resta dal vivo) | dal vivo |
| 3D: clip, dissolvenza tra clip, molle e UV dei VRM, rotazione automatica degli oggetti, focale | come appena caricati (`three/modelExportState.ts`) | valori di prima, tranne una dissolvenza tra clip in corso (vedi Trade-off) |

- **Scambio dei buffer invece di una copia**: nessuna lettura dalla GPU e nessuna perdita di precisione, quindi l'anteprima riprende identica al byte. Costo: una seconda coppia di buffer per la durata dell'export (stima: al massimo circa 30 MB; con lo stile `native` segue la risoluzione del canvas, circa 37 MB a 1080p).
- **Casi limite**: canvas ridimensionato o contesto WebGL perso durante l'export: i vecchi buffer non servono piu e quelli usati dall'export vengono puliti, cosi l'anteprima non mostra scie dell'export. Se la GPU non riesce ad allocare i buffer, l'export fallisce con un errore e l'anteprima resta com'era e riparte.
- **Due inquadrature distinte**: durante l'export `setOrbit`, `addOrbitDelta`, `resetOrbit` e `getOrbit` riguardano solo l'anteprima; la timeline dell'export usa `setExportOrbit`.
- **Errori**: se l'apertura, la chiusura o il ripristino della configurazione lanciano un errore, tutti gli altri passi vengono eseguiti lo stesso (`utils/runAll.ts`) e l'errore arriva a chi ha chiesto l'export. L'anteprima riprende il suo stato e gli export successivi non restano bloccati.
- **PNG 4K** (`withExportSize`): cattura l'istante che l'utente vede, quindi non riparte da 0, ma ora restituisce le scie all'anteprima.

## Cosa cambia nei file esportati

- **Il primo frame e l'inizio dell'animazione**, non l'istante mostrato dall'anteprima al momento del click. E gia cosi per la timeline e per il render headless.
- **Nessuna scia dell'anteprima nei primi frame**; la scena parte da buffer neri, come in una Studio appena aperta.
- **Con «Interattivo» attivo il puntatore e al centro**, non nell'ultimo punto toccato.
- **Clip 3D e oggetti in rotazione partono dall'inizio.**
- Il render headless (ADR-028) non cambia: partiva gia da questo stato (stessi hash prima e dopo).
- Anteprima, catture di un singolo frame (PNG, SVG, TXT, ANSI) e golden non cambiano.

## Alternative scartate

1. **Azzerare tempo e buffer senza ripristino**: piu semplice, ma dopo ogni export l'anteprima salterebbe all'inizio e perderebbe le scie.
2. **Copiare i buffer (`readPixels` o `blitFramebuffer`)**: `readPixels` e lento e i buffer a 16 bit non sono leggibili ovunque senza conversione; `blitFramebuffer` manca in WebGL1. Lo scambio non copia nulla.
3. **Un secondo motore per gli export**: isolamento totale, ma raddoppia contesti WebGL, atlanti, modelli 3D e media caricati, e apre un secondo percorso di rendering da tenere allineato.
4. **Un parametro "primo frame" in `renderStep`**: tocca il punto caldo CRITICO e non risolve il ripristino.
5. **Tenere la posizione del puntatore al click**: dipende da dove passa il mouse per raggiungere il pulsante di export, quindi due export uguali tornerebbero diversi.

## Trade-off

- Chi usava l'export per "catturare da questo momento in poi" ora ottiene l'animazione dall'inizio.
- Le molle dei VRM si salvano leggendo due campi privati di `@pixiv/three-vrm` (`_currentTail`, `_prevTail`): non esiste un getter pubblico. Se un aggiornamento li rinomina, l'export resta riproducibile e solo il movimento delle molle in anteprima riparte; il test `model_export_state` lo segnala.
- **Dissolvenza tra clip 3D**: se al click e in corso una dissolvenza (al massimo 0,25 s), dopo l'export l'anteprima riprende con la clip nuova a peso pieno, non a meta dissolvenza. I file esportati non ne risentono.
- **La registrazione WebM dal vivo non passa dalla sessione**: registra il canvas in tempo reale, compresi scie e gesti, ed e il suo scopo. Due registrazioni non sono uguali.
- Restano fuori, per natura o per scelta (TD-072): registrazione WebM dal vivo, microfono, webcam e video caricati, catture e modifiche alla configurazione fatte mentre un export e in corso.

## Criterio di falsificazione

La scelta e sbagliata se: (a) due export uguali dalla stessa scheda, senza le eccezioni elencate sopra, danno frame diversi (`e2e/export-reproducible.spec.ts`); (b) dopo un export il frame successivo dell'anteprima e diverso da quello di una scheda che non ha esportato (stesso file), dissolvenza tra clip a parte; (c) cambia un golden o uno snapshot di caratterizzazione del rendering dal vivo; (d) cambiano gli hash del render headless a parita di build e browser; (e) export falliscono per memoria GPU su macchine dove prima riuscivano.

## Reversibilita

Costo basso: `git revert` della PR. Nessun dato, formato `.glyph`, API pubblica o dipendenza cambia; tornano le differenze tra export descritte in TD-071. Lo stratagemma `document.hidden` del render headless e ora ridondante ma **resta** (TD-072): finche c'e, un revert non tocca la riproducibilita della riga di comando.

## Collegamenti

- [ADR-011](./ADR-011-export-con-sfondo-trasparente.md), [ADR-016](./ADR-016-export-video-dall-api-e-segnale-di-pronto.md), [ADR-017](./ADR-017-stili-gpu-oltre-ascii-e-fbo-4k-su-richiesta.md) (`withExportSize`), [ADR-028](./ADR-028-render-headless-da-riga-di-comando.md)
- [Pre-mortem motore ed export](../premortem/engine-export.md), scenario E6
