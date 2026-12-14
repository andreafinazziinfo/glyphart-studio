# ADR-018: Guard statico GLSL e tool MCP `live_studio_set_shader` con diagnostica di compilazione

**Stato**: Accettato
**Data**: 2026-12-14
**Contesto**: Fino a oggi uno shader GLSL custom inviato a `AsciiWebGLEngine.compileCustomShader` (da GLSL Lab, `.glyph`, `#preset` opt-in o `window.__GLYPHART__.setGlslShader` via relay MCP) veniva passato direttamente al driver WebGL senza validazione statica preventiva su dimensione, direttive del preprocessore, cicli non limitati o ricorsione di funzione. Un agente AI o un payload ostile poteva causare timeout TDR della GPU (hang del tab) oppure costringere l'agente a iterare alla cieca chiamando `live_studio_call(method="setGlslShader")` senza sapere se il rifiuto avvenisse lato validazione o compilazione GPU e senza una risposta strutturata con riga utente normalizzata e warning WebGL1.

---

## Scelta effettuata

1. **Guard statico GLSL condiviso a zero dipendenze (`src/engine/glslGuard.ts` + mirror `packages/mcp-bridge/glsl-guard.mjs`).**
   - `validateGlslSource(code)` applica i seguenti tetti prima di qualsiasi chiamata WebGL o relay:
     - sorgente stringa non vuota;
     - dimensione massima UTF-8 `<= 32768` byte (`32 KB`);
     - rimozione commenti `//` e `/* ... */` con preservazione esatta dei numeri di riga 1-based;
     - rifiuto delle direttive `#extension`, `#version`, `#pragma` con numero di riga esatto;
     - rifiuto dei cicli `while` e `do ... while` con numero di riga esatto;
     - verifica statica di tutti i cicli `for (init; cond; step)` (inizializzazione, limite e passo costanti numerici, convergenza garantita, iterazioni stimate `<= 256`, con numero di riga esatto);
     - rilevamento di ricorsione diretta e mutua tramite DFS sul call-graph statico delle funzioni definite dall'utente;
     - raccolta di warning non bloccanti (`warnings: string[]`, es. cicli `for` con `> 64` iterazioni e `pow(x, y)` non protetto in WebGL1).
   - `parseGlslInfoLogLine(infoLog, headerLineOffset)` estrae la riga utente 1-based dai log WebGL (`ERROR: 0:<line>:`, `0(<line>)`, `0:<line>:`, `line <line>`) sottraendo l'offset esatto dell'header iniettato da `buildCustomGlslFragmentShader`.
   - Per rispettare l'invariante zero-dipendenze di `@glyphart/mcp-bridge` (ADR-004, `scripts/check-package-deps.mjs`), `packages/mcp-bridge/glsl-guard.mjs` replica il modulo senza importare da `src/`; `src/__tests__/glslGuard.test.ts` verifica la parita 1-a-1 su tutti i vettori di test.
2. **Difesa in profondita nel motore e negli hook (`AsciiWebGLEngine.compileCustomShader`, `useShaderActions.setGlslShader`).**
   - `compileCustomShader` esegue `validateGlslSource(code)` prima di `gl.createShader` / `gl.compileShader`, evitando che shader ostili raggiungano il driver WebGL anche se invocati via UI, `.glyph` o `live_studio_call`.
   - La complessita ciclomatica del motore resta `<= 18` estraendo `linkCustomShaderProgram`. Il contratto di ritorno mantiene i campi `{ ok, error, line }` esistenti (compatibile con gli snapshot di caratterizzazione) e propaga `warnings` opzionale e `compiled`.
   - `ALLOWED_RPC_METHODS` resta fermo a **25** metodi (`setGlslShader` e gia in allowlist).
