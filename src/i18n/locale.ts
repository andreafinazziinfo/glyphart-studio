/**
 * Single source of truth for the UI language (TD-024 / TD-014).
 *
 * The UI strings are Italian today. `index.html` takes its `<html lang>` from `UI_LOCALE` at build time
 * (see the `glyphart-ui-locale` plugin in `vite.config.ts`) and `applyDocumentLocale()` sets the same value at
 * runtime, so a future i18n layer only has to change this constant (or call `setUiLocale`) to keep the
 * document language, screen reader pronunciation and `Intl` formatting consistent.
 */
export type UiLocale = 'it' | 'en';

export const UI_LOCALE: UiLocale = 'it';

const RTL_LOCALES: ReadonlySet<string> = new Set(['ar', 'he', 'fa', 'ur']);

let current: UiLocale = UI_LOCALE;

export function getUiLocale(): UiLocale {
  return current;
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
