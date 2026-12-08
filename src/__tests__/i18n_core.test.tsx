// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import {
  formatDate,
  formatNumber,
  initI18n,
  localeStore,
  setLoadedLocale,
  setLocale,
  t,
  translate,
  useI18n,
} from '../i18n/i18n';
import { dataText } from '../i18n/dataText';
import { detectLocale, getUiLocale, LOCALE_STORAGE_KEY, readStoredLocale, UI_LOCALE } from '../i18n/locale';
import { it as itMessages } from '../i18n/messages/it';
import { en } from '../i18n/messages/en';
import { enData } from '../i18n/messages/data.en';
import type { MessageKey } from '../i18n/types';
import { LanguageSwitcher } from '../components/LanguageSwitcher';
import { ASCII_RAMPS, PALETTE_PRESETS, RENDER_STYLES, SCENES } from '../data/presets';
import { GLSL_STARTER_PRESETS, TEMPLATES } from '../data/templates';
import { CC0_EXTERNAL_SOURCES, CC0_ONLINE_MODELS, SCULPTURE_CATALOG, SVG_3D_ICONS } from '../data/assetLibrary';
// @ts-expect-error plain .mjs script without type declarations
import { looksItalian, scanRoots, scanSource } from '../../scripts/i18n-scan.mjs';

afterEach(() => {
  localStorage.clear();
  setLoadedLocale('it');
});

const placeholders = (v: unknown): string[] => {
  const text = typeof v === 'string' ? v : Object.values(v as Record<string, string>).join(' ');
  return [...new Set([...text.matchAll(/\{(\w+)\}/g)].map((m) => m[1]))].sort();
};

describe('message catalogues', () => {
  it('have exactly the same keys, placeholders and plural shapes', () => {
    const itKeys = Object.keys(itMessages).sort();
    const enKeys = Object.keys(en).sort();
    expect(enKeys).toEqual(itKeys);
    for (const key of itKeys as MessageKey[]) {
      const a = itMessages[key] as unknown;
      const b = en[key] as unknown;
      expect(typeof b, key).toBe(typeof a);
      expect(placeholders(b), key).toEqual(placeholders(a));
      if (typeof a === 'object') expect(Object.keys(b as object).sort(), key).toEqual(Object.keys(a as object).sort());
    }
  });

  it('has no empty message and no Italian left in English', () => {
    for (const [key, value] of Object.entries(en)) {
      if (key === 'lang.switchTo') continue; // names "Italiano" in its own language on purpose
      const forms = typeof value === 'string' ? [value] : Object.values(value);
      for (const f of forms) {
        expect(f.trim().length, key).toBeGreaterThan(0);
        expect(looksItalian(f), `${key}: ${f}`).toBe(false);
      }
    }
  });

  it('types: unknown keys and missing placeholders are compile errors', () => {
    // These lines are checked by `tsc` (npm run typecheck); at runtime they just return strings.
    // @ts-expect-error unknown key
    t('nope.missing');
    // @ts-expect-error placeholder {name} is required
    t('app.templateApplied');
    // @ts-expect-error plural messages need `count`
    t('palette.count', {});
    expect(t('app.templateApplied', { name: 'X' })).toBe('Template "X" applicato!');
  });
});

describe('t()', () => {
  it('interpolates parameters and formats numbers with Intl', () => {
    expect(translate('en', 'app.templateApplied', { name: 'Wolf' })).toBe('Template "Wolf" applied!');
    // Italian CLDR groups from 5 digits (minimumGroupingDigits = 2), English from 4.
    expect(translate('it', 'gallery.errFull', { max: 12000 })).toContain('12.000');
    expect(translate('en', 'gallery.errFull', { max: 1200 })).toContain('1,200');
  });

  it('selects plural forms per locale', () => {
    expect(translate('it', 'palette.count', { count: 1 })).toBe('1 comando');
    expect(translate('it', 'palette.count', { count: 3 })).toBe('3 comandi');
    expect(translate('en', 'palette.count', { count: 1 })).toBe('1 command');
    expect(translate('en', 'palette.count', { count: 0 })).toBe('0 commands');
  });

  it('falls back to the key for a key no catalogue has', () => {
    expect(translate('en', 'missing.key' as MessageKey)).toBe('missing.key');
  });

  it('reads the active locale at call time', () => {
    expect(t('header.export')).toBe('Esporta');
    setLoadedLocale('en');
    expect(t('header.export')).toBe('Export');
  });

  it('formats numbers and dates with the active locale', () => {
    expect(formatNumber(12345.5)).toBe('12.345,5');
    setLoadedLocale('en');
    expect(formatNumber(1234.5)).toBe('1,234.5');
    expect(formatDate(Date.UTC(2026, 0, 15), { year: 'numeric', timeZone: 'UTC' })).toBe('2026');
  });
});

