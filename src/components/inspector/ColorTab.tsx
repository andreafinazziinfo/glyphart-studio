import React from 'react';
import { DEFAULT_CONFIG, PALETTE_PRESETS } from '../../data/presets';
import { useI18n } from '../../i18n/i18n';
import { dataText } from '../../i18n/dataText';
import { SliderRow } from './controls';
import type { InspectorTabProps } from './SceneTab';

/** "Colori" tab: palette mode, curated palettes, custom colour stops and tone sliders. */
export const ColorTab: React.FC<InspectorTabProps> = ({ config, onChange }) => {
  const { t } = useI18n();

  const handleColorStop = (index: 0 | 1 | 2 | 3, value: string) => {
    const next: [string, string, string, string] = [...config.colors];
    next[index] = value;
    onChange({ colors: next, paletteId: 'custom', colorMode: 'palette' });
  };

  return (
    <>
  <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-white/[0.04] border border-white/10">
    <button
      type="button"
      aria-pressed={config.colorMode === 'palette'}
      onClick={() => onChange({ colorMode: 'palette' })}
      className={`py-1.5 rounded-lg text-xs font-medium transition-colors ${
        config.colorMode === 'palette'
          ? 'bg-sky-500/25 text-white border border-sky-400/40'
          : 'text-white/55 hover:text-white'
      }`}
    >
      Palette 4-Stop
    </button>
    <button
      type="button"
      aria-pressed={config.colorMode === 'source'}
      onClick={() => onChange({ colorMode: 'source' })}
      className={`py-1.5 rounded-lg text-xs font-medium transition-colors ${
        config.colorMode === 'source'
          ? 'bg-purple-500/25 text-white border border-purple-400/40'
          : 'text-white/55 hover:text-white'
      }`}
    >
      {t('inspector.originalColor')}
    </button>
  </div>

  <div className="space-y-2">
    <div className="text-[11px] text-white/70">{t('inspector.palettes')}</div>
    <div className="space-y-1.5">
      {PALETTE_PRESETS.map((p) => {
        const active = config.paletteId === p.id && config.colorMode === 'palette';
        return (
          <button
            key={p.id}
            type="button"
            aria-pressed={active}
            onClick={() =>
              onChange({
                paletteId: p.id,
                colors: [...p.colors],
                colorMode: 'palette',
              })
            }
            className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border transition-all ${
              active
                ? 'bg-white/[0.08] border-sky-400/50 text-white'
                : 'bg-white/[0.02] border-white/[0.07] text-white/70 hover:border-white/20'
            }`}
          >
            <span className="text-xs font-medium">{dataText('palette', p.id, 'name', p.name)}</span>
            <div className="flex items-center gap-1">
              {p.colors.map((hex, i) => (
                <span
                  key={i}
                  className="w-3.5 h-3.5 rounded-full border border-white/25"
                  style={{ backgroundColor: hex }}
                />
              ))}
            </div>
          </button>
        );
      })}
    </div>
  </div>

  <div className="space-y-2 pt-2 border-t border-white/10">
    <div className="text-[11px] text-white/70">{t('inspector.customStops')}</div>
    <div className="grid grid-cols-4 gap-2">
      {([t('inspector.stopShadow'), t('inspector.stopMid1'), t('inspector.stopMid2'), t('inspector.stopLight')] as const).map((label, idx) => (
        <label
          key={label}
          className="flex flex-col items-center gap-1.5 p-2 rounded-xl bg-white/[0.03] border border-white/10 cursor-pointer hover:border-sky-400/40"
        >
          <input
            type="color"
            value={config.colors[idx]}
            onChange={(e) => handleColorStop(idx as 0 | 1 | 2 | 3, e.target.value)}
            className="w-7 h-7 rounded cursor-pointer bg-transparent border-0"
          />
          <span className="text-[9px] font-mono text-white/60">{label}</span>
        </label>
      ))}
    </div>
  </div>

  <div className="space-y-4 pt-2 border-t border-white/10">
    <SliderRow
      label={t('inspector.contrast')}
      value={config.contrast}
      min={0.6}
      max={2.0}
      step={0.04}
      defaultValue={DEFAULT_CONFIG.contrast}
      onChange={(contrast) => onChange({ contrast })}
    />
    <SliderRow
      label={t('inspector.brightness')}
      value={config.brightness}
      min={-0.3}
      max={0.4}
      step={0.02}
      defaultValue={DEFAULT_CONFIG.brightness}
      onChange={(brightness) => onChange({ brightness })}
    />
  </div>
    </>
  );
};
