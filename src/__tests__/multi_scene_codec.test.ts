/**
 * `.glyph` v7 multi-scene projects (ADR-027, Piano v10 F4): pure modules only (codec, migration,
 * project variables, sequence). Untrusted input: hostile values must be rejected or repaired, never thrown.
 */
import { describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../data/presets';
import {
  GLYPH_FORMAT,
  GLYPH_MULTI_FORMAT,
  type GlyphMultiSceneProjectFile,
  type GlyphProjectFile,
  type ProjectVariable,
} from '../types/project';
import { LIMITS } from '../utils/configValidation';
import {
  isMultiSceneProject,
  migrateToMultiScene,
  MULTI_SCENE_LIMITS,
  normalizeTransition,
  parseGlyphDocument,
  sceneToSingleProject,
  toSavableProject,
} from '../utils/multiSceneCodec';
import { mergeStudioConfig, parseGlyphProject, serializeGlyphProject } from '../utils/projectCodec';
import {
  applyBindings,
  bindingsPatch,
  normalizeBindings,
  normalizeVariables,
  resolveVariables,
  sanitizeVariableName,
  VARIABLE_LIMITS,
} from '../utils/projectVariables';
import { buildSequence, sampleSequence, sequenceDuration } from '../utils/sceneSequence';

function kf(id: string, time: number) {
  return { id, time, easing: 'linear', label: id, values: { speed: 1, colors: ['#000000', '#ff0000', '#00ff00', '#ffffff'] } };
}

function v5(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    format: 'glyphart-project',
    version: '5.0',
    name: 'Single',
    savedAt: 1_700_000_000_000,
    config: { scene: 'sdf_torus', bloom: 0.9, kineticText: 'ONE' },
    timeline: { duration: 6, keyframes: [kf('k1', 0), kf('k2', 3)] },
    sceneObjects: [{ id: 'o1', name: 'Torus', kind: 'torus', position: [0, 0, 0] }],
    paint: null,
    nodeGraph: null,
    ...extra,
  };
}

function scene(id: string, config: Record<string, unknown>, extra: Record<string, unknown> = {}) {
  return {
    id,
    name: `Name ${id}`,
    config,
    timeline: { duration: 4, keyframes: [kf(`${id}-k`, 1)] },
    sceneObjects: [],
    bindings: {},
    transition: { kind: 'cut', duration: 0 },
    ...extra,
  };
}

function v7(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    format: GLYPH_MULTI_FORMAT,
    version: '7.0',
    name: 'Multi',
    savedAt: 1_700_000_000_000,
    activeScene: 1,
    variables: [
      { name: 'accent', type: 'color', value: '#ff00aa' },
      { name: 'glowAmount', type: 'number', value: 1.5 },
      { name: 'title', type: 'text', value: 'HELLO' },
    ],
    scenes: [
      scene('a', { scene: 'sdf_torus' }, { bindings: { 'colors.1': 'accent', bloom: 'glowAmount' }, transition: { kind: 'fade', duration: 1 } }),
      scene('b', { scene: 'fluid_swirl', kineticText: 'B' }, { bindings: { kineticText: 'title' } }),
    ],
    paint: null,
    nodeGraph: null,
    ...extra,
  };
}

function parseMulti(raw: unknown): GlyphMultiSceneProjectFile {
  const res = parseGlyphDocument(JSON.stringify(raw));
  if (!res.ok || res.kind !== 'multi') throw new Error(`expected a multi-scene result: ${JSON.stringify(res)}`);
  return res.project;
}

