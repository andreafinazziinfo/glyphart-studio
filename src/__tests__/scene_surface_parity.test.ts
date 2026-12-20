import { describe, expect, it } from 'vitest';
// @ts-expect-error -- plain ESM module without type declarations
import { normalizeGlyphProject } from '../../packages/mcp-bridge/cli-render.mjs';
import { SCENE_IDS } from '../utils/configValidation';
import serverSrc from '../../packages/mcp-bridge/server.mjs?raw';
import aiGuide from '../../docs/AI_AGENT_GUIDE.md?raw';
import automationApi from '../../docs/AUTOMATION_API.md?raw';
import manualIt from '../../docs/USER_MANUAL.md?raw';
import manualEn from '../../docs/USER_MANUAL.en.md?raw';

/** Public/AI surfaces must list exactly the scene ids the Studio accepts (ADR-020 follow-up). */
describe('scene id parity between Studio and public surfaces', () => {
  const studio = [...SCENE_IDS].sort();

  it('MCP server catalog (list_scenes) lists every Studio scene', () => {
    const src = serverSrc;
    const block = src.slice(src.indexOf('const SCENES = ['), src.indexOf('const RENDER_STYLES'));
    const ids = [...block.matchAll(/^\s{4}id: '([a-z0-9_]+)'/gm)].map((m) => m[1]).sort();
    expect(ids).toEqual(studio);
  });

  it.each([
    ['docs/AI_AGENT_GUIDE.md', aiGuide],
    ['docs/AUTOMATION_API.md', automationApi],
    ['docs/USER_MANUAL.md', manualIt],
    ['docs/USER_MANUAL.en.md', manualEn],
  ])('%s mentions every Studio scene', (_name, text) => {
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
