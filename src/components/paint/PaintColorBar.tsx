import { ArrowLeftRight } from 'lucide-react';
import { CHAR_CATEGORIES } from './constants';
import type { CharCategory } from './types';
import type { BrushSettings } from './usePaintSettings';
import { useI18n } from '../../i18n/i18n';

const TRANSPARENT_CHECKER =
  'linear-gradient(45deg, #27272a 25%, #09090b 25%, #09090b 50%, #27272a 50%, #27272a 75%, #09090b 75%, #09090b 100%)';

/** Glyph categories, the glyphs of the selected category and the custom single-char input. */
function GlyphPicker({ brush }: { brush: BrushSettings }) {
  const { t } = useI18n();
  const { charCategory, setCharCategory, activeChar, activeColor, activeBgColor, customChar, handleCustomCharInput, selectGlyph } =
    brush;
  return (
    <div className="flex items-center gap-2 min-w-0 flex-1 overflow-x-auto studio-scroll">
      <div className="flex items-center gap-1 shrink-0">
        {(Object.keys(CHAR_CATEGORIES) as CharCategory[]).map((cat) => (
          <button
            key={cat}
            type="button"
            aria-pressed={charCategory === cat}
            onClick={() => setCharCategory(cat)}
            className={`px-2 py-0.5 rounded font-mono text-[9.5px] uppercase tracking-wider transition-colors ${
              charCategory === cat
                ? 'bg-sky-500/20 text-sky-200 border border-sky-400/40'
                : 'text-glyph-muted hover:text-white/80 border border-transparent'
            }`}
          >
            {t(`paint.charCat.${cat}`)}
          </button>
        ))}
      </div>

      <div className="h-4 w-px bg-white/10 shrink-0" />

      <div className="flex items-center gap-0.5 shrink-0">
        {CHAR_CATEGORIES[charCategory].chars.map((ch, i) => {
          const selected = activeChar === ch;
          return (
            <button
              key={`${charCategory}-${i}-${ch}`}
              type="button"
              aria-pressed={selected}
              onClick={() => selectGlyph(ch)}
              className={`w-6 h-6 rounded font-mono text-xs font-bold flex items-center justify-center transition-all ${
                selected
                  ? 'bg-sky-500/30 text-white border border-sky-400 shadow-[0_0_10px_rgba(56,189,248,0.4)] scale-105'
                  : 'bg-white/[0.03] text-white/70 hover:text-white hover:bg-white/10 border border-white/[0.06]'
              }`}
              style={
                selected
                  ? {
                      color: activeColor,
                      backgroundColor: activeBgColor || undefined,
                    }
                  : undefined
              }
              title={t('paint.charTitle', { ch })}
            >
              {ch}
            </button>
          );
        })}
      </div>

      {/* Custom Single-Char Input + Live Cell Preview */}
      <div className="flex items-center gap-1.5 pl-2 border-l border-white/10 shrink-0">
        <span className="font-mono text-[9.5px] uppercase text-glyph-muted">
          Char
        </span>
        <input
          type="text"
          value={customChar}
          onChange={(e) => handleCustomCharInput(e.target.value)}
          aria-label={t('paint.customChar')}
          placeholder="@"
          className="w-7 h-6 text-center rounded border border-white/20 focus:border-sky-400 font-mono text-xs font-bold focus:outline-none"
          style={{
            color: activeColor,
            backgroundColor: activeBgColor || '#000000',
          }}
          title={t('paint.customCharHint')}
        />
      </div>
    </div>
  );
}

function FgSwatches({ brush, palette }: { brush: BrushSettings; palette: [string, string, string, string] }) {
  const { t } = useI18n();
  const { activeColor } = brush;
  return (
    <div className="flex items-center gap-1">
      <span className="font-mono text-[9px] font-semibold uppercase text-sky-300/90 mr-0.5">
        FG
      </span>
      {palette.map((hex, idx) => {
        const selected = activeColor.toLowerCase() === hex.toLowerCase();
        return (
          <button
            key={`fg-swatch-${idx}-${hex}`}
            type="button"
            aria-pressed={selected}
            onClick={() => brush.selectFgColor(hex)}
            className={`w-4 h-4 rounded-full transition-transform ${
              selected
                ? 'ring-2 ring-white ring-offset-1 ring-offset-black scale-110'
                : 'ring-1 ring-white/25 hover:scale-110'
            }`}
            style={{ backgroundColor: hex }}
            title={`FG Palette ${idx + 1}: ${hex}`}
            aria-label={t('paint.fgPalette', { n: idx + 1, hex })}
          />
        );
      })}
      <label
        className="relative flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/[0.04] border border-white/15 hover:border-sky-400/50 cursor-pointer transition-colors"
        title={t('paint.fgCustom')}
      >
        <span
          className="w-3 h-3 rounded-sm border border-white/30"
          style={{ backgroundColor: activeColor }}
        />
        <span className="font-mono text-[9px] text-white/75 uppercase hidden 2xl:inline">
          {activeColor}
        </span>
        <input
          type="color"
          value={activeColor}
          onChange={(e) => brush.selectFgColor(e.target.value)}
          className="sr-only"
        />
      </label>
    </div>
  );
}