describe('parseGlyphDocument: v5 and legacy inputs are delegated unchanged', () => {
  const inputs: Record<string, string> = {
    v5: JSON.stringify(v5()),
    legacyFormat: JSON.stringify({ ...v5(), format: 'glyphforge-project', version: '4.0' }),
    bareConfig: JSON.stringify({ scene: 'topo_waves', colors: ['#000000', '#111111', '#222222', '#333333'] }),
    invalidJson: '{not json',
    jsonArray: '[1,2,3]',
    unknown: JSON.stringify({ hello: 'world' }),
    empty: '  ',
    // Mentions the v7 magic only inside a value: still a v5 project.
    v5MentioningMagic: JSON.stringify(v5({ name: GLYPH_MULTI_FORMAT })),
  };
  for (const [label, raw] of Object.entries(inputs)) {
    it(`"${label}" gives the same result as parseGlyphProject`, () => {
      const single = parseGlyphProject(raw);
      const doc = parseGlyphDocument(raw);
      if (!single.ok) {
        expect(doc).toEqual(single);
        return;
      }
      expect(doc.ok && doc.kind).toBe('single');
      const { savedAt: a, ...restDoc } = (doc as { project: GlyphProjectFile }).project;
      const { savedAt: b, ...restSingle } = single.project;
      expect(restDoc).toEqual(restSingle);
      expect(typeof a).toBe('number');
      expect(typeof b).toBe('number');
    });
  }

  it('rejects a text over the size limit before parsing it', () => {
    const res = parseGlyphDocument(`"${GLYPH_MULTI_FORMAT}"${' '.repeat(LIMITS.MAX_GLYPH_BYTES)}`);
    expect(res.ok).toBe(false);
  });
});

describe('parseGlyphDocument: v7', () => {
  it('reads scenes, variables, bindings and transitions through the v5 validators', () => {
    const p = parseMulti(v7());
    expect(p.format).toBe(GLYPH_MULTI_FORMAT);
    expect(p.version).toBe('7.0');
    expect(p.activeScene).toBe(1);
    expect(p.scenes.map((s) => s.id)).toEqual(['a', 'b']);
    expect(p.scenes[0].config).toEqual(mergeStudioConfig({ scene: 'sdf_torus' }));
    expect(p.scenes[0].bindings).toEqual({ 'colors.1': 'accent', bloom: 'glowAmount' });
    expect(p.scenes[0].transition).toEqual({ kind: 'fade', duration: 1 });
    expect(p.scenes[1].timeline.keyframes.map((k) => k.id)).toEqual(['b-k']);
    expect(p.variables.map((v) => v.name)).toEqual(['accent', 'glowAmount', 'title']);
  });

  it('fails with a clear message on a newer major version, without touching anything', () => {
    const res = parseGlyphDocument(JSON.stringify(v7({ version: '8.0' })));
    expect(res).toEqual({ ok: false, error: expect.stringContaining('v8.0') });
  });

  it('fails on a missing or malformed version and on a project without valid scenes', () => {
    expect(parseGlyphDocument(JSON.stringify(v7({ version: 7 }))).ok).toBe(false);
    expect(parseGlyphDocument(JSON.stringify(v7({ version: '7' }))).ok).toBe(false);
    const none = parseGlyphDocument(JSON.stringify(v7({ scenes: ['x', 1, null] })));
    expect(none).toEqual({ ok: false, error: expect.stringContaining('scene') });
    expect(parseGlyphDocument(JSON.stringify(v7({ scenes: 'nope' }))).ok).toBe(false);
  });

  it('a v7 file carries nothing that a pre-v7 reader would open partially (contract for old Studio, mcp-bridge, cli-render)', () => {
    // Pre-v7 readers accept `format: glyphart-project|glyphforge-project` or a bare config with one of
    // these keys at the top level; anything else is "unknown format" and nothing is applied.
    const saved = JSON.parse(serializeGlyphProject(parseMulti(v7()))) as Record<string, unknown>;
    expect(['glyphart-project', 'glyphforge-project']).not.toContain(saved.format);
    for (const key of ['scene', 'colors', 'cellSize', 'renderStyle', 'config', 'timeline', 'sceneObjects']) {
      expect(saved).not.toHaveProperty(key);
    }
  });

  it('a v7 file is not a v5 project: parseGlyphProject (gallery, community) refuses it clearly', () => {
    const res = parseGlyphProject(JSON.stringify(v7()));
    expect(res).toEqual({ ok: false, error: expect.stringContaining('v7') });
  });

  it('repairs hostile scenes: bounded count, unique ids, clamped transitions, sanitized config', () => {
    const many = Array.from({ length: 50 }, (_, i) => scene(i % 2 ? 'dup' : `s${i}`, { bloom: 1e9, scene: 'nope' }));
    const p = parseMulti(
      v7({
        activeScene: 999,
        name: '\u0000evil'.repeat(100),
        scenes: [...many, ...Array.from({ length: 2000 }, () => 'junk')],
      })
    );
    expect(p.scenes).toHaveLength(MULTI_SCENE_LIMITS.MAX_SCENES);
    expect(new Set(p.scenes.map((s) => s.id)).size).toBe(p.scenes.length);
    expect(p.activeScene).toBe(MULTI_SCENE_LIMITS.MAX_SCENES - 1);
    expect(p.scenes[0].config.bloom).toBe(2);
    expect(p.scenes[0].config.scene).toBe(DEFAULT_CONFIG.scene);
    expect(p.name).not.toContain('\u0000');
    expect(p.name.length).toBeLessThanOrEqual(120);
    expect(normalizeTransition({ kind: 'fade', duration: 1e9 })).toEqual({ kind: 'fade', duration: 10 });
    expect(normalizeTransition({ kind: 'wipe', duration: 1 })).toEqual({ kind: 'fade', duration: 1 });
    expect(normalizeTransition({ kind: 'fade', duration: Number.NaN })).toEqual({ kind: 'fade', duration: 0 });
  });

  it('does not let a scene id or name inject anything and never pollutes prototypes', () => {
    const raw = JSON.parse(
      `{"format":"${GLYPH_MULTI_FORMAT}","version":"7.0","scenes":[{"__proto__":{"polluted":true},"id":"<img>","name":"  <b>x</b>\\u2028 ","config":{},"bindings":{"__proto__":"accent","constructor":"accent"}}],"variables":[{"name":"__proto__","type":"number","value":1}]}`
    ) as Record<string, unknown>;
    const p = parseMulti(raw);
    expect(p.scenes[0].id).toMatch(/^scene_/);
    expect(p.scenes[0].bindings).toEqual({});
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(p.variables.map((v) => v.name)).toEqual(['__proto__']);
  });
});

