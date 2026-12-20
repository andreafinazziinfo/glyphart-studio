import React from 'react';
import { Type } from 'lucide-react';
import { TEXT_REVEAL_LIMITS, TEXT_REVEAL_PRESET_IDS } from '../../animation/textReveal/types';
import { isTextRevealPresetId } from '../../animation/textReveal';
import { useI18n } from '../../i18n/i18n';
import type { StudioConfig } from '../../types/studio';

type RevealFields = Pick<
  StudioConfig,
  'kineticReveal' | 'kineticRevealDuration' | 'kineticRevealSeed' | 'kineticRevealLoop'
>;

interface KineticTextPanelProps {
  value: string;
  onChange: (text: string) => void;
  /**
   * Reveal controls (Piano v10 F5). Omitted = the panel is the text input only, as before.
   * `onChange` receives the config patch; choosing "none" clears the preset with `undefined`.
   */
  reveal?: { config: RevealFields; onChange: (patch: Partial<RevealFields>) => void };
}

const FIELD =
  'w-full px-2.5 py-1.5 rounded-lg bg-black/80 border border-white/15 focus:border-sky-400 text-xs font-mono text-white focus:outline-none';

/** Contextual panel of the kinetic typography scene. */
export const KineticTextPanel: React.FC<KineticTextPanelProps> = ({ value, onChange, reveal }) => {
  const { t } = useI18n();
  const preset = isTextRevealPresetId(reveal?.config.kineticReveal) ? reveal?.config.kineticReveal : undefined;
  return (
    <div className="mt-2 p-3 rounded-xl bg-sky-500/[0.07] border border-sky-400/25 space-y-2">
      <label htmlFor="ls-kinetic-text" className="flex items-center gap-1.5 text-[11px] font-mono text-sky-300">
        <Type className="w-3.5 h-3.5" aria-hidden="true" />
        <span>{t('left.kineticText')}</span>
      </label>
      <input
        id="ls-kinetic-text"
        type="text"
        maxLength={24}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={t('left.kineticPlaceholder')}
        className={FIELD}
      />
      {reveal && (
        <div className="pt-2 border-t border-sky-400/15 space-y-2">
          <label htmlFor="ls-reveal-preset" className="block text-[11px] font-mono text-sky-300">
            {t('left.reveal.title')}
          </label>
          <select
            id="ls-reveal-preset"
            value={preset ?? ''}
            onChange={(e) =>
              reveal.onChange({ kineticReveal: isTextRevealPresetId(e.target.value) ? e.target.value : undefined })
            }
            className={FIELD}
          >
            <option value="">{t('left.reveal.none')}</option>
            {TEXT_REVEAL_PRESET_IDS.map((id) => (
              <option key={id} value={id}>
                {t(`left.reveal.${id}`)}
              </option>
            ))}
          </select>
          {preset && (
            <>
              <label htmlFor="ls-reveal-duration" className="flex justify-between text-[10px] font-mono text-glyph-muted">
                <span>{t('left.reveal.duration')}</span>
                <span>{(reveal.config.kineticRevealDuration ?? 2).toFixed(1)}</span>
              </label>
              <input
                id="ls-reveal-duration"
                type="range"
                min={TEXT_REVEAL_LIMITS.minDuration}
                max={10}
                step={0.1}
                value={reveal.config.kineticRevealDuration ?? 2}
                onChange={(e) => reveal.onChange({ kineticRevealDuration: Number(e.target.value) })}
                className="w-full accent-sky-400"
              />
              <label htmlFor="ls-reveal-seed" className="block text-[10px] font-mono text-glyph-muted">
                {t('left.reveal.seed')}
              </label>
              <input
                id="ls-reveal-seed"
                type="number"
                min={0}
                max={TEXT_REVEAL_LIMITS.maxSeed}
                step={1}
                value={reveal.config.kineticRevealSeed ?? 1}
                onChange={(e) => reveal.onChange({ kineticRevealSeed: Math.trunc(Number(e.target.value) || 0) })}
                className={FIELD}
              />
              <label className="flex items-center gap-2 text-[11px] font-mono text-white/80">
                <input
                  type="checkbox"
                  checked={reveal.config.kineticRevealLoop === true}
                  onChange={(e) => reveal.onChange({ kineticRevealLoop: e.target.checked })}
                />
                <span>{t('left.reveal.loop')}</span>
              </label>
            </>
          )}
          <p className="text-[10px] leading-snug text-glyph-muted">{t('left.reveal.hint')}</p>
        </div>
      )}
    </div>
  );
};
