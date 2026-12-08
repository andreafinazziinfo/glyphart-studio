# ADR-003: mediabunny (MPL-2.0) per export MP4 con WebCodecs

**Stato**: Accettato (retroattivo)
**Data**: 2026-12-06 (decisione presa durante lo sviluppo di v6.0, documentata a posteriori)
**Contesto**: L'export MP4 con audio deve avvenire nel browser, senza server. WebCodecs codifica i frame ma serve un muxer MP4 affidabile (e per l'audio, mux sincronizzato).

---

## Scelta effettuata

**mediabunny** per muxing/encoding MP4 basato su WebCodecs; **gifenc** per GIF; ZIP e CRC-32 scritti in casa per PNG ZIP. Licenza MPL-2.0: compatibile con un progetto MIT finche le modifiche ai file di mediabunny restano aperte; la libreria e usata come dipendenza npm non modificata.

## Alternative scartate

- **ffmpeg.wasm**: ~25-30 MB, SharedArrayBuffer e header COOP/COEP non disponibili su GitHub Pages.
- **MediaRecorder**: output WebM, nessun controllo frame-accurate, niente MP4 affidabile.
- **mp4-muxer / webm-muxer**: validi ma meno completi per audio e multi-track.

## Trade-off

- Dipendenza da WebCodecs: nessun export MP4 su browser che non lo supportano (fallback: GIF/PNG ZIP).
- Obbligo MPL-2.0: non forkare mediabunny in-tree senza pubblicare le modifiche ai suoi file.
- Percorso di export passa da `renderStep` (rischio CRITICO).

## Criterio di falsificazione

Rivedere se: mediabunny cambia licenza o viene abbandonato, **oppure** WebCodecs non e disponibile su un browser target rilevante, **oppure** un test di export (MP4 di riferimento) fallisce due release di fila.

## Reversibilita

- **Come si annulla**: mediabunny e usato solo dietro `src/utils/exportCodecs.ts` / `src/utils/mediabunnyEntry.ts` e in `exportOfflineMp4` / `exportOfflineWebmAlpha` (`broadcastExporter.ts`). Per sostituirlo (mp4-muxer, webm-muxer) basta rimpiazzare quei due punti; per toglierlo senza sostituto spariscono MP4 con audio e WebM alpha (GIF e PNG ZIP restano).
- **Costo**: **medio** (due exporter, test `export_codecs`, golden degli export, ADR-009 e ADR-011 da aggiornare). L'obbligo MPL-2.0 vale solo per modifiche ai file di mediabunny: non forkarlo in-tree mantiene l'uscita facile.
- **Dati e formati**: nessun dato persistente. Cambia l'output dei video esportati (byte), non i progetti.
- **Prova**: `golden/exports` (7 test) in CI e un MP4 di riferimento aperto a mano.

## Collegamenti

- [Indice ADR](./README.md) · [TECHNICAL_DEBT_LEDGER.md](../../TECHNICAL_DEBT_LEDGER.md) · [AGENTS.md](../../AGENTS.md)