describe('migration and round trip', () => {
  it('v5 -> v7: the only scene keeps config, timeline and 3D objects', () => {
    const single = parseGlyphProject(JSON.stringify(v5()));
    if (!single.ok) throw new Error('fixture');
    const multi = migrateToMultiScene(single.project, 'scene_1');
    expect(multi.scenes).toHaveLength(1);
    expect(multi.scenes[0]).toMatchObject({
      id: 'scene_1',
      config: single.project.config,
      timeline: single.project.timeline,
      sceneObjects: single.project.sceneObjects,
      bindings: {},
      transition: { kind: 'cut', duration: 0 },
    });
    expect(multi.variables).toEqual([]);
  });

  it('v6 -> v7 -> v7 is stable (serialize, parse, serialize gives the same text)', () => {
    const single = parseGlyphProject(JSON.stringify(v5({ remixOf: { source: 'gallery', id: 'w1', name: 'Orig' } })));
    if (!single.ok) throw new Error('fixture');
    const first = serializeGlyphProject(migrateToMultiScene(single.project, 'scene_1'));
    const second = serializeGlyphProject(parseMulti(JSON.parse(first)));
    expect(second).toBe(first);
    const third = serializeGlyphProject(parseMulti(JSON.parse(second)));
    expect(third).toBe(second);
  });

  it('a full v7 project with variables round-trips unchanged', () => {
    const first = serializeGlyphProject(parseMulti(v7()));
    expect(serializeGlyphProject(parseMulti(JSON.parse(first)))).toBe(first);
  });

  it('back to v5: one scene without variables saves as a v5 file identical to the original', () => {
    const single = parseGlyphProject(JSON.stringify(v5()));
    if (!single.ok) throw new Error('fixture');
    const saved = toSavableProject(migrateToMultiScene(single.project));
    expect(saved).toEqual(single.project);
    expect(isMultiSceneProject(saved)).toBe(false);
  });

  it('two scenes or a variable keep v7', () => {
    const p = parseMulti(v7());
    expect(isMultiSceneProject(toSavableProject(p))).toBe(true);
    const oneSceneWithVar = { ...p, scenes: [p.scenes[0]] };
    expect(isMultiSceneProject(toSavableProject(oneSceneWithVar))).toBe(true);
  });

  it('publishing one scene gives a v5 project with the variables applied', () => {
    const p = parseMulti(v7());
    const a = sceneToSingleProject(p, 0);
    expect(a.format).toBe(GLYPH_FORMAT);
    expect(a.version).toBe('5.0');
    expect(a.name).toBe('Multi - Name a');
    expect(a.config.colors[1]).toBe('#ff00aa');
    expect(a.config.bloom).toBe(1.5);
    const b = sceneToSingleProject(p, 1);
    expect(b.config.kineticText).toBe('HELLO');
    expect(b.timeline.keyframes.map((k) => k.id)).toEqual(['b-k']);
    // The published file is a valid v5 project.
    const reparsed = parseGlyphProject(serializeGlyphProject(b));
    expect(reparsed.ok && reparsed.project.config.kineticText).toBe('HELLO');
  });
});

