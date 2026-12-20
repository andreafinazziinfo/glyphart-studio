import { sanitizeStudioConfigPatch } from './configValidation';

/*
 * Import report (TD-049 d). Report only: it never changes what `mergeStudioConfig` returns. It runs the
 * same validator (`sanitizeStudioConfigPatch`, pure) on the untrusted config and lists what the
 * validator did not keep, so the user learns that a field was ignored instead of silently getting a default.
 */

/** Keys of a project / legacy file that are not part of `StudioConfig` and are never an import loss. */
const NON_CONFIG_KEYS: ReadonlySet<string> = new Set(['format', 'version', 'name', 'savedAt', 'glyphForgeVersion']);
const NESTED_KEYS = ['audioRouting', 'pose', 'overlay', 'customShader'] as const;
const MAX_NAME_CHARS = 40;
/** Names shown to the user; the rest only counts. */
export const MAX_REPORTED_FIELDS = 6;

export interface DiscardedFields {
  /** Total number of discarded fields (top-level keys, nested keys, dropped layers). */
  count: number;
  /** At most `MAX_REPORTED_FIELDS` display-safe names. */
  names: string[];
}

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Field names come from an untrusted file: keep only a short, plain identifier. */
function displayName(name: string): string {
  return /^[\w.-]{1,40}$/.test(name) ? name : `${name.replace(/[^\w.-]/g, '?').slice(0, MAX_NAME_CHARS)}`;
}

function missingKeys(raw: Record<string, unknown>, kept: unknown): string[] {
  const keptRecord = isRecord(kept) ? kept : {};
  return Object.keys(raw).filter((k) => !(k in keptRecord));
}

/** Lists the fields of an untrusted config object that the import validator drops. */
export function findDiscardedFields(rawConfig: unknown): DiscardedFields {
  if (!isRecord(rawConfig)) return { count: 0, names: [] };
  const kept = sanitizeStudioConfigPatch(rawConfig) as Record<string, unknown>;
  const all: string[] = [];

  for (const key of missingKeys(rawConfig, kept)) {
    if (!NON_CONFIG_KEYS.has(key)) all.push(key);
  }
  for (const key of NESTED_KEYS) {
    const rawNested = rawConfig[key];
    if (!isRecord(rawNested) || !(key in kept)) continue;
    for (const inner of missingKeys(rawNested, kept[key])) all.push(`${key}.${inner}`);
    if (key === 'customShader' && isRecord(rawNested.uniforms) && isRecord(kept.customShader)) {
      const keptUniforms = (kept.customShader as Record<string, unknown>).uniforms;
      for (const u of missingKeys(rawNested.uniforms, keptUniforms)) all.push(`customShader.uniforms.${u}`);
    }
  }
  if (Array.isArray(rawConfig.layers) && Array.isArray(kept.layers)) {
    const dropped = rawConfig.layers.length - kept.layers.length;
    if (dropped > 0) all.push(`layers-dropped-${dropped}`);
  }

  return { count: all.length, names: all.slice(0, MAX_REPORTED_FIELDS).map(displayName) };
}

/** Raw `config` object of a `.glyph` / legacy-config JSON text, or null when it cannot be read. */
export function extractRawConfig(json: string): unknown {
  try {
    const parsed: unknown = JSON.parse(json);
    if (!isRecord(parsed)) return null;
    return typeof parsed.format === 'string' ? parsed.config : parsed;
  } catch {
    return null;
  }
}
