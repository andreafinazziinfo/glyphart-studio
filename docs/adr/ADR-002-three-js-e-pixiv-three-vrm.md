# ADR-002: three.js e @pixiv/three-vrm per il 3D Builder

**Stato**: Accettato (retroattivo)
**Data**: 2026-12-06 (decisione presa durante lo sviluppo di v6.0, documentata a posteriori)
**Contesto**: Il 3D Builder carica modelli GLB e avatar VRM e li converte in ASCII animato; serve un renderer 3D, il parsing glTF/Draco e il supporto al formato VRM (bone umanoidi, espressioni).

---

## Scelta effettuata

**three.js** come renderer 3D (offscreen, poi letto dal motore ASCII) e **`@pixiv/three-vrm`** per VRM. Il codice vive in `ThreeModelRenderer` e viene caricato in un chunk separato (`vendor-3d`).

## Alternative scartate

- **Babylon.js**: piu completo ma piu pesante e senza ecosistema VRM equivalente.
- **Renderer 3D scritto in casa su WebGL2**: controllo totale ma mesi di lavoro per glTF, skinning, morph target, Draco.
- **Solo GLB senza VRM**: perde gli avatar umanoidi, che sono il caso d'uso principale.

## Trade-off

- Bundle: `vendor-3d` pesa ~897 kB; dal 2026-12-07 e caricato solo su richiesta e il decoder Draco e unico (ADR-007, ledger TD-012 chiuso).
- three.js cambia API tra versioni minori: `PCFSoftShadowMap` e stato rimosso e le ombre morbide promesse dal README non esistono piu (TD-007). Servono bump controllati (runbook [regressione-webgl-dopo-bump](../../runbooks/regressione-webgl-dopo-bump.md)).
- Nessuna gestione del context-loss nel renderer (TD-006).

## Criterio di falsificazione

Rivedere se: il chunk 3D supera il budget concordato anche dopo lazy-loading e dedup Draco, **oppure** un bump minore di three.js rompe l'output per due volte consecutive, **oppure** @pixiv/three-vrm resta senza manutenzione per 12 mesi.

## Reversibilita

- **Come si annulla**: confinato in `ThreeModelRenderer` (~2.000 righe, chunk `vendor-3d`) e nel loader `threeModelLoader.ts`. Togliere solo il VRM: rimuovere `@pixiv/three-vrm` e il ramo VRM del renderer (il GLB resta). Sostituire three.js: scrivere un altro renderer dietro la stessa interfaccia che il motore ASCII legge (immagine/texture offscreen).
- **Costo**: togliere il VRM **medio** (avatar umanoidi persi, test e template che li usano); sostituire three.js **alto** (glTF, skinning, morph, Draco, ombre, gizmo, 16 sculture procedurali).
- **Dati e formati**: il `.glyph` salva oggetti di scena e id di sculture (`sceneObjects`, `builtInSculpture`), non il codice del renderer: un renderer nuovo deve continuare a leggerli. I modelli caricati dall'utente restano file suoi.
- **Prova**: E2E `lazy-3d` e `context-loss`, snapshot dei 5 ingressi di import.

## Collegamenti

- [Indice ADR](./README.md) · [TECHNICAL_DEBT_LEDGER.md](../../TECHNICAL_DEBT_LEDGER.md) · [AGENTS.md](../../AGENTS.md)

