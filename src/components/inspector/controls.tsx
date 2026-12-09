import React, { useId } from 'react';
import { useI18n } from '../../i18n/i18n';

interface SliderRowProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  defaultValue?: number;
  display?: string;
  onChange: (val: number) => void;
}

export const SliderRow: React.FC<SliderRowProps> = ({
  label,
  value,
  min,
  max,
  step,
  defaultValue,
  display,
  onChange,
}) => {
  const { t } = useI18n();
  const inputId = useId();
  const canReset = defaultValue !== undefined;
  const isModified = canReset && Math.abs(value - defaultValue) > step * 0.25;

  return (
    <div className="space-y-1.5 group">
      <div className="flex items-center justify-between text-[11px] gap-2">
        <label
          htmlFor={inputId}
          onDoubleClick={() => {
            if (canReset) onChange(defaultValue);
          }}
          title={
            canReset
              ? t('inspector.resetHint', { value: defaultValue.toFixed(step < 1 ? 2 : 0) })
              : undefined
          }
          className={`inline-flex items-center gap-1.5 select-none transition-colors ${
            canReset
              ? 'text-white/75 hover:text-sky-200 cursor-pointer'
              : 'text-white/70'
          }`}
        >
          <span>{label}</span>
          {isModified && (
            <span
              className="w-1.5 h-1.5 rounded-full bg-sky-400/80 shrink-0"
              aria-hidden="true"
            />
          )}
          {canReset && (
            <span
              aria-hidden="true"
              className="opacity-0 group-hover:opacity-100 text-[9px] font-mono text-sky-300/75 transition-opacity"
            >
              ↺ 2×
            </span>
          )}
        </label>
        <span className="font-mono text-sky-300 tabular-nums shrink-0">
          {display ?? value.toFixed(step < 1 ? 2 : 0)}
        </span>
      </div>
      <input
        id={inputId}
        type="range"
        aria-valuetext={display ?? value.toFixed(step < 1 ? 2 : 0)}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="studio-slider"
      />
    </div>
  );
};

interface ToggleRowProps {
  label: string;
  hint?: string;
  badge?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}

export const ToggleRow: React.FC<ToggleRowProps> = ({ label, hint, badge, checked, onChange }) => (
  <button
    type="button"
    role="switch"
    aria-checked={checked}
    onClick={() => onChange(!checked)}
    className="w-full flex items-center justify-between gap-3 py-2 px-3 rounded-xl bg-white/[0.03] hover:bg-white/[0.06] border border-white/[0.07] transition-colors text-left"
  >
    <div className="min-w-0">
      <div className="text-xs text-white/90 font-medium flex items-center gap-1.5">
        <span className="truncate">{label}</span>
        {badge && (
          <span className="px-1 py-0.5 rounded bg-amber-500/15 border border-amber-400/30 font-mono text-[8px] uppercase text-amber-200 shrink-0">
            {badge}
          </span>
        )}
      </div>
      {hint && <div className="text-[10px] text-glyph-muted truncate">{hint}</div>}
    </div>
    <div
      className={`w-9 h-5 rounded-full transition-colors p-0.5 shrink-0 ${
        checked ? 'bg-sky-500' : 'bg-white/15'
      }`}
    >
      <div
        className={`w-4 h-4 rounded-full bg-white shadow transition-transform ${
          checked ? 'translate-x-4' : 'translate-x-0'
        }`}
      />
    </div>
  </button>
);
