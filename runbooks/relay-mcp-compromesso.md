## Incidente: relay MCP compromesso o anomalo

**Severita**: P1
**Rilevamento**: segnalazione via advisory privata · una tab dello Studio cambia scena/esporta senza che l'utente abbia chiesto nulla · connessioni inattese a `127.0.0.1:4179` · processo `live-relay` attivo quando non lo hai avviato · token del relay finito in un log, screenshot o repo

Contesto: il relay (`packages/mcp-bridge/live-relay.mjs`) e un server WebSocket/HTTP su loopback che pilota le tab aperte. Vedi [ADR-004](../docs/adr/ADR-004-bridge-mcp-zero-dipendenze-e-relay-websocket-loopback.md).

### Passi immediati (primi 15 min)

1. **Ferma il relay**: chiudi il terminale o il client MCP che lo ha avviato. Windows (PowerShell): `Get-NetTCPConnection -LocalPort 4179 | Select OwningProcess`, poi `Stop-Process -Id <pid>`. Linux/macOS: `lsof -i :4179` poi `kill <pid>`.
2. **Chiudi le tab dello Studio** collegate al relay (disconnette i client WebSocket).
3. **Ruota il token** se il relay ne usa uno: genera un nuovo valore, aggiorna la configurazione del client MCP (es. Claude Desktop) e la tab; considera compromesso il vecchio.
4. Controlla `GET http://127.0.0.1:4179/status` solo dopo aver riavviato il relay: quanti client sono connessi? Origin sconosciuti?
5. Verifica che il relay sia legato a `127.0.0.1` e non a `0.0.0.0` (`netstat -ano | findstr 4179` su Windows).
6. Se il token e finito in un repo o in un log pubblico: segui anche la rimozione del secret (revoca, poi riscrittura storia solo con decisione dell'owner).

### Rollback / mitigazione

- Nessun dato lato server da ripristinare: l'impatto e limitato a cio che la tab puo fare (cambiare config, esportare, leggere lo stato del progetto aperto).
- Salva subito il progetto aperto (`.glyph`) e ricaricalo da un file noto per escludere config manomesse.
- Se la causa e nel codice del relay: pubblica un fix, `npm deprecate @glyphart/mcp-bridge@<versione> "vulnerabile, aggiorna"`, e rilascia una versione patch tramite tag `mcp-bridge-vX.Y.Z` ([release-npm.yml](../.github/workflows/release-npm.yml)).
- Se un pacchetto npm pubblicato e malevolo o compromesso: `npm unpublish` solo entro le regole npm, altrimenti `npm deprecate` + advisory; poi revoca il Trusted Publisher e riconfiguralo.

### Post-incidente

- [ ] Advisory GitHub (Security -> Advisories) con versioni interessate e fix; voce in [CHANGELOG.md](../CHANGELOG.md)
- [ ] Aggiorna il threat model in `docs/security/` e il [ledger](../TECHNICAL_DEBT_LEDGER.md) se emerge debito
- [ ] Aggiungi un test di regressione (origin non ammesso, token mancante)
