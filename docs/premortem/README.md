# Pre-mortem per modulo

Applicazione del Pilastro 1 del framework ([`1_DESIGN_FRAMEWORK`](https://github.com/andreafinazziinfo/operational-engineering-framework/blob/main/1_DESIGN_FRAMEWORK.md): "ipotizza che il modulo sia gia fallito, lavora a ritroso") ai tre moduli persistenti di GlyphArt Studio (Piano v9 M7, TD-043). La DoD STANDARD chiede almeno 3 scenari per modulo persistente; qui ce ne sono 5 per modulo, ciascuno agganciato a codice, test e runbook **che esistono gia**.

| Modulo | File | Perimetro |
|--------|------|-----------|
| Motore e pipeline di render/export | [engine-export.md](./engine-export.md) | `AsciiWebGLEngine` (`renderStep`), `ThreeModelRenderer`, encoder lazy, export MP4/GIF/PNG ZIP/ANSI/trasparente |
| Percorsi di import | [import-paths.md](./import-paths.md) | `mergeStudioConfig`, `projectCodec` (`parseGlyphProject`), `#preset`, autosave, galleria locale |
| Relay MCP | [mcp-relay.md](./mcp-relay.md) | `packages/mcp-bridge/live-relay.mjs`, `server.mjs`, ponte `postMessage` |

## Come si legge una tabella

| Campo | Significato |
|-------|-------------|
| Probabilita | Bassa / Media / Alta, stimata sul codice e sulla storia della repo (non su dati di produzione: non esistono) |
| Impatto | P1 / P2 / P3 secondo la [matrice](../../runbooks/README.md) |
| Rilevazione | Come ce ne accorgiamo **oggi** (test, CI, log, utente); se la risposta e "da un utente" lo si dice |
| Mitigazione | Cosa c'e gia nel codice + cosa resta (con riferimento al debito) |
| Owner | Chi decide e interviene: Andrea (owner unico) |
| Copertura | Test e runbook che esistono nella repo (percorsi reali) |

Ogni scenario considera anche l'**effetto di secondo ordine** (cosa succede quando la mitigazione stessa scatta), come chiede il framework.

## Manutenzione

Revisione trimestrale insieme a [SLO](../SLO.md) e alla maturita, e dopo ogni incidente P1/P2 (confronto con il post-mortem, Fase F del framework). Un nuovo modulo persistente o un cambio a un punto caldo di `AGENTS.md` aggiunge o aggiorna uno scenario nella stessa PR. Stato: scritti il 2026-12-09 sul codice di `main`; nessun scenario e ancora stato verificato da un incidente reale.
