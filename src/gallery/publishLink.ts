import type { GlyphProjectFile } from '../types/project';
import { COMMUNITY_GALLERY } from './communityGallery';
import { cleanWorkName } from './galleryService';

/**
 * Publishing to the community gallery without a backend or a token (Piano v9 N2, ADR-XXX): the
 * Studio builds the `.glyph` and opens GitHub's own "new file" page of the gallery repository with
 * the file prefilled. GitHub then forks the repository for the user and turns the commit into a pull
 * request; the owner reviews and merges it (docs/GALLERY.md). The app never talks to the GitHub API.
 */
export const PUBLISH_LIMITS = Object.freeze({
  /**
   * Longest prefilled URL we open. GitHub answers 414 well before browsers give up (around 8 KB of
   * request line in practice), so a larger work falls back to "download + upload page".
   */
  MAX_NEW_FILE_URL_CHARS: 8000,
  MAX_SLUG_CHARS: 48,
});

const GITHUB_REPO_URL = `https://github.com/${COMMUNITY_GALLERY.owner}/${COMMUNITY_GALLERY.repo}`;

/** Lower-case ASCII slug for the file name; never empty, never starts with `-`. */
export function workSlug(name: string, suffix: string): string {
  const base = name
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, PUBLISH_LIMITS.MAX_SLUG_CHARS)
    .replace(/-+$/g, '');
  const cleanSuffix = suffix.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 8);
  return [base || 'work', cleanSuffix].filter(Boolean).join('-');
}

function randomSuffix(): string {
  const bytes = new Uint8Array(3);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export interface PublishPlan {
  /** Sanitized display name written into the published `.glyph`. */
  name: string;
  /** `works/<slug>.glyph`, the path the work gets in the gallery repository. */
  path: string;
  fileName: string;
  project: GlyphProjectFile;
  /** Prefilled GitHub "new file" URL, or null when the work is too large for a URL. */
  newFileUrl: string | null;
  /** GitHub upload page of `works/` (fallback: the user drops the downloaded file there). */
  uploadUrl: string;
}

export interface PublishOptions {
  suffix?: string;
  now?: () => number;
}

/** Everything the publish dialog needs; pure (no network, no DOM). */
export function buildPublishPlan(project: GlyphProjectFile, rawName: string, opts: PublishOptions = {}): PublishPlan {
  const name = cleanWorkName(rawName);
  const fileName = `${workSlug(name, opts.suffix ?? randomSuffix())}.glyph`;
  const published: GlyphProjectFile = { ...project, name, savedAt: (opts.now ?? Date.now)() };
  const { branch } = COMMUNITY_GALLERY;
  const newFileUrl =
    `${GITHUB_REPO_URL}/new/${branch}/works?filename=${encodeURIComponent(fileName)}` +
    `&value=${encodeURIComponent(JSON.stringify(published))}`;
  return {
    name,
    path: `works/${fileName}`,
    fileName,
    project: published,
    newFileUrl: newFileUrl.length <= PUBLISH_LIMITS.MAX_NEW_FILE_URL_CHARS ? newFileUrl : null,
    uploadUrl: `${GITHUB_REPO_URL}/upload/${branch}/works`,
  };
}

/** Opens a GitHub page of the gallery repository in a new tab, without opener or referrer. */
export function openGalleryRepoPage(url: string, open: typeof window.open = window.open.bind(window)): boolean {
  if (!url.startsWith(`${GITHUB_REPO_URL}/`)) return false;
  open(url, '_blank', 'noopener,noreferrer');
  return true;
}
