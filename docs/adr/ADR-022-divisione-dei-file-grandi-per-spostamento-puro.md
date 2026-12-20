# ADR-022: File oltre le 1.500 righe divisi solo per spostamento puro (classe base delle risorse GPU del motore)

**Stato**: Accettato
**Data**: 2026-12-20
**Contesto**: il Piano v10 Q7 (audit v9, §8.1) chiede che nessun file di `src` superi le 1.500 righe. Misura con `wc -l` su `main` (`2525a51` + #66): `data/templates.ts` 2.491, `engine/AsciiWebGLEngine.ts` 2.255, `engine/ProceduralSculptures.ts` 2.185, `engine/ThreeModelRenderer.ts` 2.106, `components/MultiTrackTimeline.tsx` 1.552. Gia sotto il limite: `utils/codeExporter.ts` 1.483 e `components/GlslLabEditor.tsx` 1.401. Fuori da `src`: `packages/player/index.ts` 1.669 e `packages/mcp-bridge/server.mjs` 2.774. `AsciiWebGLEngine.renderStep` e il punto caldo CRITICO di ogni export. La rete di sicurezza e fatta di snapshot di caratterizzazione (chiamate WebGL registrate) e di golden frame.

## Scelta effettuata

1. **Solo spostamenti, lungo le giunture che c'erano gia**. Nessuna riga di logica cambia. Cambiano solo `export`, gli import e, per la classe del motore, la visibilita da `private` a `protected`.
   - `data/templates.ts`: i dati vanno in `data/templates/` (starter GLSL, `makeTemplateConfig`, due meta dell'elenco nello stesso ordine). `TEMPLATES` e la concatenazione, uguale in JSON all'originale, e il percorso di import resta lo stesso.
   - `MultiTrackTimeline.tsx`: matematica di easing e i due editor di curva vanno in `components/timeline/timelineEasing.tsx`.
   - `ProceduralSculptures.ts`: i costruttori vanno in `engine/sculptures/` (kit di materiali, creature, oggetti). Restano nel file la factory e l'estrusione SVG.
   - `ThreeModelRenderer.ts`: geometria del Scene Builder e testo 3D, gizmo del viewport (`createViewportGizmo` non usava `this`) e helper di dispose vanno in `engine/three/`. Restano nello stesso chunk lazy.
2. **Motore: classe base astratta `EngineGLResources`** (`engine/EngineGLResources.ts`) con lo stato condiviso, la creazione di programmi, texture e FBO, la compilazione dello shader custom, gli atlanti dei glifi e il caricamento su richiesta del renderer 3D. `AsciiWebGLEngine extends EngineGLResources` tiene il costruttore, l'API pubblica, `renderStep` e tutti i pass. Le tabelle e i tipi interni vanno in `engine/engineTables.ts`.
   - L'ordine di inizializzazione resta lo stesso: prima i campi della base, poi i campi della sottoclasse (gestori di eventi, `audioEngine`), poi il corpo del costruttore.
   - I campi che assegna solo il costruttore della sottoclasse usano `!`, cosi restano campi di classe emessi come prima.
   - Il ratchet ESLint `complexity: 18` copre anche i due file nuovi.
3. **Niente divisione di `packages/player/index.ts`**: e fuori dal criterio, che riguarda `src`. Dividerlo cambierebbe l'output delle dichiarazioni (`dist/*.d.ts`) e i `files` di un pacchetto non ancora pubblicato (Q1). Resta come debito.

## Alternative scartate

- **Composizione con oggetti helper per il motore** (`EngineResources` passato al motore): e piu pulita come dipendenze, ma richiede di riscrivere centinaia di accessi `this.x` in `resources.x`. Non sarebbe uno spostamento puro, proprio sul punto caldo CRITICO.
- **Funzioni di modulo con `this` esplicito** (`function createFBO(engine, ...)`): stesso problema, piu campi da rendere pubblici e diff molto piu grande.
- **Alzare il limite o escludere i file dati**: il criterio e dell'audit e non si cambia per far passare la PR.
- **Spostare i pass di `renderStep`**: farebbe comparire simboli di `renderStep` in `detect-changes`, cosa che il criterio Q7 vieta.

## Trade-off

- La gerarchia `EngineGLResources` <- `AsciiWebGLEngine` e una divisione per righe lungo una giuntura vera (risorse GPU contro pipeline di render), non due responsabilita indipendenti. I membri `protected` sono visibili alla sottoclasse.
- `AsciiWebGLEngine.ts` e a **1.496** righe, poco sotto il limite. La prossima funzione nuova del motore va messa in un modulo a parte (per esempio il campionamento di `captureAsciiGrid` in `asciiFrameCapture.ts`), non in coda alla classe.
- `GalleryModal` scende a 7 dipendenze, ma le dipendenze si spostano in `useGalleryController` (16): il fan-out per file migliora, quello del modulo no.

## Criterio di falsificazione

Rivedere se uno snapshot di caratterizzazione del motore o di `config_import_paths` cambia per effetto di questi spostamenti, oppure se un golden frame o un export in CI diverge da `main`, oppure se la base finisce per avere una seconda sottoclasse (in quel caso serve una vera interfaccia).

## Reversibilita

- **Come si annulla**: `git revert` dei commit di spostamento, indipendenti l'uno dall'altro (template, timeline, sculture, renderer 3D, motore). Il motore torna una classe sola rimettendo i membri della base nella classe e i `protected` a `private`.
- **Costo**: **basso**. Nessuna API pubblica cambia (`AsciiWebGLEngine`, `TEMPLATES`, `GLSL_STARTER_PRESETS`, `SCULPTURE_LABELS`, `GalleryModalProps` restano negli stessi percorsi).
- **Dati e formati**: nessun cambiamento (`.glyph`, `#preset`, autosave, export).
- **Prova**: snapshot invariati (nessun `-u`). Golden frame locali con `UPDATE_GOLDEN=1` uguali byte per byte tra un worktree di `origin/main` e questo branch (9 scene). Bundle e chunk lazy invariati come nomi (`check:bundle`).

## Collegamenti

- [Indice ADR](./README.md) · [ADR-008](./ADR-008-store-esterni-per-slice-dello-stato-di-app.md) · [ADR-010](./ADR-010-struttura-di-ascii-paint-hook-e-pannelli.md) · [TECHNICAL_DEBT_LEDGER.md](../../TECHNICAL_DEBT_LEDGER.md) (TD-001, TD-003) · [Audit v9](../audits/08-audit-finale-v9.md) §8.1 Q7