describe('project variables', () => {
  it('validates names', () => {
    expect(sanitizeVariableName('accent_2')).toBe('accent_2');
    expect(sanitizeVariableName(' padded ')).toBe('padded');
    for (const bad of ['2x', 'a-b', '', 'x'.repeat(33), 'with space', '<x>', 42, null]) {
      expect(sanitizeVariableName(bad)).toBeNull();
    }
  });

  it('drops invalid and duplicate entries and caps the list', () => {
    const { variables, issues } = normalizeVariables([
      { name: 'n', type: 'number', value: 1e12 },
      { name: 'n', type: 'number', value: 2 },
      { name: 'c', type: 'color', value: 'javascript:alert(1)' },
      { name: 't', type: 'text', value: `a\u0000${'b'.repeat(500)}` },
      { name: 'x', type: 'bool', value: true },
      'junk',
      { name: 'r', type: 'number', value: { ref: 'n' } },
      { name: 'bad', type: 'number', value: { ref: '1nope' } },
    ]);
    expect(variables.map((v) => v.name)).toEqual(['n', 't', 'r']);
    expect(variables[0].value).toBe(VARIABLE_LIMITS.MAX_ABS_NUMBER);
    expect(String(variables[1].value)).not.toContain('\u0000');
    expect(String(variables[1].value).length).toBe(VARIABLE_LIMITS.MAX_TEXT_CHARS);
    expect(issues.map((i) => i.reason)).toEqual(['duplicate', 'invalid', 'invalid', 'invalid', 'invalid']);
    const many = normalizeVariables(Array.from({ length: 5000 }, (_, i) => ({ name: `v${i}`, type: 'number', value: i })));
    expect(many.variables).toHaveLength(VARIABLE_LIMITS.MAX_VARIABLES);
    expect(normalizeVariables('nope')).toEqual({ variables: [], issues: [] });
  });

  it('resolves reference chains', () => {
    const vars: ProjectVariable[] = [
      { name: 'a', type: 'number', value: { ref: 'b' } },
      { name: 'b', type: 'number', value: { ref: 'c' } },
      { name: 'c', type: 'number', value: 3 },
    ];
    const { values, issues } = resolveVariables(vars);
    expect([...values]).toEqual([['a', 3], ['b', 3], ['c', 3]]);
    expect(issues).toEqual([]);
  });

  it('rejects unknown, cyclic, self, type-mismatched and too deep references without throwing', () => {
    const chain: ProjectVariable[] = Array.from({ length: 40 }, (_, i) => ({
      name: `d${i}`,
      type: 'number',
      value: i === 39 ? 1 : { ref: `d${i + 1}` },
    }));
    const vars: ProjectVariable[] = [
      { name: 'unknown', type: 'number', value: { ref: 'missing' } },
      { name: 'x', type: 'number', value: { ref: 'y' } },
      { name: 'y', type: 'number', value: { ref: 'x' } },
      { name: 'self', type: 'text', value: { ref: 'self' } },
      { name: 'col', type: 'color', value: '#fff' },
      { name: 'mismatch', type: 'number', value: { ref: 'col' } },
      { name: 'toUnknown', type: 'number', value: { ref: 'unknown' } },
      ...chain,
    ];
    const { values, issues } = resolveVariables(vars);
    const reasons = Object.fromEntries(issues.map((i) => [i.name, i.reason]));
    expect(reasons).toMatchObject({
      unknown: 'unknown-ref',
      x: 'cycle',
      y: 'cycle',
      self: 'cycle',
      mismatch: 'type-mismatch',
      toUnknown: 'unknown-ref',
      d0: 'cycle',
    });
    expect(values.get('col')).toBe('#fff');
    expect(values.has('x')).toBe(false);
    expect(values.get('d39')).toBe(1);
    expect(values.get(`d${40 - VARIABLE_LIMITS.MAX_REF_DEPTH}`)).toBe(1);
  });

  it('keeps only bindings to known fields and variables of the matching type', () => {
    const vars: ProjectVariable[] = [
      { name: 'n', type: 'number', value: 1 },
      { name: 'c', type: 'color', value: '#123456' },
    ];
    const { bindings, dropped } = normalizeBindings(
      { bloom: 'n', 'colors.2': 'c', kineticText: 'n', 'colors.9': 'c', customShader: 'n', speed: 'ghost', scale: 5 },
      vars
    );
    expect(bindings).toEqual({ bloom: 'n', 'colors.2': 'c' });
    expect(dropped.sort()).toEqual(['colors.9', 'customShader', 'kineticText', 'scale', 'speed']);
    expect(normalizeBindings(null, vars)).toEqual({ bindings: {}, dropped: [] });
  });

  it('applies bindings through the config sanitizer (clamped like any import)', () => {
    const values = new Map<string, number | string>([['big', 1e6], ['col', '#abcdef'], ['txt', 'T']]);
    const patch = bindingsPatch(DEFAULT_CONFIG, { bloom: 'big', 'colors.3': 'col', kineticText: 'txt', speed: 'ghost' }, values);
    expect(patch).toEqual({ bloom: 2, kineticText: 'T', colors: [...DEFAULT_CONFIG.colors.slice(0, 3), '#abcdef'] });
    expect(applyBindings(DEFAULT_CONFIG, {}, values)).toBe(DEFAULT_CONFIG);
    expect(DEFAULT_CONFIG.colors[3]).not.toBe('#abcdef');
  });
});

