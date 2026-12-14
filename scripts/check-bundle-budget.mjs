#!/usr/bin/env node
/**
 * Bundle size guard (TD-012 / TD-021). Reads dist/index.html + dist/assets and checks:
 *  - initial load (entry script + modulepreload chunks): raw and gzip budgets;
 *  - the on-demand chunks (vendor-3d / three.js, vendor-media / mediabunny, vendor-gif / gifenc) are NOT part of the initial load;
 *  - a single Draco decoder pair ships (no duplicated wasm / wrapper, no draco_decoder.js);
 *  - the entry chunk and the CSS stay under their budgets.
 * Zero dependencies. Usage: node scripts/check-bundle-budget.mjs [distDir]
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { pathToFileURL } from 'node:url';

/** Budgets in kB (1 kB = 1000 bytes, like Vite's reporter), each = measured value + ~5% headroom.
 * History: 749.7 / 211.3 gzip after the lazy export encoders (ADR-009); raised to 800 / 226 in Piano v9 M5 (TD-042).
 * Piano v9 M6 (2026-12-13): template/asset catalogs, the palette actions, the vision engine and the exporters moved to
 * lazy chunks, and the `@supports (color-mix)` fallbacks left the CSS: entry 435.3 kB, initial JS 689.3 kB / 191.3 kB gzip,
 * initial CSS 129.4 kB. */
export const BUDGETS = {
  entryKb: 460,
  initialJsKb: 725,
  initialJsGzipKb: 201,
  cssKb: 136,
  dracoWasmMax: 1,
  dracoWrapperMax: 1,
};

/** Chunks that must only be loaded on demand. */
export const LAZY_ONLY = [/^vendor-3d-/, /^ThreeModelRenderer-/, /^draco_/, /^vendor-media-/, /^vendor-gif-/, /^ExportModal-/];

const gzipSize = (buf) => zlib.gzipSync(buf, { level: 9 }).length;

export function parseInitialAssets(html) {
  const refs = new Set();
  for (const m of html.matchAll(/<script\b[^>]*\bsrc="([^"]+)"[^>]*>/gi)) refs.add(m[1]);
  for (const m of html.matchAll(/<link\b[^>]*\brel="modulepreload"[^>]*\bhref="([^"]+)"[^>]*>/gi)) refs.add(m[1]);
  for (const m of html.matchAll(/<link\b[^>]*\bhref="([^"]+)"[^>]*\brel="modulepreload"[^>]*>/gi)) refs.add(m[1]);
  return [...refs].filter((r) => /\.js$/.test(r)).map((r) => path.posix.basename(r));
}

export function parseInitialStyles(html) {
  const refs = new Set();
  for (const m of html.matchAll(/<link\b[^>]*\brel="stylesheet"[^>]*\bhref="([^"]+)"[^>]*>/gi)) refs.add(m[1]);
  for (const m of html.matchAll(/<link\b[^>]*\bhref="([^"]+)"[^>]*\brel="stylesheet"[^>]*>/gi)) refs.add(m[1]);
  return [...refs].map((r) => path.posix.basename(r));
}

export function analyzeBundle(distDir) {
  const assetsDir = path.join(distDir, 'assets');
  const html = fs.readFileSync(path.join(distDir, 'index.html'), 'utf8');
  const files = fs.readdirSync(assetsDir).map((name) => {
    const buf = fs.readFileSync(path.join(assetsDir, name));
    return { name, bytes: buf.length, gzip: /\.(js|css)$/.test(name) ? gzipSize(buf) : null };
  });
  const byName = new Map(files.map((f) => [f.name, f]));
  const initial = parseInitialAssets(html).map((n) => byName.get(n) ?? { name: n, bytes: 0, gzip: 0, missing: true });
  const failures = [];
  const kb = (b) => (b / 1000).toFixed(2);

  for (const f of initial) {
    if (f.missing) failures.push(`index.html references a missing chunk: ${f.name}`);
    if (LAZY_ONLY.some((re) => re.test(f.name))) {
      failures.push(`${f.name} is in the initial load (script/modulepreload) but must be loaded on demand.`);
    }
  }
  const entry = files.filter((f) => /^index-.*\.js$/.test(f.name));
  if (entry.length === 0) failures.push('No entry chunk matching dist/assets/index-*.js.');
  for (const e of entry) {
    if (e.bytes >= BUDGETS.entryKb * 1000) failures.push(`Entry ${e.name} is ${kb(e.bytes)} kB (budget < ${BUDGETS.entryKb} kB).`);
  }
  const initialBytes = initial.reduce((s, f) => s + f.bytes, 0);
  const initialGzip = initial.reduce((s, f) => s + (f.gzip ?? 0), 0);
  if (initialBytes > BUDGETS.initialJsKb * 1000) {
    failures.push(`Initial JS is ${kb(initialBytes)} kB (budget <= ${BUDGETS.initialJsKb} kB).`);
  }
  if (initialGzip > BUDGETS.initialJsGzipKb * 1000) {
    failures.push(`Initial JS gzip is ${kb(initialGzip)} kB (budget <= ${BUDGETS.initialJsGzipKb} kB).`);
  }
  const styles = new Set(parseInitialStyles(html));
  const css = files.filter((f) => styles.has(f.name));
  const cssBytes = css.reduce((s, f) => s + f.bytes, 0);
  if (cssBytes > BUDGETS.cssKb * 1000) failures.push(`Initial CSS is ${kb(cssBytes)} kB (budget <= ${BUDGETS.cssKb} kB).`);

  const dracoWasm = files.filter((f) => /^draco_.*\.wasm$/.test(f.name));
  const dracoWrappers = files.filter((f) => /^draco_wasm_wrapper-.*\.js$/.test(f.name));
  const dracoJs = files.filter((f) => /^draco_decoder-.*\.js$/.test(f.name));
  if (dracoWasm.length > BUDGETS.dracoWasmMax) failures.push(`Draco wasm duplicated: ${dracoWasm.map((f) => f.name).join(', ')}`);
  if (dracoWrappers.length > BUDGETS.dracoWrapperMax) failures.push(`Draco wrapper duplicated: ${dracoWrappers.map((f) => f.name).join(', ')}`);
  if (dracoJs.length > 0) failures.push(`Unused Draco JS decoder shipped: ${dracoJs.map((f) => f.name).join(', ')}`);

  return { files, initial, initialBytes, initialGzip, cssBytes, failures };
}

function main() {
  const distDir = path.resolve(process.argv[2] ?? 'dist');
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    console.error(`Missing ${path.join(distDir, 'index.html')}: run the build first.`);
    process.exit(1);
  }
  const r = analyzeBundle(distDir);
  const kb = (b) => (b / 1000).toFixed(2).padStart(8);
  console.log('=== Initial load (entry + modulepreload) ===');
  for (const f of r.initial) console.log(`  ${kb(f.bytes)} kB  gzip ${kb(f.gzip ?? 0)} kB  ${f.name}`);
  console.log(`  ${kb(r.initialBytes)} kB  gzip ${kb(r.initialGzip)} kB  TOTAL initial JS`);
  console.log(`  ${kb(r.cssBytes)} kB  initial CSS`);
  console.log('=== All assets (uncompressed) ===');
  for (const f of [...r.files].sort((a, b) => b.bytes - a.bytes)) console.log(`  ${kb(f.bytes)} kB  ${f.name}`);
  if (r.failures.length > 0) {
    for (const f of r.failures) console.error(`FAIL: ${f}`);
    process.exit(1);
  }
  console.log('PASS: bundle budgets respected.');
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) main();
