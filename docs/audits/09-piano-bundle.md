# Piano bundle — recuperare margine sul JS iniziale (TD-040)

> [!IMPORTANT]
> Documento di **pianificazione**: nessun codice di prodotto e stato modificato. Le misure sono state eseguite il **2026-12-28** su `main` (commit `8b4af94`, dopo il merge delle PR dependabot #95 e #96) con i comandi riportati. Gli esperimenti di sezione 4 sono stati fatti in locale su copie temporanee (poi annullate con `git checkout`): sono **misure reali ma non sono nel repo**; ogni PR del piano deve rimisurare.

Tier: **LIGHT** (solo documentazione). Obiettivo: portare il margine gzip del JS iniziale da meno dell'1% ad almeno il 5% (SLO 3, [`docs/SLO.md`](../SLO.md), debito [TD-040](../../TECHNICAL_DEBT_LEDGER.md)).

---

## 1. Misura di partenza

Comandi: `npm ci && npm run build && node scripts/check-bundle-budget.mjs` (1 kB = 1000 byte; gzip livello 9 per file, sommato).

| Voce | Misurato 2026-12-28 | Budget | Margine |
|---|---:|---:|---:|
| JS iniziale raw (entry + modulepreload) | **668,23 kB** | 725 | 7,8% |
| JS iniziale gzip | **199,24 kB** | 201 | **0,88%** (SLO 3 chiede >= 5%) |
| Entry `index-*.js` raw | 413,00 kB | 460 | 10,2% |
| CSS iniziale | 134,76 kB | 136 | 0,9% (anch'esso sotto il 5%) |

Nota di coerenza: il ledger (misura 2026-12-23) riporta 668,72 raw / 198,45 gzip; oggi lo script dice 668,23 / 199,24. Il raw e sceso di 0,49 kB e il gzip e salito di 0,79 kB: tra le due misure sono entrate le PR dependabot #95/#96 (aggiornamenti minor/patch) e altre PR. **Non ho isolato quale dipendenza ha spostato il gzip**; si puo fare con `git bisect` su `check:bundle` se interessa, ma non cambia il piano.

File del carico iniziale (da `dist/index.html`): `index` 413,00 kB (gzip 119,28), `vendor-react` 217,69 (67,18), `vendor-icons` 34,78 (11,15), `logger` 1,59, `rolldown-runtime` 0,78, due `types-*` 0,39. Gia **fuori** dal carico iniziale (verificato: assenti dai `modulepreload`, e protetti da `LAZY_ONLY` in `scripts/check-bundle-budget.mjs`): `vendor-3d` (three.js, 905 kB), `vendor-media` (mediabunny, 277 kB), `vendor-gif`, `vendor-flow` (React Flow, 247 kB), `ExportModal`, `ThreeModelRenderer`, draco; e, per `grep "lazy(" src` + `import(`: Node Graph, Paint, GLSL Lab, tab Progetto, palette comandi, modali template/galleria/asset, Copilot, `PerfBadge`.

## 2. Primi 15 contributori del carico iniziale

Metodo: `npx vite build --sourcemap --outDir /tmp/dist-map`, poi uno script locale (non nel repo, in `/tmp`) che attribuisce a ogni file sorgente i byte dei segmenti delle sourcemap dei chunk iniziali (rollup-plugin-visualizer non c'e e non e stato aggiunto). **Il raw e misurato per attribuzione; il gzip e una stima proporzionale** (raw del modulo x rapporto gzip/raw del suo chunk), non un gzip reale del singolo modulo. Totale attribuito 658,38 kB raw (il resto: chunk senza mappa, glue di runtime).

| # | Modulo | Raw kB | gzip kB (stima) | Nota |
|--:|---|---:|---:|---|
| 1 | `react-dom` | 205,76 | 63,52 | irriducibile |
| 2 | `src/engine/shaders.ts` | 47,08 | 13,60 | serve al motore all'avvio |
| 3 | `lucide-react` | 33,69 | 10,83 | vedi intervento 1 |
| 4 | `src/engine/AsciiWebGLEngine.ts` | 31,68 | 9,15 | punto caldo |
| 5 | `src/components/MultiTrackTimeline.tsx` | 20,63 | 5,96 | intervento 2 |
| 6 | `src/components/SceneBuilder3DPanel.tsx` | 19,69 | 5,69 | intervento 3 |
| 7 | `src/engine/EngineGLResources.ts` | 15,98 | 4,62 | motore |
| 8 | `src/engine/AudioReactiveEngine.ts` | 12,84 | 3,71 | istanziato dal costruttore del motore |
| 9 | `src/components/StudioHeader.tsx` | 12,38 | 3,58 | visibile all'avvio |
| 10 | `src/engine/asciiFrameCapture.ts` | 9,74 | 2,81 | motore |
| 11 | `src/app/useExportActions.ts` | 9,64 | 2,78 | gli encoder sono gia lazy |
| 12 | `src/components/timeline/timelineEasing.tsx` | 9,19 | 2,66 | importato solo dalla timeline: segue l'intervento 2 |
| 13 | `src/data/presets.ts` | 8,63 | 2,49 | usato da Inspector e sidebar |
| 14 | `react` | 8,14 | 2,51 | irriducibile |
| 15 | `src/components/inspector/StyleTab.tsx` | 7,53 | 2,18 | tab attiva all'avvio |

Altri candidati verificati con `grep` e scartati: l'**i18n** e gia lazy (`src/i18n/i18n.ts` fa `import()` del solo catalogo attivo: `it-*.js` e `en-*.js` sono chunk separati e non stanno nel carico iniziale); i **cataloghi** template e asset sono gia chunk (`templates-*`, `assetLibrary-*`); `projectCodec.ts` (7,39 kB) contiene `mergeStudioConfig` (punto caldo ALTO, importato da `useStudioRuntime`, `useProjectIO`, ecc.): non si tocca per il bundle; `shaders.ts` e `AudioReactiveEngine` sono del motore (vedi sezione 5).

## 3. Candidati, rischio e punti caldi

| Candidato | File coinvolti | Punto caldo AGENTS.md? | Rischio |
|---|---|---|---|
| A. Togliere il gruppo `vendor-icons` dal `codeSplitting` | `vite.config.ts` (solo configurazione) | No | Basso: il gruppo costringe tutte le icone usate **anche** solo dai chunk lazy nel carico iniziale |
| B. `lazy()` della timeline | `src/components/StudioTimelineDock.tsx` (unico importatore di `MultiTrackTimeline`; `timelineEasing.tsx` e importato solo da `MultiTrackTimeline`) | No (`sampleTimelineAt` sta in `hooks/useTimeline`, non nel componente; non tocca `updateConfig` ne `renderStep`) | Medio: la timeline e **visibile all'avvio** (`!zenMode && workspaceMode !== 'paint'`), quindi serve un fallback con la stessa altezza per evitare layout shift; i test che la montano in modo sincrono vanno resi asincroni |
| C. `lazy()` di `SceneBuilder3DPanel` | `src/components/LeftSidebar.tsx` (unico importatore) | No | Medio-basso: il pannello compare con `scene` = `humanoid_3d` o `model_3d`, e **`humanoid_3d` e la scena di default** (`src/data/presets.ts`): il chunk si scarica subito dopo il primo render, non solo su richiesta. Cambia la fase del caricamento, non i byte totali; snapshot di caratterizzazione di `LeftSidebar` da verificare |
| D. Rimuovere i commenti dagli shader a build time | `src/engine/shaders.ts` o plugin Vite | **Si, indiretto** (gli shader alimentano ogni export tramite `renderStep`) | Alto rispetto al guadagno: vedi sezione 5 |

## 4. Esperimenti misurati (2026-12-28)

Ogni riga e una build reale (`vite build` + `node scripts/check-bundle-budget.mjs`), partendo da 668,23 raw / 199,24 gzip. Le modifiche sono state fatte a mano in locale e annullate.

| Esperimento | JS iniziale raw | JS iniziale gzip | Delta gzip | Entry raw | Margine gzip |
|---|---:|---:|---:|---:|---:|
| Base `main` | 668,23 | 199,24 | – | 413,00 | 0,9% |
| A: senza gruppo `vendor-icons` | 652,19 | 194,69 | -4,55 | 431,75 | 3,1% |
| B: timeline `lazy()` | 638,51 | 191,63 | -7,61 | 383,28 | 4,7% |
| C: `SceneBuilder3DPanel` `lazy()` | 648,62 | 195,13 | -4,11 | 393,39 | 2,9% |
| **A + B + C insieme** | **600,37** | **182,25** | **-18,99** | 379,93 | **9,3%** |

Note: la somma dei singoli (-16,27) e inferiore al combinato (-18,99) perche togliendo B e C alcune icone restano usate solo da chunk lazy e A le sposta fuori. Nell'esperimento A il JS totale (tutti i chunk) cresce di 0,67 kB raw e i file passano da 44 a 57: l'icona condivisa viene duplicata in pochi chunk lazy, il costo e trascurabile ma il numero di file nel precache del service worker sale. L'entry cresce a 431,75 kB solo in A da solo (budget 460, resta valido); nel combinato scende a 379,93.

## 5. Piano ordinato

Tre PR **STANDARD**, nessuna CRITICO (nessuna tocca `renderStep`, `updateConfig` o `mergeStudioConfig`: verificato con `grep` degli import sopra). Ordine: dal piu sicuro al piu delicato; ognuna rimisura con `npm run build && npm run check:bundle` e riporta il numero nella PR.

**PR 1 — `perf: let lucide icons follow their chunks`** (candidato A)
- Risparmio atteso (misurato): -4,55 kB gzip, -16,04 kB raw sul carico iniziale.
- Test: `npm run check` (include `check:bundle`); `npx vitest run src`; E2E `npm run test:e2e -- e2e/pwa.spec.ts e2e/lazy-3d.spec.ts e2e/lazy-media.spec.ts` con `PLAYWRIGHT_PORT` proprio (il precache SW cambia).
- Successo: margine gzip >= 3% misurato, entry <= 460, nessun nuovo file in `LAZY_ONLY` promosso al carico iniziale.
- Rollback: `git revert` della PR (una sola modifica a `vite.config.ts`).

**PR 2 — `perf: lazy-load the timeline dock`** (candidato B)
- Risparmio atteso (misurato in isolamento): -7,61 kB gzip, -29,72 kB raw.
- Lavoro: `lazy()` in `StudioTimelineDock.tsx` con `Suspense` e fallback alto quanto la dock (altezza fissa nello stile esistente); nessun testo nuovo nel JSX, o se serve una stringa va in `src/i18n/messages/{it,en}.ts`.
- Test: `npm run check`; test unitari che montano la timeline (`MultiTrackTimeline*.test.tsx`, `app_workspace_wiring.test.tsx`, `config_import_paths.characterization.test.tsx`) con attese asincrone; E2E `e2e/sections/timeline.spec.ts`, `e2e/untrusted-timeline.spec.ts`, `e2e/a11y/axe.spec.ts`, `e2e/a11y/keyboard.spec.ts`, `e2e/idle-pause.spec.ts`; verifica manuale che non ci sia salto di layout al caricamento.
- Successo: margine gzip misurato >= 4,5% con la sola PR 2 (misurato in isolamento 191,63 kB, 4,7%); A+B insieme non e stato misurato e va rimisurato nella PR. L'obiettivo >= 5% si verifica alla PR 3.
- Rollback: `git revert`; nessuna migrazione di dati.

**PR 3 — `perf: lazy-load the 3D scene builder panel`** (candidato C)
- Risparmio atteso (misurato): -4,11 kB gzip, -19,6 kB raw; A+B+C misurato **182,25 kB gzip (margine 9,3%)**.
- Test: `npm run check` (attenzione a `LeftSidebar.characterization.test.tsx` e al suo snapshot: se cambia, non si aggiorna alla cieca, serve capire se e cambiato il comportamento); `LeftSidebar.test.tsx`; E2E `e2e/lazy-3d.spec.ts`, `e2e/smoke.spec.ts`, `e2e/a11y/*`.
- Successo: **margine gzip >= 5%, cioe <= 190,95 kB gzip rispetto al budget 201** su `main` dopo il merge di tutte e tre.
- Rollback: `git revert`.

**PR 4 (LIGHT, solo documenti) — `docs: bundle budgets after TD-040`**: aggiorna `TECHNICAL_DEBT_LEDGER.md` (TD-040) e la tabella di `docs/SLO.md` con la misura post-merge; valutare di **abbassare** i budget in `scripts/check-bundle-budget.mjs` a misurato +5% (come fatto in M6), cosi il margine non si riconsuma in silenzio. Abbassare non richiede ADR; alzare si.

Non pianificati e perche: **D (commenti shader)**: `shaders.ts` ha 40.253 caratteri e ~30 commenti `//` + 5 `/* */`; togliere commenti e righe vuote da una copia in memoria da circa 35.889 caratteri (-4,4 kB raw **stimati**, gzip non misurato, probabile < 1 kB) per un rischio CRITICO indiretto (shader = output di ogni export). Non conviene finche A+B+C bastano. **CSS (134,76 su 136, margine 0,9%)**: fuori dallo scopo di questo piano, non analizzato; resta aperto in TD-040 e va indagato (Tailwind, `index.css`) in una misura a parte.

## 6. Alzare il budget invece di ottimizzare?

**Raccomandazione: no, ottimizzare.** Argomenti:
- Il budget e stato tarato nel Piano v9 M6 su 191,3 kB gzip +5%; il carico e risalito a 199,24: alzarlo (es. a 211) certificherebbe una regressione senza capirla, e TD-040 dice "non alzare il budget senza ADR".
- Con tre PR piccole e reversibili il margine misurato passa da 0,9% a 9,3%: piu del 5% richiesto, senza toccare i punti caldi.
- Il rischio concreto di non farlo: una dipendenza che cresce di <= 1,8 kB gzip (come puo succedere con un aggiornamento dependabot) fa fallire `check:bundle` su `main`.

**Contro, da dichiarare onestamente:** B e C non riducono i byte totali scaricati, spostano 11,7 kB gzip dal carico iniziale a un chunk che parte subito dopo il primo render (timeline e pannello 3D sono visibili all'avvio). Il budget protegge il tempo al primo render, non il traffico totale; se il mercato primario e connessione lenta e la timeline in ritardo e un peggioramento percepito, l'alternativa e fare solo PR 1 (nessun cambio di fase) e alzare il budget a 201 -> 206 con ADR. Non ho misurato il tempo di rendering (nessuna GPU/rete reale nel cloud): la scelta resta all'owner.

## 7. Comandi per riprodurre

```bash
npm ci && npm run build && node scripts/check-bundle-budget.mjs        # sezione 1
npx vite build --sourcemap --outDir /tmp/dist-map                       # sezione 2 (attribuzione con script locale, non committato)
# sezione 4: modifica temporanea (togliere il gruppo 'vendor-icons' da vite.config.ts, oppure lazy() del solo import),
# poi: npx vite build && node scripts/check-bundle-budget.mjs; infine git checkout dei file toccati
```
