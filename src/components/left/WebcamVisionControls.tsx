import React from 'react';
import { RefreshCw } from 'lucide-react';
import { useI18n } from '../../i18n/i18n';
import type { WebcamVisionMode } from '../../types/studio';

interface WebcamVisionControlsProps {
  webcamVisionMode: WebcamVisionMode;
  onChangeWebcamVisionMode: (mode: WebcamVisionMode) => void;
  webcamSensitivity: number;
  onChangeWebcamSensitivity?: (v: number) => void;
  onRecalibrateWebcamBg?: () => void;
}

/** AI vision / MoCap webcam: raw / silhouette / 3D MoCap, mask sensitivity and background recalibration. */
export const WebcamVisionControls: React.FC<WebcamVisionControlsProps> = ({
  webcamVisionMode,
  onChangeWebcamVisionMode,
  webcamSensitivity,
  onChangeWebcamSensitivity,
  onRecalibrateWebcamBg,
}) => {
  const { t } = useI18n();
  return (
    <div className="pt-1.5 border-t border-white/10 space-y-2">
      <div className="text-[10px] font-mono text-sky-300 uppercase">
        AI Vision / MoCap Webcam
      </div>
      <div className="grid grid-cols-3 gap-1">
        {(
          [
            { id: 'off', label: 'Raw' },
            { id: 'silhouette', label: 'Silhouette' },
            { id: 'mocap', label: '3D MoCap' },
          ] as { id: WebcamVisionMode; label: string }[]
        ).map((m) => (
          <button
            key={m.id}
            type="button"
            aria-pressed={webcamVisionMode === m.id}
            onClick={() => onChangeWebcamVisionMode(m.id)}
            className={`py-1 px-1.5 rounded-md border text-[10px] font-mono transition-colors ${
              webcamVisionMode === m.id
                ? 'bg-sky-500/25 border-sky-400/60 text-white'
                : 'bg-black/50 border-white/10 text-white/60 hover:text-white'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>
      {webcamVisionMode !== 'off' && (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[10px] font-mono text-white/60">
            <span>{t('left.maskSensitivity')}</span>
            <span className="text-sky-300">{Math.round(webcamSensitivity * 100)}%</span>
          </div>
          <input
            type="range"
            aria-label={t('left.webcamSensitivity')}
            aria-valuetext={`${Math.round(webcamSensitivity * 100)}%`}
            min={0.1}
            max={0.95}
            step={0.05}
            value={webcamSensitivity}
            onChange={(e) => onChangeWebcamSensitivity?.(Number(e.target.value))}
            className="studio-slider"
          />
          {onRecalibrateWebcamBg && (
            <button
              type="button"
              onClick={onRecalibrateWebcamBg}
              className="w-full py-1 px-2 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[10px] font-mono text-white/75 flex items-center justify-center gap-1.5"
            >
              <RefreshCw className="w-3 h-3 text-sky-300" />
              <span>{t('left.recalibrate')}</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
