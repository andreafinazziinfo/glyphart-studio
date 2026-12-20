import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../data/presets';
import { TEMPLATES } from '../data/templates';
import { extractRawConfig, findDiscardedFields, MAX_REPORTED_FIELDS } from '../utils/importReport';
import { mergeStudioConfig, parseGlyphProject } from '../utils/projectCodec';
import { makeConfig } from './helpers/fixtures';

describe('findDiscardedFields (TD-049 d)', () => {
  it('reports nothing for the default config and for every built-in template', () => {
    expect(findDiscardedFields(DEFAULT_CONFIG).count).toBe(0);
    for (const tpl of TEMPLATES) expect(findDiscardedFields(tpl.config), tpl.id).toEqual({ count: 0, names: [] });
  });

  it('lists unknown keys and invalid values (out-of-enum, wrong type)', () => {
    const r = findDiscardedFields({ scene: 'not_a_scene', cellSize: 'big', mystery: 1, bloom: 0.5 });
    expect(r.names.sort()).toEqual(['cellSize', 'mystery', 'scene']);
    expect(r.count).toBe(3);
  });

  it('does not count clamped numbers (they are kept) nor the file metadata keys', () => {
    expect(findDiscardedFields({ bloom: 99, name: 'x', format: 'f', version: 3, savedAt: 1 }).count).toBe(0);
  });

  it('reports nested keys and dropped layers', () => {
    const r = findDiscardedFields({
      pose: { preset: 'nope', unknownJoint: 1 },
      customShader: { enabled: true, code: 'x'.repeat(5), uniforms: { good: 1, 'bad name!': 2 } },
      layers: [{ nonsense: true }],
    });
    expect(r.names).toContain('pose.preset');
    expect(r.names).toContain('pose.unknownJoint');
    expect(r.names).toContain('customShader.uniforms.bad?name?');
    expect(r.names).toContain('layers-dropped-1');
  });

  it('caps the names shown but counts all, and neutralises hostile field names', () => {
    const hostile: Record<string, unknown> = {};
    for (let i = 0; i < 20; i++) hostile[`k${i}`] = 1;
    hostile['<img src=x onerror=alert(1)>'] = 1;
    const r = findDiscardedFields(hostile);
    expect(r.count).toBe(21);
    expect(r.names).toHaveLength(MAX_REPORTED_FIELDS);
    expect(r.names.every((n) => /^[\w.?-]+$/.test(n))).toBe(true);
  });

  it('is report-only: mergeStudioConfig output is the same with or without calling it', () => {
    const raw = { scene: 'bogus', bloom: 0.4, extra: 1 };
    const before = JSON.stringify(mergeStudioConfig(raw as never));
    findDiscardedFields(raw);
    expect(JSON.stringify(mergeStudioConfig(raw as never))).toBe(before);
    expect(mergeStudioConfig(raw as never).scene).toBe(DEFAULT_CONFIG.scene);
  });

  it('round-trips an exported project without reporting anything', () => {
    const json = JSON.stringify({ format: 'glyphart-project', version: 1, name: 'p', config: makeConfig({ bloom: 0.3 }) });
    expect(findDiscardedFields(extractRawConfig(json)).count).toBe(0);
  });

  it('extractRawConfig reads a .glyph config, a legacy config, and rejects junk', () => {
    expect(extractRawConfig('{"format":"glyphart-project","config":{"scene":"x"}}')).toEqual({ scene: 'x' });
    expect(extractRawConfig('{"scene":"x"}')).toEqual({ scene: 'x' });
    expect(extractRawConfig('not json')).toBeNull();
    expect(extractRawConfig('[1]')).toBeNull();
    expect(parseGlyphProject('{"scene":"x"}').ok).toBe(true);
  });
});
