import { describe, expect, it } from 'vitest';
import {
  normalizeSceneObjects,
  normalizeTimeline,
  parseGlyphProject,
} from '../utils/projectCodec';
import { sampleTimelineAt } from '../hooks/useTimeline';

const HEX = /^#(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;
const NUMERIC_KEYS = [
  'speed', 'intensity', 'scale', 'cellSize', 'bloom', 'trails', 'glitch',
  'rgbSplit', 'kaleidoscope', 'waveWarp', 'orbitYaw', 'orbitPitch',
] as const;
const EASINGS = ['linear', 'easeInOut', 'elastic', 'spring', 'bezier'];

/** Every invariant MultiTrackTimeline / useTimeline rely on. */
function expectFullyValid(timeline: ReturnType<typeof normalizeTimeline>): void {
  expect(Number.isFinite(timeline.duration)).toBe(true);
  expect(timeline.duration).toBeGreaterThan(0);
  expect(timeline.keyframes.length).toBeLessThanOrEqual(2000);
  const ids = new Set<string>();
  let prev = -Infinity;
  for (const kf of timeline.keyframes) {
    expect(typeof kf.id).toBe('string');
    expect(kf.id.length).toBeGreaterThan(0);
    expect(ids.has(kf.id)).toBe(false);
    ids.add(kf.id);
    expect(Number.isFinite(kf.time)).toBe(true);
    expect(kf.time).toBeGreaterThanOrEqual(0);
    expect(kf.time).toBeLessThanOrEqual(timeline.duration);
    expect(kf.time).toBeGreaterThanOrEqual(prev);
    prev = kf.time;
    expect(EASINGS).toContain(kf.easing);
    expect(typeof kf.label).toBe('string');
    if (kf.cubicBezier) {
      expect(kf.cubicBezier).toHaveLength(4);
      expect(kf.cubicBezier.every((n) => Number.isFinite(n))).toBe(true);
    }
    if (kf.trackMask) {
      expect(kf.trackMask.length).toBeGreaterThan(0);
      for (const t of kf.trackMask) expect(['camera', 'motion', 'vfx', 'palette']).toContain(t);
    }
    for (const key of NUMERIC_KEYS) {
      expect(Number.isFinite(kf.values[key])).toBe(true);
    }
    expect(kf.values.colors).toHaveLength(4);
    for (const c of kf.values.colors) expect(c).toMatch(HEX);
  }
}

const goodValues = {
  speed: 1, intensity: 1, scale: 1, cellSize: 8, bloom: 0.5, trails: 0.2, glitch: 0,
  rgbSplit: 0.1, kaleidoscope: 0, waveWarp: 0, orbitYaw: 0, orbitPitch: 0,
  colors: ['#000000', '#ff0000', '#00ff00', '#ffffff'],
};

