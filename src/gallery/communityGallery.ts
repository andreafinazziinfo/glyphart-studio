import { t } from '../i18n/i18n';
import type { PlainMessageKey } from '../i18n/types';
import { GALLERY_ORIGINS } from '../security/cspPolicy';
import type { GlyphProjectFile } from '../types/project';
import { DEFAULT_CONFIG } from '../data/presets';
import { stripShaderActivation } from '../utils/configValidation';
import { parseGlyphProject, sanitizeDisplayName } from '../utils/projectCodec';
import { isSafeThumbnail } from './galleryStorage';

/**
 * Community gallery (Piano v9 N2, ADR-015): a public GitHub repository owned by the project owner.
 * The Studio only READS it, as static files served by raw.githubusercontent.com (already in the CSP,
 * see `GALLERY_ORIGINS`); publishing is a prefilled GitHub page opened in a new tab
 * (`src/gallery/publishLink.ts`). No backend, no token, no GitHub API call.
 *
 * Everything read from the repository is untrusted: the index is validated field by field into fresh
 * objects (unknown keys never copied), every fetch is size-capped and time-limited, and a work is
 * imported only through `parseGlyphProject` (and then `loadGlyphRaw`, i.e. `mergeStudioConfig`).
 * Its custom GLSL is never enabled automatically (same rule as `#preset=` links).
 */
export const COMMUNITY_GALLERY = Object.freeze({
  owner: 'andreafinazziinfo',
  repo: 'glyphart-gallery',
  branch: 'main',
  indexPath: 'index.json',
});

export const COMMUNITY_INDEX_FORMAT = 'glyphart-gallery-index' as const;
export const COMMUNITY_INDEX_VERSION = 1 as const;

/** Hard caps on remote content (bytes are UTF-8 bytes on the wire). */
export const COMMUNITY_LIMITS = Object.freeze({
  MAX_INDEX_BYTES: 512 * 1024,
  MAX_ITEMS: 200,
  MAX_WORK_BYTES: 2 * 1024 * 1024,
  /** Inline `data:` thumbnails in the index (a relative image path is preferred). */
  MAX_INLINE_THUMB_CHARS: 32 * 1024,
  MAX_NAME_CHARS: 80,
  MAX_TAGS: 8,
  MAX_TAG_CHARS: 24,
  TIMEOUT_MS: 10_000,
});

export const COMMUNITY_LICENSES = Object.freeze(['CC0-1.0', 'CC-BY-4.0'] as const);
export type CommunityLicense = (typeof COMMUNITY_LICENSES)[number];

export interface CommunityWork {
  id: string;
  name: string;
  /** GitHub login of the author (plain text, never a URL). */
  author: string | null;
  /** Path of the `.glyph` inside the gallery repository (`works/<id>.glyph`). */
  path: string;
  /** Absolute URL that is safe for `<img src>`, or null. */
  thumbnail: string | null;
  scene: string | null;
  tags: string[];
  license: CommunityLicense | null;
}

export type CommunityErrorCode = 'not_found' | 'http' | 'network' | 'timeout' | 'too_large' | 'invalid';

export class CommunityGalleryError extends Error {
  readonly code: CommunityErrorCode;
  constructor(code: CommunityErrorCode, message: string) {
    super(message);
    this.name = 'CommunityGalleryError';
    this.code = code;
  }
}

const fail = (code: CommunityErrorCode, key: PlainMessageKey): never => {
  throw new CommunityGalleryError(code, t(key));
};

/** `https://raw.githubusercontent.com/<owner>/<repo>/<branch>/`: the only prefix ever fetched. */
export function communityRawBase(): string {
  return `${GALLERY_ORIGINS[0]}/${COMMUNITY_GALLERY.owner}/${COMMUNITY_GALLERY.repo}/${COMMUNITY_GALLERY.branch}/`;
}

export function communityIndexUrl(): string {
  return communityRawBase() + COMMUNITY_GALLERY.indexPath;
}

const ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const AUTHOR_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const WORK_PATH_RE = /^works\/[a-z0-9][a-z0-9-]{0,63}\.glyph$/;
const THUMB_PATH_RE = /^thumbs\/[a-z0-9][a-z0-9-]{0,63}\.(?:png|jpe?g|webp)$/;
const TAG_RE = /^[a-z0-9][a-z0-9-]*$/;
const SCENE_RE = /^[a-z0-9_]{1,48}$/;

/**
 * Bidi controls and zero-width characters (U+200B-200F, U+202A-202E, U+2066-2069, U+FEFF): invisible
 * in a card title but able to reorder it ("gnp.exe" spoofing). Stripped from remote display text
 * only; the shared `sanitizeDisplayName` of the other import paths is unchanged.
 */
