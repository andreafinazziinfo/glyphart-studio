# Osservabilita (pilastro 7 del Gate)

Pilastro 7 del framework ([`1_DESIGN_FRAMEWORK`](https://github.com/andreafinazziinfo/operational-engineering-framework/blob/main/1_DESIGN_FRAMEWORK.md): circuit breaker e osservabilita, bloccante). Piano v9 M7, [TD-043](../TECHNICAL_DEBT_LEDGER.md). Questo documento dichiara cosa c'e **oggi** e propone, **solo come progetto** (nessun codice in questa PR), un report degli errori lato client a consenso esplicito. Gli SLO sono in [SLO.md](./SLO.md).

GlyphArt Studio e un'app statica, local-first, senza backend e senza account: non esiste un punto dove raccogliere metriche a nostra insaputa, ed e una scelta (ADR-013). Il pilastro va quindi letto cosi: i segnali che servono all'owner devono arrivare **senza** tracciare gli utenti.

## 1. Cosa c'e oggi

| Segnale | Dove | Cosa fa | Limiti |
|---------|------|---------|--------|
| Logger a livelli | `src/utils/logger.ts` | Livelli `debug < info < warn < error < silent`; soglia in `localStorage` `glyphart:logLevel` (default `info` in sviluppo, `warn` in produzione); unico punto di uscita sulla console; scope per modulo (`engine`, `three`, `export`, `gallery`, `autosave`, `copilot`, `react`, `api`, ...) | Solo console del browser dell'utente: nessuno lo vede se non apre gli strumenti di sviluppo |
| Ring buffer | `logger.ts` (`LOG_BUFFER_SIZE` = 200, `getLogEntries()`) | Le ultime 200 voci (tempo, livello, scope, messaggio, dettaglio) restano in memoria **anche sotto la soglia della console** | Sparisce al ricaricamento; un crash del tab non lascia traccia |
| Redazione dei segreti | `redactSecrets` in `logger.ts` | Prima di bufferizzare o stampare oscura `Bearer ...`, token del relay (`glyphart-token.`), `token=`/`api_key=`/`password=`, chiavi `sk-`, `AIza`, `ghp_`/`github_pat_` e blob esadecimali >= 40 caratteri | Euristica: una forma di segreto nuova non e coperta finche non si aggiunge una regola (`src/__tests__/logger.test.ts`) |
| Lettura via API | `window.__GLYPHART__.getLogs()` (`src/utils/aiAutomationApi.ts`, documentato in [AUTOMATION_API](./AUTOMATION_API.md)) | Snapshot in sola lettura del buffer, per diagnostica da console o da un'estensione dello stesso origine | Non e nell'allowlist `postMessage` ne nel relay: non si puo leggere da un altro sito o dall'MCP (voluto) |
| Error boundary | `main.tsx` (radice) e `PanelErrorBoundary` (per pannello) | Un errore di rendering finisce in `log.error` con stack dei componenti; il pannello offre "riprova" senza far cadere l'app | Solo errori di rendering React |
| Gestori globali (TD-049 a) | `src/utils/globalErrorHandlers.ts`, installato da `main.tsx` | `error` e `unhandledrejection` entrano nel ring buffer (scope `window`); URL senza query/fragment, valori non-Error mai serializzati, stessa riga ripetuta al massimo 5 volte; nessuna rete, nessuna persistenza | Un crash del tab resta invisibile |
| Chunk obsoleto (TD-049 b) | `src/utils/staleChunkReload.ts` | Dopo un deploy, un chunk lazy mancante (`vite:preloadError` o rifiuto di import dinamico) ricarica la pagina **una volta** ogni 10 minuti (flag in `sessionStorage`); rinviato se c'e un export (offline o API), una registrazione o keyframe in memoria (`reloadGuard.ts`) | Senza `sessionStorage` non ricarica; se il chunk manca ancora dopo il ricarico lo segnala nel log e basta |
| Export molto pesante (TD-049 c) | `src/perf/exportLoad.ts` | Prima di MP4/GIF/ZIP/WebM chiede conferma sopra ~1 GB di memoria trattenuta o ~150 s stimati (euristica sopra `costEstimator`) | Stima di ordine di grandezza |
| Import (TD-049 d) | `src/utils/importReport.ts` | Il toast di caricamento elenca i campi scartati dal validatore; solo report, i default non cambiano | Solo `loadGlyphRaw` (file, drop, galleria, automazione, ripristino autosave) |
| Rate limit relay (TD-049 e) | `useRelayConnection` | Chiusura con codice 1008 `rate limit` mostra un messaggio esplicito nella scheda Relay | Il relay non e stato modificato |
| Eventi motore | `engine`, `three` | Perdita/ripristino del contesto GPU, errori di export, caricamento encoder | Come sopra |
| Segnali di CI | [SLO](./SLO.md), workflow `slo-report.yml` | Rapporto CI verde su `main`, margine del bundle, raggiungibilita di Pages: riassunto settimanale nel *job summary* | Una sonda a settimana, non una disponibilita continua (vedi sotto) |
| Relay | `live-relay.mjs` (processo locale dell'utente) | Rifiuti, limiti e rate limit nel terminale del relay; `GET /status` con la semantica dei metodi | Nessuna metrica aggregata; nessun avviso |

### Cosa non c'e (dichiarato)

- **Nessuna telemetria**, nessun analytics, nessun Sentry: nessun dato lascia il browser per nostra iniziativa. La CSP `connect-src` non ammette un endpoint di raccolta ([THREAT_MODEL](./security/THREAT_MODEL.md)).
- **Nessun alert**: le soglie del framework (error rate > 1% per 5 minuti, TTD <= 5 minuti per P1) non sono applicabili a un'app statica senza un luogo dove contare gli errori; il TTD reale dipende da un utente che segnala o da un monitor di uptime.
- **Nessun monitor continuo di Pages**: serve un servizio esterno attivato dall'owner ([LOCAL_ACTIONS](../LOCAL_ACTIONS.md) voce N).

### Cosa si puo misurare dal cloud (e solo quello)

Un job GitHub Actions gira su un runner nel cloud di GitHub, non nella rete dell'utente. Da li si puo:
1. calcolare il rapporto CI verde su `main` dalle API di Actions (SLO 2);
2. rifare la build di `main` e leggere il margine sul budget del bundle (SLO 3);
3. fare **una** richiesta `curl` all'URL di Pages e verificare HTTP 200 e il riferimento a `./assets/` (SLO 1).

Il punto 3 e l'unica misura di raggiungibilita possibile dal cloud: una sonda a settimana dice che il sito risponde ora, non che sia stato su il 99,5% del mese. Per la percentuale serve un monitor esterno con controlli ogni pochi minuti (LOCAL_ACTIONS N). Il workflow [`.github/workflows/slo-report.yml`](../.github/workflows/slo-report.yml) e settimanale (lunedi), **non bloccante** (ogni passo ha `continue-on-error`), scrive solo nel *job summary* e non fa commit su `main`; si avvia anche a mano da Actions, *Run workflow*.

## 2. Report errori lato client a consenso (non si implementa)

Stato: **Decisione 2026-12-27: non si implementa.** L'app e un sito statico senza backend e senza telemetria per scelta: non c'e un posto dove ricevere i report, e aggiungerne uno cambierebbe il modello di minaccia e la CSP `connect-src`. Restano gli unici meccanismi attuali: il ring buffer locale (`logger.ts`) e la lettura manuale con `getLogs()` da console (nessun pulsante «copia diagnostica» esiste oggi), con cui l'utente decide se e cosa condividere. Da riesaminare solo se un giorno esistesse un backend. Il resto di questa sezione e conservato come progetto di riferimento, **non** come lavoro in programma (nessun numero di ADR assegnato).

### Problema

Oggi un utente a cui l'export esce nero o un pannello cade lo scopre da solo; l'owner lo sa solo se l'utente scrive. Il ring buffer ha gia le informazioni utili ma restano nel browser.

### Principi (non negoziabili)

1. **Opt-in esplicito e revocabile**: disattivato di default; nessun invio al primo avvio; l'interruttore sta nelle impostazioni, il testo e in `src/i18n/messages/{it,en}.ts`.
2. **Nessun invio automatico di contenuti**: mai `.glyph`, config, testi dei livelli, immagini, nomi dei lavori della galleria, URL con `#preset`, ne il contenuto di `localStorage`/IndexedDB.
3. **Nessun identificatore**: niente ID utente, ID di sessione persistente, fingerprint, indirizzo IP conservato (lato ricevente: non registrarlo), cookie. Il report non e correlabile tra invii.
4. **L'utente vede cosa parte**: anteprima del testo esatto prima dell'invio; invio sempre su azione ("Invia il report"), non in background.
5. **Redazione prima di tutto**: il report passa da `redactSecrets` (gia in uso) piu una seconda passata che rimuove URL, percorsi di file e stringhe lunghe di contenuto.
6. **Nessun servizio di terze parti senza ADR**: licenza e CVE verificati, nessun SDK che raccolga per conto suo.

### Cosa conterrebbe un report

| Campo | Esempio | Note |
|-------|---------|------|
| Versione app e API | `6.0.0`, `5.8.0` | gia note al bundle |
| Lingua UI | `it` / `en` | gia in `navigator.languages` |
| Capacita grafica | `webgl2` / `webgl1`, estensioni critiche si/no | niente nome della GPU: e un identificatore quasi unico |
| Ultime N voci del ring buffer (N <= 50) | tempo relativo, livello, scope, messaggio | dopo redazione; i `detail` con stack ammessi, senza percorsi locali |
| Contatori | quante volte e scattato un error boundary, quanti `EncoderLoadError`, quanti context-loss | numeri, nessun contenuto |

### Percorsi di consegna (da scegliere nell'ADR)

| Opzione | Pro | Contro |
|---------|-----|--------|
| A. **Copia/scarica il report** (file `.txt` o testo negli appunti) e l'utente lo allega a una issue GitHub precompilata | Nessuna rete, nessuna modifica alla CSP, nessun dato lascia il browser senza un gesto dell'utente | Dipende dall'utente: bassa adesione |
| B. Apri una issue GitHub precompilata (`https://github.com/.../issues/new?body=...`) con il testo del report | Un clic, l'utente rivede e invia da GitHub con il proprio account | Limite di lunghezza dell'URL; richiede account GitHub |
| C. Endpoint di raccolta proprio (es. una Function) | Adesione alta | Introduce un backend, costi, dati personali da gestire, CSP da aprire: contrasta con ADR-013 |

Raccomandazione: **A piu B** (nessun backend, nessuna modifica alla CSP). C solo se un volume reale di utenti lo giustifica, con un nuovo ADR e una valutazione di privacy.

### Criterio di falsificazione (per l'ADR)

La proposta e sbagliata se, dopo 90 giorni dall'uscita, meno del 5% dei problemi segnalati contiene un report allegato (non serve) oppure se un solo report conteneva dati di contenuto o un identificatore (e un difetto grave di redazione: si ritira la funzione).

### Reversibilita

Two-way door per le opzioni A e B (si rimuove un pulsante e una funzione, nessun dato lato server). One-way door per C (i dati raccolti non si "ritirano").

### Test previsti (strategia scritta prima del codice)

- Unit: la redazione non lascia passare token, chiavi, URL con `#preset`, percorsi di file (tabella di casi ostili, come `src/__tests__/logger.test.ts`).
- Unit: il report con consenso disattivato non viene mai costruito.
- E2E: l'anteprima mostra esattamente il testo che verra copiato/aperto; nessuna richiesta di rete in uscita con l'opzione A.
- `check:i18n`: tutte le stringhe in `it` e `en`.

### Bozza ADR da numerare quando accettato (segnaposto)

> **Bozza non adottata (nessun numero di ADR).** Report errori lato client a consenso esplicito. Stato: non si implementa (decisione 2026-12-27). Contesto: osservabilita assente per l'app statica (questo documento, sezione 1). Scelta: report locale a consenso, consegna A+B. Alternative scartate: telemetria automatica (viola la privacy e la CSP), SDK di terzi (dati fuori controllo), endpoint proprio (backend). Reversibilita: two-way door (A, B). Falsificazione: vedi sopra. Numero e file in `docs/adr/` da assegnare al momento dell'accettazione.

## 3. Stato del pilastro 7

Da **Aperto** a **Ok con riserva** per l'app: logging documentato con redazione e buffer, tre SLO dichiarati con una misura settimanale automatica per due e una sonda per il terzo, progetto (non adottato) di report a consenso. **Riserve**: nessun monitor continuo (azione owner, LOCAL_ACTIONS N), report a consenso non implementato per scelta, decisione 2026-12-27 (TD-049 f, chiuso). I gestori globali, il ricarico per chunk obsoleto, l'avviso export, il report dell'import e il messaggio di rate limit sono implementati (Piano v10 Q6).
