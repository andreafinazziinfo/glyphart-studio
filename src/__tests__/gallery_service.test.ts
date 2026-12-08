import { describe, expect, it } from 'vitest';
import { TEMPLATES } from '../data/templates';
import { DEFAULT_CONFIG, decodeConfigFromHash } from '../data/presets';
import { GLYPH_FORMAT, GLYPH_PROJECT_VERSION, type GlyphProjectFile } from '../types/project';
import {
  buildShareLink,
  createGalleryService,
  makeRemixProject,
  makeTemplateRemixProject,
  suggestWorkName,
} from '../gallery/galleryService';
import {
  GALLERY_LIMITS,
  GalleryError,
  createMemoryStorage,
  isSafeThumbnail,
  sanitizeMeta,
} from '../gallery/galleryStorage';
import { parseGlyphProject } from '../utils/projectCodec';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

function project(name = 'p'): GlyphProjectFile {
  return {
    format: GLYPH_FORMAT,
    version: GLYPH_PROJECT_VERSION,
    name,
    savedAt: 1,
    config: { ...DEFAULT_CONFIG, scene: 'topo_waves' },
    timeline: { duration: 8, keyframes: [] },
    sceneObjects: [],
    paint: null,
    nodeGraph: null,
  };
}

function setup(quotaChars?: number) {
  let t = 1000;
  const storage = createMemoryStorage({ quotaChars });
  const service = createGalleryService(storage, () => ++t);
  return { storage, service };
}

describe('gallery service (in-memory adapter)', () => {
  it('saves, lists (newest first) and loads a validated project', async () => {
    const { service } = setup();
    const a = await service.save({ project: project(), name: 'Primo', thumbnail: PNG, remixOf: null });
    const b = await service.save({ project: project(), name: 'Secondo', thumbnail: null, remixOf: null });
    expect((await service.list()).map((m) => m.name)).toEqual(['Secondo', 'Primo']);
    expect(a.thumbnail).toBe(PNG);
    expect(a.scene).toBe('topo_waves');
    const loaded = await service.load(b.id);
    expect(loaded.name).toBe('Secondo');
    expect(loaded.config.scene).toBe('topo_waves');
  });

  it('sanitizes names (no markup, capped) and falls back to "Senza titolo"', async () => {
    const { service } = setup();
    const m = await service.save({ project: project(), name: `<b onclick="x">${'z'.repeat(300)}</b>`, thumbnail: null, remixOf: null });
    expect(m.name).not.toMatch(/[<>]/);
    expect(m.name.length).toBeLessThanOrEqual(GALLERY_LIMITS.MAX_NAME_CHARS);
    const empty = await service.save({ project: project(), name: '  <> ', thumbnail: null, remixOf: null });
    expect(empty.name).toBe('Senza titolo');
  });

  it('rejects unsafe thumbnails (kept out of <img src>) but still saves the work', async () => {
    const { service } = setup();
    for (const bad of ['javascript:alert(1)', 'data:text/html;base64,AAAA', 'http://x/y.png', `data:image/png;base64,${'A'.repeat(GALLERY_LIMITS.MAX_THUMBNAIL_CHARS)}`]) {
      const m = await service.save({ project: project(), name: 'x', thumbnail: bad, remixOf: null });
      expect(m.thumbnail).toBeNull();
    }
    expect(isSafeThumbnail(PNG)).toBe(true);
  });

  it('renames (also inside the stored .glyph), duplicates and deletes', async () => {
    const { service, storage } = setup();
    const m = await service.save({ project: project(), name: 'Uno', thumbnail: PNG, remixOf: null });
    const renamed = await service.rename(m.id, 'Due');
    expect(renamed.name).toBe('Due');
    expect((await service.load(m.id)).name).toBe('Due');
    const copy = await service.duplicate(m.id);
    expect(copy.id).not.toBe(m.id);
    expect(copy.name).toBe('Due (copia)');
    expect(copy.thumbnail).toBe(PNG);
    await service.remove(m.id);
    expect((await service.list()).map((x) => x.id)).toEqual([copy.id]);
    expect(await storage.getProjectJson(m.id)).toBeNull();
    await expect(service.load(m.id)).rejects.toMatchObject({ code: 'not_found' });
    await expect(service.rename('nope', 'x')).rejects.toMatchObject({ code: 'not_found' });
  });

  it('enforces the work-count cap', async () => {
    const { service } = setup();
    for (let i = 0; i < GALLERY_LIMITS.MAX_WORKS; i++) {
      await service.save({ project: project(), name: `w${i}`, thumbnail: null, remixOf: null });
    }
    await expect(service.save({ project: project(), name: 'extra', thumbnail: null, remixOf: null })).rejects.toMatchObject({ code: 'limit' });
  });

  it('rejects oversized projects and surfaces quota errors from the adapter', async () => {
    const big = project();
    big.sceneObjects = [];
    big.config = { ...big.config, kineticText: 'x'.repeat(10) };
    const { service } = setup(50);
    await expect(service.save({ project: big, name: 'q', thumbnail: null, remixOf: null })).rejects.toMatchObject({ code: 'quota' });
    const huge = { ...project(), paint: { frames: [], fps: 12, activeFrameIdx: 0, pad: 'x'.repeat(GALLERY_LIMITS.MAX_PROJECT_CHARS) } as unknown as GlyphProjectFile['paint'] };
    await expect(setup().service.save({ project: huge, name: 'h', thumbnail: null, remixOf: null })).rejects.toMatchObject({ code: 'too_large' });
  });

  it('reports corrupt stored data as an error instead of loading it', async () => {
    const { service, storage } = setup();
    const m = await service.save({ project: project(), name: 'c', thumbnail: null, remixOf: null });
    await storage.put({ ...m }, '{"not":"a project"}');
    await expect(service.load(m.id)).rejects.toBeInstanceOf(GalleryError);
    await expect(service.load(m.id)).rejects.toMatchObject({ code: 'corrupt' });
  });

  it('stored remix attribution survives save -> load', async () => {
    const { service } = setup();
    const remixOf = { source: 'template' as const, id: 'saas_glyphart_flagship', name: 'GlyphArt Cosmic Hero' };
    const m = await service.save({ project: project(), name: 'R', thumbnail: null, remixOf });
    expect(m.remixOf).toEqual(remixOf);
    expect((await service.load(m.id)).remixOf).toEqual(remixOf);
  });
});

