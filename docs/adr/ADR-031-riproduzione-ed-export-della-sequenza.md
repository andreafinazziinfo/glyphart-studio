# ADR-031: Riproduzione ed export della sequenza multi-scena, un'unica "scena di posa" sul motore dell'anteprima

**Stato**: Accettato
**Data**: 2026-12-22
**Contesto**: TD-068 (1). Un progetto `.glyph` v7 ([ADR-027](./ADR-027-progetti-multi-scena-glyph-v7.md)) descrive piu scene e le loro transizioni, ma si potevano solo aprire ed esportare una alla volta. Servono l'anteprima della sequenza e un file unico con le dissolvenze. Tier CRITICO: passa dal percorso di export. Vincoli: `renderStep` e shader identici al byte; export riproducibili e anteprima restituita come in [ADR-029](./ADR-029-sessione-di-export-isolata-dall-anteprima.md); mai lasciare l'anteprima sulla scena sbagliata.

## Scelta effettuata

**1. Una scena = una sessione di export.** `src/app/sequenceStage.ts` carica le scene nel motore una dopo l'altra e apre per ognuna `createTimelineBakedStep`, cioe la sessione di ADR-029. Ogni fotogramma fuori dalle dissolvenze e identico al pixel a quello che si ottiene esportando quella scena da sola.

**2. La dissolvenza e un mix di due fotogrammi fatto su un canvas 2D**, non nello shader. La scena in arrivo resta **ferma sul suo primo fotogramma**, disegnato in una sessione sua *prima* che parta la scena uscente. Quando la dissolvenza finisce, la scena in arrivo parte proprio da quel fotogramma: nessun salto. Le frazioni vengono da `sampleSequence`, quindi le durate non cambiano (la dissolvenza occupa la fine della scena uscente, limitata a meta della piu corta delle due).

**3. Il motore mette da parte cio che un'altra scena sostituirebbe.** `AsciiWebGLEngine.beginSceneSequence()` conserva scie, programma dello shader personalizzato con gli slider, e oggetti 3D (`ThreeModelRenderer.holdSceneObjects`); alla fine li restituisce e applica configurazione e oggetti **letti dagli store in quel momento**. La scena aperta usa gli slider `@slider` cosi come sono nel GLSL Lab, anche se non ancora scritti nel codice; le altre usano i valori scritti nel loro codice, perche il progetto non salva altro. Gli store non vengono mai scritti: la scena aperta resta quella aperta.

**4. Un solo lucchetto.** `runExclusive` in `useExportActions` (estratto da `runBaked`, stesso ordine di chiamate) serve export singoli, sequenza e riproduzione. Su qualunque errore o annullamento: chiusura della scena, restituzione dell'anteprima, riavvio, rilascio del lucchetto (`runAll` e `finally`).

**5. La riproduzione usa lo stesso codice** (`src/app/sequencePlayback.ts`), con il tempo reale al posto di quello fisso e l'immagine ferma sovrapposta al canvas con opacita pari al peso della dissolvenza. Una modifica qualunque, un pannello a tutto schermo o un secondo clic la fermano subito.

| Aspetto | Comportamento |
|---|---|
| Formati | MP4, GIF, WebM con alfa, ZIP di PNG (Export Center, casella «Intera sequenza»). Con sfondo trasparente il mix e additivo premoltiplicato, cosi sfuma anche la copertura |
| Transizione di tipo sconosciuto (file di uno Studio futuro) | Diventa una dissolvenza della stessa durata, contata nel toast di importazione; senza una durata valida, un taglio |
| Limiti | 10 minuti; 18.000 fotogrammi MP4, 9.000 WebM, 1.800 GIF e ZIP. Oltre: errore prima di iniziare. Sotto resta l'avviso di export pesante (TD-049) |
| Memoria | Un'immagine ferma, un canvas di composizione e una terza coppia di buffer scie, qualunque sia il numero di scene |
| Audio | Il file caricato scorre sull'intera sequenza; le bande arrivano solo alle scene reattive. In riproduzione vale l'audio che si sente |
| Dimensioni | Quelle della scena aperta per tutto il file: un video ha una sola dimensione |
| Modello 3D caricato dall'utente | Mostrato in tutte le scene 3D, anche se finisce di caricarsi durante la riproduzione: non e nel `.glyph` e, se sostituito, non si potrebbe ricostruire |

