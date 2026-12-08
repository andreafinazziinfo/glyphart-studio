/**
 * Tiny typed i18n layer (TD-014, ADR-014). No dependency: a flat message catalogue per locale
 * (`./messages/it.ts` is the reference, `./messages/en.ts` must have the same keys), `{name}`
 * interpolation, plural forms through `Intl.PluralRules` and locale-aware number/date formatting.
 *
 * Catalogues are loaded on demand (`import()`), so only the active one is downloaded; `initI18n()`
 * loads it before the first render. The active locale lives in an ADR-008 store (`localeStore`) so
 * components re-render when it changes (`useI18n`), while plain code can call `t()` at any time.
 */
import { useMemo } from 'react';
import { createStore, useStore } from '../state/createStore';
import {
  detectLocale,
  getUiLocale,
  readStoredLocale,
  setUiLocale,
  storeLocale,
  UI_LOCALE,
  type UiLocale,
} from './locale';
import type { Catalogue, MessageKey, MessageValue, ParamValue, TArgs, TFunction } from './types';

export interface LocaleState {
  locale: UiLocale;
}

/**
 * Module-level on purpose (unlike the per-instance App slices of ADR-008): the UI language is global to the
 * document (`<html lang>`, `Intl`), and code outside React (toasts built in handlers, pure helpers) reads it.
 */
export const localeStore = createStore<LocaleState>({ locale: getUiLocale() });

interface Registry {
  catalogues: Partial<Record<UiLocale, Catalogue>>;
  dataTexts: Partial<Record<UiLocale, Readonly<Record<string, string>>>>;
}

/**
 * Loaded catalogues live on `globalThis` so a re-evaluated copy of this module (Vite HMR, tests that reset the
 * module registry) still sees them instead of rendering raw keys.
 */
const REGISTRY_KEY = Symbol.for('glyphart.i18n.registry');
const registry: Registry = ((globalThis as Record<symbol, unknown>)[REGISTRY_KEY] as Registry | undefined) ??
  ((globalThis as Record<symbol, unknown>)[REGISTRY_KEY] = { catalogues: {}, dataTexts: {} } as Registry);
const catalogues = registry.catalogues;

/**
 * Translations of display texts that live in `src/data/` (scene, template, asset and preset descriptions).
 * The Italian text stays in the data files (the source); other locales map `kind.id.field` to their text.
 */
const dataTexts = registry.dataTexts;

interface LoadedLocale {
  catalogue: Catalogue;
  data?: Readonly<Record<string, string>>;
}

const loaders: Record<UiLocale, () => Promise<LoadedLocale>> = {
  it: () => import('./messages/it').then((m) => ({ catalogue: m.it })),
  en: () =>
    Promise.all([import('./messages/en'), import('./messages/data.en')]).then(([m, d]) => ({
      catalogue: m.en,
      data: d.enData,
    })),
};

/** Makes a catalogue available synchronously (tests, or a catalogue bundled by the caller). */
export function registerCatalogue(locale: UiLocale, catalogue: Catalogue, data?: Readonly<Record<string, string>>): void {
  catalogues[locale] = catalogue;
  if (data) dataTexts[locale] = data;
}

/** Translated data text for `kind.id.field`, or undefined when the locale has none (callers keep the source text). */
export function lookupDataText(locale: UiLocale, key: string): string | undefined {
  return dataTexts[locale]?.[key];
}

export function isCatalogueLoaded(locale: UiLocale): boolean {
  return catalogues[locale] !== undefined;
}

export async function loadCatalogue(locale: UiLocale): Promise<void> {
  if (catalogues[locale]) return;
  const loaded = await loaders[locale]();
  registerCatalogue(locale, loaded.catalogue, loaded.data);
}

const pluralRules = new Map<UiLocale, Intl.PluralRules>();
const numberFormats = new Map<UiLocale, Intl.NumberFormat>();

function plural(locale: UiLocale): Intl.PluralRules {
  let rules = pluralRules.get(locale);
  if (!rules) {
    rules = new Intl.PluralRules(locale);
    pluralRules.set(locale, rules);
  }
  return rules;
}

