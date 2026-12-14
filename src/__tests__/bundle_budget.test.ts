import { afterEach, describe, expect, it } from 'vitest';
// @ts-expect-error plain .mjs script without type declarations
import { analyzeBundle, parseInitialAssets } from '../../scripts/check-bundle-budget.mjs';
import { dracoSingleDecoderPlugin } from '../../build/dracoSingleDecoderPlugin';

// The project tsconfig has no Node typings: load Node built-ins dynamically (same approach as security_relay.test.ts).
const dynamicImport = async <T>(specifier: string): Promise<T> => (await import(/* @vite-ignore */ specifier)) as T;
const fs = await dynamicImport<{
  mkdirSync(p: string): void;
  mkdtempSync(p: string): string;
  rmSync(p: string, o: object): void;
  writeFileSync(p: string, d: string): void;
}>('node:fs');
const os = await dynamicImport<{ tmpdir(): string }>('node:os');

interface Analysis {
  failures: string[];
  initial: { name: string }[];
}
const analyze = analyzeBundle as (dir: string) => Analysis;
const parse = parseInitialAssets as (html: string) => string[];

const dirs: string[] = [];
function fakeDist(html: string, assets: Record<string, number>): string {
  const dir = fs.mkdtempSync(`${os.tmpdir()}/glyphart-dist-`);
  dirs.push(dir);
  fs.mkdirSync(`${dir}/assets`);
  fs.writeFileSync(`${dir}/index.html`, html);
  for (const [name, size] of Object.entries(assets)) fs.writeFileSync(`${dir}/assets/${name}`, 'a'.repeat(size));
  return dir;
}
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

const HTML = (preloads: string[]) =>
  `<script type="module" crossorigin src="/assets/index-A.js"></script>` +
  preloads.map((p) => `<link rel="modulepreload" crossorigin href="/assets/${p}">`).join('') +
  `<link rel="stylesheet" crossorigin href="/assets/index-A.css">`;

describe('bundle budget guard', () => {
  it('parses entry and modulepreload chunks from index.html', () => {
    expect(parse(HTML(['vendor-react-B.js']))).toEqual(['index-A.js', 'vendor-react-B.js']);
  });

  it('fails when the on-demand encoder chunks (vendor-media / vendor-gif) are preloaded', () => {
    const dir = fakeDist(HTML(['vendor-react-B.js', 'vendor-media-C.js', 'vendor-gif-D.js']), {
      'index-A.js': 1000,
      'vendor-react-B.js': 1000,
      'vendor-media-C.js': 1000,
      'vendor-gif-D.js': 1000,
      'index-A.css': 1000,
    });
    const failures = analyze(dir).failures;
    expect(failures.some((f) => f.includes('vendor-media-C.js'))).toBe(true);
    expect(failures.some((f) => f.includes('vendor-gif-D.js'))).toBe(true);
  });

  it('passes a lean initial load', () => {
    const dir = fakeDist(HTML(['vendor-react-B.js']), { 'index-A.js': 1000, 'vendor-react-B.js': 1000, 'index-A.css': 1000 });
    expect(analyze(dir).failures).toEqual([]);
  });

  it('fails when vendor-3d or ExportModal is modulepreloaded', () => {
    const dir = fakeDist(HTML(['vendor-3d-C.js', 'ExportModal-E.js']), {
      'index-A.js': 10,
      'vendor-3d-C.js': 10,
      'ExportModal-E.js': 10,
      'index-A.css': 10,
    });
    const text = analyze(dir).failures.join('\n');
    expect(text).toMatch(/vendor-3d-C\.js is in the initial load/);
    expect(text).toMatch(/ExportModal-E\.js is in the initial load/);
  });

  it('fails on a duplicated Draco decoder and on the unused draco_decoder.js', () => {
    const dir = fakeDist(HTML([]), {
      'index-A.js': 10,
      'index-A.css': 10,
      'draco_decoder-1.wasm': 10,
      'draco_decoder-2.wasm': 10,
      'draco_decoder-3.js': 10,
    });
    const text = analyze(dir).failures.join('\n');
    expect(text).toMatch(/wasm duplicated/);
    expect(text).toMatch(/Unused Draco JS decoder/);
  });

  it('fails when the entry or the initial JS exceed their budgets', () => {
    const dir = fakeDist(HTML([]), { 'index-A.js': 751_000, 'index-A.css': 10 });
    expect(analyze(dir).failures.join('\n')).toMatch(/Entry index-A\.js/);
  });
});

describe('dracoSingleDecoderPlugin', () => {
  const run = (code: string, id: string) =>
    (dracoSingleDecoderPlugin().transform as unknown as (this: { error(m: string): never }, c: string, i: string) => { code: string } | null).call(
      {
        error: (m: string) => {
          throw new Error(m);
        },
      },
      code,
      id
    );
  const ID = '/x/node_modules/three/examples/jsm/loaders/DRACOLoader.js';

  it('empties the three unused default URLs and keeps the gltf config', () => {
    const src = [
      "const WASM_BIN_URL = new URL( '../libs/draco/draco_decoder.wasm', import.meta.url ).toString();",
      "const WASM_JS_URL = new URL( '../libs/draco/draco_wasm_wrapper.js', import.meta.url ).toString();",
      "const JS_URL = new URL( '../libs/draco/draco_decoder.js', import.meta.url ).toString();",
      'const DRACO_GLTF_CONFIG = {',
      "\tjs: new URL( '../libs/draco/gltf/draco_wasm_wrapper.js', import.meta.url ).toString(),",
      '};',
    ].join('\n');
    const out = run(src, ID)!.code;
    expect(out).toContain("const WASM_BIN_URL = '';");
    expect(out).toContain("const JS_URL = '';");
    expect(out).toContain('gltf/draco_wasm_wrapper.js');
  });

  it('ignores other files and fails loudly if the loader layout changes', () => {
    expect(run('x', '/x/other.js')).toBeNull();
    expect(() => run('// nothing matches', ID)).toThrow(/layout changed/);
  });
});