describe('sanitizeMeta (records read back from storage are untrusted)', () => {
  it('drops records with unsafe ids and repairs the rest', () => {
    expect(sanitizeMeta(null)).toBeNull();
    expect(sanitizeMeta({ id: '../x', name: 'a' })).toBeNull();
    expect(sanitizeMeta({ id: 'a b' })).toBeNull();
    const m = sanitizeMeta({ id: 'ok_1', name: '<i>n</i>', thumbnail: 'javascript:1', createdAt: 'x', remixOf: { source: 'bad' }, scene: 'a<b>' });
    expect(m).toMatchObject({ id: 'ok_1', thumbnail: null, remixOf: null, createdAt: 0, scene: 'ab' });
    expect(m?.name).not.toMatch(/[<>]/);
  });
});

describe('remix helpers and share links', () => {
  it('makeRemixProject builds a new project attributed to the original', () => {
    const r = makeRemixProject(project('orig'), { id: 'id1', name: 'Orig', source: 'gallery' });
    expect(r.remixOf).toEqual({ source: 'gallery', id: 'id1', name: 'Orig' });
    expect(r.name).toBe('Remix di Orig');
    expect(suggestWorkName(r.remixOf ?? null)).toBe('Remix di Orig');
    expect(suggestWorkName(null)).toBe('Senza titolo');
  });

  it('makeTemplateRemixProject goes through mergeStudioConfig and round-trips parseGlyphProject', () => {
    const tpl = TEMPLATES[0];
    const proj = makeTemplateRemixProject(tpl);
    expect(proj.remixOf).toMatchObject({ source: 'template', id: tpl.id });
    const parsed = parseGlyphProject(JSON.stringify(proj));
    expect(parsed.ok && parsed.project.remixOf?.id).toBe(tpl.id);
    expect(parsed.ok && parsed.project.config.scene).toBe(proj.config.scene);
  });

  it('share link uses the #preset mechanism and respects the size cap', () => {
    const loc = { origin: 'https://x.test', pathname: '/app/' };
    const ok = buildShareLink({ ...DEFAULT_CONFIG, scene: 'topo_waves' }, loc);
    expect(ok.ok).toBe(true);
    if (!ok.ok) return;
    expect(ok.url.startsWith('https://x.test/app/#preset=')).toBe(true);
    expect(decodeConfigFromHash(ok.url.split('#')[1])?.scene).toBe('topo_waves');
    const tooBig = buildShareLink({ ...DEFAULT_CONFIG, kineticText: 'x'.repeat(200_000) }, loc);
    expect(tooBig.ok).toBe(false);
  });
});
