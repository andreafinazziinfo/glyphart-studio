import { lookupDataText } from './i18n';
import { getUiLocale, type UiLocale } from './locale';

/** Kinds of display data with translated texts (see `messages/data.en.ts`). */
export type DataTextKind =
  | 'scene'
  | 'renderStyle'
  | 'ramp'
  | 'palette'
  | 'template'
  | 'templateCategory'
  | 'sculpture'
  | 'svgIcon'
  | 'onlineModel'
  | 'assetSource'
  | 'assetCategory'
  | 'glsl';

/**
 * Display text of a data item (`src/data/`) in the UI language. The Italian source text lives in the data file
 * and is the fallback; other locales override it by `kind.id.field` (ADR-014).
 */
export function dataText(kind: DataTextKind, id: string, field: string, source: string, locale: UiLocale = getUiLocale()): string {
  if (locale === 'it') return source;
  return lookupDataText(locale, `${kind}.${id}.${field}`) ?? source;
}
