import React from 'react';
import { Layers } from 'lucide-react';
import { BLEND_MODES, DEFAULT_CONFIG } from '../../data/presets';
import type { BlendModeId, SceneId, StudioConfig } from '../../types/studio';
import { useI18n } from '../../i18n/i18n';
import { dataText } from '../../i18n/dataText';
import { SliderRow, ToggleRow } from './controls';
import { COMPOSITOR_SCENES } from './constants';

interface LegacyOverlayPanelProps {
  config: StudioConfig;
  onChange: (patch: Partial<StudioConfig>) => void;
  layerCount: number;
  handleConvertLegacyToStack: () => void;
}

/** Single legacy overlay controls, shown while the N-layer stack is empty. */
export const LegacyOverlayPanel: React.FC<LegacyOverlayPanelProps> = ({
  config,
  onChange,
  layerCount,
  handleConvertLegacyToStack,
}) => {
  const { t } = useI18n();
  return (
    <>
      {/* Legacy 2-Layer Overlay (shown seamlessly when layers.length === 0) */}
      {layerCount === 0 && (
        <>
          <ToggleRow
            label={t('inspector.overlayEnable')}
            hint={t('inspector.overlayHint')}
            checked={config.overlay.enabled}
            onChange={(enabled) =>
              onChange({ overlay: { ...config.overlay, enabled } })
            }
          />
          {config.overlay.enabled && (
            <div className="space-y-2.5 p-2.5 rounded-xl bg-sky-500/[0.05] border border-sky-400/20">
              <button
                type="button"
                onClick={handleConvertLegacyToStack}
                className="w-full py-1.5 px-2.5 rounded-lg bg-purple-500/20 hover:bg-purple-500/30 border border-purple-400/40 text-[10px] font-mono text-purple-100 flex items-center justify-center gap-1.5 transition-colors"
              >
                <Layers className="w-3 h-3 text-purple-300" />
                <span>{t('inspector.convertStack')}</span>
              </button>

              <div className="space-y-1">
                <label
                  htmlFor="overlay-src"
                  className="text-[10px] font-mono text-white/60"
                >
                  {t('inspector.layer2Source')}
                </label>
                <select
                  id="overlay-src"
                  value={config.overlay.scene}
                  onChange={(e) =>
                    onChange({
                      overlay: { ...config.overlay, scene: e.target.value as SceneId },
                    })
                  }
                  className="w-full bg-black border border-white/15 rounded-lg px-2 py-1.5 text-[11px] font-mono text-sky-200 focus:outline-none"
                >
                  {COMPOSITOR_SCENES.map((s) => (
                    <option key={s.id} value={s.id}>
                      {dataText('scene', s.id, 'name', s.name)}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <span id="overlay-blend" className="block text-[10px] font-mono text-white/60">
                  Blend Mode
                </span>
                <div role="group" aria-labelledby="overlay-blend" className="grid grid-cols-3 gap-1">
                  {BLEND_MODES.map((bm) => (
                    <button
                      key={bm.id}
                      type="button"
                      aria-pressed={config.overlay.blendMode === bm.id}
                      onClick={() =>
                        onChange({
                          overlay: {
                            ...config.overlay,
                            blendMode: bm.id as BlendModeId,
                          },
                        })
                      }
                      className={`py-1 px-1.5 rounded-md text-[10px] font-mono border transition-colors ${
                        config.overlay.blendMode === bm.id
                          ? 'bg-sky-500/25 border-sky-400/60 text-white'
                          : 'bg-black/60 border-white/10 text-white/60 hover:text-white'
                      }`}
                    >
                      {bm.name}
                    </button>
                  ))}
                </div>
              </div>
              <SliderRow
                label={t('inspector.layer2Opacity')}
                value={config.overlay.opacity}
                min={0.05}
                max={1}
                step={0.05}
                defaultValue={DEFAULT_CONFIG.overlay.opacity}
                display={`${Math.round(config.overlay.opacity * 100)}%`}
                onChange={(opacity) =>
                  onChange({ overlay: { ...config.overlay, opacity } })
                }
              />
              <SliderRow
                label={t('inspector.layer2Scale')}
                value={config.overlay.scale}
                min={0.4}
                max={2.4}
                step={0.05}
                defaultValue={DEFAULT_CONFIG.overlay.scale}
                display={`${config.overlay.scale.toFixed(2)}x`}
                onChange={(scale) =>
                  onChange({ overlay: { ...config.overlay, scale } })
                }
              />
              <SliderRow
                label={t('inspector.layer2Speed')}
                value={config.overlay.speed}
                min={0.1}
                max={2.5}
                step={0.05}
                defaultValue={DEFAULT_CONFIG.overlay.speed}
                display={`${config.overlay.speed.toFixed(2)}x`}
                onChange={(speed) =>
                  onChange({ overlay: { ...config.overlay, speed } })
                }
              />
            </div>
          )}
        </>
      )}
    </>
  );
};
