# Governance: come si rivedono e si uniscono le PR

Documento per l'owner e per gli agenti. Applica il [Definition of Done](https://github.com/andreafinazziinfo/operational-engineering-framework/blob/main/DEFINITION_OF_DONE.md) del framework a questa repo (Piano v9, M3). Il template della PR e [`.github/pull_request_template.md`](../.github/pull_request_template.md).

## Ruoli

| Chi | Cosa fa |
|-----|---------|
| **Owner** (Andrea) | Decide il tier in dubbio, autorizza ed esegue il merge, tiene le impostazioni GitHub. Unico a poter unire. |
| **Agente autore** | Lavora su un branch dedicato, apre una PR per blocco logico con tier, test strategy, pre-mortem e rollback; non unisce. |
| **Agente revisore** | Un secondo agente (mai l'autore) rilancia i comandi, legge il diff e registra la review sulla PR. Obbligatorio per i CRITICO. |

## Regole

1. **Una PR, un blocco logico, base `main`.** Le PR impilate (base = altro branch) sono ammesse solo per lavoro in parallelo e si uniscono **dal basso verso l'alto**: dopo ogni merge si controlla che la PR successiva abbia base `main` (o la si sposta) prima di unirla, e alla fine `git merge-base --is-ancestor <commit> origin/main`. Motivo: il [post-mortem del 2026-12-07](../runbooks/post-mortem-2026-12-07-pr-impilate.md).
2. **Tier dichiarato nella PR** (LIGHT / STANDARD / CRITICO) con la DoD del tier spuntata. Criteri: [CONTRIBUTING.md](../CONTRIBUTING.md) e [AGENTS.md](../AGENTS.md) (punti caldi).
3. **CI verde su tutti i check richiesti** (elenco nel ruleset). L'owner autorizza il merge quando la CI e verde e la DoD e completa; nessuno unisce con un check rosso o mancante. `Lighthouse budget` non e richiesto finche le soglie non sono tarate (TD-021).
4. **PR CRITICO: review registrata.** Serve almeno una delle due:
   - review GitHub dell'owner sulla PR (Approve o Comment con le note sui rischi), oppure
   - review di un secondo agente postata come review o commento sulla PR con la checklist del template (diff letto, comandi rilanciati, punti caldi e snapshot, pre-mortem e rollback, esito e rischi residui).
   Il link va nel campo "Review registrata" del template. Senza, il merge non si fa, nemmeno con CI verde. Il ruleset non puo imporlo (con un solo sviluppatore le approvazioni obbligatorie bloccherebbero l'owner): lo impone la regola di processo e la verifica dell'owner prima del merge.
5. **Il controllo finale e di chi coordina** (Claude o l'owner): rilancia `npm run check` e legge il diff prima del push; non ci si fida del report di un sub-agente.
6. **Mai su `main` direttamente, mai force push, mai cancellare `main`.** Per riparare `main`: `git revert` in una PR ([deploy-pages-rollback](../runbooks/deploy-pages-rollback.md)).
7. **Dopo il merge** il branch si cancella (automatico, vedi sotto) e le voci del ledger, del CHANGELOG e di `LOCAL_ACTIONS.md` sono gia nella PR.
8. **Incidente P1/P2**: post-mortem entro 48 h in `runbooks/post-mortem-AAAA-MM-GG-*.md` ([indice](../runbooks/README.md)).

## Cosa e imposto da GitHub e cosa dal processo

| Regola | Imposta da | Note |
|--------|-----------|------|
| Niente force push su `main`, niente cancellazione | Ruleset [`.github/rulesets/main.json`](../.github/rulesets/main.json) | Dopo l'import (LOCAL_ACTIONS 7/F) |
| PR obbligatoria, 0 approvazioni | Ruleset | Owner unico sviluppatore |
| Check richiesti: `Quality & Build (Node 22)`, `Quality & Build (Node 24)`, `E2E WebGL Suite ... shard 1/2` e `shard 2/2`, `Supply chain (audit, SBOM)`, `Secret scan (gitleaks)`, `Analyze (javascript-typescript)` | Ruleset | I nomi sono quelli dei job in `.github/workflows/` (verificati su `78509b4` con `gh api .../check-runs`); se un job viene rinominato, il ruleset va aggiornato nello stesso PR |
| Cancellazione automatica dei branch uniti | Impostazione repo "Automatically delete head branches" | LOCAL_ACTIONS 7/F |
| Cronologia lineare | **Non richiesta**: la repo usa merge commit ("Merge pull request #N"). Per attivarla aggiungi `{ "type": "required_linear_history" }` alle `rules` e vieta `merge` in `allowed_merge_methods` | Scelta dell'owner |
| Review registrata per CRITICO, tier dichiarato, pre-mortem, rollback | Processo + template PR | Verifica dell'owner prima del merge |
| `main` aggiornato prima del merge (`strict` checks) | **Non attivo** (`strict_required_status_checks_policy: false`) | Con piu agenti in parallelo costringerebbe ad aggiornare ogni PR a ogni merge; in cambio ogni agente fa `git merge origin/main` e rilancia `npm run check` prima del push |

## Come cambiare queste regole

Modifica questo file e `.github/rulesets/main.json` in una PR; l'owner reimporta il ruleset (Settings, Rules, Rulesets, "Import a ruleset") sostituendo quello esistente. Il ruleset non ha `bypass_actors`: se serve un intervento d'emergenza, l'owner imposta temporaneamente `Enforcement status` su *Disabled* e lo riattiva subito dopo, annotando il motivo nella PR.
