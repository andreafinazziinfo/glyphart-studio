import { encodeConfigToHash, MAX_PRESET_HASH_CHARS } from '../data/presets';
import type { TemplateItem } from '../types/studio';
import {
  GLYPH_FORMAT,
  GLYPH_PROJECT_VERSION,
  type GlyphProjectFile,
  type RemixAttribution,
} from '../types/project';
import { mergeStudioConfig, parseGlyphProject, sanitizeDisplayName, serializeGlyphProject } from '../utils/projectCodec';
import {
  DEFAULT_WORK_NAME,
  GALLERY_LIMITS,
  GalleryError,
  isSafeThumbnail,
  newWorkId,
  type GalleryStorage,
  type GalleryWorkMeta,
} from './galleryStorage';

export function cleanWorkName(name: string, fallback: string = DEFAULT_WORK_NAME): string {
  return sanitizeDisplayName(name, GALLERY_LIMITS.MAX_NAME_CHARS, fallback);
}

/** Suggested name for a new save: remix attribution when present, otherwise "Senza titolo". */
export function suggestWorkName(remixOf: RemixAttribution | null): string {
  return remixOf ? cleanWorkName(`Remix di ${remixOf.name}`) : DEFAULT_WORK_NAME;
}

function parseStored(json: string): GlyphProjectFile {
  const parsed = parseGlyphProject(json);
  if (!parsed.ok) throw new GalleryError('corrupt', 'Il lavoro salvato non è più leggibile (dati danneggiati).');
  return parsed.project;
}

export interface SaveWorkInput {
  project: GlyphProjectFile;
  name: string;
  thumbnail: string | null;
  remixOf: RemixAttribution | null;
}

export interface GalleryService {
  list(): Promise<GalleryWorkMeta[]>;
  save(input: SaveWorkInput): Promise<GalleryWorkMeta>;
  /** Validated project of a work (never raw stored data). */
  load(id: string): Promise<GlyphProjectFile>;
  rename(id: string, name: string): Promise<GalleryWorkMeta>;
  duplicate(id: string): Promise<GalleryWorkMeta>;
  remove(id: string): Promise<void>;
}

export function createGalleryService(storage: GalleryStorage, now: () => number = Date.now): GalleryService {
  async function requireMeta(id: string): Promise<GalleryWorkMeta> {
    const meta = (await storage.list()).find((m) => m.id === id);
    if (!meta) throw new GalleryError('not_found', 'Lavoro non trovato nella galleria.');
    return meta;
  }

  async function insert(
    project: GlyphProjectFile,
    name: string,
    thumbnail: string | null,
    remixOf: RemixAttribution | null
  ): Promise<GalleryWorkMeta> {
    const existing = await storage.list();
    if (existing.length >= GALLERY_LIMITS.MAX_WORKS) {
      throw new GalleryError(
        'limit',
        `La galleria contiene già ${GALLERY_LIMITS.MAX_WORKS} lavori: eliminane qualcuno per salvarne un altro.`
      );
    }
    const cleanName = cleanWorkName(name);
    const toStore: GlyphProjectFile = { ...project, name: cleanName, savedAt: now() };
    if (remixOf) toStore.remixOf = remixOf;
    else delete toStore.remixOf;
    const json = serializeGlyphProject(toStore);
    if (json.length > GALLERY_LIMITS.MAX_PROJECT_CHARS) {
      throw new GalleryError(
        'too_large',
        `Il progetto è troppo grande per la galleria (max ${Math.round(GALLERY_LIMITS.MAX_PROJECT_CHARS / 1024 / 1024)} MB).`
      );
    }
    const ts = now();
    const meta: GalleryWorkMeta = {
      id: newWorkId(),
      name: cleanName,
      createdAt: ts,
      updatedAt: ts,
      thumbnail: isSafeThumbnail(thumbnail) ? thumbnail : null,
      remixOf,
      bytes: json.length,
      scene: toStore.config.scene,
    };
    await storage.put(meta, json);
    return meta;
  }

  async function load(id: string): Promise<GlyphProjectFile> {
    const json = await storage.getProjectJson(id);
    if (json === null) throw new GalleryError('not_found', 'Lavoro non trovato nella galleria.');
    return parseStored(json);
  }

  return {
    async list() {
      const metas = await storage.list();
      return metas.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, GALLERY_LIMITS.MAX_WORKS);
    },
    save: ({ project, name, thumbnail, remixOf }) => insert(project, name, thumbnail, remixOf),
    load,
    async rename(id, name) {
      const meta = await requireMeta(id);
      const next: GalleryWorkMeta = { ...meta, name: cleanWorkName(name, meta.name), updatedAt: now() };
      await storage.putMeta(next);
      // Keep the name inside the stored .glyph in sync (exports use it).
      const json = await storage.getProjectJson(id);
      if (json !== null) {
        const project = parseStored(json);
        const updated = serializeGlyphProject({ ...project, name: next.name });
        await storage.put({ ...next, bytes: updated.length }, updated);
      }
      return next;
    },
    async duplicate(id) {
      const meta = await requireMeta(id);
      const project = await load(id);
      return insert(project, cleanWorkName(`${meta.name} (copia)`), meta.thumbnail, meta.remixOf);
    },
    async remove(id) {
      await storage.remove(id);
    },
  };
}

/** A new, untitled project derived from a saved work; carries the attribution of the original. */
export function makeRemixProject(
  project: GlyphProjectFile,
  original: { id: string; name: string; source: RemixAttribution['source'] }
): GlyphProjectFile {
  const remixOf: RemixAttribution = {
    source: original.source,
    id: original.id,
    name: cleanWorkName(original.name),
  };
  return { ...project, name: cleanWorkName(`Remix di ${original.name}`), savedAt: Date.now(), remixOf };
}

/** A new project from a built-in template (config only, default timeline), attributed to it. */
export function makeTemplateRemixProject(template: TemplateItem): GlyphProjectFile {
  return makeRemixProject(
    {
      format: GLYPH_FORMAT,
      version: GLYPH_PROJECT_VERSION,
      name: template.name,
      savedAt: Date.now(),
      config: mergeStudioConfig(template.config),
      timeline: { duration: 8, keyframes: [] },
      sceneObjects: [],
      paint: null,
      nodeGraph: null,
    },
    { id: template.id, name: template.name, source: 'template' }
  );
}

export type ShareLinkResult = { ok: true; url: string } | { ok: false; error: string };

/**
 * `#preset=` link for a project's config (same mechanism and size cap as the Export Center). The
 * link carries the look only: timeline, 3D objects, Paint and nodes are not part of it.
 */
export function buildShareLink(
  config: GlyphProjectFile['config'],
  location: { origin: string; pathname: string } = window.location
): ShareLinkResult {
  const hash = encodeConfigToHash(config);
  if (!hash) return { ok: false, error: 'Impossibile generare il link di condivisione.' };
  if (hash.length > MAX_PRESET_HASH_CHARS) {
    return {
      ok: false,
      error: 'Il progetto è troppo grande per un link di condivisione: esporta il file .glyph.',
    };
  }
  return { ok: true, url: `${location.origin}${location.pathname}#preset=${hash}` };
}
