# ADR-012: Accessibilita: tastiera, screen reader, preferenze di sistema e lingua da un'unica fonte

**Stato**: Accettato
**Data**: 2026-12-08
**Contesto**: TD-024. Prima di questa decisione l'accessibilita era verificata solo con axe su 7 viste; Paint era utilizzabile solo con il mouse, le schede (Ispettore, Export, Copilot) erano pulsanti senza stato, i toggle non esponevano `aria-pressed`, il canvas non aveva alternativa testuale, errori ed export non erano annunciati, `<html lang="it">` era scritto a mano in `index.html` e nessuna regola copriva `forced-colors`.

---

## Scelta effettuata

1. **Roving focus come utility pura** (`src/components/ui/roving.ts`, `handleRovingKeyDown`): un handler `onKeyDown` che cerca gli elementi nel DOM (frecce, Home/End, attivazione automatica opzionale). Nessun wrapper di componente: i chiamanti impostano `tabIndex` 0/-1 dallo stato che gia hanno. Usata da barra strumenti Paint, Ispettore, Export Center, AI Copilot.
2. **`Modal` ignora gli elementi con `tabindex="-1"`** nel calcolo di primo/ultimo elemento del trap, altrimenti il roving tabindex fa uscire il focus dalla finestra.
3. **Paint da tastiera**: il canvas e focusable (`role="application"`), le frecce spostano una cella cursore (la stessa dell'hover), Spazio/Invio abbassano e alzano la penna riusando `startInteraction` / `moveStrokeTo` / `finishStroke`, cioe lo stesso percorso del mouse (stesso undo, stessa simmetria, stesse forme). Un'area `status` annuncia la cella.
4. **Toast con severita**: `toast.show(msg, ms, kind)` con `kind: 'info' | 'error'`; `error` rende `role="alert"` assertivo, il resto resta `role="status"` cortese. Il default non cambia, quindi i chiamanti esistenti e i test di caratterizzazione restano validi.
5. **Alternativa testuale del canvas**: `describeScene(config)` (funzione pura, italiano) alimenta `aria-describedby` del canvas e il pannello "Descrivi la scena", che mostra anche il fotogramma `captureAsciiFrame('txt')`.
6. **Movimento ridotto**: `usePauseOnReducedMotion` mette `playing: false` all'avvio e quando la preferenza si attiva; non blocca il pulsante Riproduci. Le animazioni CSS erano gia azzerate in `index.css`.
7. **Colori forzati**: blocco `@media (forced-colors: active)` in `index.css` (focus, bordi dei controlli, stati premuto/selezionato, slider, finestre, swatch con `forced-color-adjust: none`).
8. **Lingua**: `src/i18n/locale.ts` esporta `UI_LOCALE`; un plugin Vite (`glyphart-ui-locale`) sostituisce `%UI_LOCALE%` in `index.html` e `main.tsx` chiama `applyDocumentLocale()`. Un futuro livello i18n cambia solo quella costante o chiama `setUiLocale`.

## Alternative scartate

- **Libreria di componenti accessibili (Radix, React Aria)**: nuova dipendenza e riscrittura di decine di componenti; il costo supera il beneficio per i quattro pattern che servono (dialog gia fatto, tabs, toolbar, combobox).
- **Disegno da tastiera con un secondo percorso di codice**: duplicherebbe undo, simmetria e anteprima delle forme; riusare il percorso del mouse mantiene i test di caratterizzazione di Paint validi.
- **`aria-live` permanente per tutti i toast**: avrebbe richiesto di cambiare l'elemento che i test di caratterizzazione leggono; la severita esplicita e meno invasiva.
- **Lasciare `lang="it"` in `index.html` e aggiungere solo il runtime**: due fonti di verita che divergono al primo cambio lingua.

## Trade-off

- `role="application"` sul canvas di Paint fa passare alcuni screen reader in modalita focus: voluto, il canvas gestisce le frecce; l'etichetta spiega i tasti.
- Gli `aria-label` che sostituiscono il testo visibile devono contenerlo (regola axe `label-content-name-mismatch`): il pulsante "KF" ha l'etichetta "KF: aggiungi keyframe...".
- L'orbita della camera 3D era solo a puntatore; da Piano v9 M9 ha l'equivalente da tastiera (frecce, +/-, Home sul canvas). Il gizmo per asse resta a puntatore (TD-024).

## Criterio di falsificazione

Rivedere se le prove manuali con NVDA/TalkBack (LOCAL_ACTIONS voce O) mostrano che il modello a cursore di Paint o gli annunci risultano inutilizzabili, oppure se si introduce un livello i18n completo (allora spostare le stringhe di `describeScene` nei cataloghi).

## Reversibilita

- **Come si annulla**: per parti indipendenti. Roving focus (`roving.ts`), tastiera di Paint (`role="application"`), `kind` dei toast, `describeScene`, `usePauseOnReducedMotion`, blocco `forced-colors` in `index.css` e `locale.ts` si possono rimuovere o rifare uno alla volta; nessuna altera dati.
- **Costo**: per singola parte **basso**, ma **non conviene**: ogni parte e coperta da E2E (`a11y/keyboard`, `semantics`, `preferences`, axe con baseline vuota) che fallirebbero e riporterebbero i difetti di TD-024 (Paint solo mouse, toggle senza stato). `Modal` che ignora `tabindex="-1"` e un fix da tenere comunque.
- **Dati e formati**: nessuno. `UI_LOCALE` resta la fonte di `<html lang>` anche dopo ADR-014.
- **Prova**: suite `e2e/a11y/` e `a11y_helpers.test.tsx`.

## Collegamenti

- [Indice ADR](./README.md) · [TECHNICAL_DEBT_LEDGER.md](../../TECHNICAL_DEBT_LEDGER.md) (TD-024, TD-014) · [LOCAL_ACTIONS.md](../../LOCAL_ACTIONS.md)
