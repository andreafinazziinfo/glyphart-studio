# ADR-023: Animazioni di comparsa del testo come moduli puri, campo di config opzionale e texture pilotata da fuori dal motore

**Stato**: Accettato
**Data**: 2026-12-20
**Contesto**: il Piano v10 F5 chiede almeno 10 preset di animazione del testo (macchina da scrivere, scramble, decode, onda...) per il testo animato (`kinetic_text`), esportabili come video/GIF e rispettosi di `prefers-reduced-motion`. Oggi la scena disegna il testo una volta sola in una texture (`buildKineticTextCanvas`, ricaricata solo se cambia la stringa) e lo shader la campiona. Vincoli: `renderStep`, i default di `mergeStudioConfig` e i pass shader esistenti sono CRITICI; file `.glyph`, template e snapshot di caratterizzazione devono restare identici.

## Scelta effettuata

1. **Preset come funzioni pure** in `src/animation/textReveal/`: `(glifi, progresso, tempo, seme) -> [{ char, alpha, dx, dy, scale, slot? }]`. Nessun orologio, nessun DOM, niente `Math.random`: la casualita viene da `hash32(seme, indice, secchio-di-tempo)`. Alla fine (progresso 1) e con movimento ridotto il risultato e esattamente il testo finale.
2. **Campo di config opzionale e assente dai default**: `kineticReveal` (+ `kineticRevealDuration`, `kineticRevealSeed`, `kineticRevealLoop`). Non sta in `DEFAULT_CONFIG`, quindi `mergeStudioConfig`, template, file `.glyph` e snapshot restano byte per byte uguali. `configValidation` ha la lista bianca dei preset e il clamp dei numeri.
3. **Il motore disegna solo la texture, il tempo arriva da fuori**: `EngineGLResources.setKineticRevealFrame(frames | null)` ricarica la texture del testo glifo per glifo (`buildKineticRevealCanvas`, nuova funzione; `buildKineticTextCanvas` non e toccata). `renderStep` e i pass non cambiano. In diretta lo chiama l'hook `useKineticReveal` (montato in `EngineHost`, nessuna chiamata senza preset); negli export lo chiama `createTimelineBakedStep` con il tempo dell'export prima di ogni `renderDeterministicFrame`, e al `restore()` ripristina il testo statico. Tutti gli export offline passano da li (MP4, GIF, PNG ZIP, WebM alfa, ANSI, wallpaper, API).
4. **Movimento ridotto**: in diretta si vede subito il testo finale. Gli export ignorano di proposito la preferenza (non devono dipendere dalla macchina che li produce).
5. **Interfaccia**: il selettore sta nel pannello del testo animato; i controlli appaiono tramite la prop opzionale `showTextReveal` di `LeftSidebar` (impostata da `StudioLeftSidebar`), cosi lo snapshot di caratterizzazione di `LeftSidebar` (che non la passa) resta identico.

## Alternative scartate

- **Calcolare il reveal dentro `renderStep`** (tempo del motore, ricarica per frame): sarebbe il percorso piu diretto e piu fedele al tempo di simulazione, ma tocca il punto caldo CRITICO e ricade sotto la regola "ferma e segnala".
- **Reveal nello shader** (uniform per glifo): nuovo GLSL e modifica di un pass esistente, con costo sul player e sugli snapshot del motore.
- **Campo con default in `DEFAULT_CONFIG`** (`kineticReveal: 'none'`): cambia l'output di `mergeStudioConfig` e quindi gli snapshot di import e i file salvati.

## Trade-off

- Il tempo dell'anteprima e un orologio del hook (parte quando cambiano preset, testo, durata, seme o ripetizione), non il tempo di simulazione del motore: mettere in pausa il canvas non congela il reveal e il reveal non segue `speed`. Gli export usano il proprio orologio (il primo fotogramma e t = 0).
- Una ricarica di texture 1024x512 per fotogramma durante il reveal (solo in quel periodo; a fine animazione si torna al percorso statico).
- La prop `showTextReveal` esiste anche per tenere stabile uno snapshot: se in futuro si aggiorna quello snapshot, si puo togliere e mostrare i controlli sempre.
- `@glyphart/player` non supporta ancora il campo (TD-063).

## Criterio di falsificazione

Rivedere se un export dello stesso progetto in due momenti da fotogrammi diversi, se un frame golden di una scena esistente cambia, o se serve un reveal agganciato al tempo di simulazione del motore (in quel caso serve una PR CRITICA su `renderStep`).

## Reversibilita

- **Come si annulla**: `git revert` della PR. I file con `kineticReveal*` restano caricabili: i campi sconosciuti vengono scartati dalla validazione e il testo torna statico.
- **Costo**: **basso**. Nessuna modifica a `renderStep`, ai default o agli shader.
- **Dati e formati**: i campi sono opzionali e additivi; un `.glyph` senza di essi non cambia, uno con essi si apre in una versione senza reveal come testo statico.

## Decisione 2026-12-27 (orologio del reveal)

Decisione dell'owner, delegata e confermata: l'orologio del reveal **resta quello reale**, sia nello Studio sia nel player. Non segue `speed` e non e legato al tempo di simulazione del motore; nello Studio non si ferma con la pausa del canvas, nel player si ferma con la pausa e con `autoPause`. Motivo: la durata scelta (secondi) deve valere per quanto vede l'utente, e legare il reveal a `speed` o al tempo di simulazione richiederebbe di toccare `renderStep` (punto caldo CRITICO). Nessuna modifica al codice. Chiude TD-066 (2).

## Collegamenti

- [Indice ADR](./README.md) · [ADR-008](./ADR-008-store-esterni-per-slice-dello-stato-di-app.md) · [ADR-016](./ADR-016-export-video-dall-api-e-segnale-di-pronto.md) · [Audit v9](../audits/08-audit-finale-v9.md) §8.2 F5
