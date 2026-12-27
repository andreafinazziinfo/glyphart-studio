# ADR-015: Galleria della community su GitHub, senza backend

**Stato**: Accettato (Piano v9 N2; implementato in `src/gallery/communityGallery.ts`; aggiornato 2026-12-27, restano le parti non verificabili da qui di TD-055)
**Data**: 2026-12-13
**Contesto**: Piano v9 N2 (`docs/audits/07-audit-finale-v8.md` §8): pubblicare un lavoro come link (`#preset`) o come `.glyph` in una galleria pubblica su GitHub e remixare i lavori altrui, **senza un backend nostro**, senza segreti nel client e senza gestire token GitHub nell'app. La galleria locale (ADR-013) resta com'e; il `.glyph` (ADR-005) non cambia.

---

## Scelta effettuata

1. **Repository della galleria** `andreafinazziinfo/glyphart-gallery` (lo crea e lo amministra il proprietario, LOCAL_ACTIONS K): `index.json` + `works/<id>.glyph` + `thumbs/<id>.png|jpg|webp`. Formato e moderazione in [docs/GALLERY.md](../GALLERY.md).
2. **Lettura** solo come file statici da `https://raw.githubusercontent.com/andreafinazziinfo/glyphart-gallery/main/` (`src/gallery/communityGallery.ts`). L'origine e gia in `connect-src` / `img-src` (catalogo modelli): **nessuna modifica a `index.html`**; `GALLERY_ORIGINS` in `src/security/cspPolicy.ts` la dichiara e `csp_policy.test.ts` la verifica. Il codice restringe a un solo prefisso di repository; ogni path remoto deve corrispondere a `works/<slug>.glyph` o `thumbs/<slug>.<raster>`.
3. **Confine non fidato**: indice validato campo per campo in oggetti nuovi (solo proprieta proprie, chiavi sconosciute mai copiate, id/autore/tag/scena con regex, nomi `sanitizeDisplayName`), busta rigida (`format`, `version: 1`, max 200 voci), voci malformate o duplicate scartate. Fetch con `credentials: 'omit'`, `redirect: 'error'`, `referrerPolicy: 'no-referrer'`, timeout 10 s, tetto in byte letto a stream (indice 512 KB, lavoro 2 MB), content-type `text/plain`/`application/json`, UTF-8 rigoroso. Un lavoro passa da `parseGlyphProject` e poi dal loader normale (`loadGlyphRaw` -> `mergeStudioConfig`): **nessun nuovo punto d'ingresso** in `mergeStudioConfig`, semantica invariata. Lo shader GLSL personalizzato viene **disattivato** e il codice va nel banner opt-in come per `#preset=`.
4. **Pubblicazione** (`src/gallery/publishLink.ts`): l'app costruisce il `.glyph` e apre in una nuova scheda (`noopener,noreferrer`) la pagina "new file" di GitHub del repository della galleria con nome file e contenuto precompilati; GitHub fa fork e PR con l'account dell'utente. Oltre ~8 KB di URL: download del `.glyph` + pagina "upload" di GitHub. In alternativa, il link `#preset` esistente (`buildShareLink`, 64 KB).
5. **Rete solo su richiesta**: l'indice viene scaricato solo quando l'utente apre la scheda Community; la galleria locale resta offline.
6. **Consolidamento del cluster Gallery**: `GalleryModal` (562 righe, un'unica funzione con tutto lo stato) diviso in guscio + `MyWorksPanel` / `FeaturedPanel` / `CommunityPanel`, UI condivisa (`galleryUi.tsx`), hook `useGalleryFeedback` / `useLocalWorks` / `useCommunityGallery`, `PublishDialog`. Tutto resta nel chunk lazy della galleria.

## Alternative scartate

- **GitHub Pages del repository della galleria** (`andreafinazziinfo.github.io/glyphart-gallery`): e la **stessa origine** dello Studio pubblicato (`andreafinazziinfo.github.io`). Un HTML arrivato da una PR di un contributore girerebbe nell'origine dello Studio e potrebbe leggere IndexedDB/localStorage (galleria locale, autosave, allowlist postMessage). raw.githubusercontent.com e un'origine diversa e serve tutto come `text/plain` con `nosniff` e CSP `sandbox`.
- **API GitHub (REST/GraphQL) dal browser con token o OAuth**: richiede un segreto nel client o un backend per lo scambio OAuth; vietato dal vincolo "niente token nell'app".
- **Issue precompilata con il `.glyph` nel corpo**: limite di lunghezza simile all'URL, e il proprietario dovrebbe copiare a mano il file nel repository; la PR "new file" produce gia il file nel posto giusto.
- **`#preset` compresso** (`CompressionStream`): cambierebbe il formato del link e renderebbe asincrono il caricamento iniziale della configurazione (`loadInitialLoad`), con un nuovo rischio di decompression bomb. Rinviato (TD-054); qui si riusa il link esistente.

## Trade-off

- L'indice e mantenuto dal proprietario (a mano o con uno script nel repository della galleria): un lavoro unito ma non aggiunto all'indice non compare.
- raw.githubusercontent.com ha una cache di ~5 minuti: un lavoro appena unito puo comparire in ritardo.
- Pubblicare richiede un account GitHub; i lavori grandi passano dal caricamento manuale.
- L'host raw e condiviso con il catalogo modelli: la CSP non puo restringere al solo repository (lo fa il codice).

## Criterio di falsificazione

Se le PR di pubblicazione falliscono spesso (URL troppo lunghi, 414) o se l'indice a mano diventa un collo di bottiglia, passare a un indice generato da una GitHub Action nel repository della galleria (nessun cambiamento nello Studio). Se serve pubblicare senza account GitHub, la scelta va rivista (servirebbe un backend).

## Reversibilita

- **Come si annulla**: rimuovere la scheda Community, `communityGallery.ts`, `publishLink.ts`, `PublishDialog.tsx` e `GALLERY_ORIGINS` (l'origine resta in CSP per i modelli). La divisione di `GalleryModal` puo restare.
- **Costo**: basso; nessun dato locale nuovo, nessun cambio di formato `.glyph` o `#preset`, nessun metodo nuovo nell'API di automazione.
- **Dati e formati**: il repository della galleria e indipendente; i `.glyph` pubblicati restano validi e importabili come file.
- **Prova**: `community_gallery.test.ts`, `GalleryModal.community.test.tsx`, `csp_policy.test.ts`, E2E `e2e/community-gallery.spec.ts`; snapshot `config_import_paths` invariati.
