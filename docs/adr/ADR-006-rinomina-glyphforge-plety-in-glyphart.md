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

## Collegamenti

- [Indice ADR](./README.md) · [TECHNICAL_DEBT_LEDGER.md](../../TECHNICAL_DEBT_LEDGER.md) · [AGENTS.md](../../AGENTS.md)

