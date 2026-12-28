#!/usr/bin/env node
/**
 * glyphart-player: turns a Studio project / preset link into `<glyph-player>` markup.
 *
 *   npx @glyphart/player encode project.glyph            # attributes for <glyph-player>
 *   npx @glyphart/player encode project.glyph --format html|react|hash|json
 *   npx @glyphart/player decode "https://.../#preset=eyJ..."   # what the player will actually use
 *
 * Zero dependencies. Input is untrusted (it goes through the same `parsePreset` the element uses), so
 * custom GLSL, layers and 3D objects of the Studio config are dropped and reported.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FORMATS = ['attrs', 'html', 'react', 'hash', 'json'];

const USAGE = `glyphart-player: Studio project / preset -> <glyph-player> markup

Usage:
  glyphart-player encode <file.glyph | file.json | preset-link | ->  [--format attrs|html|react|hash|json] [--compact]
  glyphart-player decode <preset-link | hash | file | ->
  glyphart-player --help

encode  Reads a .glyph project (or a Studio config JSON, a #preset= link, a bare hash, or "-" for stdin) and prints
        the matching element.
          attrs  (default) one attribute per line, ready to paste into <glyph-player ...>
          html   a complete <glyph-player> tag
          react  a <GlyphPlayer .../> element (import from "@glyphart/player/react")
          hash   "#preset=<base64>" of the sanitised options (custom GLSL, layers and 3D objects removed)
          json   the sanitised player options
        --compact  put everything in one preset="..." attribute instead of readable attributes.
decode  Prints the player options a preset resolves to (JSON).
`;

/** Loads the built core. Run \`npm run build:player\` first when working from the repository. */
async function loadCore() {
  const file = path.join(HERE, '..', 'dist', 'index.mjs');
  if (!fs.existsSync(file)) {
    throw new Error('dist/index.mjs not found: run "npm run build:player" (repository) or reinstall the package.');
  }
  return import(pathToFileURL(file).href);
}

function readInput(arg) {
  if (arg === '-') return fs.readFileSync(0, 'utf8');
  if (fs.existsSync(arg) && fs.statSync(arg).isFile()) return fs.readFileSync(arg, 'utf8');
  return arg; // a link, a hash or a JSON string
}

function escapeAttr(value) {
  return String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');
}

/** Option name -> element attribute name. */
const ATTR_NAMES = {
  scene: 'scene',
  renderStyle: 'render-style',
  colors: 'colors',
  cellSize: 'cell-size',
  speed: 'speed',
  intensity: 'intensity',
  bloom: 'bloom',
  trails: 'trails',
  rgbSplit: 'rgb-split',
  glitch: 'glitch',
  seamlessLoop: 'seamless-loop',
  loopDuration: 'loop-duration',
  autoPause: 'auto-pause',
  scrollReactive: 'scroll-reactive',
  hoverBoost: 'hover-boost',
  kineticText: 'kinetic-text',
  kineticReveal: 'kinetic-reveal',
  kineticRevealDuration: 'kinetic-reveal-duration',
  kineticRevealSeed: 'kinetic-reveal-seed',
  kineticRevealLoop: 'kinetic-reveal-loop',
};
/** Options that exist only through `mountGlyphPlayer` / `setOptions` (or the preset), not as attributes. */
const NON_ATTRIBUTE = ['scale', 'interactive', 'edgeDetection'];

export function toAttributes(options) {
  const attrs = [];
  for (const [key, attr] of Object.entries(ATTR_NAMES)) {
    const v = options[key];
    if (v === undefined) continue;
    attrs.push([attr, Array.isArray(v) ? v.join(',') : String(v)]);
  }
  return attrs;
}

export function toHash(options) {
  return `#preset=${Buffer.from(JSON.stringify(options), 'utf8').toString('base64')}`;
}

export function render(options, format, compact) {
  if (format === 'json') return JSON.stringify(options, null, 2);
  if (format === 'hash') return toHash(options);
  const attrs = compact
    ? [['preset', toHash(options).slice('#preset='.length)]]
    : toAttributes(options);
  if (format === 'attrs') return attrs.map(([k, v]) => `${k}="${escapeAttr(v)}"`).join('\n');
  if (format === 'react') {
    if (compact) return `<GlyphPlayer preset="${escapeAttr(attrs[0][1])}" />`;
    const camel = Object.fromEntries(Object.entries(ATTR_NAMES).map(([k, a]) => [a, k]));
    const props = attrs.map(([a, v]) => {
      const key = camel[a];
      const raw = options[key];
      if (typeof raw === 'number' || typeof raw === 'boolean') return `${key}={${v}}`;
      if (Array.isArray(raw)) return `${key}={${JSON.stringify(raw)}}`;
      return `${key}="${escapeAttr(v)}"`;
    });
    return `<GlyphPlayer\n  ${props.join('\n  ')}\n/>`;
  }
  const lines = attrs.map(([k, v]) => `  ${k}="${escapeAttr(v)}"`);
  return `<glyph-player\n${lines.join('\n')}\n  style="display:block;width:100%;height:420px"\n></glyph-player>`;
}

