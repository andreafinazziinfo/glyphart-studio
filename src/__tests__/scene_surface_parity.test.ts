import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
// @ts-expect-error -- plain ESM module without type declarations
import { normalizeGlyphProject } from '../../packages/mcp-bridge/cli-render.mjs';
import { SCENE_IDS } from '../utils/configValidation';

const read = (rel: string) => readFileSync(new URL(rel, import.meta.url), 'utf8');

/** Public/AI surfaces must list exactly the scene ids the Studio accepts (ADR-020 follow-up). */
describe('scene id parity between Studio and public surfaces', () => {
  const studio = [...SCENE_IDS].sort();

  it('MCP server catalog (list_scenes) lists every Studio scene', () => {
    const src = read('../../packages/mcp-bridge/server.mjs');
    const block = src.slice(src.indexOf('const SCENES = ['), src.indexOf('const RENDER_STYLES'));
    const ids = [...block.matchAll(/^\s{4}id: '([a-z0-9_]+)'/gm)].map((m) => m[1]).sort();
    expect(ids).toEqual(studio);
  });

  it.each([
    ['docs/AI_AGENT_GUIDE.md', '../../docs/AI_AGENT_GUIDE.md'],
    ['docs/AUTOMATION_API.md', '../../docs/AUTOMATION_API.md'],
    ['docs/USER_MANUAL.md', '../../docs/USER_MANUAL.md'],
    ['docs/USER_MANUAL.en.md', '../../docs/USER_MANUAL.en.md'],
  ])('%s mentions every Studio scene', (_name, rel) => {
    const text = read(rel);
    for (const id of studio) expect(text, `${id} missing`).toMatch(new RegExp(`[\x27\x60]${id}[\x27\x60]`));
  });

  it('CLI normalizer accepts every Studio scene unchanged', () => {
    for (const id of studio) {
      const n = normalizeGlyphProject(JSON.stringify({ scene: id }));
      expect(n.config.scene).toBe(id);
      expect(n.warnings).toEqual([]);
    }
  });

  it('CLI normalizer rejects an unknown scene explicitly (no silent humanoid_3d fallback)', () => {
    expect(() => normalizeGlyphProject(JSON.stringify({ scene: 'lava_lamp' }))).toThrow(/Unknown scene "lava_lamp"/);
  });

  it('CLI normalizer still defaults a missing scene and warns about an unknown layer scene', () => {
    expect(normalizeGlyphProject(JSON.stringify({ colors: [] , cellSize: 8 })).config.scene).toBe('humanoid_3d');
    const n = normalizeGlyphProject(JSON.stringify({ scene: 'ribbons', layers: [{ scene: 'nope' }] }));
    expect(n.warnings.join(' ')).toMatch(/Unknown scene "nope" in layer 1/);
  });
});