describe('normalizeTimeline (untrusted input)', () => {
  it('returns an empty default timeline for non-object input', () => {
    for (const raw of [undefined, null, 5, 'x', [], true]) {
      const t = normalizeTimeline(raw);
      expect(t.keyframes).toEqual([]);
      expectFullyValid(t);
    }
  });

  it('keeps a valid keyframe unchanged', () => {
    const t = normalizeTimeline({
      duration: 6,
      keyframes: [{ id: 'k1', time: 1, easing: 'linear', label: 'A', values: goodValues }],
    });
    expect(t.duration).toBe(6);
    expect(t.keyframes).toHaveLength(1);
    expect(t.keyframes[0]).toMatchObject({ id: 'k1', time: 1, easing: 'linear', label: 'A' });
    expect(t.keyframes[0].values).toEqual(goodValues);
  });

  it('fills a missing values.colors (the TD-031 crash) with the default palette', () => {
    const { colors: _omit, ...noColors } = goodValues;
    void _omit;
    const t = normalizeTimeline({ duration: 4, keyframes: [{ id: 'k', time: 1, values: noColors }] });
    expectFullyValid(t);
    expect(t.keyframes).toHaveLength(1);
    expect(t.keyframes[0].values.colors).toHaveLength(4);
  });

  it('repairs partial / malformed colors element by element', () => {
    const t = normalizeTimeline({
      keyframes: [
        { id: 'a', time: 0, values: { ...goodValues, colors: ['#123456'] } },
        { id: 'b', time: 1, values: { ...goodValues, colors: ['#123456', 7, null, 'javascript:alert(1)'] } },
        { id: 'c', time: 2, values: { ...goodValues, colors: 'nope' } },
        { id: 'd', time: 3, values: { ...goodValues, colors: { 0: '#fff' } } },
        { id: 'e', time: 4, values: { ...goodValues, colors: new Array(5000).fill('#fff') } },
      ],
    });
    expectFullyValid(t);
    expect(t.keyframes).toHaveLength(5);
    expect(t.keyframes[0].values.colors[0]).toBe('#123456');
    expect(t.keyframes[1].values.colors[0]).toBe('#123456');
  });

  it('fills missing numeric fields and clamps / replaces invalid ones', () => {
    const t = normalizeTimeline({
      duration: 5,
      keyframes: [
        { id: 'empty', time: 0, values: {} },
        {
          id: 'bad',
          time: 1,
          values: {
            speed: '3', intensity: null, scale: NaN, cellSize: Infinity, bloom: -Infinity,
            trails: [1], glitch: {}, rgbSplit: 1e300, kaleidoscope: -5, waveWarp: 99,
            orbitYaw: 'x', orbitPitch: 1e9,
          },
        },
      ],
    });
    expectFullyValid(t);
    expect(t.keyframes).toHaveLength(2);
    expect(t.keyframes[1].values.rgbSplit).toBeLessThanOrEqual(2);
    expect(t.keyframes[1].values.kaleidoscope).toBeGreaterThanOrEqual(0);
    expect(Math.abs(t.keyframes[1].values.orbitPitch)).toBeLessThanOrEqual(0.85);
  });

  it.each([
    ['missing values', { id: 'a', time: 1 }],
    ['values null', { id: 'a', time: 1, values: null }],
    ['values string', { id: 'a', time: 1, values: 'x' }],
    ['values number', { id: 'a', time: 1, values: 3 }],
    ['values array', { id: 'a', time: 1, values: [goodValues] }],
    ['keyframe is null', null],
    ['keyframe is number', 12],
    ['keyframe is string', 'kf'],
    ['keyframe is array', [{ id: 'a', time: 1, values: goodValues }]],
    ['id missing', { time: 1, values: goodValues }],
    ['id number', { id: 7, time: 1, values: goodValues }],
    ['id empty', { id: '', time: 1, values: goodValues }],
    ['time string', { id: 'a', time: '1', values: goodValues }],
    ['time null', { id: 'a', time: null, values: goodValues }],
    ['time NaN', { id: 'a', time: NaN, values: goodValues }],
    ['time Infinity', { id: 'a', time: Infinity, values: goodValues }],
    ['time -Infinity', { id: 'a', time: -Infinity, values: goodValues }],
  ])('drops the invalid keyframe: %s', (_name, kf) => {
    const t = normalizeTimeline({ duration: 5, keyframes: [kf, { id: 'ok', time: 2, values: goodValues }] });
    expectFullyValid(t);
    expect(t.keyframes.map((k) => k.id)).toEqual(['ok']);
  });

  it('survives keyframes being a non-array', () => {
    for (const keyframes of ['x', 5, null, {}, { length: 3 }]) {
      const t = normalizeTimeline({ duration: 5, keyframes });
      expect(t.keyframes).toEqual([]);
    }
  });

  it('clamps times into [0, duration] and sorts ascending', () => {
    const t = normalizeTimeline({
      duration: 10,
      keyframes: [
        { id: 'late', time: 99, values: goodValues },
        { id: 'neg', time: -4, values: goodValues },
        { id: 'mid', time: 5, values: goodValues },
      ],
    });
    expectFullyValid(t);
    expect(t.keyframes.map((k) => k.id)).toEqual(['neg', 'mid', 'late']);
    expect(t.keyframes[0].time).toBe(0);
    expect(t.keyframes[2].time).toBe(10);
  });

  it('drops duplicate ids and exact duplicate (time, track mask) keyframes', () => {
    const t = normalizeTimeline({
      duration: 10,
      keyframes: [
        { id: 'same', time: 1, values: goodValues },
        { id: 'same', time: 2, values: goodValues },
        { id: 'x1', time: 3, values: goodValues },
        { id: 'x2', time: 3, values: goodValues },
        { id: 'x3', time: 3, trackMask: ['vfx'], values: goodValues },
      ],
    });
    expectFullyValid(t);
    expect(t.keyframes.map((k) => k.id)).toEqual(['same', 'x1', 'x3']);
  });

  it('sanitizes easing, cubicBezier, trackMask and label', () => {
    const t = normalizeTimeline({
      duration: 5,
      keyframes: [
        {
          id: 'a', time: 1, easing: 'nope', cubicBezier: [0, 'x', 1, 1], trackMask: ['evil', 3, null],
          label: 123, values: goodValues,
        },
        {
          id: 'b', time: 2, easing: 'bezier', cubicBezier: [9, -9, 9, 9], trackMask: ['vfx', 'vfx', 'bogus', 'palette'],
          label: '\u0000x'.repeat(500), values: goodValues,
        },
        { id: 'c', time: 3, cubicBezier: new Array(1e5).fill(0.5), trackMask: new Array(1e5).fill('vfx'), values: goodValues },
      ],
    });
    expectFullyValid(t);
    const [a, b, c] = t.keyframes;
    expect(a.easing).toBe('easeInOut');
    expect(a.cubicBezier).toBeUndefined();
    expect(a.trackMask).toBeUndefined();
    expect(b.trackMask).toEqual(['vfx', 'palette']);
    expect(b.cubicBezier![0]).toBeLessThanOrEqual(1);
    expect(b.cubicBezier![0]).toBeGreaterThanOrEqual(0);
    expect(b.label.length).toBeLessThanOrEqual(80);
    expect(b.label).not.toContain('\u0000');
    expect(c.cubicBezier).toBeUndefined();
    expect(c.trackMask).toEqual(['vfx']);
  });

  it('normalizes duration (NaN, negative, huge, string) to a sane positive value', () => {
    for (const duration of [NaN, -3, 0, Infinity, 'abc', null, [], {}]) {
      const t = normalizeTimeline({ duration, keyframes: [] });
      expect(t.duration).toBeGreaterThan(0);
      expect(Number.isFinite(t.duration)).toBe(true);
    }
    expect(normalizeTimeline({ duration: 1e9, keyframes: [] }).duration).toBe(3600);
  });

  it('caps huge keyframe arrays at 2000 without choking', () => {
    const many = Array.from({ length: 50_000 }, (_, i) => ({
      id: `k${i}`, time: (i % 600) / 100, values: { ...goodValues },
    }));
    const start = Date.now();
    const t = normalizeTimeline({ duration: 6, keyframes: many });
    expect(Date.now() - start).toBeLessThan(2000);
    expectFullyValid(t);
    expect(t.keyframes.length).toBeLessThanOrEqual(2000);
  });

  it('is immune to __proto__ / constructor keys and does not pollute prototypes', () => {
    const raw = JSON.parse(
      `{"duration":4,"__proto__":{"polluted":true},"keyframes":[
        {"id":"p","time":1,"__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}},
         "values":{"__proto__":{"polluted":true},"speed":2,"colors":["#111111","#222222","#333333","#444444"]}}
      ]}`
    );
    const t = normalizeTimeline(raw);
    expectFullyValid(t);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    const kf = t.keyframes[0] as unknown as Record<string, unknown>;
    expect(Object.keys(kf).sort()).not.toContain('constructor');
    expect(Object.prototype.hasOwnProperty.call(kf, '__proto__')).toBe(false);
    expect(Object.prototype.hasOwnProperty.call(kf.values, '__proto__')).toBe(false);
    expect(t.keyframes[0].values.speed).toBe(2);
  });

  it('produces output the timeline sampler can consume without throwing or NaN', () => {
    const t = normalizeTimeline({
      duration: 6,
      keyframes: [
        { id: 'a', time: 1, values: {} },
        { id: 'b', time: 1.0000001, trackMask: ['palette'], values: { colors: ['#fff'] } },
        { id: 'c', time: 5, values: { speed: 'x' } },
      ],
    });
    for (const time of [0, 1, 2.5, 5, 6]) {
      const sample = sampleTimelineAt(t.keyframes, time);
      expect(sample).not.toBeNull();
      for (const v of Object.values(sample!)) {
        if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
      }
    }
  });
});

