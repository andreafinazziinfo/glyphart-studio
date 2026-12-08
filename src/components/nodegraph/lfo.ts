import type { StudioConfig } from '../../types/studio';
import type { LfoParams, LfoTarget, LfoWaveform, StudioFlowNode } from './types';

export const MAX_LFO_NODES = 3;

export const LFO_WAVEFORMS: { value: LfoWaveform; label: string }[] = [
  { value: 'sine', label: 'Sine' },
  { value: 'triangle', label: 'Triangle' },
  { value: 'saw', label: 'Saw' },
  { value: 'square', label: 'Square' },
];

export const LFO_TARGETS: { value: LfoTarget; label: string }[] = [
  { value: 'bloom', label: 'Bloom' },
  { value: 'glitch', label: 'Glitch' },
  { value: 'rgbSplit', label: 'RGB Split' },
  { value: 'waveWarp', label: 'Wave Warp' },
  { value: 'scale', label: 'Scale' },
  { value: 'intensity', label: 'Intensity' },
  { value: 'kaleidoscope', label: 'Kaleidoscope' },
];

export const LFO_PRESET_SLOTS: { position: { x: number; y: number }; lfo: LfoParams }[] = [
  {
    position: { x: 24, y: 404 },
    lfo: { waveform: 'sine', freq: 0.65, amp: 0.72, target: 'bloom', enabled: true },
  },
  {
    position: { x: 328, y: 632 },
    lfo: { waveform: 'triangle', freq: 0.45, amp: 0.45, target: 'waveWarp', enabled: true },
  },
  {
    position: { x: 642, y: 540 },
    lfo: { waveform: 'saw', freq: 0.85, amp: 0.55, target: 'rgbSplit', enabled: true },
  },
];

export function clampNum(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function evalLfoWaveform(waveform: LfoWaveform, phase01: number): number {
  const p = ((phase01 % 1) + 1) % 1;
  if (waveform === 'sine') return Math.sin(p * Math.PI * 2);
  if (waveform === 'triangle') {
    return p < 0.25 ? p * 4 : p < 0.75 ? 2 - p * 4 : p * 4 - 4;
  }
  if (waveform === 'saw') return p * 2 - 1;
  return p < 0.5 ? 1 : -1;
}

export function buildLfoSparklinePath(
  waveform: LfoWaveform,
  amp: number,
  phaseOffset: number
): { path: string; endY: number } {
  const width = 216;
  const padX = 4;
  const midY = 17;
  const maxHalfH = 12;
  const samples = 54;
  const cycles = 2;
  const segments: string[] = [];
  let endY = midY;

  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const val = evalLfoWaveform(waveform, t * cycles + phaseOffset) * clampNum(amp, 0, 1);
    const px = padX + t * width;
    const py = midY - val * maxHalfH;
    segments.push(`${i === 0 ? 'M' : 'L'}${px.toFixed(1)},${py.toFixed(1)}`);
    if (i === samples) endY = py;
  }

  return { path: segments.join(' '), endY };
}

export function isLfoNodeId(id: string): boolean {
  return id.startsWith('lfo-');
}

export const VALID_LFO_WAVEFORMS = new Set<LfoWaveform>(['sine', 'triangle', 'saw', 'square']);

export const VALID_LFO_TARGETS = new Set<LfoTarget>([
  'bloom',
  'glitch',
  'rgbSplit',
  'waveWarp',
  'scale',
  'intensity',
  'kaleidoscope',
]);

export const DEFAULT_LFO_PARAMS: LfoParams = {
  waveform: 'sine',
  freq: 0.65,
  amp: 0.72,
  target: 'bloom',
  enabled: true,
};

export function sanitizeLfoParams(raw: unknown): LfoParams {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_LFO_PARAMS };
  const obj = raw as Record<string, unknown>;
  const waveform: LfoWaveform =
    typeof obj.waveform === 'string' && VALID_LFO_WAVEFORMS.has(obj.waveform as LfoWaveform)
      ? (obj.waveform as LfoWaveform)
      : DEFAULT_LFO_PARAMS.waveform;
  const target: LfoTarget =
    typeof obj.target === 'string' && VALID_LFO_TARGETS.has(obj.target as LfoTarget)
      ? (obj.target as LfoTarget)
      : DEFAULT_LFO_PARAMS.target;
  const freq =
    typeof obj.freq === 'number' && Number.isFinite(obj.freq)
      ? clampNum(obj.freq, 0.1, 4.0)
      : DEFAULT_LFO_PARAMS.freq;
  const amp =
    typeof obj.amp === 'number' && Number.isFinite(obj.amp)
      ? clampNum(obj.amp, 0, 1)
      : DEFAULT_LFO_PARAMS.amp;
  const enabled = typeof obj.enabled === 'boolean' ? obj.enabled : true;

  return { waveform, freq, amp, target, enabled };
}

const round2 = (v: number) => Math.round(v * 100) / 100;

/** How each LFO target turns the oscillator output into a config value (clamped to the control's range). */
const LFO_TARGET_PATCHES: Record<
  LfoTarget,
  (uni: number, bipolar: number, amp: number) => Partial<StudioConfig>
> = {
  bloom: (uni, _b, amp) => ({ bloom: clampNum(round2(uni * amp), 0, 1) }),
  glitch: (uni, _b, amp) => ({ glitch: clampNum(round2(uni * amp), 0, 1) }),
  rgbSplit: (uni, _b, amp) => ({ rgbSplit: clampNum(round2(uni * amp), 0, 1) }),
  waveWarp: (uni, _b, amp) => ({ waveWarp: clampNum(round2(uni * amp), 0, 1) }),
  scale: (_u, bipolar, amp) => ({ scale: clampNum(round2(1.0 + bipolar * amp * 0.75), 0.4, 2.5) }),
  intensity: (_u, bipolar, amp) => ({ intensity: clampNum(round2(1.0 + bipolar * amp * 0.9), 0.2, 2.5) }),
  kaleidoscope: (uni, _b, amp) => {
    const rawK = Math.round(uni * amp * 10);
    return { kaleidoscope: rawK === 1 ? 2 : clampNum(rawK, 0, 10) };
  },
};

export interface LfoTick {
  /** Merged config patch of every enabled LFO (later nodes win on the same key). */
  patch: Partial<StudioConfig>;
  hasPatch: boolean;
  /** Highest `uni * amp` among the enabled LFOs, used for the live energy readout. */
  peakEnergy: number;
}

/** Evaluates every enabled LFO node at `elapsedSec`. Pure: no timers, no side effects. */
export function computeLfoTick(nodes: StudioFlowNode[], elapsedSec: number): LfoTick {
  const tick: LfoTick = { patch: {}, hasPatch: false, peakEnergy: 0 };
  for (const node of nodes) {
    if (node.type !== 'lfoNode') continue;
    const lfo = node.data.lfo;
    if (!lfo || !lfo.enabled) continue;

    const phase01 = (elapsedSec * lfo.freq) % 1;
    const bipolar = evalLfoWaveform(lfo.waveform, phase01);
    const uni = (bipolar + 1) * 0.5;
    const amp = clampNum(lfo.amp, 0, 1);
    tick.peakEnergy = Math.max(tick.peakEnergy, uni * amp);

    // Own-property lookup: an unexpected target string (e.g. `__proto__`) must never reach a prototype member.
    if (Object.prototype.hasOwnProperty.call(LFO_TARGET_PATCHES, lfo.target)) {
      Object.assign(tick.patch, LFO_TARGET_PATCHES[lfo.target](uni, bipolar, amp));
      tick.hasPatch = true;
    }
  }
  return tick;
}
