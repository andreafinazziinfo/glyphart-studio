import React, { useRef } from 'react';
import { Upload, X } from 'lucide-react';
import { ASCII_FONTS, ASCII_RAMPS, DEFAULT_CONFIG, RENDER_STYLES } from '../../data/presets';
import type { AsciiFontId, AsciiRampId, RenderStyleId } from '../../types/studio';
import { useI18n } from '../../i18n/i18n';
import { dataText } from '../../i18n/dataText';
import { SliderRow, ToggleRow } from './controls';
import type { InspectorTabProps } from './SceneTab';

interface StyleTabProps extends InspectorTabProps {
  onUploadCustomFont?: (file: File) => void;
  onClearCustomFont?: () => void;
}

/** "Stile" tab: render style selector, ASCII font and ramp, post-processing toggles. */
export const StyleTab: React.FC<StyleTabProps> = ({ config, onChange, onUploadCustomFont, onClearCustomFont }) => {
  const { t } = useI18n();
  const fontInputRef = useRef<HTMLInputElement | null>(null);
  const isAsciiStyle = config.renderStyle === 'ascii';
  const activeStyleMeta = RENDER_STYLES.find((st) => st.id === config.renderStyle);

  return (
    <>
  {/* v4.0 Multi-Style Engine Selector */}
  <div className="space-y-1.5">
    <div className="flex items-center justify-between text-[11px]">
      <span className="text-white/75 font-medium">{t('inspector.styleEngine')}</span>
      <span className="font-mono text-[9px] text-sky-300">
        {t('inspector.styleCount', { count: RENDER_STYLES.length })}
      </span>
    </div>
    <div className="grid grid-cols-1 gap-1.5">
      {RENDER_STYLES.map((st) => {
        const active = config.renderStyle === st.id;
        return (
          <button
            key={st.id}
            type="button"
            aria-pressed={active}
            onClick={() => onChange({ renderStyle: st.id as RenderStyleId })}
            className={`px-2.5 py-2 rounded-xl text-left border transition-all flex items-center justify-between gap-2 ${
              active
                ? 'bg-sky-500/20 border-sky-400/55 text-white shadow-[0_0_16px_rgba(56,189,248,0.12)]'
                : 'bg-white/[0.025] border-white/10 text-white/65 hover:text-white hover:border-white/20'
            }`}
          >
            <div className="min-w-0">
              <div className="text-[11px] font-semibold truncate">{st.name}</div>
              <div className="text-[9px] text-glyph-muted truncate">{dataText('renderStyle', st.id, 'desc', st.desc)}</div>
            </div>
            <span
              className={`px-1.5 py-0.5 rounded font-mono text-[9px] shrink-0 ${
                active ? 'bg-sky-400/25 text-sky-200' : 'bg-white/5 text-glyph-muted'
              }`}
            >
              {st.tag}
            </span>
          </button>
        );
      })}
    </div>
  </div>

  <SliderRow
    label={t('inspector.cellSize')}
    value={config.cellSize}
    min={6}
    max={18}
    step={1}
    defaultValue={DEFAULT_CONFIG.cellSize}
    display={`${config.cellSize}px`}
    onChange={(cellSize) => onChange({ cellSize })}
  />

  {!isAsciiStyle && (
    <div className="px-2.5 py-2 rounded-xl bg-amber-500/[0.07] border border-amber-400/25 text-[10px] text-amber-100/85 flex items-center justify-between gap-2">
      <span className="leading-snug">
        {t('inspector.nonAsciiBefore')} <strong className="font-mono">{activeStyleMeta?.name}</strong>{' '}
        {t('inspector.nonAsciiAfter')}
      </span>
      <button
        type="button"
        onClick={() => onChange({ renderStyle: 'ascii' })}
        className="px-1.5 py-0.5 rounded bg-amber-400/20 hover:bg-amber-400/35 border border-amber-300/40 font-mono text-[9px] text-amber-100 shrink-0"
      >
        ASCII
      </button>
    </div>
  )}

  {/* ASCII-specific section: Font Selector + Ramp (dimmed when renderStyle !== 'ascii') */}
  <div
    className={`space-y-4 transition-opacity ${
      isAsciiStyle ? 'opacity-100' : 'opacity-90 hover:opacity-100'
    }`}
  >
    {/* Font Selector + Custom Font Upload (.ttf / .otf / .woff2) */}
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-[11px] gap-1.5">
        <span className="text-white/70 flex items-center gap-1.5 min-w-0">
          <span className="truncate">{t('inspector.font')}</span>
          {!isAsciiStyle && (
            <span className="px-1 py-0.5 rounded bg-amber-500/15 border border-amber-400/30 font-mono text-[8px] uppercase text-amber-200 shrink-0">
              {t('inspector.asciiOnly')}
            </span>
          )}
        </span>
        {config.customFontName && onClearCustomFont && (
          <button
            type="button"
            onClick={onClearCustomFont}
            className="text-[10px] font-mono text-purple-300 hover:text-white flex items-center gap-0.5 shrink-0"
          >
            <X className="w-3 h-3" />
            <span>{t('inspector.resetCustom')}</span>
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {(Object.keys(ASCII_FONTS) as AsciiFontId[]).map((fid) => (
          <button
            key={fid}
            type="button"
            aria-pressed={config.fontId === fid && !config.customFontName}
            onClick={() => onChange({ fontId: fid, customFontName: null })}
            className={`px-2 py-1.5 rounded-lg text-[11px] border transition-colors ${
              config.fontId === fid && !config.customFontName
                ? 'bg-sky-500/20 border-sky-400/50 text-white'
                : 'bg-white/[0.03] border-white/10 text-white/60 hover:text-white'
            }`}
          >
            {ASCII_FONTS[fid].name}
          </button>
        ))}
      </div>
      {onUploadCustomFont && (
        <div>
          <input
            ref={fontInputRef}
            type="file"
            accept=".ttf,.otf,.woff,.woff2"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) onUploadCustomFont(f);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fontInputRef.current?.click()}
            className={`w-full mt-1 py-2 px-2.5 rounded-lg border text-[11px] font-mono flex items-center justify-center gap-1.5 transition-colors ${
              config.customFontName
                ? 'bg-purple-500/20 border-purple-400/55 text-purple-100'
                : 'bg-white/[0.03] hover:bg-white/[0.07] border-dashed border-white/20 text-white/75'
            }`}
          >
            <Upload className="w-3.5 h-3.5 text-purple-300" />
            <span className="truncate">
              {config.customFontName
                ? t('inspector.customFont', { name: config.customFontName })
                : t('inspector.loadFont')}
            </span>
          </button>
        </div>
      )}
    </div>

    <div className="space-y-2">
      <div className="flex items-center justify-between text-[11px] gap-1.5">
        <span className="text-white/70 flex items-center gap-1.5 min-w-0">
          <span className="truncate">{t('inspector.charset')}</span>
          {!isAsciiStyle && (
            <span className="px-1 py-0.5 rounded bg-amber-500/15 border border-amber-400/30 font-mono text-[8px] uppercase text-amber-200 shrink-0">
              {t('inspector.asciiOnly')}
            </span>
          )}
        </span>
        <span className="font-mono text-[9px] text-sky-300/80 shrink-0">
          A-Z · 0-9 · @#
        </span>
      </div>
      <div className="grid grid-cols-2 gap-1.5">
        {(Object.keys(ASCII_RAMPS) as Exclude<AsciiRampId, 'custom'>[]).map((key) => {
          const active = config.rampId === key;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              onClick={() => onChange({ rampId: key })}
              className={`px-2.5 py-2 rounded-lg text-left border transition-colors ${
                active
                  ? 'bg-sky-500/20 border-sky-400/50 text-white'
                  : 'bg-white/[0.03] border-white/10 text-white/65 hover:text-white'
              }`}
            >
              <div className="text-[11px] font-medium truncate">
                {dataText('ramp', key, 'name', ASCII_RAMPS[key].name)}
              </div>
              <div className="font-mono text-[9px] text-sky-300/75 truncate mt-0.5">
                {ASCII_RAMPS[key].preview}
              </div>
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => onChange({ rampId: 'custom' })}
          className={`col-span-2 px-2.5 py-2 rounded-lg text-left border transition-colors ${
            config.rampId === 'custom'
              ? 'bg-purple-500/20 border-purple-400/50 text-white'
              : 'bg-white/[0.03] border-white/10 text-white/65 hover:text-white'
          }`}
        >
          <div className="text-[11px] font-medium">{t('inspector.customRamp')}</div>
          <div className="font-mono text-[9px] text-purple-300/80 truncate mt-0.5">
            {t('inspector.customRampHint')}
          </div>
        </button>
      </div>

      {config.rampId === 'custom' && (
        <input aria-label={t('inspector.customRampLabel')}
          type="text"
          value={config.customRamp}
          onChange={(e) => onChange({ customRamp: e.target.value })}
          placeholder={t('inspector.customRampPlaceholder')}
          className="w-full px-2.5 py-1.5 rounded-lg bg-black border border-purple-400/40 font-mono text-xs text-white focus:outline-none"
        />
      )}
    </div>
  </div>

  <div className="pt-2 border-t border-white/10 space-y-2.5">
    <div
      className={`space-y-2.5 transition-opacity ${
        isAsciiStyle ? 'opacity-100' : 'opacity-90 hover:opacity-100'
      }`}
    >
      <ToggleRow
        label="Sobel Edge Detection"
        hint={t('inspector.sobelHint')}
        badge={!isAsciiStyle ? t('inspector.asciiOnly') : undefined}
        checked={config.edgeDetection}
        onChange={(edgeDetection) => onChange({ edgeDetection })}
      />
      {config.edgeDetection && (
        <SliderRow
          label={t('inspector.edgeThreshold')}
          value={config.edgeThreshold}
          min={0.08}
          max={0.65}
          step={0.02}
          defaultValue={DEFAULT_CONFIG.edgeThreshold}
          onChange={(edgeThreshold) => onChange({ edgeThreshold })}
        />
      )}
    </div>
    <ToggleRow
      label="ANSI Dual-Color BG"
      hint={t('inspector.ansiHint')}
      checked={config.ansiBg}
      onChange={(ansiBg) => onChange({ ansiBg })}
    />
    <SliderRow
      label={t('inspector.antiFlicker')}
      value={config.temporalSmooth}
      min={0}
      max={0.85}
      step={0.05}
      defaultValue={DEFAULT_CONFIG.temporalSmooth}
      display={`${Math.round(config.temporalSmooth * 100)}%`}
      onChange={(temporalSmooth) => onChange({ temporalSmooth })}
    />
    <div
      className={`transition-opacity ${
        config.renderStyle === 'atkinson' ? 'opacity-90 hover:opacity-100' : 'opacity-100'
      }`}
    >
      <ToggleRow
        label="Bayer Dithering 4x4"
        hint={
          config.renderStyle === 'atkinson'
            ? t('inspector.ditherAtkinson')
            : t('inspector.ditherHint')
        }
        badge={config.renderStyle === 'atkinson' ? 'Auto' : undefined}
        checked={config.dithering}
        onChange={(dithering) => onChange({ dithering })}
      />
    </div>
    <ToggleRow
      label={t('inspector.invert')}
      checked={config.invert}
      onChange={(invert) => onChange({ invert })}
    />
  </div>
    </>
  );
};
