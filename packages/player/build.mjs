#!/usr/bin/env node
/**
 * Build script for @glyphart/player
 *
 * Compiles packages/player/index.ts (core) and packages/player/react.tsx (React wrapper) into:
 *   - dist/index.mjs  (minified ESM)
 *   - dist/index.cjs  (minified CJS)
 *   - dist/index.d.ts (TypeScript declarations via tsc --emitDeclarationOnly)
 *   - dist/glyph-player.global.js (IIFE that registers <glyph-player>, for <script src> in site builders)
 *   - dist/react.mjs, dist/react.cjs, dist/react.d.ts (wrapper; imports the core, React is an external peer)
 *
 * Prints raw + gzip byte sizes and enforces the < 30 kB gzip size budget on the core (the wrapper
 * has its own, much smaller, budget).
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import zlib from 'node:zlib';

const MAX_GZIP_BYTES = 30 * 1024; // 30 kB strict gzip budget (core)
const MAX_WRAPPER_GZIP_BYTES = 2 * 1024; // Every framework wrapper (core is external, not bundled)

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../..');
const entryFile = path.join(__dirname, 'index.ts');
// `./index` as written in wrapper files (the bundler may hand it over resolved relative to the root)
const CORE_IMPORT = /(^|\/)index(\.ts)?$/;
const globalEntryFile = path.join(__dirname, 'global.ts');
const reactEntryFile = path.join(__dirname, 'react.tsx');
const vueEntryFile = path.join(__dirname, 'vue.ts');
const svelteEntryFile = path.join(__dirname, 'svelte.ts');
const vueEnvDtsFile = path.join(__dirname, 'test', 'vue-env.d.ts');
const distDir = path.join(__dirname, 'dist');

function formatKb(bytes) {
  return `${(bytes / 1024).toFixed(2)} kB`;
}

async function loadViteBuild() {
  const rootViteEntry = path.resolve(repoRoot, 'node_modules/vite/dist/node/index.js');
  if (fs.existsSync(rootViteEntry)) {
    const mod = await import(pathToFileURL(rootViteEntry).href);
    return mod.build;
  }
  const mod = await import('vite');
  return mod.build;
}

function resolveTscBin() {
  const candidates = [
    path.resolve(repoRoot, 'node_modules/typescript/bin/tsc'),
    path.resolve(__dirname, 'node_modules/typescript/bin/tsc'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate;
  }
  throw new Error('Could not locate TypeScript compiler (node_modules/typescript/bin/tsc).');
}

async function main() {
  if (!fs.existsSync(entryFile)) {
    throw new Error(`Missing entry file: ${entryFile}`);
  }

  fs.rmSync(distDir, { recursive: true, force: true });
  fs.mkdirSync(distDir, { recursive: true });

  const viteBuild = await loadViteBuild();

  // 1. Bundle minified ESM (index.mjs) + CJS (index.cjs) via Vite/Rolldown
  await viteBuild({
    root: __dirname,
    configFile: false,
    logLevel: 'warn',
    build: {
      outDir: distDir,
      emptyOutDir: true,
      minify: true,
      sourcemap: false,
      target: 'es2020',
      lib: {
        entry: entryFile,
        name: 'GlyphArtPlayer',
        formats: ['es', 'cjs'],
        fileName: (format) => (format === 'es' ? 'index.mjs' : 'index.cjs'),
      },
    },
  });

  // 1b. Framework wrappers: separate entries. Framework peers and the core (`./index`) stay external
  // so no framework leaks into the core bundle and the core is never duplicated.
  const wrappers = [
    {
      base: 'react',
      entry: reactEntryFile,
      globalName: 'GlyphArtPlayerReact',
      externals: (id) => id === 'react' || id === 'react/jsx-runtime' || CORE_IMPORT.test(id),
      // Next.js App Router: lets a Server Component import the wrapper directly (it uses hooks).
      banner: "'use client';",
    },
    {
      base: 'vue',
      entry: vueEntryFile,
      globalName: 'GlyphArtPlayerVue',
      externals: (id) => id === 'vue' || CORE_IMPORT.test(id),
      banner: undefined,
    },
    {
      base: 'svelte',
      entry: svelteEntryFile,
      globalName: 'GlyphArtPlayerSvelte',
      externals: (id) => CORE_IMPORT.test(id),
      banner: undefined,
    },
  ];

  for (const wrapper of wrappers) {
    for (const format of ['es', 'cjs']) {
      const ext = format === 'es' ? 'mjs' : 'cjs';
      await viteBuild({
        root: __dirname,
        configFile: false,
        logLevel: 'warn',
        build: {
          outDir: distDir,
          emptyOutDir: false,
          minify: true,
          sourcemap: false,
          target: 'es2020',
          lib: {
            entry: wrapper.entry,
            name: wrapper.globalName,
            formats: [format],
            fileName: () => `${wrapper.base}.${ext}`,
          },
          rollupOptions: {
            external: wrapper.externals,
            output: {
              ...(wrapper.banner ? { banner: wrapper.banner } : {}),
              paths: (id) => (CORE_IMPORT.test(id) ? `./index.${ext}` : id),
            },
          },
        },
      });
    }
  }

  // 1c. Classic-script build (IIFE) for Webflow / Wix / WordPress `<script src>`: registers the element itself.
  await viteBuild({
    root: __dirname,
    configFile: false,
    logLevel: 'warn',
    build: {
      outDir: distDir,
      emptyOutDir: false,
      minify: true,
      sourcemap: false,
      target: 'es2020',
      lib: {
        entry: globalEntryFile,
        name: 'GlyphArtPlayer',
        formats: ['iife'],
        fileName: () => 'glyph-player.global.js',
      },
    },
  });

  // 2. Emit TypeScript declaration files (dist/{index,react,vue,svelte}.d.ts)
  const tscBin = resolveTscBin();
  execFileSync(
    process.execPath,
    [
      tscBin,
      entryFile,
      reactEntryFile,
      vueEntryFile,
      svelteEntryFile,
      vueEnvDtsFile,
      '--declaration',
      '--emitDeclarationOnly',
      '--outDir',
      distDir,
      '--target',
      'ES2022',
      '--module',
      'ESNext',
      '--moduleResolution',
      'bundler',
      '--lib',
      'ES2022,DOM,DOM.Iterable',
      '--strict',
      '--jsx',
      'react-jsx',
      '--skipLibCheck',
    ],
    {
      cwd: __dirname,
      stdio: 'inherit',
    }
  );

  // 3. Verify outputs & enforce gzip budgets (< 30 kB core, < 2 kB per wrapper)
  const artifacts = [
    { file: 'index.mjs', enforceBudget: true },
    { file: 'index.cjs', enforceBudget: true },
    { file: 'index.d.ts', enforceBudget: false },
    { file: 'glyph-player.global.js', enforceBudget: true },
    { file: 'react.mjs', enforceBudget: false, ownBudget: MAX_WRAPPER_GZIP_BYTES },
    { file: 'react.cjs', enforceBudget: false, ownBudget: MAX_WRAPPER_GZIP_BYTES },
    { file: 'react.d.ts', enforceBudget: false },
    { file: 'vue.mjs', enforceBudget: false, ownBudget: MAX_WRAPPER_GZIP_BYTES },
    { file: 'vue.cjs', enforceBudget: false, ownBudget: MAX_WRAPPER_GZIP_BYTES },
    { file: 'vue.d.ts', enforceBudget: false },
    { file: 'svelte.mjs', enforceBudget: false, ownBudget: MAX_WRAPPER_GZIP_BYTES },
    { file: 'svelte.cjs', enforceBudget: false, ownBudget: MAX_WRAPPER_GZIP_BYTES },
    { file: 'svelte.d.ts', enforceBudget: false },
  ];

  console.log('\n@glyphart/player build artifacts:');
  let budgetFailed = false;

  for (const item of artifacts) {
    const fullPath = path.join(distDir, item.file);
    if (!fs.existsSync(fullPath)) {
      throw new Error(`Expected build artifact was not generated: ${fullPath}`);
    }
    const rawBuf = fs.readFileSync(fullPath);
    const gzipBuf = zlib.gzipSync(rawBuf, { level: 9 });
    const rawBytes = rawBuf.length;
    const gzipBytes = gzipBuf.length;
    const limit = item.ownBudget ?? MAX_GZIP_BYTES;
    const status = item.ownBudget
      ? gzipBytes < limit
        ? `PASS (< ${limit / 1024} kB gzip, wrapper budget)`
        : `FAIL (>= ${limit / 1024} kB gzip, wrapper budget)`
      : item.enforceBudget
      ? gzipBytes < MAX_GZIP_BYTES
        ? 'PASS (< 30 kB gzip)'
        : 'FAIL (>= 30 kB gzip)'
      : 'DTS';

    console.log(
      `  dist/${item.file.padEnd(23)} raw: ${formatKb(rawBytes).padStart(9)} (${rawBytes} B) | gzip: ${formatKb(gzipBytes).padStart(8)} (${gzipBytes} B)  [${status}]`
    );

    if ((item.enforceBudget || item.ownBudget) && gzipBytes >= limit) {
      budgetFailed = true;
    }
  }

  if (budgetFailed) {
    throw new Error(
      `One or more @glyphart/player artifacts exceeded their gzip budget (core < ${formatKb(MAX_GZIP_BYTES)}, wrappers < ${formatKb(MAX_WRAPPER_GZIP_BYTES)})!`
    );
  }

  console.log(`\nBuild complete: @glyphart/player core (< 30 kB) and wrappers (< 2 kB) are within gzip budgets.`);
}

main().catch((err) => {
  console.error(`\n@glyphart/player build failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
