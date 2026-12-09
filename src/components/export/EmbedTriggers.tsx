import React from 'react';
import { useI18n } from '../../i18n/i18n';
import type { StudioConfig } from '../../types/studio';

interface EmbedTriggersProps {
  config: StudioConfig;
  onUpdateConfig: (patch: Partial<StudioConfig>) => void;
}

/** Web embed interactive triggers (auto-pause, scroll reactive, hover boost). */
export const EmbedTriggers: React.FC<EmbedTriggersProps> = ({ config, onUpdateConfig }) => {
  const { t } = useI18n();
  return (
    <div className="p-3 rounded-xl bg-sky-500/[0.06] border border-sky-400/20 flex flex-wrap items-center justify-between gap-2 text-[11px]">
      <span className="font-mono text-sky-200 uppercase text-[10px]">
        {t('export.embedTriggers')}
      </span>
      <div className="flex flex-wrap items-center gap-3">
        <label className="flex items-center gap-1.5 text-white/85 cursor-pointer">
          <input
            type="checkbox"
            checked={config.embedAutoPause}
            onChange={(e) => onUpdateConfig({ embedAutoPause: e.target.checked })}
          />
          <span>Auto-Pause Offscreen</span>
        </label>
        <label className="flex items-center gap-1.5 text-white/85 cursor-pointer">
          <input
            type="checkbox"
            checked={config.embedScrollReactive}
            onChange={(e) => onUpdateConfig({ embedScrollReactive: e.target.checked })}
          />
          <span>Scroll Reactive</span>
        </label>
        <label className="flex items-center gap-1.5 text-white/85 cursor-pointer">
          <input
            type="checkbox"
            checked={config.embedHoverBoost}
            onChange={(e) => onUpdateConfig({ embedHoverBoost: e.target.checked })}
          />
          <span>Hover Boost</span>
        </label>
      </div>
    </div>
  );
};
