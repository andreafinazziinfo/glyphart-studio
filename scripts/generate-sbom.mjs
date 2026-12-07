// Generates CycloneDX 1.6 SBOMs with a pinned @cyclonedx/cyclonedx-npm run through npx
// (the tool is NOT a dependency of the project).
// Usage: node scripts/generate-sbom.mjs <outDir> [app] [player] [mcp-bridge]   (default: all three)
// - app: production dependencies from the root package-lock.json (needs `npm ci` first).
// - packages/*: zero-dependency and without lockfile, so an empty lockfile is generated in a
//   temp dir (cyclonedx-npm refuses to run without evidence) from a copy of their package.json.
import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const CYCLONEDX_NPM = '@cyclonedx/cyclonedx-npm@7.0.1';
const repo = resolve(new URL('..', import.meta.url).pathname);
const [outArg, ...targets] = process.argv.slice(2);
if (!outArg) {
  console.error('usage: node scripts/generate-sbom.mjs <outDir> [app] [player] [mcp-bridge]');
  process.exit(2);
}
const outDir = resolve(outArg);
mkdirSync(outDir, { recursive: true });
const wanted = targets.length ? targets : ['app', 'player', 'mcp-bridge'];
const flags = ['--omit', 'dev', '--output-reproducible', '--spec-version', '1.6'];
const run = (cwd, args) => execFileSync('npx', ['--yes', CYCLONEDX_NPM, ...flags, ...args], { cwd, stdio: 'inherit' });

for (const target of wanted) {
  const file = join(outDir, `${target === 'app' ? 'glyphart-studio' : target}.cdx.json`);
  if (target === 'app') {
    run(repo, ['--output-file', file]);
  } else if (target === 'player' || target === 'mcp-bridge') {
    const tmp = mkdtempSync(join(tmpdir(), `sbom-${target}-`));
    try {
      copyFileSync(join(repo, 'packages', target, 'package.json'), join(tmp, 'package.json'));
      execFileSync('npm', ['install', '--package-lock-only', '--ignore-scripts'], { cwd: tmp, stdio: 'inherit' });
      run(tmp, ['--output-file', file]);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  } else {
    console.error(`unknown target: ${target}`);
    process.exit(2);
  }
  console.log(`SBOM written: ${file}`);
}
