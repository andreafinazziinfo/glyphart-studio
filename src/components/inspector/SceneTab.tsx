import React from 'react';
import { DEFAULT_CONFIG } from '../../data/presets';
import type { AspectRatioId, AudioTarget, StudioConfig } from '../../types/studio';
import { useI18n } from '../../i18n/i18n';
import { SliderRow, ToggleRow } from './controls';
import { LayerStackPanel } from './LayerStackPanel';
import { AUDIO_TARGETS } from './constants';
import type { LayerStack } from './useLayerStack';

export interface InspectorTabProps {
  config: StudioConfig;
  onChange: (patch: Partial<StudioConfig>) => void;
}

interface SceneTabProps extends InspectorTabProps {
  onOpenGlslLab?: () => void;
  stack: LayerStack;
  showLockscreenGuide?: boolean;
  onToggleLockscreenGuide?: () => void;
}

const WALLPAPER_FRAME_OPTIONS = [
  { id: '16:9' as AspectRatioId, labelKey: 'inspector.aspect.16_9' as const },
  { id: '21:9' as AspectRatioId, labelKey: 'inspector.aspect.21_9' as const },
  { id: '32:9' as AspectRatioId, labelKey: 'inspector.aspect.32_9' as const },
  { id: '9:16' as AspectRatioId, labelKey: 'inspector.aspect.9_16' as const },
  { id: '9:19.5' as AspectRatioId, labelKey: 'inspector.aspect.9_19_5' as const },
  { id: '1:1' as AspectRatioId, labelKey: 'inspector.aspect.1_1' as const },
  { id: 'full' as AspectRatioId, labelKey: 'inspector.aspect.full' as const },
] as const;