## Alternative scartate

1. **Dissolvenza nello shader o in `renderStep`**: tocca il punto caldo CRITICO e tutti gli export per una funzione che un canvas 2D risolve.
2. **Scena in arrivo in movimento durante la dissolvenza**: servirebbero due simulazioni alternate a ogni fotogramma (scie, fluido, shader, atlanti e oggetti 3D scambiati ogni volta) oppure un secondo motore WebGL. Costo e rischio alti; vedi il criterio (c).
3. **Conservare in memoria la coda della scena uscente**: fino a 10 s a 60 fps in 1080p sono circa 5 GB.
4. **Cambiare scena scrivendo gli store**, come un clic nel pannello: passerebbe da React e dalla cronologia undo, e un errore a meta lascerebbe aperta la scena sbagliata.
5. **Esportare ogni scena e unire i file**: ricodifica, giunzioni e audio da gestire, e niente dissolvenza.

## Trade-off

- Durante la dissolvenza la scena in arrivo e ferma (vedi alternativa 2); l'Export Center lo dice.
- Ogni ingresso in scena costa un caricamento in piu per l'immagine ferma: in riproduzione puo esserci una breve pausa, senza fotogrammi saltati.
- Il canvas 2D mescola a 8 bit: misurati fino a 2,2 livelli su 255 di scarto dal mix esatto.
- Sorgenti che cambiano la configurazione di continuo (MIDI, webcam con riconoscimento della posa) fermano la riproduzione. Un video caricato no: avanza da solo, quindi le scene che lo mostrano non sono riproducibili (TD-072). L'export non ne risente: ogni fotogramma riafferma la configurazione della sua scena.
- Durante la riproduzione un export chiesto dall'API riceve `EXPORT_BUSY`.
- La registrazione WebM dal vivo non cattura la dissolvenza della riproduzione, che e un elemento sopra il canvas.
- API, MCP e render da riga di comando continuano a esportare solo la scena aperta (TD-068 (2)); la riga di comando ora lo segnala.

## Criterio di falsificazione

La scelta e sbagliata se: (a) due export della stessa sequenza danno fotogrammi diversi, o un fotogramma fuori dalla dissolvenza differisce da quello della scena esportata da sola (`e2e/sequence-export.spec.ts`); (b) dopo un export, un annullamento o una riproduzione l'anteprima mostra un'altra scena o riparte da uno stato diverso (stesso file); (c) gli utenti segnalano come difetto la scena in arrivo ferma: allora si valuta un secondo motore; (d) cambia l'hash di `renderStep` o un golden; (e) export entro i limiti chiudono la scheda per memoria.

## Reversibilita

Costo basso: `git revert` della PR. Nessun dato e nessun formato cambia: i file v7 restano gli stessi e la UI torna a mostrare la striscia senza riproduzione. `runExclusive` e un'estrazione senza cambi di comportamento e puo restare. Unico effetto sui file: una transizione di tipo sconosciuto, importata e risalvata con questa versione, resta scritta come dissolvenza.

## Collegamenti

- [ADR-008](./ADR-008-store-esterni-per-slice-dello-stato-di-app.md) (slice `sequence`), [ADR-011](./ADR-011-export-con-sfondo-trasparente.md), [ADR-027](./ADR-027-progetti-multi-scena-glyph-v7.md), [ADR-028](./ADR-028-render-headless-da-riga-di-comando.md), [ADR-029](./ADR-029-sessione-di-export-isolata-dall-anteprima.md)
- [Pre-mortem motore ed export](../premortem/engine-export.md), scenario E7
