# Agent Instructions — GlyphArt Studio

Repo brownfield adottata al **Operational Engineering Framework** (tier adozione: ASSESSMENT concluso, ora **INCREMENTAL**).
Framework di riferimento (sola lettura): <https://github.com/andreafinazziinfo/operational-engineering-framework> — `AGENTS.md`, `4_AI_AGENT_FRAMEWORK.md`, `5_BROWNFIELD_FRAMEWORK.md`, `DEFINITION_OF_DONE.md`.

Stack: React 19 + TypeScript + Vite 8, motore WebGL2 (fallback WebGL1), three.js, workspace `packages/player` (`@glyphart/player`) e `packages/mcp-bridge` (`@glyphart/mcp-bridge`).

## Comandi

| Scopo | Comando |
|-------|---------|
| Dev server | `npm run dev` |
| Gate completo (obbligatorio prima di ogni PR) | `npm run check` (typecheck + lint `--max-warnings=0` + vitest + build) |
| Solo test unitari | `npx vitest run src` |
| E2E WebGL (Chromium) | `npm run test:e2e` |
| Build player (budget < 30 kB gzip) | `npm run build:player` |
| Verifica pacchetti npm | `cd packages/<nome> && npm pack --dry-run` |
| Relay MCP locale | `npm run mcp:relay` |

Node >= 22. Non fare `npm install` che muta `package-lock.json` senza motivo: usa `npm ci`.

## Flusso minimo per ogni task

1. Classifica il tier (LIGHT / STANDARD / CRITICO) e dichiaralo nella PR. Template e DoD: [.github/pull_request_template.md](./.github/pull_request_template.md).
2. Lavora su un branch dedicato, una PR per blocco logico, commit conventional.
3. Prima di chiudere: `npm run check`, poi rileggi il diff. Debito nuovo o scoperto va in [TECHNICAL_DEBT_LEDGER.md](./TECHNICAL_DEBT_LEDGER.md).
4. Decisione architetturale rilevante: ADR in [docs/adr/](./docs/adr/).
5. Azioni che si possono fare solo dal PC dell'owner o dalle impostazioni GitHub: scrivile in [LOCAL_ACTIONS.md](./LOCAL_ACTIONS.md), non eseguirle e non fingere di averle fatte.
6. A fine sessione sovrascrivi [NEXT_SESSION.md](./NEXT_SESSION.md) (stato + prossimi passi + prompt).

## Punti caldi (alto rischio, serve analisi d'impatto)

| File / simbolo | Rischio | Perche |
|----------------|---------|--------|
| `AsciiWebGLEngine.renderStep` (`src/engine/`) | **CRITICO** | Passa di qui ogni export (MP4, GIF, PNG ZIP, ANSI) e il baking della timeline. Complessita ciclomatica 16. Regressione = output corrotto senza errori. |
| `mergeStudioConfig` | **ALTO** | 5 punti di ingresso dell'import (file `.glyph`, `#preset` URL, MCP/relay, Copilot, autosave). Un default sbagliato si propaga ovunque. |
| `App.tsx` `updateConfig` | **ALTO** | 29 chiamanti diretti; `App.tsx` ha ~2.280 righe e 7 `useState`; UI, toast, export, config + cronologia e telemetria sono gia in store per slice (ADR-008). Non aggiungere stato locale nuovo: usa o crea una slice in `src/state/`. |
| `AsciiPaintStudio` + `src/components/paint/` | MEDIO | Diviso (TD-002, ADR-010): moduli puri, hook e pannelli; ratchet ESLint `complexity: 21`. Comportamento fissato da `AsciiPaintStudio.characterization.test.tsx`: uno snapshot che cambia = comportamento cambiato, non aggiornarlo alla cieca. |
| `ThreeModelRenderer` | MEDIO | Context-loss gestito (TD-006 chiuso): stati `ok/lost/failed`, render in pausa, IBL ricostruita al restore; il motore fa fallire gli export se il 3D e perso. Non rimuovere i listener ne il guard in `render()`. |
| `packages/mcp-bridge/live-relay.mjs` | **CRITICO (sicurezza)** | Relay WebSocket su loopback che pilota le tab aperte. Vedi [SECURITY.md](./SECURITY.md) e [runbooks/relay-mcp-compromesso.md](./runbooks/relay-mcp-compromesso.md). |

## Workflow GitNexus (obbligatorio per modifiche a `src/engine/`, `src/App.tsx`, `mergeStudioConfig`)

```bash
npx gitnexus analyze --index-only     # indice locale aggiornato
npx gitnexus impact <simbolo>         # PRIMA di modificare: chi dipende da questo?
# ... modifica ...
npx gitnexus detect-changes           # PRIMA della PR: cosa ho davvero toccato?
```

Allega l'output di `impact` e `detect-changes` alla PR. `.gitnexus/` e in `.gitignore`: non committarlo mai.
**Licenza**: GitNexus e PolyForm Noncommercial, quindi solo uso personale/non commerciale. Non introdurlo in CI ne come dipendenza del progetto.

## Regole del repo

- Lingua: documentazione per l'owner in **italiano**; commenti nel codice, nomi di commit e messaggi di errore tecnici in **inglese**. La UI e in inglese e italiano (ADR-014): ogni testo visibile va in `src/i18n/messages/{it,en}.ts` e si usa con `t()` / `useI18n()`, mai scritto nel JSX (`npm run check:i18n`).
- Shader: GLSL ES 1.00 (WebGL1-safe), niente `pow` con base non positiva, atlanti POT. Dettagli in [CONTRIBUTING.md](./CONTRIBUTING.md).
- Nuove dipendenze: verifica licenza (il progetto e MIT; mediabunny e MPL-2.0, vedi ADR-003) e CVE, poi ADR se pesa sul bundle. Budget: chunk principale < 750 kB (CI).
- GitHub Actions: sempre pinnate a SHA completo con commento `# vX.Y.Z`.
- Non toccare `docs/AI_AGENT_GUIDE.md`, `index.html` e `packages/mcp-bridge/*.mjs` nello stesso PR di refactor non correlati: sono superfici pubbliche.
- Mai committare secret, token del relay, file `.env`. Se ne sospetti uno: [runbooks/relay-mcp-compromesso.md](./runbooks/relay-mcp-compromesso.md) e ferma tutto.
- Nome del prodotto: **GlyphArt Studio**. `GlyphForge` / `Plety` sono legacy: non introdurre nuovi riferimenti (alias `window.__GLYPHFORGE__` deprecato, ADR-006).

## Collaborazione con piu agenti

- Piu sessioni possono lavorare in parallelo su worktree diversi: non toccare worktree altrui.
- Delega lavori su questa repo a sub-agent (Sonnet), una PR dedicata per blocco; il controllo finale (rilancio dei check, lettura dei diff) e di Claude prima del push. Il merge lo fa l'owner.
- Verifica sempre le affermazioni di altri agenti rilanciando il comando, non fidarti del report.