const INVISIBLE_CHARS_RE = /[\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]/g;

export function stripInvisibleChars(value: string): string {
  return value.replace(INVISIBLE_CHARS_RE, '');
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

/** Own string property only: inherited values (`__proto__`, `constructor`) are never read. */
function ownString(obj: Record<string, unknown>, key: string): string | undefined {
  if (!Object.prototype.hasOwnProperty.call(obj, key)) return undefined;
  const value = obj[key];
  return typeof value === 'string' ? value : undefined;
}

/** A thumbnail is either a small inline raster data URL or a raster file in `thumbs/` of the gallery repo. */
export function resolveCommunityThumbnail(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  if (raw.startsWith('data:')) {
    return raw.length <= COMMUNITY_LIMITS.MAX_INLINE_THUMB_CHARS && isSafeThumbnail(raw) ? raw : null;
  }
  return THUMB_PATH_RE.test(raw) ? communityRawBase() + raw : null;
}

function parseTags(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const tags: string[] = [];
  for (const tag of raw.slice(0, COMMUNITY_LIMITS.MAX_TAGS)) {
    if (typeof tag === 'string' && tag.length <= COMMUNITY_LIMITS.MAX_TAG_CHARS && TAG_RE.test(tag)) tags.push(tag);
  }
  return tags;
}

function parseLicense(raw: string | undefined): CommunityLicense | null {
  return (COMMUNITY_LICENSES as readonly string[]).includes(raw ?? '') ? (raw as CommunityLicense) : null;
}

/** Validates one index entry into a fresh object; null when a required field is missing or malformed. */
export function parseCommunityItem(raw: unknown): CommunityWork | null {
  if (!isRecord(raw)) return null;
  const id = ownString(raw, 'id');
  const name = ownString(raw, 'name');
  const path = ownString(raw, 'path');
  if (!id || !ID_RE.test(id) || name === undefined || !path || !WORK_PATH_RE.test(path)) return null;
  const author = ownString(raw, 'author');
  const scene = ownString(raw, 'scene');
  return {
    id,
    name: sanitizeDisplayName(stripInvisibleChars(name), COMMUNITY_LIMITS.MAX_NAME_CHARS, id),
    author: author && AUTHOR_RE.test(author) ? author : null,
    path,
    thumbnail: resolveCommunityThumbnail(ownString(raw, 'thumbnail')),
    scene: scene && SCENE_RE.test(scene) ? scene : null,
    tags: parseTags(Object.prototype.hasOwnProperty.call(raw, 'tags') ? raw.tags : undefined),
    license: parseLicense(ownString(raw, 'license')),
  };
}

/**
 * Validates a parsed index. The envelope must match exactly (format, version, items array within
 * the cap); individual malformed entries and duplicate ids are skipped, not fatal.
 */
export function parseCommunityIndex(raw: unknown): CommunityWork[] {
  if (!isRecord(raw) || ownString(raw, 'format') !== COMMUNITY_INDEX_FORMAT || raw.version !== COMMUNITY_INDEX_VERSION) {
    return fail('invalid', 'community.errInvalid');
  }
  const items = raw.items;
  if (!Array.isArray(items)) return fail('invalid', 'community.errInvalid');
  if (items.length > COMMUNITY_LIMITS.MAX_ITEMS) return fail('too_large', 'community.errTooLarge');
  const seen = new Set<string>();
  const works: CommunityWork[] = [];
  for (const item of items) {
    const work = parseCommunityItem(item);
    if (!work || seen.has(work.id)) continue;
    seen.add(work.id);
    works.push(work);
  }
  return works;
}

const ALLOWED_CONTENT_TYPES = ['text/plain', 'application/json', 'application/octet-stream'];

function checkResponse(res: Response, maxBytes: number): void {
  if (res.status === 404) fail('not_found', 'community.errNotFound');
  if (!res.ok) fail('http', 'community.errHttp');
  if (res.url && !res.url.startsWith(communityRawBase())) fail('invalid', 'community.errInvalid');
  const type = (res.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
  if (type && !ALLOWED_CONTENT_TYPES.includes(type)) fail('invalid', 'community.errInvalid');
  const declared = Number(res.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) fail('too_large', 'community.errTooLarge');
}

async function readBytes(res: Response, maxBytes: number): Promise<Uint8Array> {
  if (!res.body) {
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > maxBytes) fail('too_large', 'community.errTooLarge');
    return buf;
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > maxBytes) {
      await reader.cancel().catch(() => undefined);
      fail('too_large', 'community.errTooLarge');
    }
    chunks.push(value);
  }
  const all = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    all.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return all;
}

