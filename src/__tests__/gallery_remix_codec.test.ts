import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../data/presets';
import { GLYPH_FORMAT, GLYPH_PROJECT_VERSION, LEGACY_GLYPH_FORMAT, type GlyphProjectFile } from '../types/project';
import { normalizeRemixOf, parseGlyphProject, sanitizeDisplayName, serializeGlyphProject } from '../utils/projectCodec';

function baseProject(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    format: GLYPH_FORMAT,
    version: GLYPH_PROJECT_VERSION,
    name: 'Old file',
    savedAt: 1,
    config: DEFAULT_CONFIG,
    timeline: { duration: 8, keyframes: [] },
    sceneObjects: [],
    paint: null,
    nodeGraph: null,
    ...extra,
  };
}

describe('.glyph remixOf (backward-compatible extension, ADR-005)', () => {
  it('files written before the gallery (no remixOf) still load, without the field', () => {
    const res = parseGlyphProject(JSON.stringify(baseProject()));
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.project.remixOf).toBeUndefined();
    expect('remixOf' in res.project).toBe(false);
    expect(res.project.version).toBe('5.0');
  });

  it('legacy glyphforge-project files and bare StudioConfig presets still load', () => {
    const legacy = parseGlyphProject(JSON.stringify(baseProject({ format: LEGACY_GLYPH_FORMAT })));
    expect(legacy.ok && legacy.project.format).toBe(GLYPH_FORMAT);
    const bare = parseGlyphProject(JSON.stringify({ scene: 'plasma', colors: ['#111111', '#222222', '#333333', '#444444'] }));
    expect(bare.ok && bare.isLegacyConfig).toBe(true);
    expect(bare.ok && bare.project.remixOf).toBeUndefined();
  });

  it('round-trips a valid attribution through serialize / parse', () => {
    const project = { ...(baseProject() as unknown as GlyphProjectFile), remixOf: { source: 'gallery' as const, id: 'abc-123', name: 'Original' } };
    const res = parseGlyphProject(serializeGlyphProject(project));
    expect(res.ok && res.project.remixOf).toEqual({ source: 'gallery', id: 'abc-123', name: 'Original' });
  });

  it('drops malformed attributions instead of failing the import', () => {
    for (const bad of [null, 'x', 42, [], { source: 'evil', name: 'x' }, { source: 'gallery' }, { source: 'gallery', name: 5 }]) {
      const res = parseGlyphProject(JSON.stringify(baseProject({ remixOf: bad })));
      expect(res.ok).toBe(true);
      expect(res.ok && res.project.remixOf).toBeUndefined();
    }
  });

  it('sanitizes name and id of an untrusted attribution (no markup, capped length)', () => {
    const out = normalizeRemixOf({ source: 'template', id: 'a b<script>/../x', name: `<img src=x onerror=alert(1)>${'n'.repeat(500)}\u0000\u0007` });
    expect(out).toBeDefined();
    expect(out?.id).toBe('abscript..x');
    expect(out?.name).not.toMatch(/[<>]/);
    expect([...(out?.name ?? '')].every((c) => c.charCodeAt(0) >= 32)).toBe(true);
    expect(out?.name.length).toBeLessThanOrEqual(80);
    expect(normalizeRemixOf({ source: 'file', name: '<>' })?.name).toBe('Senza titolo');
  });

  it('sanitizeDisplayName collapses whitespace and falls back when empty', () => {
    expect(sanitizeDisplayName('  a \n\t  b  ', 20, 'x')).toBe('a b');
    expect(sanitizeDisplayName('   ', 20, 'fallback')).toBe('fallback');
  });
});