3. **14o tool MCP `live_studio_set_shader` in `packages/mcp-bridge/server.mjs`.**
   - Esegue `validateGlslSource(code)` localmente nel server MCP prima di contattare il relay: se lo shader viene bloccato dal guard, risponde immediatamente con `{ ok: false, compiled: false, stage: 'guard', enabled: false, error, line, warnings }` senza alcun round-trip verso il browser.
   - Se supera il guard, inoltra `setGlslShader([code, enable])` al tab connesso tramite il relay locale e restituisce `{ ok, compiled, enabled, stage: 'ready' | 'compile', error, line, warnings, raw }`.

## Alternative scartate

- **Integrare un parser AST GLSL completo (es. `glsl-parser` / `@shaderfrog/glsl-parser`) come dipendenza npm.** Introdurrebbe dipendenze runtime nel bundle iniziale del browser e violerebbe l'invariante zero-dipendenze di `@glyphart/mcp-bridge` (ADR-004), aumentando superficie di supply-chain e peso del bundle senza benefici proporzionati rispetto a un guard statico mirato per WebGL1.
- **Eseguire il guard solo nel server MCP senza proteggere `AsciiWebGLEngine.compileCustomShader`.** Lascerebbe scoperti gli ingressi diretti nel browser (`window.__GLYPHART__.setGlslShader`, `postMessage` RPC, `live_studio_call`, `.glyph` aperti dall'utente e GLSL Lab).
- **Aggiungere un 26o metodo RPC dedicato sul browser (es. `compileAndSetGlslShader`).** Allargherebbe inutilmente l'allowlist RPC (`25 -> 26`), duplicherebbe `setGlslShader` e richiederebbe aggiornamenti trasversali su relay, `postMessage`, Copilot e caratterizzazione; `setGlslShader` gia compila e restituisce `{ ok, error, line, warnings? }`.

## Conseguenze e trade-off

- **Pro**: protezione immediata contro shader ostili (TDR GPU, direttive non consentite, loop infiniti, ricorsione) su tutti i percorsi di ingresso; feedback deterministico con riga 1-based e stadio (`guard` vs `compile` vs `ready`) per agenti AI; zero nuove dipendenze npm; zero modifiche agli snapshot di caratterizzazione.
- **Contro**: il mirror `src/engine/glslGuard.ts` / `packages/mcp-bridge/glsl-guard.mjs` richiede sincronia tra due file (mitigata dal test di parita automatico in `glslGuard.test.ts`). Alcuni cicli `for` validi ma con espressioni non banali nel limite (es. `i < N` dove `N` e una `#define` o espressione complessa) vengono rifiutati dal guard conservativo e vanno scritti con limiti letterali costanti (`i < 64`).
- **Limite residuo**: il guard statico riduce drasticamente il rischio di GPU hang ma non puo impedire uno shader sintetico pesantissimo costruito con soli cicli annidati <= 256 (es. 256 x 256 iterazioni); un tetto moltiplicativo o un watchdog GPU resta valutabile in futuro.

## Criterio di falsificazione

La scelta va rivista se: (a) il guard produce falsi positivi frequenti su shader Shadertoy legittimi di utenti/agenti (in tal caso espandere la risoluzione di `#define` numeriche o il parser di espressioni costanti); (b) emerge la necessita di limitare il prodotto delle iterazioni di cicli `for` annidati per bloccare shader DoS con loop doppi `256 x 256`; (c) il mantenimento del mirror `.ts`/`.mjs` genera drift nonostante il test di parita (in tal caso valutare un modulo `.mjs` condiviso con `.d.ts` o generazione a build-time).

## Reversibilita

Si annulla rimuovendo `src/engine/glslGuard.ts`, `packages/mcp-bridge/glsl-guard.mjs` (e la sua voce in `packages/mcp-bridge/package.json`), il tool `live_studio_set_shader` da `packages/mcp-bridge/server.mjs`, la chiamata a `validateGlslSource` in `AsciiWebGLEngine.compileCustomShader`, e riportando il contatore MCP da 14 a 13 in `scripts/check-docs.mjs` e nella documentazione. Nessun formato di file (`.glyph`, `#preset=`) e nessun metodo dell'allowlist RPC (`25`) viene modificato o invalidato. Costo: basso (meno di mezza giornata).
