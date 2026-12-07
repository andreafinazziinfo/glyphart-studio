# Handover — Prossima Sessione

**Ultima sessione**: 2026-12-07 (audit completo + Fase 0 e 1 del piano) · **Da sovrascrivere** a fine di ogni sessione (non e un log).

---

## Stato al 2026-12-07

- **Su `main`**: PR #1 (Node Graph, pausa GPU a riposo con 2 bug corretti), #2 (governance, supply chain, release npm), #3 (sicurezza Fase 0: relay con token e origini, `postMessage`, export senza XSS, CSP).
- **Unite il 2026-12-07**: #5 (rinomina e bug), #8 (test), #9 (accessibilita) e #7 (logger) sono arrivate su `main` tramite la PR di recupero #10, perche erano state unite nei branch intermedi prima che GitHub ne spostasse la base. #6 (PWA, npm bootstrap, `LOCAL_ACTIONS.md` per telefono) arriva su `main` con la PR di recupero successiva alla #10.
- **Lezione**: con PR impilate, unire una alla volta e aspettare che la base della successiva diventi `main`; meglio ancora evitare le PR impilate.
- **Voto stimato dopo il merge**: da 5,8 a circa 7,7 (stima, da confermare con il nuovo audit). Restano: refactor di `App.tsx` e `renderStep`, performance (bundle 3D), i18n, distribuzione (npm, galleria, docs in inglese).
- **Report dell'audit** (Claude Docs): "GlyphArt Studio — Audit completo con voti e piano verso la leadership".
- npm: pacchetti pronti ma **non pubblicati**; scope `glyphart` non riservato (LOCAL_ACTIONS voci 1-5).

## Lezioni di questa sessione

- **Agenti in parallelo**: usare sempre `PLAYWRIGHT_PORT` diverso per ogni worktree, altrimenti Playwright testa la build di un altro agente (falsi fallimenti, TD-018).
- **Golden frame**: fanno fede quelli generati con il Chromium della CI. In locale il golden 3D (`humanoid_3d`) puo fallire: rigenerare solo con *Actions → CI → Run workflow → update_baselines*.
- **Paint**: annulla/ripeti si verificano sui dati (`exportGlyphProject().paint`), non sui pixel.
- Le PR impilate non ricevono la CI automatica (filtro `branches: [main]`): lanciarla con *Run workflow* sul branch.
- Il push forzato e bloccato: per allineare un branch pubblicato usare un merge, non un rebase.

## Prossimi passi (priorita)

1. Dopo il merge delle 5 PR: rilanciare l'audit (stesse 12 sezioni) e aggiornare il report.
2. **PR 4 del piano — Architettura** (rischio CRITICO): store per slice al posto dei 49 `useState` di `App.tsx` (facciata `updateConfig` per i 27 chiamanti), `AsciiPaintStudio` diviso, `renderStep` e `captureAsciiFrame` spezzati in pass. Prima: `gitnexus impact`; dopo: golden frame e `detect-changes`.
3. **PR 6 — Performance**: `vendor-3d` (897 kB) caricato solo quando serve, decoder Draco duplicato, CSS 164 kB, Lighthouse CI.
4. i18n con inglese predefinito (TD-014); export con trasparenza (WebM alpha, PNG alpha); galleria con remix; docs in inglese.

## Prompt per la prossima chat cloud (copia e incolla)

```text
Lavoriamo sulla mia repo GitHub andreafinazziinfo/glyphart-studio (studio ASCII/3D nel browser).
Riprendi da dove si e fermata la sessione precedente.
Prima di tutto:
1. Clona la repo e leggi AGENTS.md, NEXT_SESSION.md, LOCAL_ACTIONS.md,
   TECHNICAL_DEBT_LEDGER.md e docs/adr/README.md.
2. Verifica lo stato reale su GitHub (non fidarti dei file): PR aperte e unite, esito CI su main,
   PR di Dependabot, se @glyphart/player e @glyphart/mcp-bridge sono su npm.
   Dimmi in poche righe cosa e cambiato rispetto a NEXT_SESSION.md.
Come lavorare (mie preferenze):
- Non ho il PC: lavoro solo dal telefono. Cio che serve fare a mano va in LOCAL_ACTIONS.md,
  con i passi dal telefono prima.
- Lancia sub-agent con Sonnet per i lavori sulla repo, una PR dedicata per ogni blocco, ognuno nel
  suo worktree con un PLAYWRIGHT_PORT diverso; fai tu (Claude) il controllo finale: rilancia
  npm run check e gli E2E, leggi i diff, poi push. Non fare push su main, il merge lo faccio io.
- Per modifiche a src/engine/, src/App.tsx o mergeStudioConfig: GitNexus
  (analyze --index-only, impact prima, detect-changes prima della PR) e allegali alla PR.
- Documentazione per me in italiano, codice e commit in inglese.
Cose da fare, in ordine:
a) Verifica che su main ci siano PWA (src/pwa/), npm-bootstrap.yml, logger, test e accessibilita;
   poi rifai l'audit con voti per sezione e confrontalo con il report precedente.
b) PR 4 del piano: refactor architetturale di App.tsx (store per slice) e di renderStep,
   protetto dai golden frame.
c) PR 6 del piano: performance del bundle.
d) A fine sessione: aggiorna NEXT_SESSION.md, TECHNICAL_DEBT_LEDGER.md e LOCAL_ACTIONS.md.
```