describe('locale detection and persistence', () => {
  it('detects Italian for it* browsers and English otherwise', () => {
    expect(detectLocale(null, ['it-IT', 'en'])).toBe('it');
    expect(detectLocale(null, ['it-CH'])).toBe('it');
    expect(detectLocale(null, ['en-US', 'it'])).toBe('en');
    expect(detectLocale(null, ['de-DE', 'fr'])).toBe('en');
    expect(detectLocale(null, ['de-DE', 'it'])).toBe('it');
    expect(detectLocale(null, [])).toBe(UI_LOCALE);
    expect(detectLocale(null, undefined)).toBe('en');
  });

  it('a stored choice wins over the browser languages; invalid values are ignored', () => {
    expect(detectLocale('en', ['it-IT'])).toBe('en');
    expect(detectLocale('fr', ['it-IT'])).toBe('it');
  });

  it('setLocale persists the choice and updates <html lang> and dir', async () => {
    await setLocale('en');
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBe('en');
    expect(readStoredLocale()).toBe('en');
    expect(document.documentElement.lang).toBe('en');
    expect(document.documentElement.dir).toBe('ltr');
    expect(getUiLocale()).toBe('en');
    expect(localeStore.getState().locale).toBe('en');
  });

  it('initI18n uses the stored choice, then the browser languages, without persisting detection', async () => {
    expect(await initI18n(['en-GB'])).toBe('en');
    expect(localStorage.getItem(LOCALE_STORAGE_KEY)).toBeNull();
    expect(await initI18n(['it-IT'])).toBe('it');
    localStorage.setItem(LOCALE_STORAGE_KEY, 'en');
    expect(await initI18n(['it-IT'])).toBe('en');
  });
});

describe('useI18n and the language switcher', () => {
  function Probe() {
    const { t: tr } = useI18n();
    return <p>{tr('header.export')}</p>;
  }

  it('re-renders subscribed components when the locale changes', async () => {
    render(
      <>
        <Probe />
        <LanguageSwitcher />
      </>
    );
    expect(screen.getByText('Esporta')).toBeInTheDocument();
    await act(async () => {
      await setLocale('en');
    });
    expect(screen.getByText('Export')).toBeInTheDocument();
    expect((screen.getByTestId('language-switcher') as HTMLSelectElement).value).toBe('en');
    expect(screen.getByLabelText('Language')).toBeInTheDocument();
  });
});

describe('data display texts', () => {
  const entries: [string, string][] = [];
  for (const s of SCENES) entries.push([`scene.${s.id}.name`, s.name], [`scene.${s.id}.description`, s.description]);
  for (const s of RENDER_STYLES) entries.push([`renderStyle.${s.id}.desc`, s.desc]);
  for (const [k, r] of Object.entries(ASCII_RAMPS)) entries.push([`ramp.${k}.name`, r.name]);
  for (const p of PALETTE_PRESETS) entries.push([`palette.${p.id}.name`, p.name]);
  for (const tpl of TEMPLATES)
    entries.push([`template.${tpl.id}.name`, tpl.name], [`template.${tpl.id}.description`, tpl.description], [`templateCategory.${tpl.category}.name`, tpl.category]);
  for (const g of GLSL_STARTER_PRESETS) entries.push([`glsl.${g.id}.description`, g.description]);
  for (const s of SCULPTURE_CATALOG)
    entries.push([`sculpture.${s.id}.name`, s.name], [`sculpture.${s.id}.description`, s.description], [`assetCategory.${s.category}.name`, s.category]);
  for (const s of SVG_3D_ICONS)
    entries.push([`svgIcon.${s.id}.name`, s.name], [`svgIcon.${s.id}.description`, s.description], [`assetCategory.${s.category}.name`, s.category]);
  for (const s of CC0_ONLINE_MODELS) entries.push([`onlineModel.${s.id}.description`, s.description], [`assetCategory.${s.category}.name`, s.category]);
  for (const s of CC0_EXTERNAL_SOURCES) entries.push([`assetSource.${s.id}.description`, s.description]);

  it('every Italian data text has an English translation', () => {
    const missing = entries.filter(([key, text]) => (looksItalian(text) || /[àèéìòù]/i.test(text)) && !(key in enData));
    expect(missing).toEqual([]);
  });

  it('every English data entry points to an existing data item', () => {
    const keys = new Set(entries.map(([k]) => k));
    expect(Object.keys(enData).filter((k) => !keys.has(k))).toEqual([]);
  });

  it('dataText keeps the Italian source in Italian and translates in English', () => {
    const wolf = SCULPTURE_CATALOG.find((s) => s.id === 'wolf_lowpoly')!;
    expect(dataText('sculpture', wolf.id, 'name', wolf.name, 'it')).toBe('Lupo Low-Poly');
    expect(dataText('sculpture', wolf.id, 'name', wolf.name, 'en')).toBe('Low-Poly Wolf');
    expect(dataText('scene', 'ribbons', 'name', 'Liquid Ribbons 3D', 'en')).toBe('Liquid Ribbons 3D');
  });
});

describe('hard-coded Italian guard (scripts/i18n-scan.mjs)', () => {
  it('flags Italian prose and ignores code-like strings', () => {
    const hits = scanSource(
      'x.tsx',
      `const a = <p title="Salva progetto">Esporta il file</p>;
const b = 'flex items-center gap-2';
const c = 'model_3d';
// i18n-ignore
const d = 'lupo cyber con bloom';
logger.warn('Il file non è valido');`
    ) as { line: number }[];
    expect(hits.map((h) => h.line)).toEqual([1, 1]);
  });

  it('finds no hard-coded Italian UI string outside the catalogues', () => {
    const hits = scanRoots() as { file: string; line: number; text: string }[];
    expect(hits.map((h) => `${h.file}:${h.line} ${h.text}`)).toEqual([]);
  });
});
