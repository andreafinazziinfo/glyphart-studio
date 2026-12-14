# Post-Mortem: PR impilate unite in branch intermedi (#6-#9)

**Data**: 2026-12-07
**Severita**: P3 (nessun utente toccato: il contenuto era solo mancante da `main`, nessuna regressione pubblicata). Trattato come P2 per il lavoro di recupero, perche `main` non conteneva quattro PR gia "unite".
**Durata**: TTD (rilevamento) ~1 minuto (la PR di recupero #10 e stata aperta 8 secondi dopo l'ultimo merge della serie) · TTR (recupero completo) 3 h 37 min (11:47:21 -> 15:24:18 UTC, ultimo merge di #11)

Fonte dei dati: `gh api repos/andreafinazziinfo/glyphart-studio/pulls/<n>` ed `.../issues/<n>/events` (orari UTC, 2026-12-07), verifica di raggiungibilita con `git merge-base --is-ancestor <sha> origin/main`. Ogni numero qui sotto viene da li, non dalla memoria.

## Cosa doveva succedere

Cinque PR lavorate in parallelo dovevano finire in `main`, una dopo l'altra, ciascuna con CI verde: #5 (rinomina e fix), #6 (PWA e bootstrap npm), #7 (logger), #8 (test), #9 (accessibilita). Quattro erano "impilate": la base non era `main` ma il branch della PR precedente (#8 su `fix/rename-and-functional-bugs`, #9 su `test/coverage-and-golden-frames`, #7 su `feat/a11y-and-responsive` dopo il cambio base delle 11:31:47).

## Cosa e successo davvero

Timeline (UTC):

| Ora | Evento |
|-----|--------|
| 00:57:43 | Aperta #5 (base `main`) |
| 08:00:04-06 | Aperte #6 (PWA e npm) e #7 (logger) |
| 09:33:45 | Aperta #8 con base `fix/rename-and-functional-bugs` (branch della #5) |
| 10:12:28 | Aperta #9 con base `test/coverage-and-golden-frames` (branch della #8) |
| 11:06:16 | Force push sul branch della #9 |
| 11:31:47 | La base della #7 cambia in `feat/a11y-and-responsive` (branch della #9) |
| 11:47:21 | **#5 unita in `main`** |
| 11:47:34 | #8 unita (nel branch `fix/rename-and-functional-bugs`, non in `main`) |
| 11:47:50 | #9 unita (nel branch `test/coverage-and-golden-frames`) |
| 11:48:18 | #7 unita (nel branch `feat/a11y-and-responsive`) |
| 11:48:26 | Aperta #10 "recupero di #8, #9, #7" (base `main`) |
| 11:48:27-28 | La base della #6 passa a `main` (evento `base_ref_changed`) e la #6 viene unita un secondo dopo; secondo il testo della #11 e finita comunque nel branch intermedio `fix/rename-and-functional-bugs` |
| 12:25:56 | #10 unita in `main` (commit `c28e128`) |
| 12:33:07 | Aperta #11 "recupero di #6" (base `main`), con merge di `main` per un conflitto in `src/main.tsx` |
| 15:24:18 | #11 unita in `main` (commit `180650c`): fine del recupero |

Le cinque merge sono avvenute in 67 secondi (11:47:21 -> 11:48:28), tutte dall'account dell'owner. Dopo la #5 su `main` mancavano i merge commit delle altre quattro: `git merge-base --is-ancestor` dice che `4a1ad34` (#6) e `b5a6ed2` (#8) non sono antenati di `main`; il merge commit della #9 (`a6207c0`) non e nemmeno presente nel clone locale. `c28e128` (#10) e `180650c` (#11) invece lo sono.

Le PR sono state unite con CI verde sulle loro basi (tutti i check di #6-#9 sono `success`), quindi il contenuto era buono: il difetto era dove finiva, non cosa conteneva. In piu, a quel momento la CI girava solo per le PR verso `main` (vedi sotto), e per questo CodeQL non aveva analizzato le PR impilate: ha segnalato il problema solo dopo, sulla #10 (regex non completamente escapata in `TemplateGalleryModal.test.tsx`, corretta nella #10).

## Pre-Mortem vs realtà (`1_DESIGN` Pilastro 1)

Non esisteva un pre-mortem sul processo di merge (il template PR non lo richiedeva, TD-041).

| Rischio previsto nel Pre-Mortem | Si è materializzato? | Rischio non previsto emerso |
|---|---|---|
| (nessun pre-mortem scritto) | n/a | Merge in cascata di PR impilate: ognuna finisce nel branch della base, non in `main` |
| | | CI e CodeQL non giravano sulle PR con base diversa da `main` |
| | | Nessun controllo che dica "questa PR e unita ma non e in `main`" |

## Causa radice

Five Whys:

1. Perche `main` non aveva #6-#9? Perche quelle PR sono state unite nel branch di base, non in `main`.
2. Perche la base era un branch? Perche erano impilate (lavoro parallelo di piu agenti, ciascuna parte dalla precedente, per non aspettare i merge).
3. Perche nessuno se n'e accorto prima del merge? Perche l'interfaccia mostra "Merge" in verde anche per una base non-`main`, e le merge sono state fatte in 67 secondi, senza guardare la base.
4. Perche GitHub non ha spostato le basi su `main`? Il cambio automatico di base avviene solo quando il branch di base viene cancellato alla merge; `delete_branch_on_merge` era `false` e i branch sono rimasti (33 ancora presenti il 2026-12-08). Con la #6 il cambio base e arrivato un secondo prima della merge e non e bastato (da verificare: l'API non espone la base al momento esatto della merge).
5. Perche nessun controllo l'ha impedito? Perche non c'era un ruleset su `main` (`rulesets: []`) ne un processo scritto sulle PR impilate; la CI sulle PR non-`main` fu aggiunta solo dopo (#24).

Causa di sistema: **processo di merge senza regole e senza guardie**, non errore individuale. Le PR impilate sono una buona pratica di lavoro parallelo, ma richiedono un ordine di merge e la verifica della base.

## ADR coinvolto (`1_DESIGN` Pilastro 2)

- [x] Nessun ADR originale da aggiornare: non esisteva una decisione scritta sul flusso PR. La decisione e ora in [docs/GOVERNANCE.md](../docs/GOVERNANCE.md).
- [x] Reversibilita: il recupero e costato 2 PR (#10, #11) e 3 h 37 min; una PR "di recupero" che porta su `main` gli stessi commit e il rimedio standard, ed e a rischio basso perche i commit erano gia verificati.

## Miglioramento al framework

- [x] Proposta per il framework: nella DoD (o in `2_EXECUTION`) aggiungere "per PR impilate, verificare la base prima di ogni merge; unire dalla base verso l'alto e ricontrollare `main` dopo ogni merge". Da riportare al repository del framework (non modificato da questa PR).
- [x] Compromessi presi sotto pressione: nessuno nuovo. Il debito governance e gia registrato come TD-041 (ruleset, branch non cancellati, template PR).

## Azioni correttive

| Azione | Owner | Data limite | Stato |
|---|---|---|---|
| Recupero del contenuto su `main` (#10, #11) | Andrea | 2026-12-07 | Fatto (12:25 e 15:24 UTC) |
| CI e CodeQL su ogni PR, qualunque base (#24) | Andrea / agente | 2026-12-07 | Fatto (23:06 UTC) |
| Template PR con DoD per tier, test strategy, pre-mortem, rollback, review registrata (Piano v9 M3) | agente | 2026-12-08 | Fatto in questa PR |
| `docs/GOVERNANCE.md`: regola "una PR = base `main`; PR impilate: unire dal basso, ricontrollare la base" | agente | 2026-12-08 | Fatto in questa PR |
| Ruleset su `main` con check richiesti, niente force push ne cancellazione (`.github/rulesets/main.json`) | Andrea | prima del prossimo ciclo di PR | Da fare: [LOCAL_ACTIONS.md](../LOCAL_ACTIONS.md) voce H |
| Cancellazione automatica dei branch alla merge (cosi GitHub sposta le basi delle PR impilate) | Andrea | idem | Da fare: LOCAL_ACTIONS H |
| Cancellare i 33 branch gia uniti | Andrea | idem | Da fare: LOCAL_ACTIONS J (47 branch uniti, elenco aggiornato) |

## Verifica (`7_COLLABORATION` Area D)

- [x] Ogni claim quantitativo ha un comando di origine: orari e basi da `gh api .../pulls/<n>` e `.../issues/<n>/events`; raggiungibilita da `git merge-base --is-ancestor`; esito dei check da `gh api .../commits/<sha>/check-runs`.
- [ ] Non verificabile via API: la base esatta di #6 al momento della merge e chi ha notato per primo il problema (la durata di rilevamento e dedotta dall'apertura della #10).
