# ADR-006: Rinomina GlyphForge / Plety in GlyphArt con alias deprecato

**Stato**: Accettato (retroattivo)
**Data**: 2026-12-06 (decisione presa durante lo sviluppo di v6.0, documentata a posteriori)
**Contesto**: Il prodotto si chiamava Plety ASCII Hub / GlyphForge. Il nome GlyphArt Studio (pacchetti `@glyphart/*`) e quello definitivo, ma file esportati, chiavi `localStorage` e API globale usano ancora i nomi vecchi.

---

## Scelta effettuata

Rinomina **graduale**: nome pubblico, pacchetti e documentazione passano a GlyphArt; per non rompere utenti, script e agenti esistenti si mantiene `window.__GLYPHFORGE__` come **alias deprecato** di `window.__GLYPHART__`, e la chiave `plety_ascii_hub_presets_v3` resta finche non esiste una migrazione. Nessun nuovo riferimento ai nomi legacy.

## Alternative scartate

- **Rinomina completa in un solo colpo**: rompe preset salvati, integrazioni MCP e nomi file senza avviso.
- **Mantenere i nomi legacy**: confonde i contributori e i registri npm.
- **Alias permanente**: debito che non scade mai.

## Trade-off

- Restano ~242 riferimenti legacy (TD-011), inclusi nomi dei file esportati `glyphforge_*`.
- Due nomi per la stessa API per un periodo; il bridge e il Copilot usano ancora quello vecchio.
- L'URL di condivisione predefinito `https://glyphart.studio` non risolve ancora (TD-015).

## Criterio di falsificazione

Rimuovere l'alias quando: migrazione `localStorage` implementata e rilasciata, bridge e Copilot passati al nome nuovo, e almeno una release major (7.0) ha dichiarato la deprecazione nel CHANGELOG. Se dopo 7.0 qualcuno segnala rotture, ripristinare l'alias e riaprire questo ADR.

## Reversibilita

- **Come si annulla**: la rinomina e stata fatta con alias, quindi il passo successivo (rimuovere gli alias in 7.0) e reversibile finche gli alias restano nel codice: `window.__GLYPHFORGE__`, messaggi `glyphforge:*`, URI `glyphforge://`, `GLYPHFORGE_RELAY_PORT`, formato `glyphforge-project` in lettura. Tornare ai nomi legacy non ha senso e non e previsto.
- **Costo**: rimuovere gli alias **basso nel codice** ma **rompe** script, agenti e file di terzi che li usano; per questo e legato a una release major e a una nota nel CHANGELOG. Ripristinare un alias gia tolto: basso (revert della PR).
- **Dati e formati**: la migrazione `plety_ascii_hub_presets_v3` -> `glyphart_presets_v1` e una lettura una tantum che **non cancella** la chiave vecchia, quindi un rollback del codice ritrova i preset. L'autosave `glyphforge_autosave_v1` e letto come ripiego. I `.glyph` nuovi dichiarano `glyphart-project`: una versione molto vecchia che conosce solo `glyphforge-project` non li aprirebbe (accettato).
- **Prova**: `studio.test.ts` (migrazione dei preset) e import di un file `glyphforge-project`.

## Collegamenti

- [Indice ADR](./README.md) · [TECHNICAL_DEBT_LEDGER.md](../../TECHNICAL_DEBT_LEDGER.md) · [AGENTS.md](../../AGENTS.md)


## Aggiornamento 2026-12-07 (PR 3)

Rinomina completata nel codice, nei pacchetti e nella documentazione. Compatibilita mantenuta fino alla 7.0:
- `window.__GLYPHFORGE__` e un getter deprecato di `window.__GLYPHART__` (`console.warn` una sola volta); le funzioni/tipi `GlyphForge*` sono re-export deprecati.
- Messaggi `glyphforge:*` e URI `glyphforge://` restano accettati come alias; `GLYPHFORGE_RELAY_PORT` e ancora letto.
- Chiave `localStorage` `plety_ascii_hub_presets_v3` -> `glyphart_presets_v1` con migrazione in lettura una tantum (la chiave vecchia non viene toccata); autosave `glyphforge_autosave_v1` (IndexedDB / localStorage) letto come fallback.
- Il formato `.glyph` scrive `glyphart-project` e continua a importare `glyphforge-project`; il paletteId `plety_cosmic` e l'id template `saas_plety_flagship` sono mappati ai nuovi nomi.
- File esportati `glyphforge_*` -> `glyphart_*`.
