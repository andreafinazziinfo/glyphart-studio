import { describe, expect, it } from 'vitest';
// @ts-expect-error -- plain ESM module without type declarations
import { normalizeGlyphProject, renderAnsiPreview } from '../../packages/mcp-bridge/cli-render.mjs';
// @ts-expect-error -- plain ESM module without type declarations
import { RENDER_STYLES } from '../../packages/mcp-bridge/constants.mjs';
import { SCENE_IDS, RENDER_STYLE_IDS } from '../utils/configValidation';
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

/** TD-065: render style catalogs must not drift from the Studio enum (RenderStyleId). */
describe('render style parity between Studio, MCP and CLI', () => {
  const studio = [...RENDER_STYLE_IDS].sort();
  const catalog = (RENDER_STYLES as { id: string; cpuExact: boolean; cpuRamp: string }[]);

  it('shared catalog (constants.mjs) lists exactly the Studio styles, once each', () => {
    const ids = catalog.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort()).toEqual(studio);
  });

  it('MCP server uses the shared catalog (no local style list left)', () => {
    expect(serverSrc).toMatch(/RENDER_STYLES[^;]*from '\.\/constants\.mjs'/);
    expect(serverSrc).not.toMatch(/const RENDER_STYLES = \[/);
  });

  it('CLI normalizer accepts every Studio style; GPU-only ones warn explicitly', () => {
    for (const s of catalog) {
      const n = normalizeGlyphProject(JSON.stringify({ scene: 'ribbons', renderStyle: s.id }));
      expect(n.config.renderStyle).toBe(s.id);
      if (s.cpuExact) expect(n.warnings).toEqual([]);
      else expect(n.warnings.join(' ')).toMatch(new RegExp(`"${s.id}" is a GPU look`));
    }
  });

  it('CLI normalizer still defaults an unknown style to ascii with a warning', () => {
    const n = normalizeGlyphProject(JSON.stringify({ scene: 'ribbons', renderStyle: 'nope' }));
    expect(n.config.renderStyle).toBe('ascii');
    expect(n.warnings.join(' ')).toMatch(/Unknown renderStyle "nope"/);
  });

  it('CLI ANSI renderer draws every Studio style with a non-empty ramp, without throwing', () => {
    for (const s of catalog) {
      expect(s.cpuRamp.length).toBeGreaterThan(1);
      const n = normalizeGlyphProject(JSON.stringify({ scene: 'ribbons', renderStyle: s.id }));
      expect(String(renderAnsiPreview(n, { cols: 20, rows: 8 })).length).toBeGreaterThan(0);
    }
  });

  it('AI guide lists every Studio style', () => {
    for (const id of studio) expect(aiGuide, `${id} missing`).toMatch(new RegExp(`[\x27\x60]${id}[\x27\x60]`));
  });
});