/** Locale-aware number formatting (grouping and decimal separator). */
export function formatNumber(value: number, options?: Intl.NumberFormatOptions, locale: UiLocale = getUiLocale()): string {
  if (options) return new Intl.NumberFormat(locale, options).format(value);
  let fmt = numberFormats.get(locale);
  if (!fmt) {
    fmt = new Intl.NumberFormat(locale, { maximumFractionDigits: 6 });
    numberFormats.set(locale, fmt);
  }
  return fmt.format(value);
}

/** Locale-aware date/time formatting. */
export function formatDate(
  value: Date | number,
  options: Intl.DateTimeFormatOptions = { dateStyle: 'medium', timeStyle: 'short' },
  locale: UiLocale = getUiLocale()
): string {
  return new Intl.DateTimeFormat(locale, options).format(value);
}

function lookup(locale: UiLocale, key: MessageKey): MessageValue | undefined {
  return catalogues[locale]?.[key] ?? catalogues[UI_LOCALE]?.[key] ?? catalogues.it?.[key];
}

function interpolate(template: string, locale: UiLocale, params: Record<string, ParamValue> | undefined): string {
  if (!params) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = params[name];
    if (value === undefined) return match;
    return typeof value === 'number' ? formatNumber(value, undefined, locale) : value;
  });
}

/** Translates `key` in `locale`; falls back to another loaded catalogue, then to the key itself. */
export function translate(locale: UiLocale, key: MessageKey, params?: Record<string, ParamValue>): string {
  const value = lookup(locale, key);
  if (value === undefined) return key;
  if (typeof value === 'string') return interpolate(value, locale, params);
  const count = Number(params?.count ?? 0);
  const category = count === 0 && value.zero !== undefined ? 'zero' : plural(locale).select(count);
  const form = category === 'one' ? value.one : category === 'zero' && value.zero !== undefined ? value.zero : value.other;
  return interpolate(form, locale, params);
}

/** Translates with the active locale (read at call time). */
export const t: TFunction = <K extends MessageKey>(key: K, ...args: TArgs<K>) =>
  translate(localeStore.getState().locale, key, args[0] as Record<string, ParamValue> | undefined);

/** Activates `locale`: loads its catalogue, updates `<html lang>`/`dir` and re-renders subscribed components. */
export async function setLocale(locale: UiLocale, options: { persist?: boolean } = {}): Promise<void> {
  await loadCatalogue(locale);
  if (options.persist !== false) storeLocale(locale);
  setUiLocale(locale);
  localeStore.setState({ locale });
}

/** Synchronous switch to an already loaded catalogue (tests, `registerCatalogue` callers). */
export function setLoadedLocale(locale: UiLocale): void {
  if (!catalogues[locale]) throw new Error(`Message catalogue "${locale}" is not loaded`);
  if (typeof document === 'undefined') localeStore.setState({ locale });
  else {
    setUiLocale(locale);
    localeStore.setState({ locale });
  }
}

/**
 * Detects the locale (stored choice, then `navigator.languages`, then English) and loads its catalogue.
 * Called once before the first render. A failed download falls back to the other catalogue.
 */
export async function initI18n(
  languages: readonly string[] | undefined = typeof navigator === 'undefined' ? undefined : navigator.languages
): Promise<UiLocale> {
  const locale = detectLocale(readStoredLocale(), languages);
  try {
    await setLocale(locale, { persist: false });
    return locale;
  } catch {
    const other: UiLocale = locale === 'it' ? 'en' : 'it';
    await setLocale(other, { persist: false });
    return other;
  }
}

export interface I18n {
  locale: UiLocale;
  t: TFunction;
  setLocale: (locale: UiLocale) => Promise<void>;
  formatNumber: (value: number, options?: Intl.NumberFormatOptions) => string;
  formatDate: (value: Date | number, options?: Intl.DateTimeFormatOptions) => string;
}

const selectLocale = (s: LocaleState) => s.locale;

/** Subscribes a component to the active locale; `t` changes identity when the locale changes. */
export function useI18n(): I18n {
  const locale = useStore(localeStore, selectLocale);
  return useMemo<I18n>(
    () => ({
      locale,
      t: <K extends MessageKey>(key: K, ...args: TArgs<K>) =>
        translate(locale, key, args[0] as Record<string, ParamValue> | undefined),
      setLocale: (next) => setLocale(next),
      formatNumber: (value, options) => formatNumber(value, options, locale),
      formatDate: (value, options) => formatDate(value, options, locale),
    }),
    [locale]
  );
}