function BgSwatches({ brush, palette }: { brush: BrushSettings; palette: [string, string, string, string] }) {
  const { t } = useI18n();
  const { activeBgColor, setActiveBgColor } = brush;
  return (
    <div className="flex items-center gap-1">
      <span className="font-mono text-[9px] font-semibold uppercase text-purple-300/90 mr-0.5">
        BG
      </span>

      {/* Transparent / None BG Swatch */}
      <button
        type="button"
        aria-pressed={activeBgColor === ''}
        onClick={() => setActiveBgColor('')}
        className={`relative w-5 h-5 rounded-sm overflow-hidden transition-transform flex items-center justify-center ${
          activeBgColor === ''
            ? 'ring-2 ring-white ring-offset-1 ring-offset-black scale-110'
            : 'ring-1 ring-white/25 hover:scale-110'
        }`}
        style={{
          backgroundImage:
            TRANSPARENT_CHECKER,
          backgroundSize: '8px 8px',
        }}
        title={t('paint.bgNone')}
        aria-label={t('paint.bgNone')}
      >
        <span className="block w-6 h-[1.5px] bg-red-400 -rotate-45" />
      </button>

      {palette.map((hex, idx) => {
        const selected =
          activeBgColor !== '' &&
          activeBgColor.toLowerCase() === hex.toLowerCase();
        return (
          <button
            key={`bg-swatch-${idx}-${hex}`}
            type="button"
            aria-pressed={selected}
            onClick={() => brush.selectBgColor(hex)}
            className={`w-4 h-4 rounded-sm transition-transform ${
              selected
                ? 'ring-2 ring-white ring-offset-1 ring-offset-black scale-110'
                : 'ring-1 ring-white/25 hover:scale-110'
            }`}
            style={{ backgroundColor: hex }}
            title={`BG Palette ${idx + 1}: ${hex}`}
            aria-label={t('paint.bgPalette', { n: idx + 1, hex })}
          />
        );
      })}

      <label
        className="relative flex items-center gap-1 px-1.5 py-0.5 rounded bg-white/[0.04] border border-white/15 hover:border-purple-400/50 cursor-pointer transition-colors"
        title={t('paint.bgCustom')}
      >
        <span
          className="w-3 h-3 rounded-sm border border-white/30"
          style={
            activeBgColor
              ? { backgroundColor: activeBgColor }
              : {
                  backgroundImage:
                    TRANSPARENT_CHECKER,
                  backgroundSize: '6px 6px',
                }
          }
        />
        <span className="font-mono text-[9px] text-white/75 uppercase hidden 2xl:inline">
          {activeBgColor || 'TRANSP'}
        </span>
        <input aria-label={t('paint.bgCell')}
          type="color"
          value={activeBgColor || '#091124'}
          onChange={(e) => brush.selectBgColor(e.target.value)}
          className="sr-only"
        />
      </label>
    </div>
  );
}

/** Character picker + dual FG / BG colour controls (REXPaint style). */
export function PaintColorBar({ brush, palette }: { brush: BrushSettings; palette: [string, string, string, string] }) {
  const { t } = useI18n();
  return (
    <div className="shrink-0 px-3 py-1.5 border-b border-white/10 bg-[#070910] flex flex-wrap items-center justify-between gap-2">
      {/* Character Picker */}
      <GlyphPicker brush={brush} />

      {/* Dual FG + BG Color Controls (REXPaint style) */}
      <div className="flex items-center gap-2 shrink-0 pl-2 border-l border-white/10 flex-wrap">
        {/* FG Swatches */}
        <FgSwatches brush={brush} palette={palette} />

        {/* Swap FG/BG */}
        <button
          type="button"
          onClick={brush.handleSwapFgBg}
          className="p-1 rounded bg-white/[0.04] hover:bg-white/10 border border-white/10 text-white/60 hover:text-white transition-colors"
          title={t('paint.swap')}
        >
          <ArrowLeftRight className="w-3 h-3" />
        </button>

        {/* BG Swatches + Transparent */}
        <BgSwatches brush={brush} palette={palette} />
      </div>
    </div>
  );
}
