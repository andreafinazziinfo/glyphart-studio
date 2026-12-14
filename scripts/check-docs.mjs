#!/usr/bin/env node
/**
 * Documentation guard. Zero dependencies. Usage: node scripts/check-docs.mjs
 *  1. every relative Markdown link (file and #anchor) in the tracked docs resolves;
 *  2. docs/AUTOMATION_API.md mentions every RPC method (src/utils/aiAutomationApi.ts)
 *     and every MCP tool (packages/mcp-bridge/server.mjs);
 *  3. the argument names in the MCP tool table of docs/AI_AGENT_GUIDE.md match the inputSchema
 *     in server.mjs (TD-033: `relayPort` vs `port`), and the public surfaces (AI_AGENT_GUIDE,
 *     public/llms.txt) do not regress to `postMessage(..., '*')` or the legacy project format;
 *  4. the automation API version (GLYPHART_API_VERSION) matches every doc and the MCP bridge
 *     that states it, and every ADR-NNN cited in Markdown has a file in docs/adr/ and a row in its index.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { BUDGETS } from './check-bundle-budget.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Verifies that the bundle ceilings cited in docs/SLO.md match BUDGETS in check-bundle-budget.mjs (Piano v10 Q10). */
export function checkSloBundleSync(sloText, budgets = BUDGETS) {
  const errs = [];
  const checks = [
    ['initialJsKb', new RegExp(`JS iniziale\\s*<=\\s*${budgets.initialJsKb}\\s*kB\\s*raw`), `JS iniziale <= ${budgets.initialJsKb} kB raw`],
    ['initialJsGzipKb', new RegExp(`<=\\s*${budgets.initialJsGzipKb}\\s*kB\\s*gzip`), `<= ${budgets.initialJsGzipKb} kB gzip`],
    ['entryKb', new RegExp(`entry\\s*<\\s*${budgets.entryKb}\\s*kB`), `entry < ${budgets.entryKb} kB`],
    ['cssKb', new RegExp(`CSS\\s*<=\\s*${budgets.cssKb}\\s*kB`), `CSS <= ${budgets.cssKb} kB`],
  ];
  for (const [key, re, expected] of checks) {
    if (!re.test(sloText)) {
      errs.push(`docs/SLO.md: bundle budget drift for ${key} (expected "${expected}" matching scripts/check-bundle-budget.mjs)`);
    }
  }
  return errs;
}

/** Verifies every numbered audit report in docs/audits/ appears in docs/audits/README.md (Piano v10 Q10). */
export function checkAuditIndexSync(auditFiles, readmeText) {
  const errs = [];
  for (const file of auditFiles) {
    if (!readmeText.includes(file)) {
      errs.push(`docs/audits/README.md: missing link to audit report "${file}"`);
    }
  }
  return errs;
}

/** Drops inline HTML tags, repeating until stable so nested/overlapping tags cannot survive. */
function stripTags(text) {
  let previous;
  let current = text;
  do {
    previous = current;
    current = current.replace(/<[^<>]*>/g, '');
  } while (current !== previous);
  return current.replace(/[<>]/g, '');
}