/** "Scena" tab: motion sliders, wallpaper frame, compositor stack, geometry modifiers and the audio routing matrix. */
export const SceneTab: React.FC<SceneTabProps> = ({
  config,
  onChange,
  onOpenGlslLab,
  stack,
  showLockscreenGuide = false,
  onToggleLockscreenGuide,
}) => {
  const { t } = useI18n();
  return (
    <>
  <SliderRow
    label={t('inspector.speed')}
    value={config.speed}
    min={0.1}
    max={2.5}
    step={0.05}
    defaultValue={DEFAULT_CONFIG.speed}
    display={`${config.speed.toFixed(2)}x`}
    onChange={(speed) => onChange({ speed })}
  />
  <SliderRow
    label={t('inspector.amplitude')}
    value={config.intensity}
    min={0.3}
    max={2.0}
    step={0.05}
    defaultValue={DEFAULT_CONFIG.intensity}
    onChange={(intensity) => onChange({ intensity })}
  />
  <SliderRow
    label={t('inspector.scale3d')}
    value={config.scale}
    min={0.5}
    max={2.0}
    step={0.05}
    defaultValue={DEFAULT_CONFIG.scale}
    onChange={(scale) => onChange({ scale })}
  />
  <ToggleRow
    label={t('inspector.orbit')}
    hint={t('inspector.orbitHint')}
    checked={config.interactive}
    onChange={(interactive) => onChange({ interactive })}
  />
  <ToggleRow
    label={t('inspector.loop')}
    hint={t('inspector.loopHint')}
    checked={config.seamlessLoop}
    onChange={(seamlessLoop) => onChange({ seamlessLoop })}
  />
  {config.seamlessLoop && (
    <SliderRow
      label={t('inspector.loopDuration')}
      value={config.loopDuration}
      min={2}
      max={16}
      step={0.5}
      defaultValue={DEFAULT_CONFIG.loopDuration}
      display={`${config.loopDuration.toFixed(1)}s`}
      onChange={(loopDuration) => onChange({ loopDuration })}
    />
  )}

  {/* Wallpaper & Canvas Frame (visible on all viewport widths) */}
  <div className="pt-3 border-t border-white/10 space-y-2.5">
    <div className="font-mono text-[10px] uppercase tracking-wider text-sky-300">
      {t('inspector.wallpaperFrame')}
    </div>
    <select
      aria-label={t('inspector.aspectRatioLabel')}
      value={config.aspectRatio}
      onChange={(e) => onChange({ aspectRatio: e.target.value as AspectRatioId })}
      className="w-full bg-black border border-white/15 rounded-lg px-2.5 py-1.5 text-[11px] font-mono text-sky-200 focus:outline-none focus:border-sky-400/60"
    >
      {WALLPAPER_FRAME_OPTIONS.map((opt) => (
        <option key={opt.id} value={opt.id}>
          {t(opt.labelKey)}
        </option>
      ))}
    </select>
    <ToggleRow
      label={t('inspector.lockscreenGuide')}
      hint={t('inspector.lockscreenGuideHint')}
      checked={showLockscreenGuide}
      onChange={() => onToggleLockscreenGuide?.()}
    />
  </div>

      <LayerStackPanel config={config} onChange={onChange} onOpenGlslLab={onOpenGlslLab} stack={stack} />

  {/* No-Code Geometry Modifiers */}
  <div className="pt-3 border-t border-white/10 space-y-3">
    <div className="font-mono text-[10px] uppercase tracking-wider text-sky-300">
      {t('inspector.modifiers')}
    </div>
    <SliderRow
      label="Wave Warp"
      value={config.waveWarp}
      min={0}
      max={1}
      step={0.04}
      defaultValue={DEFAULT_CONFIG.waveWarp}
      display={`${Math.round(config.waveWarp * 100)}%`}
      onChange={(waveWarp) => onChange({ waveWarp })}
    />
    <SliderRow
      label={t('inspector.kaleidoscope')}
      value={config.kaleidoscope}
      min={0}
      max={10}
      step={1}
      defaultValue={DEFAULT_CONFIG.kaleidoscope}
      display={config.kaleidoscope < 2 ? 'Off' : `${config.kaleidoscope}x`}
      onChange={(kaleidoscope) => onChange({ kaleidoscope })}
    />
    <SliderRow
      label={t('inspector.twist')}
      value={config.twist}
      min={-2}
      max={2}
      step={0.05}
      defaultValue={DEFAULT_CONFIG.twist}
      onChange={(twist) => onChange({ twist })}
    />
    <div className="grid grid-cols-2 gap-1.5">
      <button
        type="button"
        aria-pressed={config.mirrorX}
        onClick={() => onChange({ mirrorX: !config.mirrorX })}
        className={`py-1.5 rounded-lg border text-[11px] font-mono ${
          config.mirrorX
            ? 'bg-sky-500/20 border-sky-400/50 text-white'
            : 'bg-white/[0.03] border-white/10 text-white/60'
        }`}
      >
        {t('inspector.mirrorX')}
      </button>
      <button
        type="button"
        aria-pressed={config.mirrorY}
        onClick={() => onChange({ mirrorY: !config.mirrorY })}
        className={`py-1.5 rounded-lg border text-[11px] font-mono ${
          config.mirrorY
            ? 'bg-purple-500/20 border-purple-400/50 text-white'
            : 'bg-white/[0.03] border-white/10 text-white/60'
        }`}
      >
        {t('inspector.mirrorY')}
      </button>
    </div>
  </div>

  {/* Audio FFT Routing Matrix */}
  <div className="pt-3 border-t border-white/10 space-y-2.5">
    <div className="font-mono text-[10px] uppercase tracking-wider text-purple-300">
      Audio FFT Routing Matrix
    </div>
    <SliderRow
      label={t('inspector.audioSensitivity')}
      value={config.audioGain}
      min={0.3}
      max={3.0}
      step={0.1}
      defaultValue={DEFAULT_CONFIG.audioGain}
      display={`${config.audioGain.toFixed(1)}x`}
      onChange={(audioGain) => onChange({ audioGain })}
    />
    {(['bass', 'mid', 'treble'] as const).map((band) => (
      <div key={band} className="flex items-center justify-between gap-2 text-[11px]">
        <span className="font-mono uppercase text-white/65">{band}</span>
        <select
          aria-label={t('inspector.audioDestination', { band })}
          value={config.audioRouting[band]}
          onChange={(e) =>
            onChange({
              audioRouting: {
                ...config.audioRouting,
                [band]: e.target.value as AudioTarget,
              },
            })
          }
          className="bg-black border border-white/15 rounded-lg px-2 py-1 text-[11px] font-mono text-sky-200 focus:outline-none"
        >
          {AUDIO_TARGETS.map((target) => (
            <option key={target} value={target}>
              {t(`inspector.audioTarget.${target}`)}
            </option>
          ))}
        </select>
      </div>
    ))}
  </div>
    </>
  );
};
