# Handover — Prossima Sessione

**Ultima sessione**: 2026-12-07 (verifica dello stato del piano su `main` @ 180650c) · **Da sovrascrivere** a fine di ogni sessione (non e un log).

---

## Stato al 7 dicembre 2026

Verificato sui file di `main` e con `npm run check` (non sui report). Tutti i controlli: typecheck, lint `--max-warnings=0` (0 avvisi), 25 file / **294 test** verdi, build ok.

| Voce del piano | Stato | Riferimento / evidenza |
|---|---|---|
| PR1 Sicurezza fase 0 (token e origini relay, validazione config, CSP, threat model) | Fatto | #3; `src/utils/configValidation.ts`, `SECURITY.md`, `e2e/security.spec.ts` |
| PR2 Governance (SHA pin, CodeQL, Dependabot, release OIDC, ADR, ledger, runbook) | Fatto | #2; tutte le `uses:` in `.github/workflows/*.yml` sono pinnate a SHA da 40 caratteri; ADR-001..006 |
| PR3 Rinomina GlyphForge -> GlyphArt + bug funzionali | Fatto | #5 (arrivata via #10); restano 28 occorrenze in `src`/`packages`, tutte alias di compatibilita o test (ADR-006) |
| Test, copertura, golden frame | Fatto | #8 via #10; `e2e/golden/` (9 baseline), soglie in `vitest.config.ts` (righe 43, statement 42,5, funzioni 45, branch 41) |
| Accessibilita e responsive | Fatto | #9 via #10; `e2e/a11y/axe.spec.ts` + `baseline.json` |
| Logger e gestione errori | Fatto | #7 via #10; `src/utils/logger.ts` (TD-004, TD-009 chiusi) |
| PWA + bootstrap npm | Fatto nel codice | #6 via #11; `src/pwa/register.ts`, `npm-bootstrap.yml`. **Non pubblicato** su npm (404) |
| Scheduler di render a riposo | Fatto | #1; `src/engine/renderScheduler.ts` |
| PR4 Refactor architettura (store per slice, `renderStep` spezzato) | Da fare | TD-001, TD-002, TD-003 invariati |
| PR6 Performance bundle | Da fare | TD-012; misure sotto |
| i18n (TD-014), export con alpha, galleria con remix, docs in inglese | Da fare | |
| Nuovo audit di conferma (stima 7,7; ultimo verificato 5,8) | Da fare | |

**Build di riferimento** (`npm run build`, 7 dic 2026): chunk principale `index` 537,88 kB (gzip 144,19; budget CI < 750 kB: ok); `vendor-3d` 897,34 kB (gzip 227,64) ed e in `modulepreload` nell'`index.html`, quindi caricato subito; `vendor-media` 249,82; `vendor-flow` 247,77; `vendor-react` 218,36; CSS `index` 165,85 kB (gzip 21,11). Draco duplicato: due `draco_decoder.wasm` (192,42 + 285,74 kB), due `draco_wasm_wrapper` (58,45 + 58,76 kB) e `draco_decoder` JS 719,41 kB.

**Fuori dal repo (da LOCAL_ACTIONS)**: #11 unita; la #4 (TypeScript 7) chiusa dal proprietario. I 9 branch gia uniti esistono ancora su GitHub. `@glyphart/player` e `@glyphart/mcp-bridge` risultano 404 su npm. La CI di `main` su 180650c era ancora in corso al momento della verifica (CodeQL e Pages verdi).

## Lezioni

- Agenti in parallelo: `PLAYWRIGHT_PORT` diverso per worktree (TD-018).
- Golden frame: fanno fede quelli della CI; in locale `humanoid_3d` puo fallire. Rigenerare con *Actions -> CI -> Run workflow -> update_baselines*.
- PR impilate: unire una alla volta (la base si sposta su `main`) o evitarle; non ricevono la CI automatica.
- Il push forzato e bloccato: usare un merge, non un rebase.
- Dalla sessione cloud `gh pr list` (GraphQL) e bloccato: usare `gh api repos/.../pulls`.

