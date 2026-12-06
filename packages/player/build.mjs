#!/usr/bin/env node
/**
 * Build script for @glyphart/player
 *
 * Compiles packages/player/index.ts into:
 *   - dist/index.mjs  (minified ESM)
 *   - dist/index.cjs  (minified CJS)
 *   - dist/index.d.ts (TypeScript declarations via tsc --emitDeclarationOnly)
 *
 * Prints raw + gzip byte sizes and enforces the < 30 kB gzip size budget.
 */

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import zlib from 'node:zlib';

const MAX_GZIP_BYTES = 30 * 1024; // 30 kB strict gzip budget

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const repoRoot = path.resolve(__dirname, '../..');
const entryFile = path.join(__dirname, 'index.ts');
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

  // 2. Emit TypeScript declaration file (dist/index.d.ts)
  const tscBin = resolveTscBin();
  execFileSync(
    process.execPath,
    [
      tscBin,
      entryFile,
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
      '--skipLibCheck',
    ],
    {
      cwd: __dirname,
      stdio: 'inherit',
    }
  );

  // 3. Verify outputs & enforce < 30 kB gzip budget
  const artifacts = [
    { file: 'index.mjs', enforceBudget: true },
    { file: 'index.cjs', enforceBudget: true },
    { file: 'index.d.ts', enforceBudget: false },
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
    const status = item.enforceBudget
      ? gzipBytes < MAX_GZIP_BYTES
        ? 'PASS (< 30 kB gzip)'
        : 'FAIL (>= 30 kB gzip)'
      : 'DTS';

    console.log(
      `  dist/${item.file.padEnd(11)} raw: ${formatKb(rawBytes).padStart(9)} (${rawBytes} B) | gzip: ${formatKb(gzipBytes).padStart(8)} (${gzipBytes} B)  [${status}]`
    );

    if (item.enforceBudget && gzipBytes >= MAX_GZIP_BYTES) {
      budgetFailed = true;
    }
  }

  if (budgetFailed) {
    throw new Error(
      `Bundle exceeded the ${formatKb(MAX_GZIP_BYTES)} (${MAX_GZIP_BYTES} B) gzip budget!`
    );
  }

  console.log(`\nBuild complete: @glyphart/player is within the < 30 kB gzip budget.`);
}

main().catch((err) => {
  console.error(`\n@glyphart/player build failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
