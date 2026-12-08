import { Languages } from 'lucide-react';
import { useId } from 'react';
import { useI18n } from '../i18n/i18n';
import { isUiLocale, SUPPORTED_LOCALES, type UiLocale } from '../i18n/locale';
import { logger } from '../utils/logger';

/** Native names: each option is shown in its own language, whatever the active locale (ADR-014). */
// i18n-ignore: native language names are shown as-is in every locale
export const LOCALE_NATIVE_NAMES: Record<UiLocale, string> = { en: 'English', it: 'Italiano' };

/** UI language selector (header and settings). The choice is persisted in localStorage. */
export function LanguageSwitcher({ className = '' }: { className?: string }) {
  const { locale, setLocale, t } = useI18n();
  const id = useId();
  return (
    <div className={`items-center gap-1 shrink-0 ${className}`}>
      <label htmlFor={id} className="sr-only">
        {t('lang.label')}
      </label>
      <Languages className="w-3.5 h-3.5 text-white/60 hidden 2xl:block" aria-hidden="true" />
      <select
        id={id}
        data-testid="language-switcher"
        value={locale}
        title={t('lang.label')}
        onChange={(e) => {
          const next = e.target.value;
          if (!isUiLocale(next)) return;
          setLocale(next).catch((err: unknown) => logger.scope('i18n').error('Locale switch failed', err));
        }}
        className="bg-white/[0.04] border border-white/10 rounded-lg text-[11px] font-mono text-white/80 px-1 py-1 hover:text-white"
      >
        {SUPPORTED_LOCALES.map((l) => (
          // Compact code in the header; the native name is the option's accessible label and tooltip.
          <option key={l} value={l} lang={l} label={l.toUpperCase()} title={LOCALE_NATIVE_NAMES[l]} aria-label={LOCALE_NATIVE_NAMES[l]} className="bg-[#05060a]">
            {LOCALE_NATIVE_NAMES[l]}
          </option>
        ))}
      </select>
    </div>
  );
}