/** Render styles the player implements (STYLE_INDEX in index.ts); the other Studio styles are GPU-only. */
const PLAYER_STYLES = new Set(['ascii', 'halftone', 'pixel', 'atkinson', 'braille_dots']);

/** Warnings about things the standalone player cannot render. */
export function unsupportedNotes(raw, options, keepsAll) {
  const notes = [];
  let data = raw;
  try {
    if (typeof raw === 'string') {
      let t = raw.trim();
      if (t.includes('preset=')) t = t.slice(t.indexOf('preset=') + 'preset='.length);
      if (!t.startsWith('{')) t = Buffer.from(decodeURIComponent(t), 'base64').toString('utf8');
      data = JSON.parse(t);
    }
  } catch {
    return notes;
  }
  if (data && data.format === 'glyphart-multiscene' && Array.isArray(data.scenes)) {
    const at = Number.isInteger(data.activeScene) ? data.activeScene : 0;
    notes.push(
      `multi-scene project (${data.scenes.length} scenes): only the scene that was open (${at + 1}) is used, as saved; project variables are not applied. For a faithful copy use the per-scene "Export scene … as .glyph" button in the Studio Project tab`
    );
    data = data.scenes[at] ?? data.scenes[0];
  }
  const cfg = data && typeof data === 'object' ? (data.config && typeof data.config === 'object' ? data.config : data) : null;
  if (cfg && typeof cfg === 'object') {
    if (cfg.customShader?.enabled || cfg.customShader?.code) notes.push('custom GLSL shader dropped (the player runs its built-in scenes only)');
    if (Array.isArray(cfg.layers) && cfg.layers.length > 1) notes.push('extra layers dropped');
    if (typeof cfg.renderStyle === 'string' && cfg.renderStyle && !PLAYER_STYLES.has(cfg.renderStyle)) {
      notes.push(`render style "${cfg.renderStyle}" is GPU-only in the Studio: the player falls back to ascii`);
    }
    if (cfg.scene === 'model_3d') notes.push('scene model_3d renders as humanoid_3d in the player');
    if (cfg.scene === 'media_upload') notes.push('scene media_upload renders as ribbons in the player');
    if (Array.isArray(cfg.sceneObjects) && cfg.sceneObjects.length) notes.push('3D objects dropped');
  }
  if (Object.keys(options).length === 0) notes.push('no usable options found: is the input a Studio project or preset link?');
  for (const k of NON_ATTRIBUTE) {
    if (options[k] !== undefined && !keepsAll) {
      notes.push(`"${k}" has no attribute: use --compact (preset="...") or setOptions() to keep it`);
      break;
    }
  }
  return notes;
}

/** `core` is injectable for tests; the CLI loads the built dist/index.mjs by default. */
export async function run(
  argv,
  io = { out: (s) => process.stdout.write(s + '\n'), err: (s) => process.stderr.write(s + '\n') },
  core
) {
  const args = argv.slice();
  const cmd = args.shift();
  if (!cmd || cmd === '--help' || cmd === '-h' || cmd === 'help') {
    io.out(USAGE);
    return cmd ? 0 : 1;
  }
  if (cmd !== 'encode' && cmd !== 'decode') {
    io.err(`Unknown command "${cmd}".\n\n${USAGE}`);
    return 1;
  }
  let format = 'attrs';
  let compact = false;
  let input = null;
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--format' || a === '-f') format = args[++i];
    else if (a.startsWith('--format=')) format = a.slice('--format='.length);
    else if (a === '--compact') compact = true;
    else if (input === null) input = a;
    else {
      io.err(`Unexpected argument "${a}".`);
      return 1;
    }
  }
  if (!input) {
    io.err('Missing input (file, preset link, or "-" for stdin).');
    return 1;
  }
  if (!FORMATS.includes(format)) {
    io.err(`Unknown --format "${format}" (use ${FORMATS.join(', ')}).`);
    return 1;
  }
  const api = core ?? (await loadCore());
  const raw = readInput(input);
  const options = api.parsePreset(raw);
  const keepsAll = compact || format === 'hash' || format === 'json' || cmd === 'decode';
  if (Object.keys(options).length === 0) {
    io.err('Error: could not read a preset from the input.');
    return 2;
  }
  for (const n of unsupportedNotes(raw, options, keepsAll)) io.err(`note: ${n}`);
  io.out(cmd === 'decode' ? JSON.stringify(options, null, 2) : render(options, format, compact));
  return 0;
}

if (process.argv[1] && fs.realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) {
  run(process.argv.slice(2)).then(
    (code) => process.exit(code),
    (err) => {
      process.stderr.write(`Error: ${err instanceof Error ? err.message : String(err)}\n`);
      process.exit(1);
    }
  );
}
