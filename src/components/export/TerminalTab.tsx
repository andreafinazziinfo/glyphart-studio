import React from 'react';
import { Terminal } from 'lucide-react';
import { useI18n } from '../../i18n/i18n';
import { AnsiActions } from './AnsiActions';
import { AnsiProgress } from './AnsiProgress';

interface TerminalTabProps {
  scene: string;
  busy: boolean;
  progress: number;
  ansiCols: number;
  setAnsiCols: (v: number) => void;
  ansiRows: number;
  setAnsiRows: (v: number) => void;
  ansiDuration: number;
  setAnsiDuration: (v: number) => void;
  ansiFps: number;
  setAnsiFps: (v: number) => void;
  ansiIncludeBg: boolean;
  setAnsiBgOverride: (v: boolean) => void;
  onDownloadAnsiFrame?: (cols: number, rows: number, includeBg: boolean) => void;
  onRunAnimation: () => Promise<void>;
  onCancel: () => void;
}

/** "ANSI 24-Bit (.ans / .sh)" tab: terminal export settings, progress and how-to. */
export const TerminalTab: React.FC<TerminalTabProps> = ({
  scene,
  busy,
  progress,
  ansiCols,
  setAnsiCols,
  ansiRows,
  setAnsiRows,
  ansiDuration,
  setAnsiDuration,
  ansiFps,
  setAnsiFps,
  ansiIncludeBg,
  setAnsiBgOverride,
  onDownloadAnsiFrame,
  onRunAnimation,
  onCancel,
}) => {
  const { t } = useI18n();
  return (
    <div className="space-y-4">
      <div className="p-4 rounded-xl bg-gradient-to-br from-emerald-950/30 via-[#0a0d12] to-sky-950/30 border border-emerald-400/25 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-white flex items-center gap-2">
              <Terminal className="w-4 h-4 text-emerald-400" />
              <span>{t('export.ansiTitle')}</span>
            </div>
            <p className="text-[11px] text-white/55 mt-0.5">
              {t('export.ansiDescBefore')} <code className="text-emerald-300">\x1b[38;2;R;G;Bm</code> {t('export.ansiDescAfter')}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-[11px] font-mono">
          <label className="space-y-1">
            <span className="text-white/55 block">{t('export.columns')}</span>
            <input
              type="number"
              min={40}
              max={200}
              value={ansiCols}
              onChange={(e) => setAnsiCols(Math.max(40, Math.min(200, Number(e.target.value) || 100)))}
              className="w-full bg-black border border-white/15 rounded-lg px-2 py-1.5 text-white"
            />
          </label>
          <label className="space-y-1">
            <span className="text-white/55 block">{t('export.rows')}</span>
            <input
              type="number"
              min={16}
              max={80}
              value={ansiRows}
              onChange={(e) => setAnsiRows(Math.max(16, Math.min(80, Number(e.target.value) || 40)))}
              className="w-full bg-black border border-white/15 rounded-lg px-2 py-1.5 text-white"
            />
          </label>
          <label className="space-y-1">
            <span className="text-white/55 block">{t('export.shDuration')}</span>
            <select
              value={ansiDuration}
              onChange={(e) => setAnsiDuration(Number(e.target.value))}
              className="w-full bg-black border border-white/15 rounded-lg px-2 py-1.5 text-white"
            >
              <option value={2}>2 sec</option>
              <option value={3}>3 sec</option>
              <option value={5}>5 sec</option>
            </select>
          </label>
          <label className="space-y-1">
            <span className="text-white/55 block">FPS .sh</span>
            <select
              value={ansiFps}
              onChange={(e) => setAnsiFps(Number(e.target.value))}
              className="w-full bg-black border border-white/15 rounded-lg px-2 py-1.5 text-white"
            >
              <option value={10}>10 FPS</option>
              <option value={15}>15 FPS</option>
              <option value={24}>24 FPS</option>
            </select>
          </label>
        </div>

        <label className="flex items-center gap-2 text-xs text-white/80 cursor-pointer">
          <input
            type="checkbox"
            checked={ansiIncludeBg}
            onChange={(e) => setAnsiBgOverride(e.target.checked)}
            className="rounded border-white/20 bg-black"
          />
          <span>{t('export.ansiBg')}</span>
        </label>

        {busy ? (
          <AnsiProgress progress={progress} onCancel={onCancel} />
        ) : (
          <AnsiActions
            ansiCols={ansiCols}
            ansiRows={ansiRows}
            ansiIncludeBg={ansiIncludeBg}
            ansiDuration={ansiDuration}
            ansiFps={ansiFps}
            onDownloadAnsiFrame={onDownloadAnsiFrame}
            onRunAnimation={onRunAnimation}
          />
        )}
      </div>

      <div className="p-3.5 rounded-xl bg-black border border-white/10 font-mono text-[11px] text-white/65 space-y-1.5">
        <div className="text-emerald-300 font-semibold">{t('export.howToPlay')}</div>
        <div>$ cat glyphart_{scene}.ans</div>
        <div>$ bash glyphart_{scene}_anim.sh  <span className="text-glyph-muted">{t('export.ctrlC')}</span></div>
      </div>
    </div>
  );
};
