import React from 'react';
import { Type } from 'lucide-react';
import { useI18n } from '../../i18n/i18n';

interface KineticTextPanelProps {
  value: string;
  onChange: (text: string) => void;
}

/** Contextual panel of the kinetic typography scene. */
export const KineticTextPanel: React.FC<KineticTextPanelProps> = ({ value, onChange }) => {
  const { t } = useI18n();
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
        className="w-full px-2.5 py-1.5 rounded-lg bg-black/80 border border-white/15 focus:border-sky-400 text-xs font-mono text-white focus:outline-none"
      />
    </div>
  );
};
