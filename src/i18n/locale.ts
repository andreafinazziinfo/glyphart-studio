/**
 * Single source of truth for the UI language (TD-024 / TD-014, ADR-012, ADR-014).
 *
 * `index.html` takes its build-time `<html lang>` from `UI_LOCALE` (the `glyphart-ui-locale` plugin in
 * `vite.config.ts`); at startup `initI18n()` (`src/i18n/i18n.ts`) detects the user's language and calls
 * `setUiLocale`, which keeps the document language, text direction and `Intl` formatting consistent.
 */
export type UiLocale = 'it' | 'en';

export const SUPPORTED_LOCALES: readonly UiLocale[] = ['en', 'it'];

/** Default UI locale: used for browsers whose languages match no supported locale, and as the served `<html lang>`. */
export const UI_LOCALE: UiLocale = 'en';

/** localStorage key of the language explicitly chosen by the user. */
export const LOCALE_STORAGE_KEY = 'glyphart_locale';

const RTL_LOCALES: ReadonlySet<string> = new Set(['ar', 'he', 'fa', 'ur']);

/**
 * Starts from the document language when it is a supported locale, so a re-evaluated module (HMR, tests that
 * reset the module registry) keeps the active language instead of falling back to the default.
 */
let current: UiLocale = (() => {
  const lang = typeof document === 'undefined' ? null : document.documentElement.lang;
  return isUiLocale(lang) ? lang : UI_LOCALE;
})();

export function getUiLocale(): UiLocale {
  return current;
}

export function isUiLocale(value: unknown): value is UiLocale {
  return typeof value === 'string' && (SUPPORTED_LOCALES as readonly string[]).includes(value);
}

/**
 * Picks the UI locale: a valid stored choice wins; otherwise the first browser language that matches a
 * supported locale (`it-CH` -> `it`, `en-GB` -> `en`); otherwise `UI_LOCALE` (English).
 */
export function detectLocale(stored: string | null | undefined, languages: readonly string[] | undefined): UiLocale {
  if (isUiLocale(stored)) return stored;
  for (const tag of languages ?? []) {
    const base = tag.toLowerCase().split('-')[0];
    if (isUiLocale(base)) return base;
  }
  return UI_LOCALE;
}

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** The stored explicit choice, or null (missing, invalid or storage unavailable). */
export function readStoredLocale(): UiLocale | null {
  try {
    const raw = storage()?.getItem(LOCALE_STORAGE_KEY) ?? null;
    return isUiLocale(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function storeLocale(locale: UiLocale): void {
  try {
    storage()?.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // storage full or blocked: the choice simply does not survive a reload
  }
}

/** Writes `lang` and `dir` of the document element from a locale tag. */
export function applyDocumentLocale(locale: UiLocale = current, doc: Document = document): void {
  doc.documentElement.lang = locale;
  doc.documentElement.dir = RTL_LOCALES.has(locale.split('-')[0]) ? 'rtl' : 'ltr';
}

/** Switches the active UI locale and updates the document language. */
export function setUiLocale(locale: UiLocale, doc: Document = document): void {
  current = locale;
  applyDocumentLocale(locale, doc);
}
