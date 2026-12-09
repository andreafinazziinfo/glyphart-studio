import React from 'react';
import { Activity, Radio, Sliders, Trash2 } from 'lucide-react';
import { useI18n } from '../../i18n/i18n';
import type { MidiMapping, MidiTargetParam } from '../../types/studio';

/** MIDI-mappable parameters; labels come from the catalogue (`left.midiTarget.<id>`). */
const MIDI_TARGETS: readonly MidiTargetParam[] = [
  'bloom',
  'glitch',
  'rgbSplit',
  'trails',
  'intensity',
  'speed',
  'scale',
  'cellSize',
  'waveWarp',
  'kaleidoscope',
  'overlayOpacity',
];

interface MidiPanelProps {
  midiConnected: boolean;
  midiInputs: string[];
  midiMappings: MidiMapping[];
  midiLearningTarget: MidiTargetParam | null;
  selectedMidiTarget: MidiTargetParam;
  setSelectedMidiTarget: (target: MidiTargetParam) => void;
  onConnectMidi: () => void;
  onStartMidiLearn?: (target: MidiTargetParam) => void;
  onCancelMidiLearn?: () => void;
  onRemoveMidiMapping?: (id: string) => void;
}

/** WebMIDI live VJ deck: connect, learn a CC for a parameter, list and remove mappings. */
export const MidiPanel: React.FC<MidiPanelProps> = ({
  midiConnected,
  midiInputs,
  midiMappings,
  midiLearningTarget,
  selectedMidiTarget,
  setSelectedMidiTarget,
  onConnectMidi,
  onStartMidiLearn,
  onCancelMidiLearn,
  onRemoveMidiMapping,
}) => {
  const { t } = useI18n();
  return (
    <div className="mt-2 p-3 rounded-xl bg-white/[0.025] border border-white/10 space-y-2">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-mono text-sky-300 flex items-center gap-1.5">
          <Sliders className="w-3.5 h-3.5" />
          WebMIDI Live VJ
        </span>
        <span
          className={`text-[9px] font-mono px-1.5 py-0.5 rounded ${
            midiConnected
              ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-400/30'
              : 'bg-white/5 text-glyph-muted'
          }`}
        >
          {midiConnected ? `${midiInputs.length} DEV` : 'OFF'}
        </span>
      </div>

      {!midiConnected ? (
        <button
          type="button"
          onClick={onConnectMidi}
          className="w-full py-1.5 px-2.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-[11px] font-mono text-white/80 flex items-center justify-center gap-1.5"
        >
          <Radio className="w-3 h-3 text-sky-400" />
          <span>{t('left.connectMidi')}</span>
        </button>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center gap-1.5">
            <select aria-label={t('left.midiTargetParam')}
              value={selectedMidiTarget}
              onChange={(e) => setSelectedMidiTarget(e.target.value as MidiTargetParam)}
              className="flex-1 bg-black border border-white/15 rounded-lg px-2 py-1 text-[10px] font-mono text-sky-200 focus:outline-none"
            >
              {MIDI_TARGETS.map((target) => (
                <option key={target} value={target}>
                  {t(`left.midiTarget.${target}`)}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() =>
                midiLearningTarget
                  ? onCancelMidiLearn?.()
                  : onStartMidiLearn?.(selectedMidiTarget)
              }
              className={`px-2 py-1 rounded-lg border text-[10px] font-mono shrink-0 ${
                midiLearningTarget
                  ? 'bg-amber-500/25 border-amber-400/60 text-amber-200 animate-pulse'
                  : 'bg-sky-500/20 border-sky-400/40 text-sky-100 hover:bg-sky-500/30'
              }`}
            >
              {midiLearningTarget ? t('left.moveKnob') : 'Learn'}
            </button>
          </div>

          {midiMappings.length > 0 && (
            <div className="space-y-1 max-h-24 overflow-y-auto studio-scroll">
              {midiMappings.map((m) => (
                <div
                  key={m.id}
                  className="flex items-center justify-between px-2 py-1 rounded bg-black/60 border border-white/10 font-mono text-[9.5px] text-white/75"
                >
                  <span className="truncate">
                    <span className="text-sky-300">CC{m.cc}</span> → {m.target}
                  </span>
                  <button
                    type="button"
                    onClick={() => onRemoveMidiMapping?.(m.id)}
                    aria-label={t('left.removeMappingCc', { cc: String(m.cc) })}
                    title={t('left.removeMapping')}
                    className="text-glyph-muted hover:text-red-300 shrink-0"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
              ))}
            </div>
          )}

          {midiInputs.length > 0 && (
            <div className="text-[9.5px] font-mono text-emerald-300/75 truncate flex items-center gap-1">
              <Activity className="w-2.5 h-2.5 shrink-0" />
              <span className="truncate">{midiInputs.join(', ')}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
