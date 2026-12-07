import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { DEFAULT_CONFIG } from '../data/presets';
import { GLYPH_FORMAT, GLYPH_PROJECT_VERSION, type GlyphProjectFile } from '../types/project';
import { loadAutosaveProject, saveAutosaveProject } from '../utils/autosaveDb';
import { buildAutosaveChangeKey, bumpRevision } from '../utils/autosaveScope';
import { parseGlyphProject, serializeGlyphProject } from '../utils/projectCodec';

const BASE = {
  config: DEFAULT_CONFIG,
  keyframes: [],
  timelineDuration: 10,
  sceneObjects: [],
  paintRevision: 0,
  nodeGraphRevision: 0,
};

describe('autosave change key scope (TD-008)', () => {
  it('is value-equal when nothing changed', () => {
    expect(buildAutosaveChangeKey(BASE)).toEqual(buildAutosaveChangeKey({ ...BASE }));
  });

  it('changes when a Paint edit bumps the paint revision', () => {
    const before = buildAutosaveChangeKey(BASE);
    const after = buildAutosaveChangeKey({ ...BASE, paintRevision: bumpRevision(BASE.paintRevision) });
    expect(after).not.toEqual(before);
    expect(after.paintRevision).toBe(1);
  });

  it('changes when a Node Graph edit bumps the node graph revision', () => {
    const before = buildAutosaveChangeKey(BASE);
    const after = buildAutosaveChangeKey({
      ...BASE,
      nodeGraphRevision: bumpRevision(BASE.nodeGraphRevision),
    });
    expect(after).not.toEqual(before);
    expect(after.nodeGraphRevision).toBe(1);
  });

  it('bumpRevision is strictly increasing', () => {
    let r = 0;
    const seen = new Set<number>();
    for (let i = 0; i < 5; i++) {
      r = bumpRevision(r);
      seen.add(r);
    }
    expect(seen.size).toBe(5);
  });
});

function installLocalStorageMock(): Map<string, string> {
  const store = new Map<string, string>();
  (globalThis as { localStorage?: unknown }).localStorage = {
    getItem: (k: string) => (store.has(k) ? (store.get(k) as string) : null),
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
  };
  return store;
}

describe('autosave restore keeps Paint frames/layers and Node Graph', () => {
  let store: Map<string, string>;
  beforeEach(() => {
    store = installLocalStorageMock();
  });
  afterEach(() => {
    delete (globalThis as { localStorage?: unknown }).localStorage;
  });

  const project: GlyphProjectFile = {
    format: GLYPH_FORMAT,
    version: GLYPH_PROJECT_VERSION,
    name: 'autosave-scope',
    savedAt: 1,
    config: DEFAULT_CONFIG,
    timeline: { duration: 10, keyframes: [] },
    sceneObjects: [],
    paint: {
      frames: [
        {
          id: 'f1',
          layers: [
            { id: 'layer_1', name: 'Sfondo', visible: true, cells: { '1,1': { char: '#', fg: '#fff' } } },
            { id: 'layer_2', name: 'Disegno', visible: true, cells: { '2,2': { char: '@', fg: '#0ff' } } },
          ],
        },
      ],
      fps: 12,
      activeFrameIdx: 0,
      cols: 40,
      rows: 20,
    },
    nodeGraph: {
      nodes: [{ id: 'source', type: 'source', position: { x: 1, y: 2 }, data: {} }],
      edges: [{ id: 'e1', source: 'source', target: 'output' }],
    },
  };

  it('round-trips through the autosave store and the .glyph codec', async () => {
    expect(await saveAutosaveProject(project)).toBe(true);
    const entry = await loadAutosaveProject();
    expect(entry?.project.paint).toEqual(project.paint);
    expect(entry?.project.nodeGraph).toEqual(project.nodeGraph);

    const parsed = parseGlyphProject(serializeGlyphProject(entry!.project));
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.project.paint?.frames).toEqual(project.paint?.frames);
      expect(parsed.project.nodeGraph?.nodes).toEqual(project.nodeGraph?.nodes);
      expect(parsed.project.nodeGraph?.edges).toEqual(project.nodeGraph?.edges);
    }
    expect(store.has('glyphart_autosave_v1:latest')).toBe(true);
  });
});