/**
 * Reads a body as UTF-8, aborting as soon as it exceeds `maxBytes` (the declared length is not
 * trusted). Invalid UTF-8 is `invalid` on both paths (streamed body and `arrayBuffer()` fallback).
 */
async function readCapped(res: Response, maxBytes: number): Promise<string> {
  const bytes = await readBytes(res, maxBytes);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return fail('invalid', 'community.errInvalid');
  }
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export interface CommunityFetchOptions {
  fetchImpl?: FetchLike;
  signal?: AbortSignal;
  timeoutMs?: number;
}

/**
 * GET of one file under the gallery prefix: no cookies, no referrer, no redirects, a timeout and a
 * byte cap. `relativePath` must already be validated (index path or a `WORK_PATH_RE` match).
 */
async function fetchGalleryText(relativePath: string, maxBytes: number, opts: CommunityFetchOptions = {}): Promise<string> {
  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, opts.timeoutMs ?? COMMUNITY_LIMITS.TIMEOUT_MS);
  const onOuterAbort = () => controller.abort();
  if (opts.signal?.aborted) controller.abort();
  else opts.signal?.addEventListener('abort', onOuterAbort, { once: true });
  try {
    const res = await (opts.fetchImpl ?? fetch)(communityRawBase() + relativePath, {
      method: 'GET',
      mode: 'cors',
      credentials: 'omit',
      redirect: 'error',
      referrerPolicy: 'no-referrer',
      cache: 'no-cache',
      signal: controller.signal,
    });
    checkResponse(res, maxBytes);
    return await readCapped(res, maxBytes);
  } catch (err) {
    if (err instanceof CommunityGalleryError) throw err;
    return timedOut ? fail('timeout', 'community.errTimeout') : fail('network', 'community.errNetwork');
  } finally {
    clearTimeout(timer);
    opts.signal?.removeEventListener('abort', onOuterAbort);
  }
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return fail('invalid', 'community.errInvalid');
  }
}

export async function fetchCommunityIndex(opts: CommunityFetchOptions = {}): Promise<CommunityWork[]> {
  const text = await fetchGalleryText(COMMUNITY_GALLERY.indexPath, COMMUNITY_LIMITS.MAX_INDEX_BYTES, opts);
  return parseCommunityIndex(parseJson(text));
}

export interface PreparedCommunityProject {
  /** Validated project with any custom shader disabled (`DEFAULT_CONFIG.customShader`). */
  project: GlyphProjectFile;
  /** Custom GLSL the work carried enabled: offered through the opt-in banner, never compiled here. */
  pendingShaderCode: string | null;
}

/**
 * Validates a downloaded `.glyph` through the untrusted import pipeline and disarms its shader.
 * A plain config JSON (legacy preset) is refused: the gallery accepts `.glyph` projects only.
 */
export function prepareCommunityProject(json: string): PreparedCommunityProject {
  const parsed = parseGlyphProject(json);
  if (!parsed.ok || parsed.isLegacyConfig) return fail('invalid', 'community.errWorkInvalid');
  const { pendingShaderCode } = stripShaderActivation(parsed.project.config);
  const { project } = parsed;
  return {
    project: {
      ...project,
      name: stripInvisibleChars(project.name) || 'glyphart-project',
      ...(project.remixOf ? { remixOf: { ...project.remixOf, name: stripInvisibleChars(project.remixOf.name) || project.remixOf.id } } : {}),
      config: { ...project.config, customShader: { ...DEFAULT_CONFIG.customShader } },
    },
    pendingShaderCode,
  };
}

/** Downloads a community work (`works/<id>.glyph`, size-capped) and prepares it for import. */
export async function fetchCommunityWork(work: Pick<CommunityWork, 'path'>, opts: CommunityFetchOptions = {}): Promise<PreparedCommunityProject> {
  if (!WORK_PATH_RE.test(work.path)) fail('invalid', 'community.errInvalid');
  const text = await fetchGalleryText(work.path, COMMUNITY_LIMITS.MAX_WORK_BYTES, opts);
  return prepareCommunityProject(text);
}

/** Public page of a work on GitHub (for review before opening). Built from validated parts only. */
export function communityWorkPageUrl(work: Pick<CommunityWork, 'path'>): string {
  const { owner, repo, branch } = COMMUNITY_GALLERY;
  return `https://github.com/${owner}/${repo}/blob/${branch}/${work.path}`;
}

export function describeCommunityError(err: unknown): string {
  return err instanceof CommunityGalleryError ? err.message : t('community.errNetwork');
}