const slug = (heading) =>
  stripTags(heading.trim().toLowerCase())
    .replace(/[`*_~]/g, '')
    .replace(/[^\p{L}\p{N}\s-]/gu, '')
    .replace(/\s/g, '-');

function anchorsOf(file) {
  const text = fs.readFileSync(file, 'utf8').replace(/```[\s\S]*?```/g, '');
  const seen = new Map();
  const set = new Set();
  for (const m of text.matchAll(/^#{1,6}\s+(.+)$/gm)) {
    const base = slug(m[1].replace(/\[([^\]]*)\]\([^)]*\)/g, '$1'));
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    set.add(n === 0 ? base : `${base}-${n}`);
  }
  for (const m of text.matchAll(/<a\s+(?:name|id)="([^"]+)"/g)) set.add(m[1]);
  return set;
}

export function runDocsCheck() {
  const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '*.md'], { cwd: root, encoding: 'utf8' })
    .split('\n')
    .filter((f) => f && !f.startsWith('node_modules/'));

  const errors = [];
  const anchorCache = new Map();
  for (const rel of files) {
    const abs = path.join(root, rel);
    const text = fs.readFileSync(abs, 'utf8').replace(/```[\s\S]*?```/g, '').replace(/`[^`\n]*`/g, '');
    const targets = [...text.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g)].map((m) => m[1]);
    for (const m of text.matchAll(/<(?:a|img)\b[^>]*?(?:href|src)="([^"]+)"/g)) targets.push(m[1]);
    for (const target of targets) {
      if (/^(https?:|mailto:|data:|\/\/)/.test(target)) continue;
      const [filePart, hash] = target.split('#');
      const dest = filePart ? path.resolve(path.dirname(abs), decodeURIComponent(filePart)) : abs;
      if (!fs.existsSync(dest)) {
        errors.push(`${rel}: missing file for link "${target}"`);
        continue;
      }
      if (hash && dest.endsWith('.md')) {
        if (!anchorCache.has(dest)) anchorCache.set(dest, anchorsOf(dest));
        if (!anchorCache.get(dest).has(decodeURIComponent(hash).toLowerCase())) {
          errors.push(`${rel}: missing anchor "#${hash}" in ${path.relative(root, dest)}`);
        }
      }
    }
  }

  const apiDoc = fs.readFileSync(path.join(root, 'docs/AUTOMATION_API.md'), 'utf8');
  const apiSrc = fs.readFileSync(path.join(root, 'src/utils/aiAutomationApi.ts'), 'utf8');
  const methods = [...apiSrc.match(/ALLOWED_RPC_METHODS = \[([\s\S]*?)\] as const/)[1].matchAll(/'(\w+)'/g)].map((m) => m[1]);
  const serverSrc = fs.readFileSync(path.join(root, 'packages/mcp-bridge/server.mjs'), 'utf8');
  const tools = [...serverSrc.matchAll(/^\s{4}name: '([a-z_]+)',$/gm)].map((m) => m[1]).filter((n) => /_/.test(n));
  const uris = [...serverSrc.matchAll(/uri: '(glyphart:\/\/[^']+)'/g)].map((m) => m[1]);
  for (const name of [...methods, ...tools, ...uris]) {
    if (!apiDoc.includes(name)) errors.push(`docs/AUTOMATION_API.md: "${name}" is defined in code but not documented`);
  }
  // 3. Public surfaces vs code.
  const guide = fs.readFileSync(path.join(root, 'docs/AI_AGENT_GUIDE.md'), 'utf8');
  const llms = fs.readFileSync(path.join(root, 'public/llms.txt'), 'utf8');
  const toolBlocks = serverSrc.split(/^\s{4}name: '/m).slice(1);
  for (const block of toolBlocks) {
    const name = block.slice(0, block.indexOf("'"));
    if (!tools.includes(name)) continue;
    const schema = block.match(/inputSchema: \{[\s\S]*?\n {4}\},?\n/)?.[0] ?? '';
    const props = [...schema.matchAll(/^ {8}(\w+): \{/gm)].map((m) => m[1]);
    const row = guide.split('\n').find((l) => l.startsWith('|') && l.includes(`**\`${name}\`**`));
    if (!row) {
      errors.push(`docs/AI_AGENT_GUIDE.md: no table row for MCP tool "${name}"`);
      continue;
    }
    const argsCell = (row.split('|')[3] ?? '').split(' — ')[0];
    const documented = [...argsCell.matchAll(/`([A-Za-z]\w*)`/g)].map((m) => m[1]);
    for (const prop of props) {
      if (!documented.includes(prop)) errors.push(`docs/AI_AGENT_GUIDE.md: tool "${name}" argument "${prop}" (server.mjs) is not listed in its table row`);
    }
    for (const arg of documented) {
      if (!props.includes(arg)) errors.push(`docs/AI_AGENT_GUIDE.md: tool "${name}" documents argument "${arg}" that server.mjs does not define`);
    }
  }
  if (/postMessage\([^)]*,\s*['"]\*['"]\s*\)/.test(guide)) errors.push("docs/AI_AGENT_GUIDE.md: postMessage example uses targetOrigin '*'");
  if (!llms.includes('USER_MANUAL.en.md') || !llms.includes('USER_MANUAL.md')) errors.push('public/llms.txt: must link both the Italian and the English manual');
  if (/format: "glyphforge-project"/.test(llms)) errors.push('public/llms.txt: documents the legacy project format as current');

  // 4. API version drift (5.5.0 vs 5.6.0 went unnoticed in AI_AGENT_GUIDE) and ADR references.
  const apiVersion = apiSrc.match(/GLYPHART_API_VERSION = '(\d+\.\d+\.\d+)'/)?.[1];
  if (!apiVersion) errors.push('src/utils/aiAutomationApi.ts: GLYPHART_API_VERSION not found');
  else {
    const checks = [
      ['docs/AI_AGENT_GUIDE.md', /readonly version: '(\d+\.\d+\.\d+)'/g],
      ['docs/AUTOMATION_API.md', /API version `(\d+\.\d+\.\d+)`/g],
      ['docs/AUTOMATION_API.md', /`version` \(`'(\d+\.\d+\.\d+)'`\)/g],
      ['packages/mcp-bridge/server.mjs', /^\s{4}version: '(\d+\.\d+\.\d+)',$/gm],
    ];
    for (const [rel, re] of checks) {
      const found = [...fs.readFileSync(path.join(root, rel), 'utf8').matchAll(re)].map((m) => m[1]);
      if (found.length === 0) errors.push(`${rel}: no API version found for pattern ${re}`);
      for (const v of found) if (v !== apiVersion) errors.push(`${rel}: API version ${v} but src/utils/aiAutomationApi.ts says ${apiVersion}`);
    }
  }
  const adrFiles = fs.readdirSync(path.join(root, 'docs/adr')).filter((f) => /^ADR-\d{3}-.*\.md$/.test(f));
  const adrIds = new Set(adrFiles.map((f) => f.slice(0, 7)));
  const adrIndex = fs.readFileSync(path.join(root, 'docs/adr/README.md'), 'utf8');
  for (const id of adrIds) if (!adrIndex.includes(`[${id}]`)) errors.push(`docs/adr/README.md: ${id} is missing from the index`);
  for (const file of adrFiles) {
    const body = fs.readFileSync(path.join(root, 'docs/adr', file), 'utf8');
    if (!/^## Reversibilita\s*$/m.test(body)) errors.push(`docs/adr/${file}: missing "## Reversibilita" section`);
  }
  for (const rel of files) {
    if (rel.startsWith('docs/audits/')) continue; // audits quote wrong numbers on purpose (findings)
    const text = fs.readFileSync(path.join(root, rel), 'utf8');
    for (const m of text.matchAll(/\bADR-(\d{3})\b/g)) {
      if (!adrIds.has(`ADR-${m[1]}`)) errors.push(`${rel}: cites ADR-${m[1]}, which does not exist in docs/adr/`);
    }
  }

  // 5. SLO bundle budget sync and audit index sync (Piano v10 Q10).
  const sloText = fs.readFileSync(path.join(root, 'docs/SLO.md'), 'utf8');
  errors.push(...checkSloBundleSync(sloText, BUDGETS));
  const auditFiles = fs.readdirSync(path.join(root, 'docs/audits')).filter((f) => /^\d{2}-.*\.md$/.test(f));
  const auditIndex = fs.readFileSync(path.join(root, 'docs/audits/README.md'), 'utf8');
  errors.push(...checkAuditIndexSync(auditFiles, auditIndex));

  if (methods.length !== 25) errors.push(`expected 25 RPC methods, found ${methods.length}: update the docs that say 25`);
  if (tools.length !== 13) errors.push(`expected 13 MCP tools, found ${tools.length}: update the docs that say 13`);

  return { files, methods, tools, uris, errors };
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  const { files, methods, tools, uris, errors } = runDocsCheck();
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exit(1);
  }
  console.log(`docs ok: ${files.length} Markdown files, ${methods.length} RPC methods, ${tools.length} MCP tools, ${uris.length} resources`);
}
