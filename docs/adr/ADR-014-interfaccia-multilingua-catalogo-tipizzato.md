# ADR-014: Interfaccia in inglese e italiano con un catalogo di messaggi tipizzato fatto in casa

**Stato**: Accettato
**Data**: 2026-12-08
**Contesto**: TD-014. L'interfaccia era solo in italiano (stringhe scritte direttamente in ~40 componenti, toast, `aria-label`, errori dei moduli di export, galleria) mentre la documentazione pubblica e gia in inglese. ADR-012 aveva reso `src/i18n/locale.ts` l'unica fonte di `<html lang>` "in attesa di un livello i18n". Vincoli: budget del bundle iniziale quasi esaurito (781 / 790 kB, 220,7 / 222 kB gzip), test di caratterizzazione che registrano i testi dei toast in italiano, nessuna dipendenza senza motivo (ADR-008 ha gia scelto la primitiva di store fatta in casa).

---

## Scelta effettuata

1. **Catalogo piatto e tipizzato** in `src/i18n/messages/`: `it.ts` e il riferimento (`as const`), `en.ts` e tipizzato `Catalogue`, cioe "stesse chiavi di `it`, stringa dove `it` ha una stringa, forme plurali dove `it` ha forme plurali". Una chiave mancante o in piu in una lingua e un errore di `tsc`. Chiavi con prefisso per area (`header.*`, `export.*`, `paint.*`, `gallery.*`...): 795 messaggi.
2. **`t(key, params)`** (`src/i18n/i18n.ts`): segnaposto `{nome}`, i cui nomi sono ricavati dal tipo del messaggio italiano (template literal types): un segnaposto mancante o una chiave inesistente non compilano. I plurali sono oggetti `{ one, other, zero? }` scelti con `Intl.PluralRules` dal parametro `count`. I parametri numerici sono formattati con `Intl.NumberFormat` della lingua attiva; `formatNumber` e `formatDate` (Intl) sono esportati per il resto dell'interfaccia (es. data dei lavori in galleria, ora dell'autosave).
3. **Slice `locale`** con la primitiva di ADR-008 (`createStore`), **a livello di modulo**: a differenza delle slice di `App` (per istanza), la lingua e globale al documento (`<html lang>`, `Intl`) e la leggono anche codice fuori da React (toast costruiti negli handler, messaggi d'errore di `broadcastExporter`, `galleryService`, `projectCodec`). I componenti si abbonano con `useI18n()` (il `t` restituito cambia identita al cambio lingua, quindi `useMemo`/`useCallback` si aggiornano); il codice non React chiama `t()` che legge la lingua al momento.
4. **Rilevamento**: scelta salvata (`localStorage` `glyphart_locale`) > prima lingua di `navigator.languages` supportata (`it*` -> italiano, `en*` -> inglese) > inglese. Il rilevamento non viene salvato: si salva solo una scelta esplicita (selettore in testata, voce del menu overflow su mobile, comando "Lingua / Language" nella command palette).
5. **`<html lang>` e `dir`** restano governati da `locale.ts` (ADR-012): `setLocale` chiama `setUiLocale`. L'HTML servito porta la lingua predefinita (`UI_LOCALE = 'en'`); `main.tsx` esegue `initI18n()` prima del primo render, quindi la pagina non mostra mai chiavi grezze ne la lingua sbagliata.
6. **Caricamento pigro di entrambi i cataloghi**: `it` (43,6 kB) ed `en` (41,4 kB + 18,1 kB di testi dei dati) sono chunk separati; si scarica solo quello attivo, prima del render. Nessuno dei due e nel bundle iniziale (non sono `modulepreload`). Il registro dei cataloghi vive su `globalThis` cosi una copia rivalutata del modulo (HMR, test con `vi.resetModules`) non perde le traduzioni.
7. **Testi dei dati** (`src/data/`: descrizioni di scene, stili, rampe, palette, 60 template, sculture, icone SVG, modelli online, categorie): l'italiano resta nei file dei dati (fonte); `messages/data.en.ts` mappa `tipo.id.campo` -> inglese e `dataText()` li sceglie. Un test fallisce se un testo dei dati che sembra italiano non ha la traduzione.
8. **Cosa non cambia**: identificatori dell'API di automazione e MCP, formato `.glyph`, nomi dei file esportati, messaggi di log tecnici (inglesi). I nomi di prodotto ed effetto gia in inglese (Bloom, Glitch, Node Graph, i nodi del grafo, le etichette tecniche di 3D builder e timeline) restano identici in entrambe le lingue.
9. **Guardia contro le regressioni**: `scripts/i18n-scan.mjs` (TypeScript compiler API, nessuna dipendenza) cerca testo italiano (accenti o parole italiane comuni) in JSX, stringhe e template literal fuori dai cataloghi; e eseguito da `i18n_core.test.tsx` dentro `npm test` e come `npm run check:i18n`. Eccezioni esplicite con un commento `i18n-ignore` (parole chiave del parser offline del Copilot, id di categorie dei dati).
10. **Test**: tutti i test unitari partono in italiano (`setup/global.ts` registra i due cataloghi e attiva `it`), quindi asserzioni e snapshot esistenti restano validi senza `-u`; Playwright usa `locale: 'it-IT'` per tutte le spec esistenti; le spec inglesi impostano `en-US` (`e2e/i18n.spec.ts`, 5 scenari axe `en-*` in `axe.spec.ts`).

## Alternative scartate

- **i18next + react-i18next** (MIT): ~40-50 kB min (~13-15 kB gzip) nel bundle iniziale, che non entrano nel margine residuo (1,3 kB gzip); tipizzazione delle chiavi solo con configurazione aggiuntiva; funzioni (namespace, backend, detector) che qui non servono.
- **FormatJS / react-intl** (BSD-3): ICU MessageFormat completo, ma il runtime e ancora piu pesante e richiede un passo di compilazione dei messaggi per non pagare il parser a runtime.
- **Lingui** (MIT): ottimo con estrazione e compilazione, ma aggiunge un plugin Babel/SWC e un passo di build; troppo per due lingue.
- **Catalogo annidato** (`t('header.export')` su oggetti annidati): tipizzare i percorsi annidati costa di piu al compilatore e complica l'override dei dati; il catalogo piatto con prefissi e equivalente per l'uso.
- **Italiano incluso nel bundle e solo l'inglese pigro**: la maggior parte dei browser non e italiana (l'inglese e la lingua predefinita), quindi avrebbero scaricato entrambi; il costo del secondo modulo su richiesta (un chunk da ~12 kB gzip prima del render) e minore.
- **Ri-montare l'albero con `key={locale}`**: semplice ma perde lo stato non salvato (Paint, Node Graph, modali aperti).

