# Galleria della community — formato del repository e moderazione

Guida per il proprietario del repository della galleria (Piano v9 N2, ADR-015). Lo Studio **legge** la galleria come file statici e **non scrive mai** nel repository: chi pubblica apre una pull request dal proprio account GitHub.

## Dove

| Cosa | Valore (fisso nel codice, `src/gallery/communityGallery.ts`) |
|------|------|
| Repository | `andreafinazziinfo/glyphart-gallery`, pubblico, branch `main` |
| Letto da | `https://raw.githubusercontent.com/andreafinazziinfo/glyphart-gallery/main/` |
| Indice | `index.json` nella radice |
| Lavori | `works/<id>.glyph` |
| Miniature (facoltative) | `thumbs/<id>.png`, `.jpg`, `.jpeg` o `.webp` |

**Non attivare GitHub Pages** su questo repository: Pages servirebbe i file su `andreafinazziinfo.github.io`, la stessa origine dello Studio, e un file HTML arrivato da una PR girerebbe con accesso ai dati locali dello Studio. Lo Studio non usa Pages per la galleria.

## Formato di `index.json`

```json
{
  "format": "glyphart-gallery-index",
  "version": 1,
  "items": [
    {
      "id": "neon-waves-a1b2c3",
      "name": "Neon waves",
      "author": "octocat",
      "path": "works/neon-waves-a1b2c3.glyph",
      "thumbnail": "thumbs/neon-waves-a1b2c3.png",
      "scene": "topo_waves",
      "tags": ["neon", "loop"],
      "license": "CC-BY-4.0"
    }
  ]
}
```

| Campo | Obbligatorio | Regola (una voce che non la rispetta viene scartata o il campo ignorato) |
|-------|---|------|
| `format`, `version` | si | esattamente `"glyphart-gallery-index"` e `1`, altrimenti **tutto l'indice** e rifiutato |
| `items` | si | array, **max 200** voci (oltre: indice rifiutato). Indice max **512 KB** |
| `id` | si | `[a-z0-9][a-z0-9-]{0,63}`, unico (i duplicati dopo il primo sono ignorati) |
| `name` | si | testo; `<`, `>` e caratteri di controllo rimossi, max 80 caratteri |
| `path` | si | `works/<slug>.glyph` (stesso alfabeto dell'id); niente URL, `..` o `%` |
| `author` | no | login GitHub (`[A-Za-z0-9-]`, max 39), mostrato come "di …" |
| `thumbnail` | no | `thumbs/<slug>.png\|jpg\|jpeg\|webp`, oppure `data:image/png\|jpeg\|webp;base64,…` fino a 32 KB. Niente SVG, niente URL esterni |
| `scene` | no | id di scena (`[a-z0-9_]`, max 48), solo informativo |
| `tags` | no | max 8, `[a-z0-9-]`, max 24 caratteri l'uno |
| `license` | no | `CC0-1.0` o `CC-BY-4.0` |

Ogni lavoro: un `.glyph` valido (`format: "glyphart-project"`), **max 2 MB**. Un JSON di sola configurazione (preset) viene rifiutato. Un progetto **multi-scena `.glyph` v7** (`format: "glyphart-multiscene"`, ADR-027) viene rifiutato dalla scheda Community con il messaggio "apri nello Studio o esporta una scena alla volta": lo Studio pubblica sempre la **scena aperta come v5** (il pulsante Pubblica non scrive mai un v7); un contributore che prepara il file a mano deve usare il pulsante *Esporta la scena … come .glyph* della scheda Progetto (scrive un v5) e pubblicare quel file. Lo Studio importa il file con la stessa validazione di un file aperto dall'utente e **non attiva mai** lo shader GLSL personalizzato (l'utente vede il banner e decide).

## Flusso di pubblicazione

1. L'utente preme **Pubblica** nella galleria: si apre `github.com/andreafinazziinfo/glyphart-gallery/new/main/works?filename=<slug>-<6 hex>.glyph&value=<.glyph>`.
2. GitHub crea un fork e propone una PR con il solo file in `works/`. Per lavori oltre ~8 KB di URL l'utente scarica il `.glyph` e lo trascina nella pagina di upload (`/upload/main/works`).
3. Il proprietario rivede la PR (checklist sotto), la unisce e aggiunge la voce a `index.json` (stesso commit o subito dopo). L'`id` e il nome del file senza `.glyph`; `author` e il login di chi ha aperto la PR.

## Checklist di moderazione (per ogni PR)

- [ ] La PR tocca **solo** `works/*.glyph` (ed eventualmente `thumbs/*`). Rifiuta qualunque altro file: HTML, SVG, script, workflow (`.github/`), modifiche a `index.json` da contributori.
- [ ] Il file e un `.glyph` **v5** (`"format": "glyphart-project"`, non `glyphart-multiscene`) valido e sotto 2 MB: aprilo nello Studio con **Importa** (o trascinalo) prima di unire.
- [ ] Se contiene `customShader.code`, leggilo: uno shader puo bloccare la GPU di chi lo attiva (lo Studio non lo attiva da solo, ma chi si fida lo fara).
- [ ] Testi (`name`, `kineticText`, nomi dei layer) accettabili: niente dati personali, insulti, link di phishing.
- [ ] Contenuto di cui l'autore ha i diritti; licenza indicata nella voce dell'indice (consigliata `CC-BY-4.0`).
- [ ] Dopo il merge: voce aggiunta a `index.json`, JSON valido (`jq . index.json`), totale voci <= 200, file indice < 512 KB.

## Ritirare un lavoro

Togli la voce da `index.json` (sparisce dalla scheda Community entro ~5 minuti, la cache di raw.githubusercontent.com) e poi cancella il file. Chi l'ha gia remixato conserva la propria copia locale.

## Impostazioni consigliate del repository

- Branch `main` protetto: niente push diretti di altri, merge solo via PR.
- **Actions disattivate** o limitate (Settings → Actions → *Disable actions*): il repository contiene solo dati.
- Issues attive per le segnalazioni ("questo lavoro va ritirato").
- Un `README.md` con questo formato e un `LICENSE` per i contenuti (es. CC-BY-4.0).
