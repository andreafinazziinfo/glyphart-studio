# ADR-005: Formato progetto `.glyph` v5 e codifica `#preset` negli URL

**Stato**: Accettato (retroattivo)
**Data**: 2026-12-06 (decisione presa durante lo sviluppo di v6.0, documentata a posteriori)
**Contesto**: Serve salvare l'intero progetto (config + timeline + oggetti 3D + Paint + Node Graph) e condividere una scena con un semplice link, senza backend.

---

## Scelta effettuata

- **`.glyph`**: file JSON versionato (campo `version`, oggi 5), prodotto da `App.tsx` e riletto tramite `mergeStudioConfig`, che applica i default ai campi mancanti (migrazione in avanti).
- **`#preset=...`**: configurazione compressa/codificata nel fragment dell'URL (non inviata a nessun server), generabile anche dal bridge MCP.

## Alternative scartate

- **Database/cloud per i progetti**: richiede backend, account e privacy policy.
- **Formato binario (ZIP con asset)**: piu compatto ma piu difficile da diffare, ispezionare e generare da un agente AI.
- **Query string invece del fragment**: finisce nei log dei server e nei Referer.

## Trade-off

- Tutti i punti di import passano da `mergeStudioConfig` (rischio ALTO, 5 ingressi): un campo nuovo senza default rompe i progetti vecchi.
- URL lunghi (limiti dei browser/chat); l'autosave oggi ignora Paint e Node Graph (TD-008).
- Import di dati non fidati: serve validazione (vedi threat model del PR sicurezza).

## Criterio di falsificazione

Rivedere se: un progetto v4 o v5 reale non si apre dopo una modifica allo schema (test di round-trip rosso), **oppure** gli URL `#preset` superano regolarmente i limiti di condivisione (passare a un link con storage esterno opt-in).

## Reversibilita

- **Come si annulla**: un formato in uso **non si ritira**. I file `.glyph` salvati dagli utenti e i link `#preset=` gia condivisi restano in giro: ogni formato nuovo deve continuare a leggere `version` 5, la v4 e il legacy `glyphforge-project` tramite `parseGlyphProject` / `mergeStudioConfig`. Aggiungere campi opzionali e il modo normale di evolvere (esempio: `remixOf`, ADR-013).
- **Costo**: aggiungere un campo **basso** (default in `mergeStudioConfig`, test di round-trip); cambiare o togliere un campo, o passare a un formato binario, **alto** (5 ingressi di import, 45 snapshot `config_import_paths`, migrazione per sempre).
- **Dati e formati**: e esattamente il tema dell'ADR. I link `#preset` gia diffusi non si possono aggiornare: un cambio dello schema li romperebbe senza avviso.
- **Prova**: `config_import_paths.characterization` invariato e un progetto v4/v5 reale che si apre.

## Collegamenti

- [Indice ADR](./README.md) · [TECHNICAL_DEBT_LEDGER.md](../../TECHNICAL_DEBT_LEDGER.md) · [AGENTS.md](../../AGENTS.md)

