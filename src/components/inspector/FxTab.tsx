import React from 'react';
import { DEFAULT_CONFIG } from '../../data/presets';
import { useI18n } from '../../i18n/i18n';
import { SliderRow, ToggleRow } from './controls';
import type { InspectorTabProps } from './SceneTab';

/** "VFX" tab: glow, bloom, glitch and other post effects. */
export const FxTab: React.FC<InspectorTabProps> = ({ config, onChange }) => {
  const { t } = useI18n();
  return (
    <>
  <div className="font-mono text-[10px] uppercase tracking-wider text-sky-300">
    Pro VFX Stack (Multi-Pass GPU)
  </div>
  <SliderRow
    label="Unreal Bloom (Multi-Pass)"
    value={config.bloom}
    min={0}
    max={1}
    step={0.04}
    defaultValue={DEFAULT_CONFIG.bloom}
    display={`${Math.round(config.bloom * 100)}%`}
    onChange={(bloom) => onChange({ bloom })}
  />
  <SliderRow
    label="Motion Trails / Afterimage"
    value={config.trails}
    min={0}
    max={0.92}
    step={0.02}
    defaultValue={DEFAULT_CONFIG.trails}
    display={`${Math.round(config.trails * 100)}%`}
    onChange={(trails) => onChange({ trails })}
  />
  <SliderRow
    label="Chromatic Aberration (RGB)"
    value={config.rgbSplit}
    min={0}
    max={1}
    step={0.04}
    defaultValue={DEFAULT_CONFIG.rgbSplit}
    display={`${Math.round(config.rgbSplit * 100)}%`}
    onChange={(rgbSplit) => onChange({ rgbSplit })}
  />
  <SliderRow
    label="ASCII Glitch / Row-Tear"
    value={config.glitch}
    min={0}
    max={1}
    step={0.04}
    defaultValue={DEFAULT_CONFIG.glitch}
    display={`${Math.round(config.glitch * 100)}%`}
    onChange={(glitch) => onChange({ glitch })}
  />
  <SliderRow
    label="GPU 3D Particle Field"
    value={config.particles}
    min={0}
    max={1}
    step={0.05}
    defaultValue={DEFAULT_CONFIG.particles}
    display={`${Math.round(config.particles * 100)}%`}
    onChange={(particles) => onChange({ particles })}
  />

  <div className="pt-2 border-t border-white/10 space-y-3">
    <SliderRow
      label="Surface Glow"
      value={config.glow}
      min={0}
      max={1}
      step={0.04}
      defaultValue={DEFAULT_CONFIG.glow}
      display={`${Math.round(config.glow * 100)}%`}
      onChange={(glow) => onChange({ glow })}
    />
    <SliderRow
      label="CRT Scanlines"
      value={config.scanlines}
      min={0}
      max={0.6}
      step={0.02}
      defaultValue={DEFAULT_CONFIG.scanlines}
      display={`${Math.round((config.scanlines / 0.6) * 100)}%`}
      onChange={(scanlines) => onChange({ scanlines })}
    />
    <SliderRow
      label={t('inspector.vignette')}
      value={config.vignette}
      min={0}
      max={0.8}
      step={0.04}
      defaultValue={DEFAULT_CONFIG.vignette}
      display={`${Math.round((config.vignette / 0.8) * 100)}%`}
      onChange={(vignette) => onChange({ vignette })}
    />
    <ToggleRow
      label={t('inspector.splitView')}
      hint={t('inspector.splitHint')}
      checked={config.splitView}
      onChange={(splitView) => onChange({ splitView })}
    />
    {config.splitView && (
      <SliderRow
        label={t('inspector.splitPosition')}
        value={config.splitPos}
        min={0.05}
        max={0.95}
        step={0.01}
        defaultValue={DEFAULT_CONFIG.splitPos}
        display={`${Math.round(config.splitPos * 100)}%`}
        onChange={(splitPos) => onChange({ splitPos })}
      />
    )}
  </div>
    </>
  );
};
