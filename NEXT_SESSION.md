# Handover — Prossima Sessione

**Ultima sessione**: 2026-12-28 (`main` dopo le PR #56-#105 e le due PR Dependabot #95-#96; debito cloud, piccoli debiti, quattro decisioni e piano bundle chiusi) · **Da sovrascrivere** a fine di ogni sessione (non e un log).

---

## Stato al 28 dicembre 2026

**Ultimo audit: v9, 8,42/10** (`docs/audits/08-audit-finale-v9.md`, 14 dic). Dopo l'audit sono entrate su `main` le PR #56-#93 del Piano v10 e dei piccoli debiti; **non e stato rifatto un audit**, quindi il voto non e aggiornato. Ne serve uno quando chiudi un blocco grande (suggerito dopo Q12 e F3-F6).

Misurato su `main` il 23 dic (`npm run check`): **153 file / circa 2.060 test**, ESLint 0 warning, `check:docs` e `check:bundle` verdi; JS iniziale 668,72 kB raw / 198,45 kB gzip su budget 725 / 201 (**margine gzip 1,27%**, TD-040); player `index.mjs` 17,21 kB su 30. La CI e verde su tutte le PR unite, E2E e golden compresi. Soglie vitest ora righe 88 / statement 87 / funzioni 85 / branch 80.

**Piano v10: fatto dal cloud**
- Qualita: **Q3** (TD-048, 4 eccezioni ESLint tolte), **Q4** + **Q5** (flake E2E, lock dell'export API TD-058/057), **Q6** (rilevazione errori: handler globali, ricarico su chunk obsoleto, avviso export pesante, report dei campi scartati; resta TD-049 voce f), **Q7** (App 16 -> 8 dipendenze, Gallery 22 -> 7, nessun file di `src` sopra 1.500 righe; ADR-022), **Q8** (soglie e `check:i18n` in CI), **Q9** (CSP senza `unsafe-inline`, Trusted Types applicati, ADR-021), **Q10** + **Q11** (guardie anti-drift, export modale lazy).
- Prodotto: **F1** (wrapper Vue/Svelte, preset a variabili), **F2** (shader via MCP con diagnostica), **F9** (stili GPU, 4K nativo), **F10** (wallpaper studio), **F11** (scene naturali GPU, ADR-020) + follow-up #69 (scene nelle superfici pubbliche, smoke deterministico).
- **Q12** (#73: axe 29 -> 53 scenari con baseline vuota, forced colors misurati, 2 violazioni reali corrette, TD-062 chiuso con orologio finto), **F5** (#72: 13 animazioni di comparsa del testo, ADR-023), **F3** (#74: stile `edge` Sobel, export JSON della griglia, contratto del renderer per cella, ADR-024; resta TD-064/065).
- **Player** (#76, ADR-025): le 3 scene naturali e i reveal del testo nel player (TD-061 e TD-063 chiusi; `index.mjs` 17,3 kB su 30, Vue 1,85 su 2 kB; codice condiviso Studio/player, resta TD-066). **F7** (#77, ADR-026): profondita e parallasse per le immagini (mappa utente o euristica integrata, warp CPU in chunk lazy, nessun ML; resta TD-067).
- Dependabot #67 e #68 unite; jsdom tenuto a 31.1 (la 31.3 rompe i test dei Blob, regola `ignore` in `dependabot.yml`).

- **F4** (#79, `.glyph` v7 multi-scena) e **F6** (#80, `npm run render` headless, workflow manuale) uniti con review Opus indipendente; ultimi numeri ADR-028 / TD-071.
- **Dopo #80** (#82-#86): cataloghi stili MCP/CLI a 12 (TD-065 chiuso, ADR nessuno); follow-up F4 (TD-070 punti 1-5); export riproducibili con sessione isolata (#84, ADR-029, TD-071 chiuso, TD-072 residui); API 5.8.0 `captureCellGridJson` / `setDepthMap` / `getDepthStatus` + 2 strumenti MCP (#85, ADR-030, TD-073); riproduzione ed export dell'intera sequenza multi-scena (#86, ADR-031, TD-074 e un rilievo sul flake axe Paint). Per #84, #85 e #86 review indipendenti Opus con delta review, nessun blocco finale.

- **23 dic** (#88-#93): player e CLI leggono la scena aperta di un `.glyph` v7 e il reveal si pilota da `vars` (TD-068 punto 3, TD-066 punti 1 e 4; Vue 1,65 kB); #89 rinforzo Copilot (aspetta le azioni async) e mappa di profondita dal pannello con `createImageBitmap` (TD-073 punti 5-7); #90 riordino scene da tastiera, piu campi per variabile, avviso nella galleria e due casi limite della sequenza (TD-068 punti 4, 6, 7); #91 flake E2E (TD-074 chiuso, Escape del Copilot, `timeout-minutes` in `ci.yml`, race dell'autosave da confermare in CI); #92 test `sequence-export:176` spezzato in tre (andava in timeout a 300 s sul runner, rosso anche su `main`); #93 manuali it/en, README, guide, pacchetti e `llms.txt` rimisurati (12 stili, 12 scene, sezione Wallpaper, v7, `npm run render`).

**Cosa NON e chiuso**
- **Q7**: il subscribe diretto del motore allo store (TD-001) e stato provato e **annullato** (rompeva 14 e poi 27 snapshot di import, guadagno minimo): decisione in ADR-008. `AsciiWebGLEngine.ts` e a 1.496 righe (margine 4): il prossimo codice li va in un modulo nuovo. `packages/player/index.ts` (1.669 righe) non e diviso.
- **Q8**: `sw.template.js` resta fuori dal perimetro di copertura (TD-060).
- **Q11**: tabella FPS su GPU reale e asserzioni Lighthouse su LCP/TBT non fatte. **TD-024**: resta solo la prova reale con NVDA/TalkBack (owner, sezione O).
- **TD-066**: nel player il reveal non e raggiungibile da `vars`/`setVars`, il suo orologio e tempo reale (non `speed`), le 3 scene non hanno audio ne particelle, Vue e a 1,85 di 2 kB.
- **TD-067**: F7 senza stima ML (decisione owner, sezione AB), senza metodo API/MCP per caricare la mappa, senza supporto nel player e senza inpainting dei bordi scoperti.
- **TD-064 / TD-065**: `edge` solo su luminanza (niente lettura diretta della profondita (F7 non la espone allo shader: servirebbe una texture o un uniform in `ASCII_POST_FRAG`)), metodo API per l'export della griglia non aggiunto (cambia la superficie pubblica, ADR-016), cataloghi stili di MCP/CLI fermi a 5.
- **TD-059** (flake E2E): cause corrette, resta la verifica nel container golden Docker (owner, T).

## Cosa resta solo a te (`LOCAL_ACTIONS.md`, lettere A-Z e AA-AG)

- **A** (urgente) organizzazione npm `glyphart`; poi **B, C, D, F, G** token, environment, bootstrap, Trusted Publisher, prima release (+0,13).
- **H, I, J** ruleset `.github/rulesets/main.json`, check richiesti, auto-delete e pulizia dei branch gia uniti (+0,09). Il 28 dic i branch remoti sono 85 (main compresa), tutti gia uniti tranne `debug/paint-undo-ci`: la sezione J ha ora un comando unico da PC (il cloud non puo cancellarli, 403).
- **K** repository `glyphart-gallery`; **L** revisione umana del relay (+ passo L4 nuovo: header CSP reale con un proxy davanti a Pages, facoltativo); **N** monitor Pages + drill di ripristino (livello 4).
- **O** NVDA/TalkBack, **P, Q** GPU reale e taratura stimatore, **R** webcam/mic/MIDI, **S** lingua, **T** golden in Docker, **U, V, M** embed, export via MCP, relay con Claude Desktop.
- **Z** (nuova): scene naturali, misura >= 30 fps in 1080p su GPU integrata e, se vuoi, i golden di CI per le scene 9-11.
- **Y**: la PR Dependabot #4 e gia chiusa, spunta la voce.

## Lezioni

- Agenti in parallelo: `PLAYWRIGHT_PORT` diverso per worktree; mai `pkill -f playwright`; ricostruire (`npm run build`) prima dell'E2E. La macchina ha 2 core: con 3 agenti in parallelo compaiono test instabili solo per il carico (rilancia da solo prima di indagare). Il limite delle 5 ore ferma gli agenti: riprendili con `SendMessage`, il lavoro e salvato.
- Numeri di ADR e TD: placeholder (`ADR-XXX`, `TD-XXX`) assegnati al merge dopo aver controllato `origin/main`; **cerca i segnaposto rimasti** (`grep -rn "XXX" --include=*.md`). Ultimi numeri usati: **ADR-031, TD-074** (i successivi sono i prossimi liberi; per LOCAL_ACTIONS la prossima lettera dopo AG).
- Golden frame: fa fede la CI (TD-022); in locale `GOLDEN_LOCAL_TOLERANT=1`. Un refactor puro si prova confrontando le baseline `UPDATE_GOLDEN=1` di `origin/main` e del branch (`cmp`).
- gitleaks in CI scansiona **tutti i branch remoti**: una stringa che sembra un segreto in un commit di un branch fa fallire anche le altre PR. Evita coppie `chiave=valore` letterali nelle fixture; se serve, allowlist per commit in `.gitleaks.toml`.
- CodeQL segnala regex sull'HTML (`js/bad-tag-filter`): per leggere tag, scansione lineare con `indexOf`, non `replace` con regex.
- Le PR CRITICO hanno una review di un secondo agente registrata (stato `COMMENTED`); l'approvazione umana la imposta il ruleset (H). Dopo un lungo push, riguarda sempre la head: le notifiche possono riferirsi a una head vecchia.
- Il proxy cloud blocca GitHub Pages e alcune API (branch protection, Dependabot, secret scanning) e il CDN di Playwright (un aggiornamento di `@playwright/test` non si prova in locale: fa fede la CI); la cancellazione dei branch non funziona. `gh pr create` non funziona (GraphQL): usa `gh api .../pulls`; il merge via API funziona.

## Prossimi passi: Piano v10 (`docs/audits/08-audit-finale-v9.md` sezione 8)

1. **Owner**: A, poi B-D, H-J (+0,22 in 20-40 minuti da telefono).
2. **Cloud, STANDARD** (tutto il debito cloud del Piano v10 e chiuso; i piccoli debiti del ledger anche, #88-#93): restano solo residui piccoli nel ledger (TD-068 voci 1b e 2, TD-066 voci 3 e 5, TD-072, TD-073).
3. **Cloud, CRITICO**: nessuno aperto. Ultimi numeri ADR-031 / TD-074.
4. Dopo la pubblicazione npm: **Q1** (release con SBOM) e **F8** (marketplace).
5. **Decisioni prese il 27 dicembre (#97), non piu aperte**: tetto di 256 livelli per frame di Paint (TD-070); cronologia annulla/ripeti azzerata al cambio scena (TD-068 punto 5); reveal del testo nel player sul tempo reale, non segue `speed` (TD-066 punto 2, ADR-023 e ADR-025); nessun report errori remoto e host CSP fissi, ADR-015 corretto (TD-049, TD-046).
6. **Fatti il 28 dicembre**: testi pubblici corretti e avviso stili solo GPU in `encode` (#105); Spazio non blocca piu pulsanti e controlli con il focus (#104).
7. **Bundle chiuso (#100-#103)**: JS iniziale 600,76 kB raw / 182,34 kB gzip, budget 632 / 192 / entry 400 (margine 5,0%); resta aperto solo il CSS (134,80 su 136, TD-040). Timeline e pannello 3D si caricano in lazy subito dopo il primo render: controlla su un PC reale che non ci siano ritardi visibili. Piano in `docs/audits/09-piano-bundle.md`.
8. **Flake da indagare**: `autosave-and-mobile:45` e rifallito il 28 dicembre (TD-069, ipotesi nel ledger).
9. **Rifare l'audit** (stesso metodo del v9, 12 settori, stessi pesi) ora che il blocco cloud e i piccoli debiti sono chiusi: da fare con il via di Andrea.

## Prompt per la prossima chat cloud (copia e incolla)

```text
Lavoriamo sulla mia repo GitHub andreafinazziinfo/glyphart-studio (studio ASCII/3D nel browser).
Riprendi da dove si e fermata la sessione precedente.
Prima di tutto:
1. Clona la repo e leggi AGENTS.md, NEXT_SESSION.md, LOCAL_ACTIONS.md (lettere A-Z e AA-AG), TECHNICAL_DEBT_LEDGER.md,
   docs/adr/README.md e docs/audits/08-audit-finale-v9.md (sezione 8, Piano v10).
2. Verifica lo stato reale su GitHub (non fidarti dei file): PR aperte e unite (usa gh api, GraphQL e bloccato),
   esito CI su main, branch ancora esistenti, ruleset, release, se @glyphart/player e @glyphart/mcp-bridge sono su npm,
   quali lettere di LOCAL_ACTIONS.md risultano fatte. Dimmi in poche righe cosa e cambiato.
Come lavorare (mie preferenze):
- Cio che si puo fare solo in locale o dalle impostazioni GitHub/npm va in LOCAL_ACTIONS.md, con i passi dal telefono prima.
- Lancia sub-agent Sonnet (Opus per i lavori CRITICO) con il framework operativo e GitNexus, una PR dedicata per
  blocco, ognuno nel suo worktree con un PLAYWRIGHT_PORT diverso; controllo finale tuo (rilancia npm run check,
  leggi i diff). Numeri di ADR e TD assegnati da te al merge. Puoi unire tu le PR quando la CI e tutta verde;
  mai push su main.
- Documentazione per me in italiano, codice e commit in inglese.
Cosa fare: il debito cloud del Piano v10 e chiuso (vedi "Prossimi passi" in NEXT_SESSION.md per i residui piccoli); fai il nuovo audit con lo stesso metodo (12 settori, stessi pesi)
e aggiorna NEXT_SESSION.md, ledger e LOCAL_ACTIONS.md.
```
