# Handover — Prossima Sessione

**Ultima sessione**: 2026-12-07 sera (`main` @ 5815d6d, dopo le PR #12-#17) · **Da sovrascrivere** a fine di ogni sessione (non e un log).

---

## Stato al 7 dicembre 2026 (sera)

Verificato su `main` con `npm run check`: typecheck, lint `--max-warnings=0` (0 avvisi), 34 file / **419 test** verdi, build e budget del bundle ok. CI di ogni PR verde prima del merge (anche i golden frame, che fanno fede in CI).

**Voto dell'ultimo audit**: **6,9/10** (`docs/audits/06-audit-confirm-v7.md`, PR #13, misurato prima delle PR #14-#17). Il prossimo audit dovrebbe salire soprattutto su Architettura, Test e Performance.

| Voce del piano | Stato | Riferimento / evidenza |
|---|---|---|
| Fase 0: sicurezza, governance | Fatto | #2, #3 |
| Rinomina, bug funzionali, test, a11y, logger, PWA, bootstrap npm | Fatto | #1, #5, #10, #11 |
| Audit di conferma | Fatto | #13: 6,9/10 (da 5,8); gate "pass condizionato", maturita livello 3 |
| PR6 Performance | Fatto | #14 (ADR-007): JS iniziale 1.945 → 992 kB; `vendor-3d` solo per le scene 3D; Draco da 5 file a 2; CSS 166 → 155 kB; guard `npm run check:bundle` in CI. **API**: le `capture*` di `window.__GLYPHART__` ora restituiscono una Promise (vedi CHANGELOG) |
| Rete di sicurezza del motore | Fatto | #15: 77 test di caratterizzazione (fake WebGL2), copertura `AsciiWebGLEngine` 0,5% → ~88%, globale 44% → 55%; flake LFO risolto |
| PR4 passo 1: store per slice in `App.tsx` | Fatto | #16 (ADR-008): `App.tsx` 2.727 → 2.322 righe, 52 → 36 `useState`; slice UI, toast, export; `updateConfig` invariato |
| PR4 passo 2: `renderStep` e `captureAsciiFrame` | Fatto | #17: complessita 86 → 16 e 85 → 7; massimo nel file 18, regola ESLint `complexity` 18 su `src/engine/AsciiWebGLEngine.ts` e `asciiFrameCapture.ts` |
| PR4 passo 3: slice `config` + history in uno store | Da fare | Piano in ADR-008; prima test di caratterizzazione sui 5 ingressi di `mergeStudioConfig` |
| Dividere `AsciiPaintStudio` (TD-002) | Da fare | 4.025 righe, complessita 74 |
| `vendor-media` (mediabunny, 250 kB) ancora in `modulepreload` | Da fare | serve solo agli export video |
| Pubblicazione npm | Bloccata | Azioni sul telefono in `LOCAL_ACTIONS.md` (scope, token, bootstrap, Trusted Publisher) |
| i18n (TD-014), export con alpha, galleria con remix, docs in inglese | Da fare | |

## Lezioni

- Agenti in parallelo: `PLAYWRIGHT_PORT` diverso per worktree (TD-018).
- Golden frame: fanno fede quelli della CI (TD-022). Per provare l'identita dei pixel in locale: rigenerare le baseline con `UPDATE_GOLDEN=1` su un worktree di `origin/main` e sul branch e confrontarle, senza committarle.
- I test di caratterizzazione del motore non si aggiornano mai con `vitest -u` durante un refactor: se cambia uno snapshot e cambiato il comportamento.
- Una modifica a un'API pubblica (es. Promise nelle `capture*`) rompe anche gli E2E che la usano: cercare tutti i chiamanti in `e2e/` prima del push.
- Dalla sessione cloud: `gh pr create` e `gh pr list` non funzionano (GraphQL bloccato), usare `gh api repos/.../pulls`; il merge via API funziona, la cancellazione dei branch no.
- Il push forzato e bloccato: usare un merge, non un rebase. Evitare le PR impilate.

## Prossimi passi (priorita)

1. **PR4 passo 3** (CRITICO, sub-agent Opus): test di caratterizzazione sui 5 ingressi di `mergeStudioConfig` (file `.glyph`, `#preset`, MCP/relay, Copilot, autosave), poi `config` + undo history + `pendingShaderCode` in una slice, `updateConfig` come facciata; poi `fps`/telemetria fuori da `App` (oggi rirenderizza tutta l'app). GitNexus `impact updateConfig` (simbolo in `App.tsx`), `impact mergeStudioConfig` prima; `detect-changes` prima della PR.
2. **`vendor-media` lazy** (STANDARD): mediabunny caricato solo all'avvio di un export video, con lo stesso schema di ADR-007 (attesa prima dell'export, test E2E).
3. **`AsciiPaintStudio`** (TD-002, CRITICO per dimensione): stesso metodo di #15 + #16/#17: prima test di caratterizzazione, poi estrazione di strumenti e pannelli.
4. **Nuovo audit** dopo i punti 1-3 per misurare il voto.
5. Backlog: i18n con inglese predefinito (TD-014); export con trasparenza (WebM alpha, PNG alpha); galleria con remix; docs in inglese; context-loss WebGL (TD-006); CI con `npm audit`, secret scan, SBOM (TD-026); alias legacy da rimuovere in 7.0 (TD-019); aggiornare in `AGENTS.md` e `CONTRIBUTING.md` i numeri di `App` (oggi 2.322 righe).

## Prompt per la prossima chat cloud (copia e incolla)

```text
Lavoriamo sulla mia repo GitHub andreafinazziinfo/glyphart-studio (studio ASCII/3D nel browser).
Riprendi da dove si e fermata la sessione precedente.
Prima di tutto:
1. Clona la repo e leggi AGENTS.md, NEXT_SESSION.md, LOCAL_ACTIONS.md,
   TECHNICAL_DEBT_LEDGER.md e docs/adr/README.md.
2. Verifica lo stato reale su GitHub (non fidarti dei file): PR aperte e unite (usa gh api, GraphQL e bloccato),
   esito CI su main, PR di Dependabot, branch ancora esistenti, se @glyphart/player e
   @glyphart/mcp-bridge sono su npm. Dimmi in poche righe cosa e cambiato rispetto a NEXT_SESSION.md.
Come lavorare (mie preferenze):
- Cio che si puo fare solo in locale (dal mio PC) o dalle impostazioni GitHub/npm va in LOCAL_ACTIONS.md,
  con i passi dal telefono prima.
- Lancia sub-agent Sonnet (Opus per i lavori CRITICO) per i lavori sulla repo, una PR dedicata per ogni
  blocco, ognuno nel suo worktree con un PLAYWRIGHT_PORT diverso; fai tu (Claude) il controllo finale:
  rilancia npm run check e gli E2E, leggi i diff. Puoi unire tu le PR quando la CI e tutta verde;
  mai push su main.
- Per modifiche a src/engine/, src/App.tsx o mergeStudioConfig: GitNexus
  (analyze --index-only, impact prima, detect-changes prima della PR) e allegali alla PR.
- Documentazione per me in italiano, codice e commit in inglese.
Cose da fare, in ordine (dettagli in NEXT_SESSION.md):
a) PR4 passo 3: test sui 5 ingressi di mergeStudioConfig, poi slice config + history (Opus, CRITICO).
b) vendor-media lazy (Sonnet).
c) AsciiPaintStudio: test di caratterizzazione e poi divisione (Opus).
d) Nuovo audit e aggiornamento del report.
e) A fine sessione: aggiorna NEXT_SESSION.md, TECHNICAL_DEBT_LEDGER.md e LOCAL_ACTIONS.md.
```
