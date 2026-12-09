import React from 'react';

export interface NodeSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  display?: string;
  disabled?: boolean;
  accent?: 'sky' | 'purple' | 'emerald';
  onChange: (val: number) => void;
}

export const NodeSlider: React.FC<NodeSliderProps> = ({
  label,
  value,
  min,
  max,
  step,
  display,
  disabled = false,
  accent = 'sky',
  onChange,
}) => (
  <div className={`space-y-1 ${disabled ? 'opacity-35 pointer-events-none' : ''}`}>
    <div className="flex items-center justify-between text-[10px] leading-none">
      <span className="text-white/65 tracking-wide">{label}</span>
      <span
        className={`font-mono tabular-nums ${
          accent === 'emerald'
            ? 'text-emerald-300'
            : accent === 'purple'
            ? 'text-purple-300'
            : 'text-sky-300'
        }`}
      >
        {display ?? value.toFixed(step < 1 ? 2 : 0)}
      </span>
    </div>
    <input
      type="range"
      aria-label={label}
      aria-valuetext={display ?? value.toFixed(step < 1 ? 2 : 0)}
      min={min}
      max={max}
      step={step}
      value={value}
      disabled={disabled}
      onChange={(e) => onChange(Number(e.target.value))}
      onPointerDown={(e) => e.stopPropagation()}
      className={`nodrag nopan studio-slider ${
        accent === 'emerald'
          ? 'node-slider-emerald'
          : accent === 'purple'
          ? 'node-slider-purple'
          : ''
      }`}
    />
  </div>
);

export interface NodeTogglePillProps {
  label: string;
  checked: boolean;
  disabled?: boolean;
  accent?: 'sky' | 'purple';
  onChange: (checked: boolean) => void;
}

export const NodeTogglePill: React.FC<NodeTogglePillProps> = ({
  label,
  checked,
  disabled = false,
  accent = 'sky',
  onChange,
}) => (
  <button
    type="button"
    aria-pressed={checked}
    disabled={disabled}
    onClick={() => onChange(!checked)}
    onPointerDown={(e) => e.stopPropagation()}
    className={`nodrag nopan flex items-center justify-between gap-1.5 px-2 py-1.5 rounded-lg text-[10px] font-mono border transition-all ${
      disabled ? 'opacity-35 pointer-events-none' : 'cursor-pointer'
    } ${
      checked
        ? accent === 'purple'
          ? 'bg-purple-500/20 border-purple-400/50 text-purple-200 shadow-[0_0_12px_rgba(168,85,247,0.2)]'
          : 'bg-sky-500/20 border-sky-400/50 text-sky-200 shadow-[0_0_12px_rgba(56,189,248,0.2)]'
        : 'bg-white/[0.03] border-white/10 text-glyph-muted hover:text-white/80 hover:border-white/20'
    }`}
  >
    <span className="truncate">{label}</span>
    <span
      className={`w-2 h-2 rounded-full shrink-0 transition-colors ${
        checked
          ? accent === 'purple'
            ? 'bg-purple-400 shadow-[0_0_6px_#c084fc]'
            : 'bg-sky-400 shadow-[0_0_6px_#38bdf8]'
          : 'bg-white/20'
      }`}
    />
  </button>
);

export interface NodeCardShellProps {
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  accent: 'sky' | 'purple' | 'cyan' | 'emerald';
  selected?: boolean;
  bypassed?: boolean;
  statusControl?: React.ReactNode;
  children: React.ReactNode;
}

export const NodeCardShell: React.FC<NodeCardShellProps> = ({
  title,
  subtitle,
  icon,
  accent,
  selected,
  bypassed = false,
  statusControl,
  children,
}) => {
  const accentRing = bypassed
    ? 'border-amber-400/35 shadow-[0_12px_35px_rgba(0,0,0,0.75)]'
    : selected
    ? accent === 'emerald'
      ? 'border-emerald-400/80 shadow-[0_0_28px_rgba(52,211,153,0.32),0_12px_35px_rgba(0,0,0,0.8)]'
      : accent === 'purple'
      ? 'border-purple-400/80 shadow-[0_0_28px_rgba(168,85,247,0.32),0_12px_35px_rgba(0,0,0,0.8)]'
      : 'border-sky-400/80 shadow-[0_0_28px_rgba(56,189,248,0.3),0_12px_35px_rgba(0,0,0,0.8)]'
    : accent === 'emerald'
    ? 'border-emerald-500/35 shadow-[0_0_20px_rgba(52,211,153,0.12),0_12px_35px_rgba(0,0,0,0.75)]'
    : accent === 'purple'
    ? 'border-purple-500/30 shadow-[0_0_20px_rgba(168,85,247,0.1),0_12px_35px_rgba(0,0,0,0.75)]'
    : 'border-sky-500/25 shadow-[0_0_20px_rgba(56,189,248,0.1),0_12px_35px_rgba(0,0,0,0.75)]';

  const headerBg = bypassed
    ? 'from-amber-500/15 via-amber-500/5 to-transparent border-amber-400/20'
    : accent === 'emerald'
    ? 'from-emerald-500/20 via-teal-500/10 to-transparent border-emerald-400/25'
    : accent === 'purple'
    ? 'from-purple-500/20 via-fuchsia-500/10 to-transparent border-purple-400/20'
    : accent === 'cyan'
    ? 'from-cyan-400/20 via-sky-500/10 to-transparent border-cyan-400/20'
    : 'from-sky-500/20 via-blue-500/10 to-transparent border-sky-400/20';

  const iconColor = bypassed
    ? 'text-amber-300 bg-amber-500/15 border-amber-400/30'
    : accent === 'emerald'
    ? 'text-emerald-300 bg-emerald-500/20 border-emerald-400/35'
    : accent === 'purple'
    ? 'text-purple-300 bg-purple-500/20 border-purple-400/35'
    : 'text-sky-300 bg-sky-500/20 border-sky-400/35';

  return (
    <div
      className={`w-[262px] rounded-2xl bg-[#0b0f1b] border transition-all duration-200 select-none ${accentRing}`}
    >
      <div
        className={`px-3 py-2.5 rounded-t-2xl bg-gradient-to-r border-b flex items-center justify-between gap-2 ${headerBg}`}
      >
        <div className="flex items-center gap-2 min-w-0">
          <div
            className={`w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 ${iconColor}`}
          >
            {icon}
          </div>
          <div className="min-w-0">
            <div className="text-[11px] font-semibold text-white tracking-tight truncate">
              {title}
            </div>
            <div className="text-[9px] font-mono uppercase tracking-wider text-glyph-muted truncate">
              {subtitle}
            </div>
          </div>
        </div>
        {statusControl}
      </div>
      <div className="p-3 space-y-2.5">{children}</div>
    </div>
  );
};
