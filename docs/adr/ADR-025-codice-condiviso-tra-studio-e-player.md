# ADR-025: Codice condiviso tra Studio e `@glyphart/player` (scene naturali e animazioni di testo)

**Stato**: Accettato
**Data**: 2026-12-21
**Contesto**: TD-061 (il player mostrava `fire_embers`, `water_caustics`, `wind_flow` come `humanoid_3d`) e TD-063 (il player ignorava i 13 preset di comparsa del testo, ADR-023). Il player e un pacchetto npm pubblico con budget `< 30 kB` gzip e senza dipendenze: non puo importare da `src/` senza rompere il layout di `dist/*.d.ts` (`tsc` senza `rootDir` emetterebbe `dist/packages/player/...`). Copiare ~4,8 kB di GLSL e 15 kB di logica pura avrebbe creato due fonti di verita da tenere allineate a mano.

## Scelta effettuata

1. **Il sorgente vive nel pacchetto, lo Studio lo re-esporta.** `packages/player/naturalScenes.ts` (stringhe GLSL `NATURAL_SCENE_HELPERS` / `NATURAL_SCENE_BRANCHES`) e `packages/player/textReveal/{index,math,presets,types}.ts` (preset puri) sono stati spostati con `git mv`; `src/engine/shaders/naturalScenes.ts` e `src/animation/textReveal/*.ts` sono ora file di una riga `export * from '../../../packages/player/...'`. Nessun percorso di import dello Studio cambia. La direzione della dipendenza (`src` -> `packages/player`, mai il contrario) tiene il pacchetto autonomo.
2. **GLSL identico byte per byte.** `SCENE_FRAG` dello Studio ha lo stesso sha256 prima e dopo lo spostamento (verificato). Il player compila le stesse stringhe e adatta solo il guscio: `#define u_resolution u_res`, `const vec3 u_audio = vec3(0.0)` (il player non ha ingresso audio), `hash21`/`rot2` come alias dei suoi `hash`/`rot` (stessa formula) e un ramo `u_scene >= 9` con la stessa UV `v_uv` e lo stesso `clamp` a 1.0 della pass di scena dello Studio.
3. **Comparsa del testo nel player con orologio proprio.** Il player ha un orologio di reveal (secondi reali, non `speed`), ricarica la texture del testo solo mentre un reveal e in corso (`createRevealCanvas`, bianco su nero come `createTextCanvas`) e torna al testo statico a fine animazione. `<glyph-player>` mostra subito il testo finale con `prefers-reduced-motion` (come l'hook dello Studio). Le opzioni (`kineticReveal`, `kineticRevealDuration`, `kineticRevealSeed`, `kineticRevealLoop`) sono opzionali con default `'none'`: un preset senza i campi si comporta come prima.
4. **Prova di parita.** `e2e/player-scenes-parity.spec.ts` compila in Chromium il fragment shader reale catturato dal bundle costruito del player e `SCENE_FRAG` dello Studio, li disegna con gli stessi uniform fissi e confronta i pixel (differenza massima ammessa: 1/255). I preset sono lo stesso codice (test di identita delle funzioni) e ogni preset e disegnato per un ciclo intero.

## Alternative scartate

- **Copia del GLSL e dei preset nel player con test di parita**: due fonti di verita, deriva garantita alla prossima modifica della scena.
- **Importare da `../../src` nel player**: rompe il layout di `dist/*.d.ts` e fa dipendere il pacchetto pubblico dall'app.
- **Pacchetto interno condiviso (workspace)**: nuova superficie di pubblicazione per ~20 kB di sorgente, sproporzionato.
- **Reveal nello shader del player**: nuovo GLSL e uniform per glifo, gia scartato per lo Studio in ADR-023.

## Trade-off

- **Peso**: `dist/index.mjs` 12,39 -> 17,02 kB gzip (+4,63 kB; scene naturali ~+2,1, reveal ~+2,5); `dist/index.cjs` 11,71 -> 16,07; `glyph-player.global.js` 11,72 -> 16,06. Budget 30 kB invariato. I wrapper restano sotto 2 kB (Vue 1,74 -> 1,81 kB: il margine e quasi finito, vedi TD-066).
- Il pacchetto pubblica anche `dist/textReveal/*.d.ts` e `dist/naturalScenes.d.ts` (referenziati o prodotti dalla build dei tipi).
- Una modifica a `naturalScenes.ts` o ai preset tocca ora anche il player (pubblico): il test di parita e quello di identita lo segnalano, ma una modifica al GLSL va trattata come modifica a una superficie pubblica.
- Le 3 scene nel player non reagiscono all'audio (`u_audio` = 0) e il player non ha l'overlay di particelle.

## Criterio di falsificazione

Rivedere se il bundle del player supera 26 kB gzip (87% del budget), se il test di parita richiede una tolleranza > 1/255, o se un cambio dello Studio alle scene/preset deve divergere dal player (allora serve una copia versionata con test di parita).

## Reversibilita

`git revert` della PR: i file tornano in `src/` e il player riprende a mostrare le 3 scene come `humanoid_3d` e il testo statico. Un preset con `scene: 'fire_embers'` o `kineticReveal` resta valido (campi ignorati / scena sconosciuta scartata da `parsePreset`). Costo: basso. Nessun formato di dati cambia.

## Decisione 2026-12-27 (orologio del reveal nel player)

Confermato il punto 3: l'orologio del reveal del player resta quello reale (secondi), non segue `speed` e si ferma con la pausa e con `autoPause`, come per lo Studio in ADR-023 (vedi la sua «Decisione 2026-12-27»). Nessuna modifica al codice; chiude TD-066 (2).

## Collegamenti

- [Indice ADR](./README.md) · [ADR-020](./ADR-020-scene-elementi-naturali-gpu-glsl-es100.md) · [ADR-023](./ADR-023-animazioni-di-comparsa-del-testo.md) · [ADR-022](./ADR-022-divisione-dei-file-grandi-per-spostamento-puro.md)
