import React, { useRef } from 'react';
import { Layers, Upload, X } from 'lucide-react';
import { DEPTH_MOTION_IDS, type DepthKind, type DepthNotice } from '../../depth/types';
import { useI18n } from '../../i18n/i18n';
import type { StudioConfig } from '../../types/studio';

type DepthFields = Pick<StudioConfig, 'depthParallax' | 'depthMotion' | 'depthInvert'>;

export interface DepthPanelProps {
  config: DepthFields;
  /** Config patch; turning the strength to 0 clears all three fields with `undefined`. */
  onChange: (patch: Partial<DepthFields>) => void;
  hasSource: boolean;
  kind: DepthKind;
  mapLabel: string | null;
  notice: DepthNotice;
  onMapFile: (file: File) => void;
  onClearMap: () => void;
}

const FIELD =
  'w-full px-2.5 py-1.5 rounded-lg bg-black/80 border border-white/15 focus:border-sky-400 text-xs font-mono text-white focus:outline-none';

/** Depth parallax of the uploaded image: strength, motion, depth map file (Piano v10 F7). */
export const DepthPanel: React.FC<DepthPanelProps> = ({
  config,
  onChange,
  hasSource,
  kind,
  mapLabel,
  notice,
  onMapFile,
  onClearMap,
}) => {
  const { t } = useI18n();
  const fileRef = useRef<HTMLInputElement>(null);
  const strength = config.depthParallax ?? 0;
  const motion = config.depthMotion ?? 'sway';
  return (
    <div className="mt-2 p-3 rounded-xl bg-emerald-500/[0.07] border border-emerald-400/25 space-y-2">
      <span className="text-[11px] font-mono text-emerald-200 flex items-center gap-1.5">
        <Layers className="w-3.5 h-3.5" aria-hidden="true" />
        {t('left.depth.title')}
      </span>
      {!hasSource ? (
        <p className="text-[10px] leading-snug text-glyph-muted">{t('left.depth.needImage')}</p>
      ) : (
        <>
          <label htmlFor="ls-depth-strength" className="flex justify-between text-[10px] font-mono text-glyph-muted">
            <span>{t('left.depth.strength')}</span>
            <span>{strength.toFixed(2)}</span>
          </label>
          <input
            id="ls-depth-strength"
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={strength}
            onChange={(e) => {
              const v = Number(e.target.value);
              onChange(v > 0 ? { depthParallax: v } : { depthParallax: undefined, depthMotion: undefined, depthInvert: undefined });
            }}
            className="w-full accent-emerald-400"
          />
          {strength > 0 && (
            <>
              <label htmlFor="ls-depth-motion" className="block text-[10px] font-mono text-glyph-muted">
                {t('left.depth.motion')}
              </label>
              <select
                id="ls-depth-motion"
                value={motion}
                onChange={(e) => onChange({ depthMotion: DEPTH_MOTION_IDS.find((m) => m === e.target.value) })}
                className={FIELD}
              >
                {DEPTH_MOTION_IDS.map((id) => (
                  <option key={id} value={id}>
                    {t(`left.depth.motion.${id}`)}
                  </option>
                ))}
              </select>
              <label className="flex items-center gap-2 text-[11px] font-mono text-white/80">
                <input
                  type="checkbox"
                  checked={config.depthInvert === true}
                  onChange={(e) => onChange({ depthInvert: e.target.checked ? true : undefined })}
                />
                <span>{t('left.depth.invert')}</span>
              </label>
            </>
          )}
          <input
            ref={fileRef}
            type="file"
            accept="image/*"
            className="hidden"
            aria-label={t('left.depth.loadMap')}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onMapFile(file);
              e.target.value = '';
            }}
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="w-full py-2 px-3 rounded-lg bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-medium text-white flex items-center justify-center gap-2"
          >
            <Upload className="w-3.5 h-3.5 text-emerald-300" aria-hidden="true" />
            <span>{t('left.depth.loadMap')}</span>
          </button>
          <div className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-black/70 border border-white/10 text-[10px] font-mono text-emerald-200">
            <span className="truncate">
              {kind === 'map' && mapLabel ? t('left.depth.usingMap', { name: mapLabel }) : t('left.depth.usingHeuristic')}
            </span>
            {kind === 'map' && (
              <button
                type="button"
                onClick={onClearMap}
                aria-label={t('left.depth.removeMap')}
                title={t('left.depth.removeMap')}
                className="text-glyph-muted hover:text-white shrink-0"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            )}
          </div>
          {notice && (
            <p role="status" className="text-[10px] leading-snug text-amber-200">
              {t(`left.depth.notice.${notice}`)}
            </p>
          )}
          <p className="text-[10px] leading-snug text-glyph-muted">{t('left.depth.hint')}</p>
        </>
      )}
    </div>
  );
};