## Trade-off

- Il primo render aspetta un chunk in piu (il catalogo attivo); con il service worker (PWA) e in cache dopo la prima visita. In caso di errore di rete si tenta l'altra lingua, poi si renderizza comunque (con le chiavi come ultimo ripiego).
- I messaggi d'errore prodotti dai moduli (export, galleria, codec) sono tradotti quando vengono creati: un errore gia mostrato non cambia lingua se si cambia lingua dopo. Lo stesso vale per i nomi generati e salvati nei dati (es. "Livello 1", "Senza titolo", "Remix di ...": restano nella lingua in cui sono stati creati).
- Per non cambiare lo snapshot di caratterizzazione di Paint, il contatore celle italiano resta "1 celle" (forma `one` uguale a `other`); l'inglese usa il plurale corretto.
- Il controllo dell'italiano e euristico: puo mancare singole parole non in elenco (l'elenco si allarga quando serve) e richiede `i18n-ignore` per i casi voluti.
- In italiano alcune etichette tecniche restano in inglese come prima (punto 8): tradurle e una scelta di prodotto separata.

## Criterio di falsificazione

Rivedere se: serve una terza lingua con regole di plurale o genere che `{ zero, one, other }` non copre (valutare ICU MessageFormat/FormatJS con ADR), **oppure** i cataloghi superano ~150 kB ciascuno (dividere per area con chunk pigri per workspace), **oppure** compaiono traduzioni mancanti a runtime nonostante il controllo dei tipi (indice di un uso di chiavi dinamiche non tipizzate da restringere).

## Reversibilita

- **Come si annulla**: due livelli. (a) *Tornare a una sola lingua* mantenendo il catalogo: togliere `en.ts`, `data.en.ts` e il selettore (`LanguageSwitcher`), lasciare `t()`; costo **basso-medio**. (b) *Tornare alle stringhe nel JSX*: **alto**, 795 messaggi in ~40 componenti e i controlli (`check:i18n`) da togliere; non e previsto. Passare a una libreria (i18next, FormatJS): **medio**, le chiavi piatte con segnaposto `{nome}` si mappano 1:1.
- **Costo**: vedi sopra; il catalogo tipizzato impedisce regressioni parziali (`tsc` fallisce se manca una chiave).
- **Dati e formati**: nessuno nel `.glyph` ne nell'API. Resta nel browser la chiave `localStorage` `glyphart_locale` (innocua se ignorata). I nomi generati e salvati ("Livello 1", "Remix di ...") restano nella lingua in cui sono stati creati.
- **Prova**: `i18n_core.test.tsx`, `e2e/i18n.spec.ts`, `npm run check:i18n`.

## Collegamenti

- [Indice ADR](./README.md) · [ADR-008](./ADR-008-store-esterni-per-slice-dello-stato-di-app.md) · [ADR-012](./ADR-012-accessibilita-tastiera-screen-reader-e-lingua.md) · [TECHNICAL_DEBT_LEDGER.md](../../TECHNICAL_DEBT_LEDGER.md) (TD-014) · [CONTRIBUTING.md](../../CONTRIBUTING.md) (aggiungere stringhe e lingue)
