// @vitest-environment jsdom
/**
 * Community gallery (Piano v9 N2): strict index schema, hostile fixtures, capped/time-limited fetch,
 * import only through parseGlyphProject (shader disarmed), and the GitHub publish URL builder.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_CONFIG } from '../data/presets';
import {
  COMMUNITY_INDEX_FORMAT,
  COMMUNITY_LIMITS,
  CommunityGalleryError,
  communityIndexUrl,
  communityRawBase,
  communityWorkPageUrl,
  fetchCommunityIndex,
  fetchCommunityWork,
  parseCommunityIndex,
  parseCommunityItem,
  prepareCommunityProject,
  resolveCommunityThumbnail,
  stripInvisibleChars,
  type FetchLike,
} from '../gallery/communityGallery';
import { buildPublishPlan, openGalleryRepoPage, PUBLISH_LIMITS, workSlug } from '../gallery/publishLink';
import { GALLERY_ORIGINS } from '../security/cspPolicy';
import { GLYPH_FORMAT, GLYPH_PROJECT_VERSION, type GlyphProjectFile } from '../types/project';
import { parseGlyphProject } from '../utils/projectCodec';

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

const item = (over: Record<string, unknown> = {}) => ({
  id: 'neon-rain',
  name: 'Neon rain',
  author: 'octocat',
  path: 'works/neon-rain.glyph',
  thumbnail: 'thumbs/neon-rain.png',
  scene: 'matrix_rain',
  tags: ['neon', 'rain'],
  license: 'CC-BY-4.0',
  ...over,
});
const index = (items: unknown[], over: Record<string, unknown> = {}) => ({ format: COMMUNITY_INDEX_FORMAT, version: 1, items, ...over });

function project(over: Partial<GlyphProjectFile> = {}): GlyphProjectFile {
  return {
    format: GLYPH_FORMAT,
    version: GLYPH_PROJECT_VERSION,
    name: 'remote',
    savedAt: 1,
    config: { ...DEFAULT_CONFIG, scene: 'topo_waves' },
    timeline: { duration: 8, keyframes: [] },
    sceneObjects: [],
    paint: null,
    nodeGraph: null,
    ...over,
  };
}

function textResponse(body: string, init: ResponseInit & { url?: string } = {}): Response {
  const res = new Response(body, { status: 200, headers: { 'content-type': 'text/plain; charset=utf-8' }, ...init });
  return res;
}

const fetchReturning = (res: Response | (() => Response)) =>
  vi.fn<FetchLike>(async () => (typeof res === 'function' ? res() : res));

afterEach(() => {
  vi.useRealTimers();
});

describe('community gallery: location', () => {
  it('reads only from one repository prefix on the CSP-listed origin', () => {
    expect(communityRawBase()).toBe('https://raw.githubusercontent.com/andreafinazziinfo/glyphart-gallery/main/');
    expect(communityIndexUrl().startsWith(communityRawBase())).toBe(true);
    expect(GALLERY_ORIGINS).toContain(new URL(communityRawBase()).origin);
    expect(communityWorkPageUrl({ path: 'works/a.glyph' })).toBe('https://github.com/andreafinazziinfo/glyphart-gallery/blob/main/works/a.glyph');
  });
});

describe('community gallery: index schema', () => {
  it('accepts a valid entry and builds a fresh object from known fields only', () => {
    const [work] = parseCommunityIndex(index([item({ extra: '<script>', onclick: 'x' })]));
    expect(work).toEqual({
      id: 'neon-rain',
      name: 'Neon rain',
      author: 'octocat',
      path: 'works/neon-rain.glyph',
      thumbnail: `${communityRawBase()}thumbs/neon-rain.png`,
      scene: 'matrix_rain',
      tags: ['neon', 'rain'],
      license: 'CC-BY-4.0',
    });
    expect(Object.keys(work)).not.toContain('extra');
  });

  it.each([
    ['not an object', 42],
    ['array', []],
    ['wrong format', index([], { format: 'glyphart-project' })],
    ['wrong version', index([], { version: 2 })],
    ['string version', index([], { version: '1' })],
    ['items not an array', { format: COMMUNITY_INDEX_FORMAT, version: 1, items: { 0: item() } }],
    ['missing items', { format: COMMUNITY_INDEX_FORMAT, version: 1 }],
  ])('rejects a malformed envelope: %s', (_label, raw) => {
    expect(() => parseCommunityIndex(raw)).toThrow(CommunityGalleryError);
  });

  it('rejects huge item counts instead of rendering them', () => {
    const items = Array.from({ length: COMMUNITY_LIMITS.MAX_ITEMS + 1 }, (_, i) => item({ id: `w${i}`, path: `works/w${i}.glyph` }));
    expect(() => parseCommunityIndex(index(items))).toThrow(expect.objectContaining({ code: 'too_large' }));
    expect(parseCommunityIndex(index(items.slice(0, COMMUNITY_LIMITS.MAX_ITEMS)))).toHaveLength(COMMUNITY_LIMITS.MAX_ITEMS);
  });

  it.each([
    ['wrong id type', item({ id: 7 })],
    ['id with path chars', item({ id: '../etc' })],
    ['__proto__ id', item({ id: '__proto__' })],
    ['missing name', item({ name: undefined })],
    ['name not a string', item({ name: { toString: 'x' } })],
    ['absolute path', item({ path: 'https://evil.example/x.glyph' })],
    ['traversal path', item({ path: 'works/../index.json' })],
    ['encoded path', item({ path: 'works/%2e%2e.glyph' })],
    ['other folder', item({ path: 'evil/x.glyph' })],
    ['html file', item({ path: 'works/x.html' })],
    ['null', null],
    ['string', 'works/x.glyph'],
  ])('drops a hostile entry: %s', (_label, raw) => {
    expect(parseCommunityItem(raw)).toBeNull();
  });

  it('keeps valid entries next to hostile ones and skips duplicate ids', () => {
    const works = parseCommunityIndex(index([item(), item({ id: 7 }), item({ name: 'Dup' }), item({ id: 'b', path: 'works/b.glyph' })]));
    expect(works.map((w) => [w.id, w.name])).toEqual([
      ['neon-rain', 'Neon rain'],
      ['b', 'Neon rain'],
    ]);
  });

  it('sanitizes optional fields to plain text or null', () => {
    const work = parseCommunityItem(
      item({
        name: '<img src=x onerror=alert(1)>Evil\u0000 name',
        author: 'https://evil.example',
        scene: '</title><script>',
        tags: ['ok', '<b>', 5, 'x'.repeat(100), ...Array.from({ length: 20 }, (_, i) => `t${i}`)],
        license: 'GPL',
      })
    );
    expect(work?.name).not.toMatch(/[<>]/);
    expect(work?.name).not.toContain(String.fromCharCode(0));
    expect(work?.author).toBeNull();
    expect(work?.scene).toBeNull();
    expect(work?.license).toBeNull();
    expect(work?.tags[0]).toBe('ok');
    expect(work?.tags.length).toBeLessThanOrEqual(COMMUNITY_LIMITS.MAX_TAGS);
    expect(work?.tags.every((tag) => /^[a-z0-9-]+$/.test(tag))).toBe(true);
  });

  it('does not pollute Object.prototype through __proto__ / constructor keys', () => {
    const hostile = JSON.parse(
      `{"format":"${COMMUNITY_INDEX_FORMAT}","version":1,"__proto__":{"polluted":true},"items":[{"__proto__":{"isAdmin":true},"constructor":{"prototype":{"x":1}},"id":"a","name":"A","path":"works/a.glyph"}]}`
    ) as unknown;
    const works = parseCommunityIndex(hostile);
    expect(works).toHaveLength(1);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    expect(({} as Record<string, unknown>).isAdmin).toBeUndefined();
    expect((works[0] as unknown as Record<string, unknown>).isAdmin).toBeUndefined();
  });

  it('reads only own properties (inherited name/path are ignored)', () => {
    const proto = { id: 'a', name: 'A', path: 'works/a.glyph' };
    expect(parseCommunityItem(Object.create(proto))).toBeNull();
  });
});

describe('community gallery: invisible / bidi characters (review m1)', () => {
  const INVISIBLE = ['​', '‌', '‍', '‎', '‏', '‪', '‫', '‬', '‭', '‮', '⁦', '⁧', '⁨', '⁩', '﻿'];

  it('strips every bidi control and zero-width character from remote names', () => {
    for (const ch of INVISIBLE) expect(stripInvisibleChars(`a${ch}b`)).toBe('ab');
    const work = parseCommunityItem(item({ name: 'evil‮gnp.exe​﻿' }));
    expect(work?.name).toBe('evilgnp.exe');
  });

  it('a name made only of invisible characters falls back to the id', () => {
    expect(parseCommunityItem(item({ name: '‮​⁦' }))?.name).toBe('neon-rain');
  });

  it('authors and tags with invisible characters are rejected (ASCII-only)', () => {
    const work = parseCommunityItem(item({ author: 'octo‮cat', tags: ['ne​on', 'ok'] }));
    expect(work?.author).toBeNull();
    expect(work?.tags).toEqual(['ok']);
  });

  it('the downloaded project name and remix attribution are stripped too', () => {
    const json = JSON.stringify(project({ name: 'Work‮txt.exe', remixOf: { source: 'gallery', id: 'x', name: 'Orig⁦inal‏' } }));
    const { project: out } = prepareCommunityProject(json);
    expect(out.name).toBe('Worktxt.exe');
    expect(out.remixOf?.name).toBe('Original');
  });
});

describe('community gallery: thumbnails', () => {
  it.each([
    ['javascript:alert(1)', null],
    ['data:text/html;base64,PHNjcmlwdD4=', null],
    ['data:image/svg+xml;base64,PHN2Zz4=', null],
    ['https://evil.example/a.png', null],
    ['//evil.example/a.png', null],
    ['thumbs/../a.png', null],
    ['thumbs/a.svg', null],
    ['thumbs/a.html', null],
    [`data:image/png;base64,${'A'.repeat(COMMUNITY_LIMITS.MAX_INLINE_THUMB_CHARS)}`, null],
    [42, null],
    [PNG, PNG],
    ['thumbs/a-1.webp', `${communityRawBase()}thumbs/a-1.webp`],
    ['thumbs/a.jpg', `${communityRawBase()}thumbs/a.jpg`],
  ])('%s -> %s', (raw, expected) => {
    expect(resolveCommunityThumbnail(raw)).toBe(expected);
  });
});

describe('community gallery: fetch', () => {
  it('fetches the index without credentials, referrer or redirects', async () => {
    const fetchImpl = fetchReturning(textResponse(JSON.stringify(index([item()]))));
    const works = await fetchCommunityIndex({ fetchImpl });
    expect(works).toHaveLength(1);
    expect(fetchImpl).toHaveBeenCalledWith(communityIndexUrl(), expect.objectContaining({ credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', method: 'GET' }));
  });

  it('maps 404 to "not available yet" and other statuses to an HTTP error', async () => {
    await expect(fetchCommunityIndex({ fetchImpl: fetchReturning(textResponse('nope', { status: 404 })) })).rejects.toMatchObject({ code: 'not_found' });
    await expect(fetchCommunityIndex({ fetchImpl: fetchReturning(textResponse('x', { status: 500 })) })).rejects.toMatchObject({ code: 'http' });
  });

  it('refuses an oversized index by declared length and by actual bytes', async () => {
    const declared = textResponse('{}', { headers: { 'content-length': String(COMMUNITY_LIMITS.MAX_INDEX_BYTES + 1), 'content-type': 'application/json' } });
    await expect(fetchCommunityIndex({ fetchImpl: fetchReturning(declared) })).rejects.toMatchObject({ code: 'too_large' });
    const huge = textResponse(`{"pad":"${'x'.repeat(COMMUNITY_LIMITS.MAX_INDEX_BYTES)}"}`);
    await expect(fetchCommunityIndex({ fetchImpl: fetchReturning(huge) })).rejects.toMatchObject({ code: 'too_large' });
  });

  it('refuses HTML responses, invalid JSON and invalid UTF-8', async () => {
    const html = textResponse(JSON.stringify(index([])), { headers: { 'content-type': 'text/html' } });
    await expect(fetchCommunityIndex({ fetchImpl: fetchReturning(html) })).rejects.toMatchObject({ code: 'invalid' });
    await expect(fetchCommunityIndex({ fetchImpl: fetchReturning(textResponse('{not json')) })).rejects.toMatchObject({ code: 'invalid' });
    const badUtf8 = new Response(new Uint8Array([0x7b, 0xff, 0xfe, 0x7d]), { headers: { 'content-type': 'text/plain' } });
    await expect(fetchCommunityIndex({ fetchImpl: fetchReturning(badUtf8) })).rejects.toMatchObject({ code: 'invalid' });
  });

  it('classifies invalid UTF-8 as invalid also without a body stream (arrayBuffer fallback, review m2)', async () => {
    const bytes = new Uint8Array([0x7b, 0xff, 0xfe, 0x7d]);
    const noStream = {
      ok: true,
      status: 200,
      url: '',
      headers: new Headers({ 'content-type': 'text/plain' }),
      body: null,
      arrayBuffer: async () => bytes.buffer,
    } as unknown as Response;
    await expect(fetchCommunityIndex({ fetchImpl: fetchReturning(noStream) })).rejects.toMatchObject({ code: 'invalid' });
    const tooBig = { ...noStream, arrayBuffer: async () => new Uint8Array(COMMUNITY_LIMITS.MAX_INDEX_BYTES + 1).buffer } as unknown as Response;
    await expect(fetchCommunityIndex({ fetchImpl: fetchReturning(tooBig) })).rejects.toMatchObject({ code: 'too_large' });
  });

  it('an already aborted signal never lets the request through', async () => {
    const controller = new AbortController();
    controller.abort();
    const fetchImpl = vi.fn<FetchLike>(async (_url, init) => {
      expect(init?.signal?.aborted).toBe(true);
      throw new DOMException('aborted', 'AbortError');
    });
    await expect(fetchCommunityWork({ path: 'works/a.glyph' }, { fetchImpl, signal: controller.signal })).rejects.toBeInstanceOf(CommunityGalleryError);
  });

  it('maps a network failure and a timeout to clear errors', async () => {
    await expect(fetchCommunityIndex({ fetchImpl: vi.fn<FetchLike>(async () => Promise.reject(new TypeError('Failed to fetch'))) })).rejects.toMatchObject({ code: 'network' });
    const hanging: FetchLike = (_url, init) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError'))));
    await expect(fetchCommunityIndex({ fetchImpl: hanging, timeoutMs: 20 })).rejects.toMatchObject({ code: 'timeout' });
  });

  it('downloads a work only from a validated path and with its own size cap', async () => {
    const fetchImpl = fetchReturning(textResponse(JSON.stringify(project())));
    await expect(fetchCommunityWork({ path: 'https://evil.example/x.glyph' }, { fetchImpl })).rejects.toMatchObject({ code: 'invalid' });
    expect(fetchImpl).not.toHaveBeenCalled();
    const ok = await fetchCommunityWork({ path: 'works/neon-rain.glyph' }, { fetchImpl });
    expect(fetchImpl).toHaveBeenCalledWith(`${communityRawBase()}works/neon-rain.glyph`, expect.anything());
    expect(ok.project.config.scene).toBe('topo_waves');
    const big = textResponse('x'.repeat(COMMUNITY_LIMITS.MAX_WORK_BYTES + 1));
    await expect(fetchCommunityWork({ path: 'works/a.glyph' }, { fetchImpl: fetchReturning(big) })).rejects.toMatchObject({ code: 'too_large' });
  });
});

describe('community gallery: import through the untrusted pipeline', () => {
  it('validates with parseGlyphProject (hostile config values are sanitized)', () => {
    const hostile = JSON.stringify({ ...project(), config: { scene: '</title><script>alert(1)</script>', colors: ['javascript:x'] } });
    const { project: out } = prepareCommunityProject(hostile);
    const reference = parseGlyphProject(hostile);
    expect(reference.ok && out.config).toEqual(reference.ok && { ...reference.project.config, customShader: DEFAULT_CONFIG.customShader });
    expect(out.config.scene).not.toContain('<');
  });

  it('never enables a custom shader: the code goes to the opt-in banner', () => {
    const withShader = JSON.stringify(project({ config: { ...DEFAULT_CONFIG, customShader: { enabled: true, code: 'void main(){}' } } }));
    const prepared = prepareCommunityProject(withShader);
    expect(prepared.project.config.customShader).toEqual(DEFAULT_CONFIG.customShader);
    expect(prepared.pendingShaderCode).toBe('void main(){}');
    const disabled = JSON.stringify(project({ config: { ...DEFAULT_CONFIG, customShader: { enabled: false, code: 'void main(){}' } } }));
    expect(prepareCommunityProject(disabled).pendingShaderCode).toBeNull();
  });

  it('refuses non-projects (legacy plain config, garbage)', () => {
    expect(() => prepareCommunityProject(JSON.stringify({ scene: 'topo_waves' }))).toThrow(CommunityGalleryError);
    expect(() => prepareCommunityProject('<html>')).toThrow(CommunityGalleryError);
  });
});

describe('publish link builder', () => {
  it('slugifies names into safe file names', () => {
    expect(workSlug('Città Neon / <script>', 'ab12cd')).toBe('citta-neon-script-ab12cd');
    expect(workSlug('***', 'ZZ!')).toBe('work-zz');
    expect(workSlug('x'.repeat(200), '1').length).toBeLessThanOrEqual(PUBLISH_LIMITS.MAX_SLUG_CHARS + 2);
  });

  it('builds a prefilled GitHub "new file" URL under the gallery repo', () => {
    const plan = buildPublishPlan(project(), ' My <b>work</b> ', { suffix: 'abc123', now: () => 42 });
    expect(plan.name).toBe('My bwork/b');
    expect(plan.path).toBe('works/my-bwork-b-abc123.glyph');
    expect(plan.project.savedAt).toBe(42);
    const url = new URL(plan.newFileUrl ?? '');
    expect(url.origin + url.pathname).toBe('https://github.com/andreafinazziinfo/glyphart-gallery/new/main/works');
    expect(url.searchParams.get('filename')).toBe('my-bwork-b-abc123.glyph');
    const prefilled = parseGlyphProject(url.searchParams.get('value') ?? '');
    expect(prefilled.ok && prefilled.project.name).toBe('My bwork/b');
    expect(plan.newFileUrl!.length).toBeLessThanOrEqual(PUBLISH_LIMITS.MAX_NEW_FILE_URL_CHARS);
  });

  it('falls back to download + upload page when the URL would be too long', () => {
    const big = project({ timeline: { duration: 8, keyframes: [] }, nodeGraph: { nodes: Array.from({ length: 300 }, (_, i) => ({ id: `n${i}`, data: 'x'.repeat(20) })), edges: [] } });
    const plan = buildPublishPlan(big, 'Big', { suffix: 'a' });
    expect(plan.newFileUrl).toBeNull();
    expect(plan.uploadUrl).toBe('https://github.com/andreafinazziinfo/glyphart-gallery/upload/main/works');
  });

  it('opens only gallery repo pages, without opener', () => {
    const open = vi.fn();
    expect(openGalleryRepoPage('https://evil.example/x', open as unknown as typeof window.open)).toBe(false);
    expect(openGalleryRepoPage('https://github.com/andreafinazziinfo/glyphart-gallery.evil/x', open as unknown as typeof window.open)).toBe(false);
    expect(open).not.toHaveBeenCalled();
    expect(openGalleryRepoPage('https://github.com/andreafinazziinfo/glyphart-gallery/upload/main/works', open as unknown as typeof window.open)).toBe(true);
    expect(open).toHaveBeenCalledWith(expect.any(String), '_blank', 'noopener,noreferrer');
  });
});
