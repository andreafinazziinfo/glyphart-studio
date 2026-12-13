// Guards the blind spot of `npm audit`: packages/* have no lockfile, so audit cannot see them.
// They are published with ZERO runtime dependencies (the player is bundled, the MCP bridge uses
// only node: built-ins). This script fails if any of them declares an installable dependency
// without also shipping a lockfile, so the audit coverage never silently shrinks.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const root = new URL('../packages/', import.meta.url).pathname;
// peerDependencies are not installed with the package (the host app provides them, e.g. the optional `react`
// of @glyphart/player/react), so they add nothing to audit and are not counted here.
const fields = ['dependencies', 'optionalDependencies', 'devDependencies'];
let failed = false;

for (const name of readdirSync(root, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name)) {
  const pkgPath = join(root, name, 'package.json');
  if (!existsSync(pkgPath)) continue;
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  const declared = fields.flatMap((f) => Object.keys(pkg[f] ?? {}).map((d) => `${f}:${d}`));
  const hasLock = existsSync(join(root, name, 'package-lock.json'));
  if (declared.length > 0 && !hasLock) {
    failed = true;
    console.error(`::error::packages/${name} declares ${declared.join(', ')} but has no package-lock.json: npm audit cannot cover it.`);
  } else {
    console.log(`packages/${name}: ${declared.length === 0 ? 'zero dependencies (nothing to audit)' : 'has lockfile'}`);
  }
}
process.exit(failed ? 1 : 0);
