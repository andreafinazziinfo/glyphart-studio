// @vitest-environment node
// `npx @glyphart/player encode|decode` (Piano v9 N1): the core is injected so the test does not need a build.
import { beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error plain ESM script without declarations (the CLI is JavaScript on purpose: it runs with `npx`)
import { run, toHash } from '../bin/glyphart-player.mjs';
import * as core from '../index';

async function cli(args: string[]): Promise<{ code: number; out: string; err: string }> {
  let out = '';
  let err = '';
  const code = await run(args, { out: (s: string) => (out += s + '\n'), err: (s: string) => (err += s + '\n') }, core);
  return { code, out: out.trimEnd(), err: err.trimEnd() };
}

const project = {
  format: 'glyphart-project',
  config: {
    scene: 'topo_waves',
    renderStyle: 'halftone',
    colors: ['#000000', '#112233', '#aabbcc', '#ffffff'],
    cellSize: 10,
    embedAutoPause: false,
    scale: 1.2,
    customShader: { enabled: true, code: 'void main(){}' },
    layers: [{}, {}],
  },
};

// node:fs has no type declarations in this repo (no @types/node); load it through a typed dynamic import.
const dynamicImport = (spec: string): Promise<unknown> => import(/* @vite-ignore */ spec);
let file = '';
beforeAll(async () => {
  const fs = (await dynamicImport('node:fs')) as { mkdtempSync(p: string): string; writeFileSync(p: string, d: string): void };
  const os = (await dynamicImport('node:os')) as { tmpdir(): string };
  file = `${fs.mkdtempSync(`${os.tmpdir()}/glyph-cli-`)}/project.glyph`;
  fs.writeFileSync(file, JSON.stringify(project));
});
const projectFile = (): string => file;

describe('glyphart-player CLI', () => {
  it('encodes a .glyph file to attributes and reports what the player cannot render', async () => {
    const r = await cli(['encode', projectFile()]);
    expect(r.code).toBe(0);
    expect(r.out).toContain('scene="topo_waves"');
    expect(r.out).toContain('render-style="halftone"');
    expect(r.out).toContain('colors="#000000,#112233,#aabbcc,#ffffff"');
    expect(r.out).toContain('auto-pause="false"');
    expect(r.out).not.toContain('scale');
    expect(r.err).toContain('custom GLSL shader dropped');
    expect(r.err).toContain('extra layers dropped');
    expect(r.err).toContain('"scale" has no attribute');
  });

  it('prints html, react, hash and json formats; --compact uses one preset attribute', async () => {
    const f = projectFile();
    expect((await cli(['encode', f, '--format', 'html'])).out).toMatch(/^<glyph-player\n[\s\S]*<\/glyph-player>$/);
    const react = (await cli(['encode', f, '-f', 'react'])).out;
    expect(react).toContain('<GlyphPlayer');
    expect(react).toContain('cellSize={10}');
    expect(react).toContain('autoPause={false}');
    const hash = (await cli(['encode', f, '--format=hash'])).out;
    expect(hash.startsWith('#preset=')).toBe(true);
    expect(core.parsePreset(hash)).toMatchObject({ scene: 'topo_waves', scale: 1.2, autoPause: false });
    expect(JSON.parse((await cli(['encode', f, '-f', 'json'])).out)).toMatchObject({ cellSize: 10 });
    const compact = await cli(['encode', f, '--compact', '-f', 'html']);
    expect(compact.out).toContain('preset="');
    expect(compact.err).not.toContain('has no attribute');
    expect((await cli(['encode', f, '--compact', '-f', 'react'])).out).toMatch(/^<GlyphPlayer preset="[^"]+" \/>$/);
  });

  it('round-trips a preset link through decode', async () => {
    const link = `https://x.io/studio/${toHash(core.parsePreset(project))}`;
    const r = await cli(['decode', link]);
    expect(r.code).toBe(0);
    expect(JSON.parse(r.out)).toMatchObject({ scene: 'topo_waves', renderStyle: 'halftone' });
  });

  it('escapes attribute values', async () => {
    const r = await cli(['encode', JSON.stringify({ kineticText: 'a"b<c&d' })]);
    expect(r.out).toContain('kinetic-text="a&quot;b&lt;c&amp;d"');
  });

  it('keeps the natural scenes and the text reveal of a Studio config (TD-061, TD-063)', async () => {
    const cfg = { scene: 'fire_embers', kineticText: 'HI', kineticReveal: 'typewriter', kineticRevealDuration: 3, kineticRevealSeed: 4, kineticRevealLoop: true };
    const r = await cli(['encode', JSON.stringify(cfg)]);
    expect(r.out).toContain('scene="fire_embers"');
    expect(r.out).toContain('kinetic-reveal="typewriter"');
    expect(r.out).toContain('kinetic-reveal-duration="3"');
    expect(r.out).toContain('kinetic-reveal-loop="true"');
    expect(JSON.parse((await cli(['decode', JSON.stringify(cfg)])).out)).toMatchObject({ scene: 'fire_embers', kineticReveal: 'typewriter', kineticRevealSeed: 4 });
  });

  it('fails clearly on bad usage', async () => {
    expect((await cli([])).code).toBe(1);
    expect((await cli(['--help'])).code).toBe(0);
    expect((await cli(['--help'])).out).toContain('Usage');
    expect((await cli(['nope'])).code).toBe(1);
    expect((await cli(['encode'])).err).toContain('Missing input');
    expect((await cli(['encode', 'x', '--format', 'pdf'])).err).toContain('Unknown --format');
    expect((await cli(['encode', 'a', 'b'])).err).toContain('Unexpected argument');
    const bad = await cli(['encode', 'garbage']);
    expect(bad.code).toBe(2);
    expect(bad.err).toContain('could not read a preset');
  });

  it('reads the active scene of a multi-scene v7 file and says so (TD-068 item 3)', async () => {
    const fs = (await dynamicImport('node:fs')) as { writeFileSync(p: string, d: string): void };
    const v7 = {
      format: 'glyphart-multiscene',
      version: '7.0',
      activeScene: 1,
      scenes: [
        { id: 'a', name: 'A', config: { scene: 'ribbons' } },
        { id: 'b', name: 'B', config: { scene: 'topo_waves', cellSize: 12 } },
      ],
    };
    const f = file.replace('project.glyph', 'multi.glyph');
    fs.writeFileSync(f, JSON.stringify(v7));
    const r = await cli(['encode', f]);
    expect(r.code).toBe(0);
    expect(r.out).toContain('scene="topo_waves"');
    expect(r.out).toContain('cell-size="12"');
    expect(r.err).toContain('multi-scene project (2 scenes)');
    expect(r.err).toContain('Export scene … as .glyph');
    expect((await cli(['decode', f])).out).toContain('"topo_waves"');
  });

  it('warns on stderr for GPU-only render styles without changing output or exit code', async () => {
    const fs = (await dynamicImport('node:fs')) as { writeFileSync(p: string, d: string): void };
    const write = (name: string, data: unknown): string => {
      const f = file.replace('project.glyph', name);
      fs.writeFileSync(f, JSON.stringify(data));
      return f;
    };
    const v5 = write('gpu-style.glyph', { format: 'glyphart-project', version: '5.0', config: { scene: 'ribbons', renderStyle: 'crt_vhs' } });
    const r = await cli(['encode', v5]);
    expect(r.code).toBe(0);
    expect(r.out).toContain('scene="ribbons"');
    expect(r.err).toContain('render style "crt_vhs" is GPU-only');
    const ok = write('cpu-style.glyph', { format: 'glyphart-project', version: '5.0', config: { scene: 'ribbons', renderStyle: 'halftone' } });
    expect((await cli(['encode', ok])).err).not.toContain('GPU-only');
    const v7 = write('gpu-multi.glyph', {
      format: 'glyphart-multiscene',
      version: '7.0',
      activeScene: 0,
      scenes: [{ id: 'a', name: 'A', config: { scene: 'ribbons', renderStyle: 'edge' } }],
    });
    const m = await cli(['encode', v7]);
    expect(m.code).toBe(0);
    expect(m.err).toContain('render style "edge" is GPU-only');
  });
});
