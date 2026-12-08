# ADR-004: Bridge MCP senza dipendenze e relay WebSocket su loopback

**Stato**: Accettato (retroattivo)
**Data**: 2026-12-06 (decisione presa durante lo sviluppo di v6.0, documentata a posteriori)
**Contesto**: Si vuole che assistenti AI (Claude Desktop, Cursor, Antigravity) elenchino scene, generino URL `#preset` e **controllino una tab aperta dello Studio**. Lo Studio e una pagina statica: non puo aprire socket in ingresso.

---

## Scelta effettuata

Pacchetto `@glyphart/mcp-bridge` **senza dipendenze runtime** (solo Node >= 20): server MCP JSON-RPC 2.0 su stdio, **relay WebSocket/HTTP su `127.0.0.1:4179`** a cui la tab si connette in uscita, e CLI di render headless. Solo loopback, nessuna esposizione di rete.

## Alternative scartate

- **SDK MCP ufficiale**: meno codice, ma albero di dipendenze piu grande da auditare e aggiornare per un pacchetto che gira con i privilegi dell'utente.
- **Estensione browser / native messaging**: richiede store, permessi piu invasivi e installazione per browser.
- **Server remoto/cloud**: contraddice il principio 100% client-side e introduce un target di attacco pubblico.

## Trade-off

- Si mantiene a mano il protocollo MCP (rischio di deriva dalle specifiche).
- Il relay e una superficie di attacco locale: qualsiasi pagina web nel browser puo tentare di connettersi a `ws://127.0.0.1:4179` (DNS rebinding, CSWSH). Mitigazioni (token, controllo origin) nel PR sicurezza; vedi [SECURITY.md](../../SECURITY.md) e il runbook [relay-mcp-compromesso](../../runbooks/relay-mcp-compromesso.md).
- Zero dipendenze = nessuna catena di fornitura da auditare, ma tutto il codice di parsing e nostro.

## Criterio di falsificazione

Rivedere se: le specifiche MCP cambiano in modo incompatibile due volte in 12 mesi (passare all'SDK ufficiale), **oppure** viene trovata una vulnerabilita nel relay non mitigabile con token+origin (rimuovere il relay o spostarlo dietro conferma interattiva).

## Reversibilita

- **Come si annulla**: il relay si spegne togliendo `packages/mcp-bridge/live-relay.mjs`, il pannello "Live MCP" dell'AI Copilot e i due tool `live_studio_status` / `live_studio_call`; il server MCP su stdio e la CLI restano. Il passaggio all'SDK ufficiale sostituisce `server.mjs` (~2.400 righe) tenendo nomi e schemi dei 12 tool.
- **Costo**: togliere il relay **basso**; passare all'SDK **medio** (test `ai_and_mcp` e `check:docs` fissano nomi e argomenti). Se i pacchetti sono gia su npm (oggi `@glyphart/*` risultano non pubblicati, LOCAL_ACTIONS 1-6) il ritiro e `npm deprecate` e una nuova versione: la pubblicazione non si cancella dopo 72 ore.
- **Dati e formati**: nessun dato utente. Restano sul PC dell'utente il token `~/.glyphart/relay-4179.token` (da cancellare a mano) e la configurazione dei client MCP, che punta a `server.mjs`: nomi dei tool e degli RPC sono un contratto pubblico ([AI_AGENT_GUIDE](../AI_AGENT_GUIDE.md)).
- **Se il relay e compromesso**: [runbooks/relay-mcp-compromesso.md](../../runbooks/relay-mcp-compromesso.md).

## Collegamenti

- [Indice ADR](./README.md) · [TECHNICAL_DEBT_LEDGER.md](../../TECHNICAL_DEBT_LEDGER.md) · [AGENTS.md](../../AGENTS.md)

