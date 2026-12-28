// @vitest-environment node
// TD-068 item 3: `glyphart render` reads the open scene of a multi-scene `.glyph` v7 and says what it left out.
import { describe, expect, it } from 'vitest';

const dynamicImport = <T>(spec: string): Promise<T> => import(/* @vite-ignore */ spec) as Promise<T>;

interface Normalized {
  valid: boolean;
  format: string;
  warnings: string[];
  config: { scene: string; cellSize: number };
  summary: { name: string; scene: string };
}
type Mod = { normalizeGlyphProject: (raw: string, fallback?: string) => Normalized };

const v7 = (over: Record<string, unknown> = {}) =>
  JSON.stringify({
    format: 'glyphart-multiscene',
    version: '7.0',
    name: 'Show\u001b[2J',
    activeScene: 1,
    scenes: [
      { id: 'a', name: 'First', config: { scene: 'ribbons', cellSize: 9 } },
      { id: 'b', name: 'Second\u001b[31m', config: { scene: 'topo_waves', cellSize: 12 } },
    ],
    ...over,
  });

describe('cli-render: multi-scene v7', () => {
  it('renders the active scene as a v5 project and warns about the rest', async () => {
    const { normalizeGlyphProject } = await dynamicImport<Mod>('../../packages/mcp-bridge/cli-render.mjs');
    const n = normalizeGlyphProject(v7());
    expect(n.valid).toBe(true);
    expect(n.format).toBe('glyphart-project');
    expect(n.config.scene).toBe('topo_waves');
    expect(n.config.cellSize).toBe(12);
    expect(n.summary.name).toBe('Show[2J');
    expect(n.warnings).toHaveLength(1);
    expect(n.warnings[0]).toContain('Multi-scene project (2 scenes)');
    expect(n.warnings[0]).toContain('"Second[31m"');
    expect(n.warnings[0]).toContain('Export scene … as .glyph');
    // eslint-disable-next-line no-control-regex
    expect(n.warnings[0]).not.toMatch(/[\u0000-\u001f]/);
  });

  it('falls back to the first scene for a bad activeScene and fails clearly without scenes', async () => {
    const { normalizeGlyphProject } = await dynamicImport<Mod>('../../packages/mcp-bridge/cli-render.mjs');
    for (const activeScene of [undefined, -1, 7, 1.5, '1']) {
      expect(normalizeGlyphProject(v7({ activeScene })).config.scene).toBe('ribbons');
    }
    expect(() => normalizeGlyphProject(v7({ scenes: [] }))).toThrow(/no scenes/);
    expect(() => normalizeGlyphProject(v7({ scenes: ['x', null] }))).toThrow(/no scenes/);
    expect(() => normalizeGlyphProject(v7({ scenes: 'nope' }))).toThrow(/no scenes/);
  });

  it('an unknown scene id in the active scene is still an explicit error', async () => {
    const { normalizeGlyphProject } = await dynamicImport<Mod>('../../packages/mcp-bridge/cli-render.mjs');
    expect(() => normalizeGlyphProject(v7({ scenes: [{ config: { scene: 'nope' } }], activeScene: 0 }))).toThrow(/Unknown scene/);
  });
});