## Prossimi passi (priorita)

1. **Nuovo audit di conferma** (stesse 12 sezioni, confronto col report 5,8 -> stima 7,7). Input da questo handover: 294 test, copertura ~44%, 0 violazioni axe critiche/serie, 0 avvisi lint.
2. **PR6 Performance** (baseline sopra):
   - `vendor-3d` 897 kB fuori dal percorso critico: import dinamico di `ThreeModelRenderer`, niente `modulepreload`. Obiettivo: avvio senza 3D < 600 kB di JS totale caricato (oggi circa 2,2 MB non gzip, con vendor-3d e media), `vendor-3d` solo alla prima scena 3D.
   - Draco: un solo decoder (da 2 a 1 `.wasm`, circa -190 o -285 kB) e wrapper unico.
   - CSS 165 kB: verificare le classi Tailwind inutilizzate; obiettivo < 120 kB.
   - Lighthouse CI con budget (ora assente). Aggiornare TD-012.
   Viene prima della PR4: `vendor-3d` e in `modulepreload`, quindi ogni visitatore scarica il motore 3D; la PR e piccola e a basso rischio.
3. **PR4 Architettura** (rischio CRITICO), a passi piccoli, una PR per passo:
   - `npx gitnexus analyze --index-only`, poi `npx gitnexus impact updateConfig`, `impact mergeStudioConfig`, `impact renderStep` (allegare l'output alla PR).
   - Passo 1: estrarre da `App.tsx` uno store per slice (config, UI/modali, export, media) con `useSyncExternalStore` o Zustand (verifica licenza e ADR); mantenere `updateConfig` come facciata per i 27 chiamanti. Una slice per PR, partendo da quella con meno dipendenze (UI/modali).
   - Passo 2: spezzare `renderStep` (CC 89) e `captureAsciiFrame` (CC 85) in pass (input, campionamento, post, output), prima senza cambiare comportamento.
   - Dopo ogni passo: `npm run check`, `npm run test:e2e` (golden frame con `PLAYWRIGHT_PORT` dedicato), `npx gitnexus detect-changes`. Obiettivo: nessuna funzione con CC > 40.
   - Poi dividere `AsciiPaintStudio` (TD-002).
4. Backlog: i18n con inglese predefinito (TD-014); export con trasparenza (WebM alpha, PNG alpha); galleria con remix; docs in inglese; context-loss WebGL (TD-006); alias legacy da rimuovere in 7.0 (TD-019).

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
- Lancia sub-agent con Sonnet per i lavori sulla repo, una PR dedicata per ogni blocco, ognuno nel
  suo worktree con un PLAYWRIGHT_PORT diverso; fai tu (Claude) il controllo finale: rilancia
  npm run check e gli E2E, leggi i diff, poi push. Non fare push su main, il merge lo faccio io.
- Per modifiche a src/engine/, src/App.tsx o mergeStudioConfig: GitNexus
  (analyze --index-only, impact prima, detect-changes prima della PR) e allegali alla PR.
- Documentazione per me in italiano, codice e commit in inglese.
Cose da fare, in ordine:
a) Nuovo audit di conferma con voti per sezione (12 sezioni) e confronto col report precedente (5,8; stima 7,7).
b) PR 6: performance (vendor-3d fuori dal modulepreload e lazy, Draco unico, CSS, Lighthouse CI) con le baseline di NEXT_SESSION.md.
c) PR 4: refactor di App.tsx (store per slice, facciata updateConfig) e di renderStep/captureAsciiFrame,
   a passi piccoli protetti dai golden frame.
d) A fine sessione: aggiorna NEXT_SESSION.md, TECHNICAL_DEBT_LEDGER.md e LOCAL_ACTIONS.md.
```