describe('scene sequence', () => {
  const scenes = [
    { timeline: { duration: 4, keyframes: [] }, transition: { kind: 'fade' as const, duration: 1 } },
    { timeline: { duration: 2, keyframes: [] }, transition: { kind: 'fade' as const, duration: 5 } },
    { timeline: { duration: 3, keyframes: [] }, transition: { kind: 'fade' as const, duration: 2 } },
  ];

  it('lays scenes end to end with clamped fades', () => {
    const seq = buildSequence(scenes);
    expect(seq).toEqual([
      { index: 0, start: 0, end: 4, fadeOut: 1 },
      { index: 1, start: 4, end: 6, fadeOut: 1 },
      { index: 2, start: 6, end: 9, fadeOut: 0 },
    ]);
    expect(sequenceDuration(seq)).toBe(9);
    expect(buildSequence([])).toEqual([]);
  });

  it('samples scene, local time and fade weight; clamps out-of-range times', () => {
    const seq = buildSequence(scenes);
    expect(sampleSequence(seq, 1)).toEqual({ index: 0, localTime: 1, next: null, mix: 0 });
    expect(sampleSequence(seq, 3.5)).toEqual({ index: 0, localTime: 3.5, next: 1, mix: 0.5 });
    expect(sampleSequence(seq, 4)).toEqual({ index: 1, localTime: 0, next: null, mix: 0 });
    expect(sampleSequence(seq, -5)).toEqual({ index: 0, localTime: 0, next: null, mix: 0 });
    expect(sampleSequence(seq, 99)).toEqual({ index: 2, localTime: 3, next: null, mix: 0 });
    expect(sampleSequence(seq, Number.NaN)?.index).toBe(0);
    expect(sampleSequence([], 1)).toBeNull();
  });
});

describe('TD-070 follow-ups: save size guard', () => {
  it('downloadGlyphProject refuses output larger than the import limit and saves nothing', async () => {
    const { downloadGlyphProject } = await import('../utils/projectCodec');
    const created: Blob[] = [];
    const prev = URL.createObjectURL;
    URL.createObjectURL = ((b: Blob) => (created.push(b), 'blob:x')) as typeof URL.createObjectURL;
    try {
      const huge = { format: GLYPH_FORMAT, version: '5.0', junk: 'a'.repeat(LIMITS.MAX_GLYPH_BYTES + 1) } as never;
      const error = downloadGlyphProject(huge, 'x');
      expect(error).toMatch(/16 MB/);
      expect(created).toHaveLength(0);
    } finally {
      URL.createObjectURL = prev;
    }
  });
});
