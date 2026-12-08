#!/usr/bin/env node
/**
 * Heuristic guard for TD-014: finds user-visible Italian text left hard-coded in the UI sources
 * instead of the message catalogues (`src/i18n/messages/`).
 *
 * It parses every .ts/.tsx file under the scanned roots with the TypeScript compiler (already a dev
 * dependency) and flags JSX text, string literals and template literal parts that look Italian:
 * accented vowels or at least one word from a list of common Italian UI words.
 *
 * Escape hatch for intentional Italian text (e.g. AI prompt keywords that match user input in both
 * languages): put `i18n-ignore` in a comment on the same line or on the line above.
 *
 * Usage: node scripts/i18n-scan.mjs [root ...]   (exit code 1 when something is found)
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import ts from 'typescript';

export const DEFAULT_ROOTS = ['src/App.tsx', 'src/components', 'src/gallery', 'src/engine', 'src/hooks', 'src/state', 'src/utils', 'src/main.tsx', 'src/pwa'];

/** Paths (relative, posix) never scanned: catalogues, tests, generated/vendor-like data. */
const EXCLUDED = [/^src\/i18n\//, /__tests__\//, /\.d\.ts$/, /\.test\.tsx?$/];

const ACCENTED = /[àèéìòùÀÈÉÌÒÙ]/;

/**
 * Common Italian UI words that are not English words or code identifiers. Matched as whole words,
 * case-insensitive, only in text that contains a space or starts with a capital letter (to skip ids).
 */
const ITALIAN_WORDS = [
  'il', 'lo', 'gli', 'della', 'dello', 'delle', 'degli', 'dei', 'del', 'nel', 'nella', 'nelle', 'negli', 'alla', 'alle', 'allo',
  'dal', 'dalla', 'sul', 'sulla', 'per', 'con', 'non', 'una', 'uno', 'sono', 'questo', 'questa', 'nessun', 'nessuna', 'nessuno',
  'salva', 'salvato', 'carica', 'caricato', 'caricamento', 'errore', 'apri', 'chiudi', 'aggiungi', 'elimina', 'esporta', 'esportazione',
  'scegli', 'seleziona', 'selezionato', 'modalita', 'impostazioni', 'colore', 'colori', 'sfondo', 'livello', 'livelli', 'cella', 'celle',
  'tavolozza', 'anteprima', 'scarica', 'copia', 'copiato', 'incolla', 'annulla', 'ripeti', 'riproduci', 'ferma', 'attiva', 'attivo',
  'disattiva', 'disattivato', 'pronto', 'pronta', 'fotogramma', 'fotogrammi', 'scena', 'modello', 'durata', 'velocita',
  'larghezza', 'altezza', 'dimensione', 'griglia', 'testo', 'pennello', 'gomma', 'riempimento', 'linea', 'rettangolo', 'cerchio',
  'nuovo', 'nuova', 'vuoto', 'vuota', 'tutto', 'tutti', 'tutte', 'ancora', 'oppure', 'quando', 'dopo', 'prima', 'mostra', 'nascondi',
  'inserisci', 'premi', 'trascina', 'clicca', 'usa', 'apre', 'avvia', 'registrazione', 'sorgente', 'microfono', 'fallito', 'fallita',
  'impossibile', 'valido', 'valida', 'non valido', 'progetto', 'ripristina', 'ripristinato', 'cerca', 'comandi', 'luce', 'oggetto',
  'oggetti', 'nodo', 'nodi', 'collegamento', 'ingresso', 'uscita', 'traccia', 'tracce', 'cancella', 'rimuovi', 'sposta', 'duplica',
  'chiave', 'ciclo', 'ombra', 'ombre', 'luminosita', 'contrasto', 'rumore', 'sfocatura', 'bagliore', 'personalizzato', 'predefinito',
  'scorciatoie', 'tastiera', 'finestra', 'pannello', 'pannelli', 'ispettore', 'barra', 'altro', 'altri', 'lingua', 'italiano',
  'inglese', 'descrivi', 'descrizione', 'esempio', 'esempi', 'ruota', 'qui', 'ecco', 'tuo', 'tua', 'tuoi', 'questi', 'perche',
  'righe', 'riga', 'inverti', 'singola', 'doppia', 'pulisci', 'azioni', 'lavori', 'lavoro', 'simboli', 'lettere', 'numeri', 'galleria',
  'sei', 'hai', 'puoi', 'vuoi', 'deve', 'serve', 'servono', 'sempre', 'mai', 'ogni', 'anche', 'ancora', 'gia', 'piu', 'meno',
];
const WORD_RE = new RegExp(`(^|[^\\p{L}-])(${ITALIAN_WORDS.join('|')})(?=$|[^\\p{L}-])`, 'iu');

/** True when a piece of text looks like Italian prose meant for a user. */
/** Proper names with accents that are not Italian prose. */
const PROPER_NAMES = /Bézier/g;

export function looksItalian(text) {
  const s = text.trim().replace(PROPER_NAMES, 'Bezier');
  if (!s || !/\p{L}{2}/u.test(s)) return false;
  if (ACCENTED.test(s)) return true;
  // identifiers, css classes, urls, mime types, glsl: skip
  if (!/\s/.test(s) && !/^[A-Z]/.test(s)) return false;
  if (/^[a-z0-9_\-:./[\]()#%,= !>+*&|]+$/.test(s) && /[-_:/[\]]/.test(s) && !/\s[a-z]+\s/.test(s)) return false;
  return WORD_RE.test(s);
}

function walkFiles(root, out) {
  if (!fs.existsSync(root)) return;
  const st = fs.statSync(root);
  if (st.isFile()) {
    if (/\.tsx?$/.test(root)) out.push(root);
    return;
  }
  for (const e of fs.readdirSync(root, { withFileTypes: true })) walkFiles(path.join(root, e.name), out);
}

function ignored(lines, line) {
  return /i18n-ignore/.test(lines[line] ?? '') || /i18n-ignore/.test(lines[line - 1] ?? '');
}

/** Returns `{ file, line, text }` for every suspicious literal in one file. */
export function scanSource(file, source) {
  const kind = file.endsWith('.tsx') ? ts.ScriptKind.TSX : ts.ScriptKind.TS;
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, kind);
  const lines = source.split('\n');
  const hits = [];
  const report = (node, text) => {
    if (!looksItalian(text)) return;
    const { line } = sf.getLineAndCharacterOfPosition(node.getStart(sf));
    if (ignored(lines, line)) return;
    hits.push({ file, line: line + 1, text: text.trim().replace(/\s+/g, ' ').slice(0, 100) });
  };
  const visit = (node) => {
    // logger calls carry technical English messages; console too
    if (ts.isCallExpression(node)) {
      const callee = node.expression.getText(sf);
      if (/^(console|logger|log)\.|^(logger|log)\b/.test(callee)) return;
    }
    if (ts.isJsxText(node)) report(node, node.getText(sf));
    else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (ts.isImportDeclaration(node.parent) || ts.isExportDeclaration(node.parent)) return;
      report(node, node.text);
    } else if (ts.isTemplateExpression(node)) {
      report(node, [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join(' '));
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return hits;
}

export function scanRoots(roots = DEFAULT_ROOTS, cwd = process.cwd()) {
  const files = [];
  for (const r of roots) walkFiles(path.resolve(cwd, r), files);
  const hits = [];
  for (const f of files) {
    const rel = path.relative(cwd, f).split(path.sep).join('/');
    if (EXCLUDED.some((re) => re.test(rel))) continue;
    hits.push(...scanSource(rel, fs.readFileSync(f, 'utf8')));
  }
  return hits;
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const roots = process.argv.slice(2);
  const hits = scanRoots(roots.length ? roots : DEFAULT_ROOTS);
  for (const h of hits) console.log(`${h.file}:${h.line}  ${h.text}`);
  console.log(`\n${hits.length} hard-coded Italian string(s) found.`);
  process.exit(hits.length ? 1 : 0);
}
