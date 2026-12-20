# ADR-XXX: CSP senza `'unsafe-inline'` e Trusted Types applicati dal `<meta>`

**Stato**: Accettato
**Data**: 2026-12-20
**Contesto**: Piano v10 Q9 (audit v9 §8.1), TD-045 e TD-044. La CSP dello Studio vive in un `<meta>` di `index.html` perche GitHub Pages non manda header. Fino a qui aveva `style-src 'self' 'unsafe-inline'` (unico consumatore: lo `<style>` inline del Node Graph) e i Trusted Types erano provati solo in report-only dagli E2E, non applicati agli utenti (TD-044: "senza report in produzione un sink sfuggito agli E2E romperebbe la funzione senza che nessuno lo sappia").

---

## Scelta effettuata

1. **`style-src 'self'`**. Il CSS del Node Graph passa da `<style>{NODE_FLOW_STYLES}</style>` a `src/components/nodegraph/nodeGraph.css` (chunk CSS lazy accanto a quello di React Flow, stesso ordine nella cascata). Nessuna direttiva `style-src-attr`/`style-src-elem`: ricadono su `style-src 'self'`. Le prop `style` di React e le scritture `element.style.*` passano dal CSSOM, che la CSP non regola.
2. **Trusted Types applicati**: `require-trusted-types-for 'script'; trusted-types default glyphart-sw` nel `<meta>` (Chromium li rispetta anche da `<meta>`, a differenza del report-only). Solo due policy possono esistere; nessuna `'allow-duplicates'`.
3. **Policy `default` con una sola eccezione HTML**: oltre agli URL di script dei worker (gia in M8), `createHTML` accetta il testo **solo** per il sink `DOMParser parseFromString`, che usa `SVGLoader` di three per l'estrusione SVG -> 3D. Un documento di `DOMParser` e inerte (script disabilitati, nulla entra nella pagina). Ogni altro sink HTML (`innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`, `srcdoc`) riceve `null` ed e bloccato.
4. **Build single-file**: lo script e il CSS inline sono ammessi per hash sha256 (`build/singleFileCsp.ts`, mai `'unsafe-inline'`); le direttive Trusted Types sono tolte perche da `file://` l'origine e `null` e la policy non distingue i `blob:null/...` della pagina da quelli di un'altra origine opaca.

## Prove prima della scelta

- Sonda completa (`GLYPHART_CSP_REPORT_FILE`, header report-only = policy del `<meta>` con `style-src 'self'` + `require-trusted-types-for 'script'`) su **tutta** la suite E2E (191 test: editor, galleria, community, wallpaper, Paint con import `.ans`, player, export, PWA, accessibilita): 4 report, tutti generati apposta dai test (script inline e `srcdoc` di `security.spec.ts`), **zero** dall'app.
- Inventario statico dei sink nel `dist/` (`innerHTML`, `parseFromString`, `srcdoc`, `importScripts`, `new Worker`, `.src=` di script, `createPolicy`): l'unico sink raggiungibile **non coperto** dagli E2E era `DOMParser.parseFromString` di `SVGLoader` (estrusione SVG). Riprodotto con un E2E (1 violazione), corretto con il punto 3, ora coperto in `csp-trusted-types.spec.ts`. `innerHTML` di d3-selection (`selection.html()`, in `vendor-flow`) non viene chiamato nei flussi del Node Graph coperti dagli E2E (sonda pulita); quello di React vale solo per `dangerouslySetInnerHTML`, che l'app non usa.

## Alternative scartate

- **Lasciare i Trusted Types in report-only** finche non c'e un hosting con header (proposta di TD-044). Scartata: il report-only in produzione richiede un header che oggi non c'e, quindi l'attesa non produce informazioni nuove; l'inventario statico e la sonda E2E coprono i sink noti.
- **`createHTML` che accetta tutto o che sanifica** (DOMPurify). Riaprirebbe `innerHTML` a qualsiasi stringa o aggiungerebbe una dipendenza per un solo uso inerte.
- **Hash o nonce per lo `<style>` del Node Graph**. Un nonce non e possibile su Pages (HTML statico); un hash andrebbe ricalcolato a ogni modifica del CSS. Un foglio di stile e piu semplice.

## Conseguenze e trade-off

- **Pro**: un'iniezione di markup non puo piu aggiungere CSS (esfiltrazione via selettori di attributo, UI redressing) ne usare un sink DOM XSS; i Trusted Types valgono per gli utenti e non solo nei test.
- **Contro**: un sink nuovo introdotto da una dipendenza fallisce in produzione con un `TypeError` e senza report (il `<meta>` non puo inviarli). Mitigazioni: E2E con zero violazioni, test unitari sulla policy, sonda `GLYPHART_CSP_REPORT_FILE` da rilanciare a ogni aggiornamento di three, React Flow, mediabunny o React; un header reale con `report-to` resta un'azione dell'owner (LOCAL_ACTIONS L).
- **Single-file** senza Trusted Types (solo uso locale da `file://`).

## Criterio di falsificazione

Rivedere se: (a) un aggiornamento di dipendenza introduce un sink che la sonda E2E segnala e non si puo isolare con un controllo per sink; (b) arriva un hosting con header (allora `report-to` in produzione e, se serve, report-only prima di una nuova stretta); (c) un browser smette di onorare `require-trusted-types-for` nel `<meta>`.

## Reversibilita

Rollback in un solo file: togliere `; require-trusted-types-for 'script'; trusted-types default glyphart-sw` dal `<meta>` di `index.html` (torna al report-only dei test) e aggiornare `csp_policy.test.ts` e il primo test di `csp-trusted-types.spec.ts`. Per lo stile: rimettere `'unsafe-inline'` richiede anche di cambiare il test negativo, apposta. Costo: minuti, nessuna migrazione di dati.