describe('normalizeSceneObjects (untrusted input)', () => {
  const ok = { id: 'o1', name: 'Torus', kind: 'torus' };

  it('fills transform, color and flags the Three renderer dereferences', () => {
    const [obj] = normalizeSceneObjects([ok]);
    expect(obj.position).toHaveLength(3);
    expect(obj.rotation).toHaveLength(3);
    expect(obj.scale).toHaveLength(3);
    expect([...obj.position, ...obj.rotation, ...obj.scale].every(Number.isFinite)).toBe(true);
    expect(obj.color).toMatch(HEX);
    expect(typeof obj.emissive).toBe('boolean');
  });

  it('repairs malformed vectors, colors and optional numbers', () => {
    const [obj] = normalizeSceneObjects([
      {
        ...ok,
        position: [1, 'x'], rotation: 'nope', scale: [NaN, Infinity, 1e9], color: 'red', emissive: 'yes',
        extrudeDepth: -4, roughness: 99, metalness: NaN, autoSpin: 1e9, wireframe: 'y', visible: null,
      },
    ]);
    expect([...obj.position, ...obj.rotation, ...obj.scale].every(Number.isFinite)).toBe(true);
    expect(obj.scale.every((s) => s > 0 && s <= 100)).toBe(true);
    expect(obj.color).toMatch(HEX);
    expect(typeof obj.emissive).toBe('boolean');
    for (const k of ['extrudeDepth', 'roughness', 'metalness', 'autoSpin'] as const) {
      const v = obj[k];
      if (v !== undefined) expect(Number.isFinite(v)).toBe(true);
    }
    expect(obj.roughness === undefined || obj.roughness <= 1).toBe(true);
  });

  it('drops objects with unknown kind, missing / duplicate ids and non-records', () => {
    const out = normalizeSceneObjects([
      ok, { ...ok, id: 'o1', name: 'dup' }, { id: 'a' }, { id: 'b', name: 'B', kind: 'nope' },
      { id: 5, name: 'x', kind: 'box' }, null, 'junk', [], 7,
    ]);
    expect(out.map((o) => o.id)).toEqual(['o1']);
  });

  it('caps huge arrays and long text / svg payloads, and ignores __proto__', () => {
    const many = Array.from({ length: 10_000 }, (_, i) => ({ id: `o${i}`, name: 'n', kind: 'box' }));
    expect(normalizeSceneObjects(many).length).toBeLessThanOrEqual(500);
    const [obj] = normalizeSceneObjects([
      { id: 't', name: 'n'.repeat(5000), kind: 'text3d', text: 't'.repeat(1e6) },
    ]);
    expect(obj.name.length).toBeLessThanOrEqual(120);
    expect((obj.text ?? '').length).toBeLessThanOrEqual(500);
    const hostile = JSON.parse('[{"id":"x","name":"n","kind":"box","__proto__":{"polluted":1}}]');
    const [h] = normalizeSceneObjects(hostile);
    expect(Object.prototype.hasOwnProperty.call(h, '__proto__')).toBe(false);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it('returns [] for non-array input', () => {
    for (const raw of [undefined, null, {}, 'x', 4]) expect(normalizeSceneObjects(raw)).toEqual([]);
  });
});

describe('parseGlyphProject with hostile timeline / sceneObjects / paint / nodeGraph', () => {
  const base = { format: 'glyphart-project', version: '5.0', name: 'x', savedAt: 1 };

  it('never yields a keyframe without colors', () => {
    const res = parseGlyphProject(
      JSON.stringify({
        ...base,
        timeline: { duration: 4, keyframes: [{ id: 'k', time: 1, values: { speed: 2 } }] },
      })
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expectFullyValid(res.project.timeline);
    expect(res.project.timeline.keyframes[0].values.colors).toHaveLength(4);
  });

  it('bounds paint frames and node graph arrays', () => {
    const res = parseGlyphProject(
      JSON.stringify({
        ...base,
        paint: { frames: new Array(100_000).fill({}), fps: 12, activeFrameIdx: 0 },
        nodeGraph: { nodes: new Array(100_000).fill({}), edges: new Array(100_000).fill({}) },
      })
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.project.paint!.frames.length).toBeLessThanOrEqual(1000);
    expect(res.project.nodeGraph!.nodes.length).toBeLessThanOrEqual(1000);
    expect(res.project.nodeGraph!.edges.length).toBeLessThanOrEqual(2000);
  });

  it('clamps paint fps and activeFrameIdx', () => {
    const res = parseGlyphProject(
      JSON.stringify({ ...base, paint: { frames: [{}], fps: 1e9, activeFrameIdx: 1e9 } })
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.project.paint!.fps).toBeLessThanOrEqual(120);
    expect(res.project.paint!.activeFrameIdx).toBeLessThan(res.project.paint!.frames.length);
  });
});
