# ADR-007: Chunk 3D caricato su richiesta e decoder Draco unico

**Stato**: Accettato
**Data**: 2026-12-07
**Contesto**: `vendor-3d` (three.js + three-vrm, 897 kB, 228 kB gzip) era importato staticamente da `AsciiWebGLEngine`, quindi finiva in `<link rel="modulepreload">` e veniva scaricato da ogni visitatore, anche con la scena predefinita (`humanoid_3d`, shader, senza three.js). Inoltre il bundle conteneva due copie del decoder Draco (wasm da 192 e 285 kB, due wrapper, `draco_decoder.js` da 719 kB), perche `DRACOLoader` dichiara a livello di modulo tre URL di default (`new URL(..., import.meta.url)`) che il bundler emette anche se non usati.

---

## Scelta effettuata

1. `ThreeModelRenderer` viene importato solo con `import()` tramite `src/engine/threeModelLoader.ts` (helper generico `createLazyModule`: una promise condivisa, errori non in cache, stato osservabile). Il motore (`AsciiWebGLEngine`) usa solo `import type`; `ensureThreeRenderer()` restituisce `null` finche il chunk non e arrivato, poi crea il renderer e rilancia il frame. `ThreeLoadingBadge` mostra lo stato di caricamento. Con una scena che non usa three.js non viene scaricato nulla.
2. Plugin Vite `glyphart-draco-single-decoder` (`build/dracoSingleDecoderPlugin.ts`): svuota le tre costanti URL inutilizzate di `DRACOLoader`; resta solo la coppia `gltf` (`DRACO_GLTF_CONFIG`). Se un bump di three cambia il layout il build fallisce in modo esplicito.
3. Guard in CI (`scripts/check-bundle-budget.mjs`) sul carico iniziale e su `vendor-3d`/Draco.

## Alternative scartate

- **`build.modulePreload.resolveDependencies` per filtrare il preload**: nasconde il sintomo (l'import statico resta e il chunk viene comunque eseguito prima del primo frame).
- **Precaricare il chunk 3D in idle**: ripristina il costo di banda per chi non usa il 3D; si puo rivalutare con la Network Information API.
- **Servire il decoder Draco da CDN (come negli esempi di three)**: viola la CSP (`script-src 'self'`) e l'uso offline/PWA.
- **Copiare i file in `public/` e riferirli per URL fisso**: stesso risultato del plugin ma con file da tenere allineati a mano a ogni bump di three.

## Trade-off

- La prima apertura di una scena 3D aspetta il download del chunk (~228 kB gzip + renderer 19 kB gzip): mitigato dal badge e dalla cache del service worker. In test automatici serve attendere `networkidle` prima di catturare (golden frame aggiornato).
- `reset3DModel()` senza renderer caricato restituisce l'etichetta di default (`DEFAULT_MODEL_LABEL`, verificata da un test contro `SCULPTURE_LABELS`).
- Export e catture: `AsciiWebGLEngine.whenAssetsReady()` attende il chunk 3D se la config (scena o layer attivo) usa `model_3d`; e atteso all'inizio di ogni export/bake e dei metodi `capture*` dell'API di automazione, che ora possono restituire una Promise (RPC `postMessage` e relay rispondono quando il frame e pronto). Se il caricamento fallisce l'export fallisce con errore, non produce frame senza 3D.
- Il plugin dipende dal testo esatto di `DRACOLoader.js` (three 0.187).

## Criterio di falsificazione

Rivedere se: l'attesa del chunk 3D e segnalata come fastidiosa (aggiungere prefetch su hover/idle), **oppure** un bump di three fa fallire il plugin due volte consecutive (passare a un alias del modulo), **oppure** il budget del carico iniziale viene superato senza una ragione funzionale.

## Reversibilita

- **Come si annulla**: tornare all'import statico di `ThreeModelRenderer` in `AsciiWebGLEngine` (togliere `threeModelLoader.ts`, `ThreeLoadingBadge`, il plugin Vite `glyphart-draco-single-decoder`). Si puo anche solo precaricare il chunk in idle senza toccare il resto.
- **Costo**: **basso** nel codice (un modulo e un plugin), ma ripristina ~228 kB gzip di JS iniziale per tutti e fa fallire `npm run check:bundle` (`vendor-3d` e `draco_*` sono `LAZY_ONLY`): il budget andrebbe rialzato con una motivazione. I metodi `capture*` dell'API restano dichiarati `MaybePromise`: tornare indietro non rompe chi fa `await`.
- **Dati e formati**: nessuno.
- **Prova**: E2E `lazy-3d`, `check:bundle`.

## Collegamenti

- [Indice ADR](./README.md) · [ADR-002](./ADR-002-three-js-e-pixiv-three-vrm.md) · [TECHNICAL_DEBT_LEDGER.md](../../TECHNICAL_DEBT_LEDGER.md)
